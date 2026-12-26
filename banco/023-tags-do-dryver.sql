-- As tags do Dryver chegam pela coleta, sem perder as que a pessoa mudou no Fynance.
-- tags_dryver guarda o que veio na última coleta. Só a diferença entre ela e a coleta nova muda as tags do lançamento.
alter table public.gastos add column tags_dryver text[];
alter table public.ganhos add column tags_dryver text[];
update public.gastos g set tags_dryver = private.tags_de(a.categoria, a.subcategoria) from private.tags_antes a where g.fonte = 'dryver' and a.tabela = 'gastos' and a.id = g.id;
update public.ganhos g set tags_dryver = private.tags_de(a.categoria) from private.tags_antes a where g.fonte = 'dryver' and a.tabela = 'ganhos' and a.id = g.id;

-- Entra o que é novo na coleta e sai o que a coleta deixou de trazer. O resto fica como a pessoa deixou.
create function private.juntar_tags(atuais text[], antes text[], novas text[]) returns text[] language sql immutable set search_path = '' as $$
  with c as (select array(select private.chave_tag(x) from unnest(antes) x) as a, array(select private.chave_tag(x) from unnest(novas) x) as n),
  j as (select private.limpar_tags(
    array(select t from unnest(atuais) with ordinality u(t, i), c where not (private.chave_tag(t) = any(c.a) and private.chave_tag(t) <> all(c.n)) order by i)
    || array(select t from unnest(novas) with ordinality u(t, i), c where private.chave_tag(t) <> all(c.a) order by i)) as tags)
  select case when novas is null then atuais when cardinality(j.tags) = 0 then novas else j.tags end from j
$$;
revoke all on function private.juntar_tags(text[], text[], text[]) from public, anon, authenticated;

create or replace function public.coletar_dryver(controle uuid, dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; tinha integer; veio integer;
begin
  perform private.exige(controle, 'admin');
  perform pg_advisory_xact_lock(hashtext(controle::text));

  create temp table _gastos on commit drop as
    select x.*, row_number() over (partition by x.data, x.valor_unitario, x.subcategoria order by x.id_externo) as n
    from jsonb_to_recordset(dados -> 'gastos') as x(id_externo text, data date, local text, descricao text, quantidade numeric, medida text,
      valor_unitario numeric, desconto_total numeric, tipo_custo text, categoria text, subcategoria text, pagamento text, tags text[]);
  create temp table _ganhos on commit drop as
    select x.* from jsonb_to_recordset(dados -> 'ganhos') as x(id_externo text, data date, local text, descricao text, categoria text, tipo_ganho text, valor numeric, valor_pago numeric, tags text[]);

  -- Uma leitura pela metade não pode apagar o que já foi coletado.
  select count(*) into veio from (select 1 from _gastos union all select 1 from _ganhos) v;
  select (select count(*) from public.gastos g where g.controle_id = controle and g.fonte = 'dryver')
       + (select count(*) from public.ganhos g where g.controle_id = controle and g.fonte = 'dryver') into tinha;
  if veio = 0 or veio * 2 < tinha then
    raise exception 'O Dryver devolveu bem menos registros do que antes (% de %). Nada foi alterado.', veio, tinha;
  end if;

  -- Já lançado à mão, na planilha ou por nota: fica o registro que existia.
  delete from _gastos x where exists (select 1 from public.gastos g where g.controle_id = controle and g.fonte <> 'dryver'
    and x.categoria = any(g.tags) and g.valor_total = round(x.quantidade * x.valor_unitario - x.desconto_total, 2) and abs(g.data - x.data) <= 1);
  -- Passagem estornada na fatura, ou o próprio estorno, não é gasto.
  delete from _gastos x where x.subcategoria = 'Pedágio' and x.n <= (select count(*) from public.transacoes t
    where t.controle_id = controle and t.descricao ilike '%nutag%' and t.tipo = 'ignorar' and t.data = x.data and t.valor = x.valor_unitario);

  with fora as (delete from public.gastos g where g.controle_id = controle and g.fonte = 'dryver' and not exists (select 1 from _gastos x where x.id_externo = g.id_externo) returning 1),
  fora2 as (delete from public.ganhos g where g.controle_id = controle and g.fonte = 'dryver' and not exists (select 1 from _ganhos x where x.id_externo = g.id_externo) returning 1),
  g1 as (
    insert into public.gastos as g (controle_id, fonte, id_externo, data, local, descricao, quantidade, medida, valor_unitario, desconto_total, tipo_custo, categoria, subcategoria, pagamento, tags, tags_dryver)
      select controle, 'dryver', id_externo, data, local, descricao, quantidade, medida, valor_unitario, desconto_total, tipo_custo, categoria, subcategoria, pagamento, coalesce(tags, '{}'), case when tags is not null then private.limpar_tags(tags) end from _gastos
    on conflict (controle_id, fonte, id_externo) do update set data = excluded.data, local = excluded.local, descricao = excluded.descricao, quantidade = excluded.quantidade,
      medida = excluded.medida, valor_unitario = excluded.valor_unitario, desconto_total = excluded.desconto_total, pagamento = excluded.pagamento,
      tags = private.juntar_tags(g.tags, coalesce(g.tags_dryver, private.tags_de(excluded.categoria, excluded.subcategoria)), excluded.tags_dryver), tags_dryver = coalesce(excluded.tags_dryver, g.tags_dryver),
      transacao_id = case when (g.data, g.quantidade, g.valor_unitario, g.desconto_total) = (excluded.data, excluded.quantidade, excluded.valor_unitario, excluded.desconto_total) then g.transacao_id end
      where (g.data, g.local, g.descricao, g.quantidade, g.medida, g.valor_unitario, g.desconto_total, g.pagamento)
        is distinct from (excluded.data, excluded.local, excluded.descricao, excluded.quantidade, excluded.medida, excluded.valor_unitario, excluded.desconto_total, excluded.pagamento)
        or excluded.tags_dryver is distinct from coalesce(g.tags_dryver, private.tags_de(excluded.categoria, excluded.subcategoria)) and excluded.tags_dryver is not null
    returning (xmax = 0) as nova),
  g2 as (
    insert into public.ganhos as g (controle_id, fonte, id_externo, data, local, descricao, categoria, tipo_ganho, valor, valor_pago, tags, tags_dryver)
      select controle, 'dryver', id_externo, data, local, descricao, categoria, tipo_ganho, valor, valor_pago, coalesce(tags, '{}'), case when tags is not null then private.limpar_tags(tags) end from _ganhos
    on conflict (controle_id, fonte, id_externo) do update set data = excluded.data, local = excluded.local, descricao = excluded.descricao, valor = excluded.valor, valor_pago = excluded.valor_pago,
      tags = private.juntar_tags(g.tags, coalesce(g.tags_dryver, private.tags_de(excluded.categoria)), excluded.tags_dryver), tags_dryver = coalesce(excluded.tags_dryver, g.tags_dryver),
      transacao_id = case when (g.data, g.valor, g.valor_pago) is not distinct from (excluded.data, excluded.valor, excluded.valor_pago) then g.transacao_id end
      where (g.data, g.local, g.descricao, g.valor, g.valor_pago) is distinct from (excluded.data, excluded.local, excluded.descricao, excluded.valor, excluded.valor_pago)
        or excluded.tags_dryver is distinct from coalesce(g.tags_dryver, private.tags_de(excluded.categoria)) and excluded.tags_dryver is not null
    returning (xmax = 0) as nova)
  select jsonb_build_object(
    'gastos', (select count(*) from g1 where nova), 'ganhos', (select count(*) from g2 where nova),
    'atualizados', (select count(*) from g1 where not nova) + (select count(*) from g2 where not nova),
    'removidos', (select count(*) from fora) + (select count(*) from fora2)) into r;
  drop table _gastos, _ganhos;
  return r;
end $$;
