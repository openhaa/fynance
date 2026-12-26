-- Convidados: criar a conta direto pelo convite, sem mensagem de confirmação, e limite mensal do uso da IA.
alter table private.convites add column tentativas int not null default 0;

-- Só a função criar-conta chama. Cada convite aceita poucas tentativas, para não virar fábrica de contas.
create function public.conferir_convite(token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update private.convites set tentativas = tentativas + 1
    where hash = sha256(convert_to(token, 'UTF8')) and usado_em is null and expira_em > now() and tentativas < 5;
  return found;
end $$;
revoke all on function public.conferir_convite(text) from public, anon, authenticated;
grant execute on function public.conferir_convite(text) to service_role;

-- Limites por pessoa e por mês. Quem é gestor do site paga a conta e não tem limite.
alter table private.config
  add column ia_fotos int not null default 40,
  add column ia_perguntas int not null default 20,
  add column ia_nomes int not null default 300;
create table private.uso_ia (
  user_id uuid not null references auth.users on delete cascade,
  mes date not null,
  tipo text not null check (tipo in ('foto', 'pergunta', 'nome')),
  quantos int not null check (quantos > 0),
  primary key (user_id, mes, tipo)
);
alter table private.uso_ia enable row level security;

-- Soma o uso e diz se ainda cabe. O que não cabe não é somado.
create function public.contar_ia(tipo text, quantos int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare maximo int; este date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  if quantos is null or quantos not between 1 and 150 then raise exception 'Quantidade inválida.'; end if;
  select case contar_ia.tipo when 'foto' then ia_fotos when 'pergunta' then ia_perguntas when 'nome' then ia_nomes end into maximo from private.config;
  if maximo is null then raise exception 'Uso inválido.'; end if;
  if exists (select 1 from private.habilitados where user_id = auth.uid() and gestor) then maximo := 2147483647; end if;
  if contar_ia.quantos > maximo then return false; end if;
  insert into private.uso_ia as u (user_id, mes, tipo, quantos) values (auth.uid(), este, contar_ia.tipo, contar_ia.quantos)
    on conflict on constraint uso_ia_pkey do update set quantos = u.quantos + excluded.quantos where u.quantos + excluded.quantos <= maximo;
  return found;
end $$;
revoke all on function public.contar_ia(text, int) from public, anon;
grant execute on function public.contar_ia(text, int) to authenticated;
