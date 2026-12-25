-- Forma de pagamento vinda do Dryver. Troca coletar_dryver (grava o campo) e ligar_dryver (usa o pagamento misto).
alter table public.gastos add column pagamento text;

create or replace function public.coletar_dryver(controle uuid, dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; tinha integer; veio integer;
begin
  perform private.exige(controle, 'admin');
  perform pg_advisory_xact_lock(hashtext(controle::text));

  create temp table _gastos on commit drop as
    select x.*, row_number() over (partition by x.data, x.valor_unitario, x.subcategoria order by x.id_externo) as n
    from jsonb_to_recordset(dados -> 'gastos') as x(id_externo text, data date, local text, descricao text, quantidade numeric, medida text,
      valor_unitario numeric, desconto_total numeric, tipo_custo text, categoria text, subcategoria text, pagamento text);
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
    insert into public.gastos as g (controle_id, fonte, id_externo, data, local, descricao, quantidade, medida, valor_unitario, desconto_total, tipo_custo, categoria, subcategoria, pagamento)
      select controle, 'dryver', id_externo, data, local, descricao, quantidade, medida, valor_unitario, desconto_total, tipo_custo, categoria, subcategoria, pagamento from _gastos
    on conflict (controle_id, fonte, id_externo) do update set data = excluded.data, local = excluded.local, descricao = excluded.descricao, quantidade = excluded.quantidade,
      medida = excluded.medida, valor_unitario = excluded.valor_unitario, desconto_total = excluded.desconto_total, categoria = excluded.categoria, subcategoria = excluded.subcategoria, pagamento = excluded.pagamento,
      transacao_id = case when (g.data, g.quantidade, g.valor_unitario, g.desconto_total) = (excluded.data, excluded.quantidade, excluded.valor_unitario, excluded.desconto_total) then g.transacao_id end
      where (g.data, g.local, g.descricao, g.quantidade, g.medida, g.valor_unitario, g.desconto_total, g.categoria, g.subcategoria, g.pagamento)
        is distinct from (excluded.data, excluded.local, excluded.descricao, excluded.quantidade, excluded.medida, excluded.valor_unitario, excluded.desconto_total, excluded.categoria, excluded.subcategoria, excluded.pagamento)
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

create or replace function private.ligar_dryver(c uuid) returns integer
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

  -- Abastecimento pago parte em dinheiro: a fatura traz o resto. Mesmo posto, até 2 dias depois. Se o Dryver diz que o
  -- pagamento foi misto (ex.: Crédito + Dinheiro), basta ser menor que o total. Sem essa informação, a diferença
  -- precisa ser redonda, com centavos que coincidem. Só liga quando o par é único dos dois lados.
  with p as (
    select g.id as g, t.id as t, count(*) over (partition by g.id) as cg, count(*) over (partition by t.id) as ct
    from public.gastos g join public.transacoes t on t.controle_id = c and t.tipo = 'gasto' and not t.revisado
      and t.data between g.data and g.data + 2 and t.valor < g.valor_total
      and (private.norm(g.pagamento) like '%dinheiro%' and private.norm(g.pagamento) <> 'dinheiro' or mod(g.valor_total - t.valor, 5) = 0 and mod(t.valor, 1) <> 0)
      and private.parecido(g.local, t.descricao)
    where g.controle_id = c and g.fonte = 'dryver' and g.subcategoria = 'Combustível' and g.transacao_id is null
      and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
      and not exists (select 1 from public.gastos x where x.controle_id = c and x.transacao_id is null and x.valor_total = t.valor and abs(x.data - t.data) <= 3)
  )
  update public.gastos x set transacao_id = p.t from p where x.id = p.g and p.cg = 1 and p.ct = 1;
  get diagnostics n = row_count; total := total + n;

  -- Pix de passageiro com valor diferente do anotado: até R$ 60, em dia com corrida paga na mão
  -- ainda sem par, de quem pagou no máximo duas vezes. A corrida já conta. Para desfazer, volte o tipo pelo motivo.
  with r as (
    select t.id, t.data, t.tipo, t.revisado, count(*) over (partition by private.norm(split_part(t.descricao, ' - ', 2))) as vezes
    from public.transacoes t
    where t.controle_id = c and t.valor <= 60 and t.data >= de and private.norm(t.descricao) like '%recebid%'
      and (t.tipo = 'ganho' or t.motivo = 'Pix de passageiro, corrida já contada')
      and not exists (select 1 from public.ganhos x where x.transacao_id = t.id) and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
  )
  update public.transacoes t set tipo = 'ignorar', motivo = 'Pix de passageiro, corrida já contada' from r
    where t.id = r.id and r.tipo = 'ganho' and not r.revisado and r.vezes <= 2
      and exists (select 1 from public.ganhos g where g.controle_id = c and g.fonte = 'dryver' and g.data = r.data and g.valor_pago is not null and g.transacao_id is null);
  return total;
end $$;
