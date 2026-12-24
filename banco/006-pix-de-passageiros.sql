-- Troca só private.ligar_dryver, com duas regras novas no fim: abastecimento pago em partes e Pix de passageiro.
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

  -- Abastecimento pago parte em dinheiro ou saldo: a fatura traz o resto. Mesmo posto, até 2 dias depois e diferença
  -- redonda, com centavos que coincidem. Só liga quando o par é único dos dois lados.
  with p as (
    select g.id as g, t.id as t, count(*) over (partition by g.id) as cg, count(*) over (partition by t.id) as ct
    from public.gastos g join public.transacoes t on t.controle_id = c and t.tipo = 'gasto' and not t.revisado
      and t.data between g.data and g.data + 2 and t.valor < g.valor_total and mod(g.valor_total - t.valor, 5) = 0 and mod(t.valor, 1) <> 0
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
