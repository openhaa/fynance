-- Tags no lugar de categoria e subcategoria. Cada gasto ou ganho tem quantas forem precisas, e a primeira é a principal.
-- categoria e subcategoria continuam como cópia das duas primeiras tags.
alter table public.gastos add column tags text[] not null default '{}';
alter table public.ganhos add column tags text[] not null default '{}';
alter table public.regras_categoria add column tags text[] not null default '{}';
grant update (tags) on public.gastos to authenticated;
grant update (tags) on public.ganhos to authenticated;

-- Para comparar tags: sem acento e em minúsculas.
create function private.chave_tag(t text) returns text language sql immutable set search_path = '' as $$
  select translate(lower(trim(t)), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
$$;
-- Tira espaços, vazias e repetidas (sem olhar acento nem maiúscula), sem mudar a ordem.
create function private.limpar_tags(ts text[]) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(t order by i), '{}') from (
    select t, i from (
      select distinct on (private.chave_tag(t)) t, i from (
        select trim(left(trim(regexp_replace(x, '\s+', ' ', 'g')), 60)) as t, i from unnest(ts) with ordinality u(x, i)) a
      where t <> '' order by private.chave_tag(t), i) b
    order by i limit 20) c
$$;
-- Uma tag que sempre traz outra junto. É a mesma lista de js/tags.js.
create function private.tags_de(variadic ts text[]) returns text[] language sql immutable set search_path = '' as $$
  select private.limpar_tags(ts || array(select case
      when private.chave_tag(x) in ('iptu', 'ipva e licenciamento', 'inss', 'imposto de renda', 'iof', 'mei', 'taxas do governo', 'contribuicao sindical') then 'Imposto'
      when private.chave_tag(x) = 'multa por atraso' then 'Multa' end from unnest(ts) with ordinality u(x, i) order by i))
$$;

-- Cópia para desfazer a conversão.
create table private.tags_antes (tabela text not null, id uuid not null, categoria text, subcategoria text, etiqueta text, primary key (tabela, id));
alter table private.tags_antes enable row level security;
revoke all on private.tags_antes from public, anon, authenticated;
-- As cópias antigas, criadas fora das migrações, ganham a mesma proteção. Já não dava para ler sem permissão.
alter table if exists private.categorias_antes enable row level security;
alter table if exists private.fgts_antes enable row level security;
insert into private.tags_antes select 'gastos', id, categoria, subcategoria, etiqueta from public.gastos;
insert into private.tags_antes (tabela, id, categoria) select 'ganhos', id, categoria from public.ganhos;

-- Conversão. Só tags, categoria e subcategoria mudam: valores, datas e ligações ficam como estão.
update public.gastos g set tags = private.tags_de(variadic array[categoria,
    case when private.chave_tag(categoria) = 'limpeza' and private.chave_tag(subcategoria) = 'roupas' then 'Lavar roupa' else subcategoria end, etiqueta]
  || case when private.chave_tag(categoria) = 'juros e tarifas' and private.chave_tag(descricao) ~ '^multa( |$)' then array['Multa por atraso'] else '{}' end
  || case when fonte = 'desconto' then array['Holerite'] else '{}' end);
update public.gastos set subcategoria = 'Lavar roupa' where private.chave_tag(categoria) = 'limpeza' and private.chave_tag(subcategoria) = 'roupas';
update public.ganhos g set tags = private.limpar_tags(array[case private.chave_tag(categoria) when 'cashback' then 'Cashback' when 'emprestimo' then 'Empréstimo' else categoria end]
  || case when private.chave_tag(categoria) = 'descontos do holerite' or fonte = 'holerite' then array['Holerite'] else '{}' end
  || case when private.chave_tag(categoria) in ('salario', 'descontos do holerite', 'beneficio') then array[
      case when private.chave_tag(descricao) ~ '(^|[^0-9])13 ?(o|º|°|$)' then '13º salário' end,
      case when private.chave_tag(descricao) ~ '(^| )adiantamento' then 'Adiantamento' end,
      case when private.chave_tag(descricao) ~ '(^| )plr( |$)' then 'PLR' end,
      case when private.chave_tag(descricao) ~ '(^| )(fgts|fundo de garantia)( |$)' then 'FGTS' end,
      case when private.chave_tag(descricao) ~ 'auxilio creche' then 'Auxílio creche' end,
      case when private.chave_tag(descricao) ~ 'vale alimentacao' then 'Vale alimentação' end] else '{}' end);
update public.ganhos set categoria = tags[1] where categoria <> tags[1];
update public.regras_categoria set tags = private.tags_de(categoria);

-- Daqui em diante o banco mantém as tags limpas e a cópia em dia. Quem ainda manda só categoria e subcategoria
-- (importação, Dryver ou uma página antiga aberta) também ganha as tags.
create function private.manter_tags() returns trigger language plpgsql security definer set search_path = '' as $$
declare gasto boolean := tg_table_name = 'gastos'; mudou boolean := false; antigas text[];
begin
  if tg_op = 'UPDATE' and new.tags is not distinct from old.tags then
    if gasto then mudou := (new.categoria, new.subcategoria, new.etiqueta) is distinct from (old.categoria, old.subcategoria, old.etiqueta); antigas := array[old.categoria, old.subcategoria];
    else mudou := new.categoria is distinct from old.categoria; antigas := array[old.categoria]; end if;
    if not mudou then return new; end if;
    antigas := array(select t from unnest(old.tags) with ordinality u(t, i) where private.chave_tag(t) not in (select private.chave_tag(x) from unnest(antigas) x where x is not null) order by i);
    if gasto then new.tags := private.limpar_tags(array[new.categoria, new.subcategoria, new.etiqueta] || antigas);
    else new.tags := private.limpar_tags(array[new.categoria] || antigas); end if;
    return new;
  end if;
  new.tags := private.limpar_tags(new.tags);
  if cardinality(new.tags) = 0 then
    if tg_op = 'UPDATE' then raise exception 'Escolha ao menos uma tag.'; end if;
    if gasto then new.tags := private.tags_de(new.categoria, new.subcategoria, new.etiqueta); else new.tags := private.tags_de(new.categoria); end if;
    return new;
  end if;
  new.categoria := new.tags[1];
  if gasto then new.subcategoria := new.tags[2]; end if;
  return new;
end $$;
create trigger manter_tags before insert or update on public.gastos for each row execute function private.manter_tags();
create trigger manter_tags before insert or update on public.ganhos for each row execute function private.manter_tags();
create trigger manter_tags before insert or update on public.regras_categoria for each row execute function private.manter_tags();
revoke all on function private.chave_tag(text), private.limpar_tags(text[]), private.tags_de(text[]), private.manter_tags() from public, anon, authenticated;

create or replace view public.movimentos with (security_invoker = true) as
  select g.id, g.controle_id, 'gasto' as natureza, g.data, g.local, g.descricao, g.categoria, g.valor_total as valor, true as detalhado, false as conferir, g.a_pagar,
    coalesce(g.pagador, t.pagador) as pagador, coalesce(g.instituicao, t.instituicao) as instituicao, g.tags
  from public.gastos g left join public.transacoes t on t.id = g.transacao_id
  union all
  select g.id, g.controle_id, 'ganho', data, local, descricao, categoria, valor, true, false, false, null, null, g.tags from public.ganhos g
    where not exists (select 1 from public.repasses r where r.aceito and r.transferencia_id = g.transacao_id)
  union all
  select t.id, t.controle_id, t.tipo, t.data, t.descricao, t.descricao, coalesce(t.categoria, 'Sem detalhe'), t.valor, false, t.conferir, false, t.pagador, t.instituicao,
    case when t.categoria is null then '{}' else array[t.categoria] end
  from public.transacoes t
  where t.tipo <> 'ignorar'
    and not exists (select 1 from public.gastos g where g.transacao_id = t.id)
    and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id);

-- Dryver: procura pelas tags e, ao coletar de novo, não troca as tags que a pessoa mudou.
do $do$
declare f record; d text;
begin
  for f in select * from (values
    ('public.coletar_dryver(uuid, jsonb)', 'g.categoria = x.categoria and', 'x.categoria = any(g.tags) and'),
    ('public.coletar_dryver(uuid, jsonb)', 'categoria = excluded.categoria, subcategoria = excluded.subcategoria, ', ''),
    ('public.coletar_dryver(uuid, jsonb)', 'g.categoria, g.subcategoria, g.pagamento', 'g.pagamento'),
    ('public.coletar_dryver(uuid, jsonb)', 'excluded.categoria, excluded.subcategoria, excluded.pagamento', 'excluded.pagamento'),
    ('public.coletar_dryver(uuid, jsonb)', 'categoria = excluded.categoria, valor', 'valor'),
    ('public.coletar_dryver(uuid, jsonb)', 'g.categoria, g.valor', 'g.valor'),
    ('public.coletar_dryver(uuid, jsonb)', 'excluded.categoria, excluded.valor', 'excluded.valor'),
    ('private.ligar_dryver(uuid)', 'subcategoria = ''Pedágio''', '''Pedágio'' = any(tags)'),
    ('private.ligar_dryver(uuid)', 'g.subcategoria = ''Combustível''', '''Combustível'' = any(g.tags)')) v(nome, de, para)
  loop
    d := pg_get_functiondef(f.nome::regprocedure);
    if (length(d) - length(replace(d, f.de, ''))) <> length(f.de) then raise exception 'Trecho não encontrado uma única vez em %: %', f.nome, f.de; end if;
    execute replace(d, f.de, f.para);
  end loop;
end $do$;
