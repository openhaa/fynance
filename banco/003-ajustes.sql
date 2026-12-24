-- A planilha tem ganhos negativos (acertos de FGTS), então o valor só não pode ser zero.
alter table public.ganhos drop constraint ganhos_valor_check;
alter table public.ganhos add constraint ganhos_valor_check check (valor <> 0);

-- Nomes parecidos: o começo igual ou uma palavra longa em comum, fora as genéricas.
create or replace function private.parecido(a text, b text) returns boolean language sql immutable set search_path = '' as $$
  select length(private.norm(a)) >= 3 and length(private.norm(b)) >= 3 and (
    strpos(private.norm(b), left(private.norm(a), 6)) > 0 or strpos(private.norm(a), left(private.norm(b), 6)) > 0
    or exists (select 1 from regexp_split_to_table(a, '[^[:alnum:]]+') w
      where length(private.norm(w)) >= 5 and strpos(private.norm(b), private.norm(w)) > 0
        and private.norm(w) not in ('mercado', 'supermercado', 'comercio', 'loja', 'lojas', 'banco', 'credito', 'cartao', 'servicos', 'pagamento', 'transferencia', 'eletronico', 'drogaria', 'farmacia', 'posto', 'restaurante', 'padaria', 'eireli', 'santos', 'silva'))
  )
$$;

create or replace function private.cruzar(c uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare ligadas integer := 0; n integer; passo integer;
begin
  perform pg_advisory_xact_lock(hashtext(c::text));
  update public.transacoes set conferir = false where controle_id = c and conferir;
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
        where passo = 3 and g.controle_id = c and g.transacao_id is null;
    create temp table _p on commit drop as
      select g.ids, t.id as t, private.parecido(g.local, t.descricao) as nome, abs(g.data - t.data) as dias
      from _g g join public.transacoes t on t.controle_id = c and not t.revisado and t.valor > 0
        and t.data between g.data - case when passo = 4 then 10 else 3 end and g.data + case when passo = 4 then 10 else 3 end
        and abs(t.valor - g.total) <= case when passo = 4 then 0.05 else 0 end
        and (passo <> 4 or private.parecido(g.local, t.descricao))
        and t.tipo = case when passo = 3 then 'ganho' else 'gasto' end
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
        and not exists (select 1 from public.ganhos x where x.transacao_id = t.id);
    -- Liga só quando o par é único dos dois lados, primeiro entre os de nome parecido.
    create temp table _ok on commit drop as
      with a as (
        select ids, t, count(*) over (partition by ids) as ci, count(*) over (partition by t) as ct from _p where nome
      ), b as (
        select ids, t, count(*) over (partition by ids) as ci, count(*) over (partition by t) as ct from _p
      )
      select ids, t from a where ci = 1 and ct = 1
      union
      select ids, t from b where ci = 1 and ct = 1 and passo <> 2;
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
