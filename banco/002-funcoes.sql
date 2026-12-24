-- Entrada, convites e membros. Só estas funções mexem em quem acessa o quê.
create function public.iniciar() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u auth.users; r private.reservas;
begin
  select * into u from auth.users where id = auth.uid();
  if u.id is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  -- Exige prova de posse do e-mail: conta confirmada sem envio de mensagem não recebe reserva.
  if u.email_confirmed_at is not null and u.confirmation_sent_at is not null and u.email_confirmed_at >= u.confirmation_sent_at then
    for r in delete from private.reservas where lower(email) = lower(u.email) returning * loop
      insert into public.membros (controle_id, user_id, papel, email) values (r.controle_id, u.id, 'dono', u.email);
      insert into private.habilitados (user_id, gestor) values (u.id, r.gestor)
        on conflict (user_id) do update set gestor = private.habilitados.gestor or excluded.gestor;
    end loop;
  end if;
  return jsonb_build_object(
    'pode_criar', (select cadastro_aberto from private.config) or exists (select 1 from private.habilitados where user_id = u.id),
    'gestor', exists (select 1 from private.habilitados where user_id = u.id and gestor));
end $$;

create function public.criar_controle(nome text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare novo uuid;
begin
  if auth.uid() is null or not ((public.iniciar() ->> 'pode_criar')::boolean) then
    raise exception 'Peça um convite para criar o seu controle.' using errcode = '42501';
  end if;
  insert into public.controles (nome) values (trim(criar_controle.nome)) returning id into novo;
  insert into public.membros (controle_id, user_id, papel, email)
    select novo, id, 'dono', email from auth.users where id = auth.uid();
  return novo;
end $$;

-- controle nulo: convida para criar conta própria (só gestor do site).
create function public.criar_convite(controle uuid default null, papel public.papel default null) returns text
language plpgsql security definer set search_path = '' as $$
declare token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if controle is null then
    if not exists (select 1 from private.habilitados where user_id = auth.uid() and gestor) then
      raise exception 'Seu acesso não permite esta ação.' using errcode = '42501';
    end if;
  else
    perform private.exige(controle, 'admin');
  end if;
  insert into private.convites (hash, controle_id, papel, criado_por)
    values (sha256(convert_to(token, 'UTF8')), controle, criar_convite.papel, auth.uid());
  return token;
end $$;

create function public.aceitar_convite(token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c private.convites;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  update private.convites set usado_por = auth.uid(), usado_em = now()
    where hash = sha256(convert_to(token, 'UTF8')) and usado_em is null and expira_em > now()
    returning * into c;
  if c.id is null then raise exception 'Convite inválido, vencido ou já usado.'; end if;
  if c.controle_id is null then
    insert into private.habilitados (user_id) values (auth.uid()) on conflict do nothing;
  else
    insert into public.membros (controle_id, user_id, papel, email)
      select c.controle_id, id, c.papel, email from auth.users where id = auth.uid()
      on conflict do nothing; -- quem já é membro mantém o papel atual
  end if;
  return c.controle_id;
end $$;

create function public.mudar_papel(controle uuid, pessoa uuid, novo public.papel) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.exige(controle, 'admin');
  if novo = 'dono' then raise exception 'O dono não pode ser trocado por aqui.'; end if;
  update public.membros set papel = novo where controle_id = controle and user_id = pessoa and papel <> 'dono';
  if not found then raise exception 'O dono do controle não pode ser alterado.'; end if;
end $$;

create function public.remover_membro(controle uuid, pessoa uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pessoa is distinct from auth.uid() then perform private.exige(controle, 'admin'); end if;
  delete from public.membros where controle_id = controle and user_id = pessoa and papel <> 'dono';
  if not found then raise exception 'O dono do controle não pode ser removido.'; end if;
end $$;

-- Cruzamento: compra detalhada substitui o lançamento genérico de fatura ou extrato.
create function private.norm(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(translate(lower(t), 'áàâãäéêëíïóôõöúüç', 'aaaaaeeeiioooouuc'), '[^a-z0-9]', '', 'g')
$$;
create function private.parecido(a text, b text) returns boolean language sql immutable set search_path = '' as $$
  select length(private.norm(a)) >= 3 and length(private.norm(b)) >= 3 and
    (strpos(private.norm(b), left(private.norm(a), 6)) > 0 or strpos(private.norm(a), left(private.norm(b), 6)) > 0)
$$;

create function private.cruzar(c uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare ligadas integer := 0; n integer; passo integer;
begin
  perform pg_advisory_xact_lock(hashtext(c::text));
  update public.transacoes set conferir = false where controle_id = c and conferir;
  -- passo 1: compra inteira (mesmo dia e local); passo 2: item isolado; passo 3: ganho.
  for passo in 1..3 loop
    create temp table _g on commit drop as
      select array_agg(g.id) as ids, g.data, g.local, sum(g.valor_total) as total from public.gastos g
        where passo = 1 and g.controle_id = c and g.transacao_id is null group by g.data, g.local
      union all
      select array[g.id], g.data, g.local, g.valor_total from public.gastos g
        where passo = 2 and g.controle_id = c and g.transacao_id is null
      union all
      select array[g.id], g.data, g.local, g.valor from public.ganhos g
        where passo = 3 and g.controle_id = c and g.transacao_id is null;
    create temp table _p on commit drop as
      select g.ids, t.id as t, private.parecido(g.local, t.descricao) as nome, abs(g.data - t.data) as dias
      from _g g join public.transacoes t on t.controle_id = c and not t.revisado and t.valor > 0
        and t.valor = g.total and abs(g.data - t.data) <= 3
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
  return ligadas;
end $$;

create function public.cruzar(controle uuid) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform private.exige(controle, 'lancador');
  return private.cruzar(controle);
end $$;

revoke all on all functions in schema public, private from public, anon;
grant execute on function private.papel_em(uuid) to authenticated;
grant execute on function public.iniciar(), public.criar_controle(text), public.criar_convite(uuid, public.papel),
  public.aceitar_convite(text), public.mudar_papel(uuid, uuid, public.papel), public.remover_membro(uuid, uuid),
  public.cruzar(uuid) to authenticated;
