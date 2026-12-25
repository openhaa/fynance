-- Compras parceladas: a compra guarda o número de parcelas, e cada parcela da fatura é reconhecida para não somar de novo.
alter table public.gastos add column parcelas integer not null default 1 check (parcelas between 1 and 120);
grant update (parcelas) on public.gastos to authenticated;

create function private.ligar_parcelas(c uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtext(c::text));
  -- Refaz do zero: a compra pode ter mudado ou sido apagada. O que a pessoa revisou fica como está.
  update public.transacoes set tipo = 'gasto', motivo = null
    where controle_id = c and tipo = 'ignorar' and motivo = 'Parcela de compra já lançada' and not revisado;
  with compras as (
    select g.data, g.local, g.parcelas, sum(g.valor_total) as total from public.gastos g
      where g.controle_id = c and g.parcelas > 1 and g.transacao_id is null group by g.data, g.local, g.parcelas
  ), faturas as (
    select t.id, t.data, t.valor, t.descricao, m[1]::integer as k, m[2]::integer as n
      from public.transacoes t, regexp_match(t.descricao, '(\d{1,3})/(\d{1,3})\s*$') as m
      where t.controle_id = c and t.tipo = 'gasto' and not t.revisado and m is not null
        and not exists (select 1 from public.gastos x where x.transacao_id = t.id)
  ), pares as (
    -- A primeira parcela sai no dia da compra; as outras, no começo das faturas seguintes.
    select f.id, g.data, g.local, g.parcelas, g.total, f.k, private.parecido(g.local, f.descricao) as nome, f.valor
      from compras g join faturas f on f.n = g.parcelas and f.k between 1 and f.n
        and abs(f.valor - g.total / g.parcelas) <= 0.05
        and f.data between (g.data + make_interval(months => f.k - 1))::date - case when f.k = 1 then 3 else 35 end
                       and (g.data + make_interval(months => f.k - 1))::date + case when f.k = 1 then 10 else 35 end
  ), melhores as (
    select p.*, bool_or(p.nome) over (partition by p.id) as tem_nome from pares p
  ), unicos as (
    select m.*, count(*) over (partition by m.id) as da_fatura, count(*) over (partition by m.data, m.local, m.parcelas, m.k) as da_compra
      from melhores m where m.nome or (not m.tem_nome and m.valor >= 20)
  )
  update public.transacoes t set tipo = 'ignorar', motivo = 'Parcela de compra já lançada', conferir = false
    from unicos u where t.id = u.id and u.da_fatura = 1 and u.da_compra = 1;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.ligar_parcelas(uuid) from public, anon, authenticated;

create or replace function public.cruzar(controle uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform private.exige(controle, 'lancador');
  n := private.ligar_parcelas(controle);
  return n + private.cruzar(controle);
end $$;
