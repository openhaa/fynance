-- Uma compra paga por vários meios: os itens continuam uma vez só, e cada parte do pagamento é ligada à sua própria cobrança.
alter table public.gastos add column compra uuid;
create index on public.gastos (compra) where compra is not null;
create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  compra uuid not null,
  forma text not null check (forma in ('Dinheiro', 'Pix', 'Crédito', 'Débito', 'Boleto', 'Vale', 'Outro')),
  pagador text check (length(trim(pagador)) between 1 and 60),
  instituicao text check (length(trim(instituicao)) between 1 and 60),
  valor numeric(14, 2) not null check (valor > 0),
  parcelas integer not null default 1 check (parcelas between 1 and 120),
  transacao_id uuid,
  criado_em timestamptz not null default now(),
  foreign key (transacao_id, controle_id) references public.transacoes (id, controle_id) on delete set null (transacao_id)
);
create index on public.pagamentos (controle_id, compra);
create index on public.pagamentos (transacao_id);
alter table public.pagamentos enable row level security;
create policy ler on public.pagamentos for select to authenticated using (private.papel_em(controle_id) is not null);
create policy editar on public.pagamentos for update to authenticated using (private.papel_em(controle_id) >= 'admin') with check (private.papel_em(controle_id) >= 'admin');
revoke all on public.pagamentos from anon, authenticated;
-- As partes só mudam por public.dividir, que confere a soma. A tela Conferir escolhe a cobrança de uma parte.
grant select, update (transacao_id) on public.pagamentos to authenticated;

-- Sem itens não há compra: as partes saem junto, e a cobrança volta a contar.
create function private.limpar_partes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.compra is not null and not exists (select 1 from public.gastos g where g.compra = old.compra and g.controle_id = old.controle_id) then
    delete from public.pagamentos p where p.compra = old.compra and p.controle_id = old.controle_id;
  end if;
  return null;
end $$;
create trigger limpar_partes after delete or update of compra on public.gastos for each row execute function private.limpar_partes();

-- Troca as partes de uma compra. Lista vazia volta a um pagamento só.
create function public.dividir(controle uuid, itens uuid[], partes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare nova uuid := gen_random_uuid(); total numeric; n integer; meus integer; pagar boolean; soma numeric; quantas integer;
begin
  perform private.exige(controle, 'lancador');
  perform pg_advisory_xact_lock(hashtext(controle::text));
  select sum(g.valor_total), count(*), count(*) filter (where g.criado_por = auth.uid() and g.compra is null and g.transacao_id is null), bool_or(g.a_pagar)
    into total, n, meus, pagar from public.gastos g where g.controle_id = controle and g.id = any(itens);
  if n = 0 or n <> cardinality(itens) then raise exception 'Não encontrei todos os itens desta compra.'; end if;
  -- Quem só lança divide o que acabou de lançar.
  if meus < n then perform private.exige(controle, 'admin'); end if;
  select coalesce(sum(x.valor), 0), count(*) into soma, quantas from jsonb_to_recordset(partes) as x(valor numeric);
  if quantas > 0 then
    if pagar then raise exception 'Esta conta ainda está a pagar.'; end if;
    if quantas < 2 or quantas > 10 then raise exception 'Divida em 2 a 10 partes.'; end if;
    if abs(soma - total) > 0.05 then raise exception 'As partes somam %, e a compra é de %.', soma, total; end if;
  end if;
  -- A cobrança que estava ligada volta a procurar par, mesmo a que já foi conferida.
  update public.transacoes t set revisado = false where t.controle_id = controle and (
    t.id in (select g.transacao_id from public.gastos g where g.controle_id = controle and g.id = any(itens))
    or t.id in (select p.transacao_id from public.pagamentos p join public.gastos g on g.compra = p.compra and g.controle_id = p.controle_id where g.controle_id = controle and g.id = any(itens)));
  update public.gastos g set compra = case when quantas > 0 then nova end, transacao_id = null,
      parcelas = case when quantas > 0 then 1 else g.parcelas end,
      pagador = case when quantas = 0 then g.pagador end, instituicao = case when quantas = 0 then g.instituicao end,
      pagamento = (select string_agg(distinct x.forma, ' + ' order by x.forma) from jsonb_to_recordset(partes) as x(forma text))
    where g.controle_id = controle and g.id = any(itens);
  insert into public.pagamentos (controle_id, compra, forma, pagador, instituicao, valor, parcelas)
    select controle, nova, x.forma, nullif(trim(x.pagador), ''), nullif(trim(x.instituicao), ''), x.valor, coalesce(x.parcelas, 1)
    from jsonb_to_recordset(partes) as x(forma text, pagador text, instituicao text, valor numeric, parcelas integer);
end $$;
revoke all on function public.dividir(uuid, uuid[], jsonb), private.limpar_partes() from public, anon, authenticated;
grant execute on function public.dividir(uuid, uuid[], jsonb) to authenticated;

-- Partes que ainda procuram a cobrança. Dinheiro e vale não passam pelo banco.
create function private.partes(c uuid) returns table (id uuid, data date, local text, pagador text, instituicao text, valor numeric, parcelas integer)
language sql stable set search_path = '' as $$
  select p.id, g.data, g.local, p.pagador, p.instituicao, p.valor, p.parcelas from public.pagamentos p
    join (select distinct on (x.compra) x.compra, x.data, x.local from public.gastos x where x.controle_id = c and x.compra is not null order by x.compra, x.id) g on g.compra = p.compra
    where p.controle_id = c and p.transacao_id is null and p.forma not in ('Dinheiro', 'Vale')
$$;
revoke all on function private.partes(uuid) from public, anon, authenticated;

create or replace view public.movimentos with (security_invoker = true) as
  select g.id, g.controle_id, 'gasto' as natureza, g.data, g.local, g.descricao, g.categoria, g.valor_total as valor, true as detalhado, false as conferir, g.a_pagar,
    coalesce(g.pagador, t.pagador) as pagador, coalesce(g.instituicao, t.instituicao) as instituicao
  from public.gastos g left join public.transacoes t on t.id = g.transacao_id
  union all
  select id, controle_id, 'ganho', data, local, descricao, categoria, valor, true, false, false, null, null from public.ganhos
  union all
  select t.id, t.controle_id, t.tipo, t.data, t.descricao, t.descricao, coalesce(t.categoria, 'Sem detalhe'), t.valor, false, t.conferir, false, t.pagador, t.instituicao
  from public.transacoes t
  where t.tipo <> 'ignorar'
    and not exists (select 1 from public.gastos g where g.transacao_id = t.id)
    and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id);

-- As três funções abaixo são as da 007 e da 013, agora com as partes.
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
      where controle_id = c and fonte = 'dryver' and subcategoria = 'Pedágio' and transacao_id is null and compra is null
  ), t as (
    select t.id, t.data, t.valor, row_number() over (partition by t.data, t.valor order by t.id_externo) as i from public.transacoes t
      where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and t.descricao ilike '%nutag%'
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id) and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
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
    where g.controle_id = c and g.fonte = 'dryver' and g.subcategoria = 'Combustível' and g.transacao_id is null and g.compra is null
      and not exists (select 1 from public.gastos x where x.transacao_id = t.id) and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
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

create or replace function private.ligar_parcelas(c uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtext(c::text));
  -- Refaz do zero: a compra pode ter mudado ou sido apagada. O que a pessoa revisou fica como está.
  update public.transacoes set tipo = 'gasto', motivo = null
    where controle_id = c and tipo = 'ignorar' and motivo = 'Parcela de compra já lançada' and not revisado;
  with compras as (
    select g.data, g.local, g.parcelas, case when g.fonte = 'nota' then split_part(g.id_externo, '|', 1) end as nota, g.pagador, g.instituicao, sum(g.valor_total) as total from public.gastos g
      where g.controle_id = c and g.parcelas > 1 and g.transacao_id is null and g.compra is null group by 1, 2, 3, 4, 5, 6
    union all
    select p.data, p.local, p.parcelas, p.id::text, p.pagador, p.instituicao, p.valor from private.partes(c) p where p.parcelas > 1
  ), faturas as (
    select t.id, t.data, t.valor, t.descricao, t.pagador, t.instituicao, m[1]::integer as k, m[2]::integer as n
      from public.transacoes t, regexp_match(t.descricao, '(\d{1,3})/(\d{1,3})\s*$') as m
      where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and m is not null
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id) and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
  ), pares as (
    -- A primeira parcela sai no dia da compra; as outras, no começo das faturas seguintes.
    select f.id, g.data, g.local, g.parcelas, g.nota, g.total, f.k, private.parecido(g.local, f.descricao) as nome, f.valor
      from compras g join faturas f on f.n = g.parcelas and f.k between 1 and f.n and private.mesma_conta(g.pagador, g.instituicao, f.pagador, f.instituicao)
        and abs(f.valor - g.total / g.parcelas) <= 0.05
        and f.data between (g.data + make_interval(months => f.k - 1))::date - case when f.k = 1 then 3 else 35 end
                       and (g.data + make_interval(months => f.k - 1))::date + case when f.k = 1 then 10 else 35 end
  ), melhores as (
    select p.*, bool_or(p.nome) over (partition by p.id) as tem_nome from pares p
  ), unicos as (
    select m.*, count(*) over (partition by m.id) as da_fatura, count(*) over (partition by m.data, m.local, m.parcelas, m.nota, m.k) as da_compra
      from melhores m where m.nome or (not m.tem_nome and m.valor >= 20)
  )
  update public.transacoes t set tipo = 'ignorar', motivo = 'Parcela de compra já lançada', conferir = false
    from unicos u where t.id = u.id and u.da_fatura = 1 and u.da_compra = 1;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function private.cruzar(c uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare ligadas integer := 0; n integer; passo integer;
begin
  perform pg_advisory_xact_lock(hashtext(c::text));
  update public.transacoes set conferir = false where controle_id = c and conferir;
  ligadas := private.ligar_dryver(c);
  -- Ligação antiga, ou do Dryver, com a conta de outra pessoa ou de outro banco é desfeita.
  update public.gastos g set transacao_id = null from public.transacoes t
    where g.controle_id = c and t.id = g.transacao_id and not private.mesma_conta(g.pagador, g.instituicao, t.pagador, t.instituicao);
  -- passo 1: compra inteira (cada nota sozinha; sem nota, mesmo dia e local); passo 2: item isolado; passo 3: ganho.
  -- passo 4: compra inteira de nome parecido, até 5 centavos e 10 dias de diferença.
  -- passos 5 e 6: iguais ao 1 e ao 4, com a soma do dia no local, para uma cobrança que cobre duas notas.
  foreach passo in array array[1, 5, 2, 3, 4, 6] loop
    create temp table _g on commit drop as
      select array_agg(g.id) as ids, g.data, g.local, sum(g.valor_total) as total,
        case when bool_or(g.a_pagar) then greatest(g.data - 60, (min(g.criado_em) at time zone 'America/Sao_Paulo')::date) end as desde, g.pagador, g.instituicao from public.gastos g
        where passo in (1, 4) and g.controle_id = c and g.transacao_id is null and g.compra is null and g.fonte <> 'desconto'
        group by g.data, g.local, g.pagador, g.instituicao, case when g.fonte = 'nota' then split_part(g.id_externo, '|', 1) end
      union all
      select array_agg(g.id), g.data, g.local, sum(g.valor_total), null::date, g.pagador, g.instituicao from public.gastos g
        where passo in (5, 6) and g.controle_id = c and g.transacao_id is null and g.compra is null and g.fonte <> 'desconto' and not (g.a_pagar and g.fonte = 'nota')
        group by g.data, g.local, g.pagador, g.instituicao having count(distinct coalesce(case when g.fonte = 'nota' then split_part(g.id_externo, '|', 1) end, '')) > 1
      union all
      select array[g.id], g.data, g.local, g.valor_total, null::date, g.pagador, g.instituicao from public.gastos g
        where passo = 2 and g.controle_id = c and g.transacao_id is null and g.compra is null and g.fonte <> 'desconto'
      union all
      select array[p.id], p.data, p.local, p.valor, null::date, p.pagador, p.instituicao from private.partes(c) p
        where passo in (1, 4) and p.parcelas = 1
      union all
      select array[g.id], g.data, g.local, g.valor, null::date, null, null from public.ganhos g
        where passo = 3 and g.controle_id = c and g.transacao_id is null and g.fonte not in ('dryver', 'desconto');
    create temp table _p on commit drop as
      select g.ids, t.id as t, t.valor, private.parecido(g.local, t.descricao) as nome, abs(g.data - t.data) as dias
      from _g g join public.transacoes t on t.controle_id = c and not t.revisado and t.valor > 0
        and private.mesma_conta(g.pagador, g.instituicao, t.pagador, t.instituicao)
        and t.data between least(g.data - case when passo in (4, 6) then 10 else 3 end, case when passo = 4 then g.desde end) and g.data + case when passo in (4, 6) then 10 else 3 end
        and abs(t.valor - g.total) <= case when passo in (4, 6) then 0.05 else 0 end
        and (passo not in (4, 6) or private.parecido(g.local, t.descricao))
        and t.tipo = case when passo = 3 then 'ganho' else 'gasto' end
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
        and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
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
      update public.pagamentos p set transacao_id = o.t from _ok o where p.id = any(o.ids);
    end if;
    select count(*) into n from _ok; ligadas := ligadas + n;
    update public.transacoes t set conferir = true from _p p
      where p.t = t.id and not exists (select 1 from _ok o where o.t = t.id or o.ids = p.ids);
    drop table _g, _p, _ok;
  end loop;
  -- O que um passo seguinte resolveu deixa de pedir conferência.
  update public.transacoes t set conferir = false where controle_id = c and conferir
    and (exists (select 1 from public.gastos g where g.transacao_id = t.id) or exists (select 1 from public.pagamentos p where p.transacao_id = t.id) or exists (select 1 from public.ganhos g where g.transacao_id = t.id));
  -- Quase iguais: nada é ligado sozinho, a pessoa confere. Pega juros, taxas e pequenas diferenças.
  with abertos as (
    select g.data, g.local, g.pagador, g.instituicao, g.valor_total, case when g.fonte = 'nota' then split_part(g.id_externo, '|', 1) end as nota from public.gastos g
      where g.controle_id = c and g.transacao_id is null and g.compra is null and g.fonte <> 'desconto'
    union all
    select p.data, p.local, p.pagador, p.instituicao, p.valor, p.id::text from private.partes(c) p where p.parcelas = 1
  ), compras as (
    select data, local, pagador, instituicao, sum(valor_total) as total from abertos group by grouping sets ((data, local, pagador, instituicao), (data, local, pagador, instituicao, nota))
  )
  update public.transacoes t set conferir = true from compras g
    where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and not t.conferir and t.valor >= 20
      and private.mesma_conta(g.pagador, g.instituicao, t.pagador, t.instituicao)
      and not exists (select 1 from public.gastos x where x.transacao_id = t.id) and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
      and t.data between g.data - 10 and g.data + 10
      and abs(t.valor - g.total) <= t.valor * 0.10
      and ((abs(t.valor - g.total) <= t.valor * 0.10 and private.parecido(g.local, t.descricao))
        or (abs(t.valor - g.total) <= t.valor * 0.04 and abs(t.data - g.data) <= 3 and t.valor >= 100));
  return ligadas;
end $$;
