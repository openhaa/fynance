-- Convites que dá para ver e cancelar, limite de IA por dono do controle e nome de empresa só para quem edita.
set local lock_timeout = '5s';

-- O convite vale enquanto quem o criou ainda puder convidar.
create function private.convite_vale(v private.convites) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when v.controle_id is null then exists (select 1 from private.habilitados h where h.user_id = v.criado_por and h.gestor)
    else exists (select 1 from public.membros m where m.controle_id = v.controle_id and m.user_id = v.criado_por and m.papel >= 'admin') end
$$;
revoke all on function private.convite_vale(private.convites) from public, anon, authenticated;

create or replace function public.conferir_convite(token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update private.convites v set tentativas = tentativas + 1
    where hash = sha256(convert_to(token, 'UTF8')) and usado_em is null and expira_em > now() and tentativas < 5 and private.convite_vale(v);
  return found;
end $$;

create or replace function public.aceitar_convite(token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c private.convites;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  update private.convites v set usado_por = auth.uid(), usado_em = now()
    where hash = sha256(convert_to(token, 'UTF8')) and usado_em is null and expira_em > now() and private.convite_vale(v)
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

-- Quem sai ou deixa de ser administrador perde também os convites que criou e ninguém usou.
create or replace function public.mudar_papel(controle uuid, pessoa uuid, novo public.papel) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.exige(controle, 'admin');
  if novo = 'dono' then raise exception 'O dono não pode ser trocado por aqui.'; end if;
  update public.membros set papel = novo where controle_id = controle and user_id = pessoa and papel <> 'dono';
  if not found then raise exception 'O dono do controle não pode ser alterado.'; end if;
  if novo < 'admin' then delete from private.convites v where v.controle_id = controle and v.criado_por = pessoa and v.usado_em is null; end if;
end $$;

create or replace function public.remover_membro(controle uuid, pessoa uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pessoa is distinct from auth.uid() then perform private.exige(controle, 'admin'); end if;
  delete from public.membros where controle_id = controle and user_id = pessoa and papel <> 'dono';
  if not found then raise exception 'O dono do controle não pode ser removido.'; end if;
  delete from private.convites v where v.controle_id = controle and v.criado_por = pessoa and v.usado_em is null;
end $$;

-- Convites ainda abertos. Sem controle, os de conta nova, só para o gestor. O link não volta: só a impressão dele é guardada.
create function public.listar_convites(controle uuid default null) returns table (id uuid, papel public.papel, criado_por text, expira_em timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if controle is not null then perform private.exige(controle, 'admin');
  elsif not exists (select 1 from private.habilitados h where h.user_id = auth.uid() and h.gestor) then
    raise exception 'Seu acesso não permite esta ação.' using errcode = '42501';
  end if;
  return query select v.id, v.papel, u.email::text, v.expira_em from private.convites v left join auth.users u on u.id = v.criado_por
    where v.controle_id is not distinct from controle and v.usado_em is null and v.expira_em > now() and private.convite_vale(v) order by v.expira_em;
end $$;

create function public.cancelar_convite(convite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v private.convites; pode boolean;
begin
  select * into v from private.convites c where c.id = convite and c.usado_em is null;
  if v.controle_id is null then pode := exists (select 1 from private.habilitados h where h.user_id = auth.uid() and h.gestor);
  else pode := coalesce(private.papel_em(v.controle_id) >= 'admin', false); end if;
  if v.id is null or not pode then raise exception 'Este convite não está mais aberto.'; end if;
  delete from private.convites c where c.id = convite and c.usado_em is null;
  if not found then raise exception 'Este convite acabou de ser usado.'; end if;
end $$;
revoke all on function public.listar_convites(uuid), public.cancelar_convite(uuid) from public, anon;
grant execute on function public.listar_convites(uuid), public.cancelar_convite(uuid) to authenticated;

-- O limite mensal de um controle é o do dono dele, somando todas as pessoas. Nos controles do gestor, conta por pessoa.
create function public.contar_ia(controle uuid, tipo text, quantos int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare maximo int; conta uuid := auth.uid(); dono uuid; este date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
begin
  perform private.exige(controle, 'lancador');
  if quantos is null or quantos not between 1 and 150 then raise exception 'Quantidade inválida.'; end if;
  select case contar_ia.tipo when 'foto' then ia_fotos when 'pergunta' then ia_perguntas when 'nome' then ia_nomes end into maximo from private.config;
  if maximo is null then raise exception 'Uso inválido.'; end if;
  if exists (select 1 from private.habilitados h where h.user_id = auth.uid() and h.gestor) then maximo := 2147483647;
  else
    select m.user_id into dono from public.membros m where m.controle_id = controle and m.papel = 'dono';
    if dono is not null and not exists (select 1 from private.habilitados h where h.user_id = dono and h.gestor) then conta := dono; end if;
  end if;
  if contar_ia.quantos > maximo then return false; end if;
  insert into private.uso_ia as u (user_id, mes, tipo, quantos) values (conta, este, contar_ia.tipo, contar_ia.quantos)
    on conflict on constraint uso_ia_pkey do update set quantos = u.quantos + excluded.quantos where u.quantos + excluded.quantos <= maximo;
  return found;
end $$;
revoke all on function public.contar_ia(uuid, text, int) from public, anon;
grant execute on function public.contar_ia(uuid, text, int) to authenticated;

-- Quem só lança cadastra empresa nova, mas não muda o nome de uma que já existe.
drop policy editar on public.empresas;
create policy editar on public.empresas for update to authenticated
  using (private.papel_em(controle_id) >= 'admin') with check (private.papel_em(controle_id) >= 'admin');
