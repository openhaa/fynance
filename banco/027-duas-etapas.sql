-- Verificação em duas etapas: quem ligou só chega aos dados depois do código, também fora do site.
set local lock_timeout = '5s';

-- Verdadeiro para quem não ligou as duas etapas ou já digitou o código neste acesso.
create function private.duas_etapas_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
$$;
create function private.exige_etapas() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.duas_etapas_ok() then raise exception 'Falta o código das duas etapas.' using errcode = '42501'; end if;
end $$;
revoke all on function private.duas_etapas_ok(), private.exige_etapas() from public, anon, authenticated;

grant execute on function private.duas_etapas_ok() to authenticated;

-- Soma-se às regras de cada tabela. Com o "select" em volta, a pergunta é feita uma vez por consulta, não por linha.
-- Tabela nova precisa da mesma regra (tests/banco.sql confere).
do $$ declare t text; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('create policy duas_etapas on public.%I as restrictive for all to authenticated using ((select private.duas_etapas_ok())) with check ((select private.duas_etapas_ok()))', t);
  end loop;
end $$;

-- As funções chamadas pelo site conferem antes de tudo. Função nova precisa da mesma linha (tests/banco.sql confere).
do $$ declare f record; nova text; begin
  for f in select p.oid::regprocedure as nome, pg_get_functiondef(p.oid) as def from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')
  loop
    nova := regexp_replace(f.def, E'\nbegin\n', E'\nbegin\n  perform private.exige_etapas();\n');
    if nova = f.def then raise exception 'Não achei o começo de %', f.nome; end if;
    execute nova;
  end loop;
end $$;
