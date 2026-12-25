-- De onde saiu o pagamento: quem pagou e por qual instituição. Vale para o gasto e para a fatura ou o extrato de cada conta.
alter table public.gastos add column pagador text check (length(trim(pagador)) between 1 and 60), add column instituicao text check (length(trim(instituicao)) between 1 and 60);
alter table public.transacoes add column pagador text check (length(trim(pagador)) between 1 and 60), add column instituicao text check (length(trim(instituicao)) between 1 and 60);
grant update (pagador, instituicao) on public.gastos to authenticated;

-- Contas e cartões de cada pessoa: são as opções oferecidas ao lançar.
create table public.contas (
  controle_id uuid not null references public.controles on delete cascade,
  pessoa text not null check (length(trim(pessoa)) between 1 and 60),
  instituicao text not null check (length(trim(instituicao)) between 1 and 60),
  primary key (controle_id, pessoa, instituicao)
);
alter table public.contas enable row level security;
create policy ler on public.contas for select to authenticated using (private.papel_em(controle_id) is not null);
create policy inserir on public.contas for insert to authenticated with check (private.papel_em(controle_id) >= 'admin');
create policy apagar on public.contas for delete to authenticated using (private.papel_em(controle_id) >= 'admin');
revoke all on public.contas from anon, authenticated;
grant select, insert, delete on public.contas to authenticated;

-- O gasto ligado à fatura ou ao extrato herda a conta de lá, se não tiver a sua.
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
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id);

-- O que não foi informado combina com qualquer conta. Um gasto da Bia não procura cobrança na fatura do Caio.
create function private.mesma_conta(p1 text, i1 text, p2 text, i2 text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(lower(p1) = lower(p2), true) and coalesce(lower(i1) = lower(i2), true)
$$;
revoke all on function private.mesma_conta(text, text, text, text) from public, anon, authenticated;

-- As duas funções abaixo são as da 012, agora respeitando a conta.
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
      where g.controle_id = c and g.parcelas > 1 and g.transacao_id is null group by 1, 2, 3, 4, 5, 6
  ), faturas as (
    select t.id, t.data, t.valor, t.descricao, t.pagador, t.instituicao, m[1]::integer as k, m[2]::integer as n
      from public.transacoes t, regexp_match(t.descricao, '(\d{1,3})/(\d{1,3})\s*$') as m
      where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and m is not null
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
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
        where passo in (1, 4) and g.controle_id = c and g.transacao_id is null and g.fonte <> 'desconto'
        group by g.data, g.local, g.pagador, g.instituicao, case when g.fonte = 'nota' then split_part(g.id_externo, '|', 1) end
      union all
      select array_agg(g.id), g.data, g.local, sum(g.valor_total), null::date, g.pagador, g.instituicao from public.gastos g
        where passo in (5, 6) and g.controle_id = c and g.transacao_id is null and g.fonte <> 'desconto' and not (g.a_pagar and g.fonte = 'nota')
        group by g.data, g.local, g.pagador, g.instituicao having count(distinct coalesce(case when g.fonte = 'nota' then split_part(g.id_externo, '|', 1) end, '')) > 1
      union all
      select array[g.id], g.data, g.local, g.valor_total, null::date, g.pagador, g.instituicao from public.gastos g
        where passo = 2 and g.controle_id = c and g.transacao_id is null and g.fonte <> 'desconto'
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
  with abertos as (
    select g.data, g.local, g.pagador, g.instituicao, g.valor_total, case when g.fonte = 'nota' then split_part(g.id_externo, '|', 1) end as nota from public.gastos g
      where g.controle_id = c and g.transacao_id is null and g.fonte <> 'desconto'
  ), compras as (
    select data, local, pagador, instituicao, sum(valor_total) as total from abertos group by grouping sets ((data, local, pagador, instituicao), (data, local, pagador, instituicao, nota))
  )
  update public.transacoes t set conferir = true from compras g
    where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and not t.conferir and t.valor >= 20
      and private.mesma_conta(g.pagador, g.instituicao, t.pagador, t.instituicao)
      and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
      and t.data between g.data - 10 and g.data + 10
      and abs(t.valor - g.total) <= t.valor * 0.10
      and ((abs(t.valor - g.total) <= t.valor * 0.10 and private.parecido(g.local, t.descricao))
        or (abs(t.valor - g.total) <= t.valor * 0.04 and abs(t.data - g.data) <= 3 and t.valor >= 100));
  return ligadas;
end $$;
