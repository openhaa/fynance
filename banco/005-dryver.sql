-- Coleta do Dryver (corridas, combustível, pedágios e despesas do carro), feita pelo botão do site.
alter table public.gastos drop constraint gastos_fonte_check;
alter table public.gastos add constraint gastos_fonte_check check (fonte in ('manual', 'planilha', 'nota', 'dryver'));
alter table public.ganhos drop constraint ganhos_fonte_check;
alter table public.ganhos add constraint ganhos_fonte_check check (fonte in ('manual', 'planilha', 'holerite', 'jcfreios', 'dryver'));
-- Corrida paga na mão do motorista: quanto o passageiro pagou. É o valor que aparece no Pix do extrato.
alter table public.ganhos add column valor_pago numeric(14,2);

-- Grava a coleta inteira de uma vez. O Dryver manda nos registros dele: o que mudou lá muda aqui, e o que saiu de lá sai daqui.
create function public.coletar_dryver(controle uuid, dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; tinha integer; veio integer;
begin
  perform private.exige(controle, 'admin');
  perform pg_advisory_xact_lock(hashtext(controle::text));

  create temp table _gastos on commit drop as
    select x.*, row_number() over (partition by x.data, x.valor_unitario, x.subcategoria order by x.id_externo) as n
    from jsonb_to_recordset(dados -> 'gastos') as x(id_externo text, data date, local text, descricao text, quantidade numeric, medida text,
      valor_unitario numeric, desconto_total numeric, tipo_custo text, categoria text, subcategoria text);
  create temp table _ganhos on commit drop as
    select x.* from jsonb_to_recordset(dados -> 'ganhos') as x(id_externo text, data date, local text, descricao text, categoria text, tipo_ganho text, valor numeric, valor_pago numeric);

  -- Uma leitura pela metade não pode apagar o que já foi coletado.
  select count(*) into veio from (select 1 from _gastos union all select 1 from _ganhos) v;
  select (select count(*) from public.gastos g where g.controle_id = controle and g.fonte = 'dryver')
       + (select count(*) from public.ganhos g where g.controle_id = controle and g.fonte = 'dryver') into tinha;
  if veio = 0 or veio * 2 < tinha then
    raise exception 'O Dryver devolveu bem menos registros do que antes (% de %). Nada foi alterado.', veio, tinha;
  end if;

  -- Já lançado à mão, na planilha ou por nota: fica o registro que existia.
  delete from _gastos x where exists (select 1 from public.gastos g where g.controle_id = controle and g.fonte <> 'dryver'
    and g.categoria = x.categoria and g.valor_total = round(x.quantidade * x.valor_unitario - x.desconto_total, 2) and abs(g.data - x.data) <= 1);
  -- Passagem estornada na fatura, ou o próprio estorno, não é gasto.
  delete from _gastos x where x.subcategoria = 'Pedágio' and x.n <= (select count(*) from public.transacoes t
    where t.controle_id = controle and t.descricao ilike '%nutag%' and t.tipo = 'ignorar' and t.data = x.data and t.valor = x.valor_unitario);

  with fora as (delete from public.gastos g where g.controle_id = controle and g.fonte = 'dryver' and not exists (select 1 from _gastos x where x.id_externo = g.id_externo) returning 1),
  fora2 as (delete from public.ganhos g where g.controle_id = controle and g.fonte = 'dryver' and not exists (select 1 from _ganhos x where x.id_externo = g.id_externo) returning 1),
  g1 as (
    insert into public.gastos as g (controle_id, fonte, id_externo, data, local, descricao, quantidade, medida, valor_unitario, desconto_total, tipo_custo, categoria, subcategoria)
      select controle, 'dryver', id_externo, data, local, descricao, quantidade, medida, valor_unitario, desconto_total, tipo_custo, categoria, subcategoria from _gastos
    on conflict (controle_id, fonte, id_externo) do update set data = excluded.data, local = excluded.local, descricao = excluded.descricao, quantidade = excluded.quantidade,
      medida = excluded.medida, valor_unitario = excluded.valor_unitario, desconto_total = excluded.desconto_total, categoria = excluded.categoria, subcategoria = excluded.subcategoria,
      transacao_id = case when (g.data, g.quantidade, g.valor_unitario, g.desconto_total) = (excluded.data, excluded.quantidade, excluded.valor_unitario, excluded.desconto_total) then g.transacao_id end
      where (g.data, g.local, g.descricao, g.quantidade, g.medida, g.valor_unitario, g.desconto_total, g.categoria, g.subcategoria)
        is distinct from (excluded.data, excluded.local, excluded.descricao, excluded.quantidade, excluded.medida, excluded.valor_unitario, excluded.desconto_total, excluded.categoria, excluded.subcategoria)
    returning (xmax = 0) as nova),
  g2 as (
    insert into public.ganhos as g (controle_id, fonte, id_externo, data, local, descricao, categoria, tipo_ganho, valor, valor_pago)
      select controle, 'dryver', id_externo, data, local, descricao, categoria, tipo_ganho, valor, valor_pago from _ganhos
    on conflict (controle_id, fonte, id_externo) do update set data = excluded.data, local = excluded.local, descricao = excluded.descricao, categoria = excluded.categoria, valor = excluded.valor, valor_pago = excluded.valor_pago,
      transacao_id = case when (g.data, g.valor, g.valor_pago) is not distinct from (excluded.data, excluded.valor, excluded.valor_pago) then g.transacao_id end
      where (g.data, g.local, g.descricao, g.categoria, g.valor, g.valor_pago) is distinct from (excluded.data, excluded.local, excluded.descricao, excluded.categoria, excluded.valor, excluded.valor_pago)
    returning (xmax = 0) as nova)
  select jsonb_build_object(
    'gastos', (select count(*) from g1 where nova), 'ganhos', (select count(*) from g2 where nova),
    'atualizados', (select count(*) from g1 where not nova) + (select count(*) from g2 where not nova),
    'removidos', (select count(*) from fora) + (select count(*) from fora2)) into r;
  drop table _gastos, _ganhos;
  return r;
end $$;

-- Liga o que veio do Dryver ao extrato e à fatura. Roda antes do cruzamento geral.
create function private.ligar_dryver(c uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare total integer := 0; n integer; passo integer; de date; ate date;
begin
  -- Repasse da Uber: as corridas já contam uma a uma. Só no período coberto pela coleta.
  select min(data), max(data) + 7 into de, ate from public.ganhos where controle_id = c and fonte = 'dryver' and local = 'Uber';
  update public.transacoes t set tipo = 'ignorar', motivo = 'Repasse da Uber, corridas já contadas'
    where t.controle_id = c and t.tipo = 'ganho' and not t.revisado and t.data between de and ate and t.descricao ilike '%uber do brasil%';

  -- Pedágios: mesma data e mesmo valor, um para um, mesmo com várias passagens iguais no dia.
  with g as (
    select id, data, valor_total, row_number() over (partition by data, valor_total order by id_externo) as i from public.gastos
      where controle_id = c and fonte = 'dryver' and subcategoria = 'Pedágio' and transacao_id is null
  ), t as (
    select t.id, t.data, t.valor, row_number() over (partition by t.data, t.valor order by t.id_externo) as i from public.transacoes t
      where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and t.descricao ilike '%nutag%'
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
  )
  update public.gastos x set transacao_id = t.id from g join t on t.data = g.data and t.valor = g.valor_total and t.i = g.i where x.id = g.id;
  get diagnostics n = row_count; total := total + n;

  -- Corrida paga por Pix ao motorista, no mesmo dia: primeiro pelo que o passageiro pagou, depois pelo que ficou para o motorista.
  for passo in 1..2 loop
    with g as (
      select id, data, v, row_number() over (partition by data, v order by id_externo) as i
      from (select id, data, id_externo, case passo when 1 then valor_pago else valor end as v from public.ganhos
        where controle_id = c and fonte = 'dryver' and valor_pago is not null and transacao_id is null) x
    ), t as (
      select t.id, t.data, t.valor, row_number() over (partition by t.data, t.valor order by t.id_externo) as i from public.transacoes t
        where t.controle_id = c and t.tipo = 'ganho' and not t.revisado and private.norm(t.descricao) like '%recebid%'
          and not exists (select 1 from public.ganhos x where x.transacao_id = t.id) and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
    )
    update public.ganhos x set transacao_id = t.id from g join t on t.data = g.data and t.valor = g.v and t.i = g.i where x.id = g.id;
    get diagnostics n = row_count; total := total + n;
  end loop;
  return total;
end $$;

-- Igual ao do 004, com duas mudanças: liga o Dryver primeiro, e o passo 3 deixa as corridas de fora.
create or replace function private.cruzar(c uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare ligadas integer := 0; n integer; passo integer;
begin
  perform pg_advisory_xact_lock(hashtext(c::text));
  update public.transacoes set conferir = false where controle_id = c and conferir;
  ligadas := private.ligar_dryver(c);
  -- passo 1: compra inteira (mesmo dia e local); passo 2: item isolado; passo 3: ganho.
  -- passo 4: compra inteira de nome parecido, até 5 centavos e 10 dias de diferença.
  for passo in 1..4 loop
    create temp table _g on commit drop as
      select array_agg(g.id) as ids, g.data, g.local, sum(g.valor_total) as total from public.gastos g
        where passo in (1, 4) and g.controle_id = c and g.transacao_id is null group by g.data, g.local
      union all
      select array[g.id], g.data, g.local, g.valor_total from public.gastos g
        where passo = 2 and g.controle_id = c and g.transacao_id is null
      union all
      select array[g.id], g.data, g.local, g.valor from public.ganhos g
        where passo = 3 and g.controle_id = c and g.transacao_id is null and g.fonte <> 'dryver';
    create temp table _p on commit drop as
      select g.ids, t.id as t, t.valor, private.parecido(g.local, t.descricao) as nome, abs(g.data - t.data) as dias
      from _g g join public.transacoes t on t.controle_id = c and not t.revisado and t.valor > 0
        and t.data between g.data - case when passo = 4 then 10 else 3 end and g.data + case when passo = 4 then 10 else 3 end
        and abs(t.valor - g.total) <= case when passo = 4 then 0.05 else 0 end
        and (passo <> 4 or private.parecido(g.local, t.descricao))
        and t.tipo = case when passo = 3 then 'ganho' else 'gasto' end
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
        and not exists (select 1 from public.ganhos x where x.transacao_id = t.id);
    -- Liga só quando o par é único dos dois lados, primeiro entre os de nome parecido.
    -- Com nome diferente, só a partir de R$ 20: valores pequenos coincidem por acaso.
    create temp table _ok on commit drop as
      with a as (
        select ids, t, count(*) over (partition by ids) as ci, count(*) over (partition by t) as ct from _p where nome
      ), b as (
        select ids, t, count(*) over (partition by ids) as ci, count(*) over (partition by t) as ct, valor from _p
      )
      select ids, t from a where ci = 1 and ct = 1
      union
      select ids, t from b where ci = 1 and ct = 1 and passo <> 2 and valor >= 20;
    if passo = 3 then
      update public.ganhos g set transacao_id = o.t from _ok o where g.id = any(o.ids);
    else
      update public.gastos g set transacao_id = o.t from _ok o where g.id = any(o.ids);
    end if;
    select count(*) into n from _ok; ligadas := ligadas + n;
    update public.transacoes t set conferir = true from _p p
      where p.t = t.id and not exists (select 1 from _ok o where o.t = t.id or o.ids = p.ids);
    drop table _g, _p, _ok;
  end loop;
  -- O que um passo seguinte resolveu deixa de pedir conferência.
  update public.transacoes t set conferir = false where controle_id = c and conferir
    and (exists (select 1 from public.gastos g where g.transacao_id = t.id) or exists (select 1 from public.ganhos g where g.transacao_id = t.id));
  -- Quase iguais: nada é ligado sozinho, a pessoa confere. Pega juros, taxas e pequenas diferenças.
  with compras as (
    select g.data, g.local, sum(g.valor_total) as total from public.gastos g
      where g.controle_id = c and g.transacao_id is null group by g.data, g.local
  )
  update public.transacoes t set conferir = true from compras g
    where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and not t.conferir and t.valor >= 20
      and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
      and t.data between g.data - 10 and g.data + 10
      and abs(t.valor - g.total) <= t.valor * 0.10
      and ((abs(t.valor - g.total) <= t.valor * 0.10 and private.parecido(g.local, t.descricao))
        or (abs(t.valor - g.total) <= t.valor * 0.04 and abs(t.data - g.data) <= 3 and t.valor >= 100));
  return ligadas;
end $$;

revoke all on function public.coletar_dryver(uuid, jsonb), private.ligar_dryver(uuid) from public, anon, authenticated;
grant execute on function public.coletar_dryver(uuid, jsonb) to authenticated;
