-- Fynance: controles separados, papéis, gastos item a item, ganhos e transações genéricas.
-- Papéis: dono > admin > lancador (lê e insere, não edita) > leitor.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create type public.papel as enum ('leitor', 'lancador', 'admin', 'dono');

create table private.config (
  unico boolean primary key default true check (unico),
  cadastro_aberto boolean not null default false
);
insert into private.config default values;

-- Quem pode criar um controle próprio. "gestor" também convida gente nova para o site.
create table private.habilitados (
  user_id uuid primary key references auth.users on delete cascade,
  gestor boolean not null default false,
  criado_em timestamptz not null default now()
);

create table public.controles (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  criado_em timestamptz not null default now()
);

create table public.membros (
  controle_id uuid not null references public.controles on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  papel public.papel not null,
  email text not null,
  desde timestamptz not null default now(),
  primary key (controle_id, user_id)
);
create unique index um_dono_por_controle on public.membros (controle_id) where papel = 'dono';
create index on public.membros (user_id);

-- Controle preparado antes de o dono criar a conta; entregue quando ele confirma o e-mail.
create table private.reservas (
  controle_id uuid primary key references public.controles on delete cascade,
  email text not null,
  gestor boolean not null default false
);

create table private.convites (
  id uuid primary key default gen_random_uuid(),
  hash bytea not null unique,
  controle_id uuid references public.controles on delete cascade, -- nulo: convite para criar conta própria
  papel public.papel check (papel is null or papel <> 'dono'),
  criado_por uuid not null references auth.users on delete cascade,
  expira_em timestamptz not null default now() + interval '7 days',
  usado_por uuid references auth.users on delete set null,
  usado_em timestamptz,
  check ((controle_id is null) = (papel is null))
);

create function private.papel_em(c uuid) returns public.papel
language sql stable security definer set search_path = '' as $$
  select papel from public.membros where controle_id = c and user_id = (select auth.uid())
$$;
create function private.exige(c uuid, minimo public.papel) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.papel_em(c) < minimo, true) then
    raise exception 'Seu acesso não permite esta ação.' using errcode = '42501';
  end if;
end $$;

create table public.transacoes (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  origem text not null check (origem in ('extrato', 'fatura')),
  id_externo text not null,
  data date not null,
  descricao text not null,
  valor numeric(14,2) not null check (valor >= 0),
  tipo text not null check (tipo in ('gasto', 'ganho', 'ignorar')),
  motivo text,
  categoria text,
  conferir boolean not null default false,
  revisado boolean not null default false,
  criado_por uuid default auth.uid() references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  unique (controle_id, origem, id_externo),
  unique (id, controle_id)
);
create index on public.transacoes (controle_id, data);

create table public.gastos (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  data date not null,
  local text not null check (length(trim(local)) > 0),
  descricao text not null check (length(trim(descricao)) > 0),
  quantidade numeric not null default 1 check (quantidade > 0),
  medida text not null default 'UN',
  valor_unitario numeric not null check (valor_unitario >= 0),
  desconto_total numeric not null default 0 check (desconto_total >= 0),
  tipo_custo text not null default 'Variável' check (tipo_custo in ('Fixo', 'Variável')),
  categoria text not null,
  subcategoria text,
  valor_total_sem_desconto numeric generated always as (round(quantidade * valor_unitario, 2)) stored,
  valor_total numeric generated always as (round(quantidade * valor_unitario - desconto_total, 2)) stored,
  desconto_unitario numeric generated always as (desconto_total / quantidade) stored,
  valor_unitario_com_desconto numeric generated always as (valor_unitario - desconto_total / quantidade) stored,
  fonte text not null default 'manual' check (fonte in ('manual', 'planilha', 'nota')),
  id_externo text,
  transacao_id uuid,
  criado_por uuid default auth.uid() references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  unique (controle_id, fonte, id_externo),
  foreign key (transacao_id, controle_id) references public.transacoes (id, controle_id) on delete set null (transacao_id)
);
create index on public.gastos (controle_id, data);
create index on public.gastos (transacao_id);

create table public.ganhos (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  data date not null,
  local text not null check (length(trim(local)) > 0),
  descricao text not null check (length(trim(descricao)) > 0),
  categoria text not null,
  tipo_ganho text not null default 'Variável' check (tipo_ganho in ('Fixo', 'Variável')),
  valor numeric(14,2) not null check (valor >= 0),
  fonte text not null default 'manual' check (fonte in ('manual', 'planilha', 'holerite', 'jcfreios')),
  id_externo text,
  transacao_id uuid,
  criado_por uuid default auth.uid() references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  unique (controle_id, fonte, id_externo),
  foreign key (transacao_id, controle_id) references public.transacoes (id, controle_id) on delete set null (transacao_id)
);
create index on public.ganhos (controle_id, data);
create index on public.ganhos (transacao_id);

alter table public.controles enable row level security;
alter table public.membros enable row level security;
alter table public.transacoes enable row level security;
alter table public.gastos enable row level security;
alter table public.ganhos enable row level security;
alter table private.config enable row level security;
alter table private.habilitados enable row level security;
alter table private.reservas enable row level security;
alter table private.convites enable row level security;

create policy ler on public.controles for select to authenticated using (private.papel_em(id) is not null);
create policy renomear on public.controles for update to authenticated
  using (private.papel_em(id) >= 'admin') with check (private.papel_em(id) >= 'admin');
create policy apagar on public.controles for delete to authenticated using (private.papel_em(id) = 'dono');
create policy ler on public.membros for select to authenticated using (private.papel_em(controle_id) is not null);

do $$ declare t text; begin
  foreach t in array array['transacoes', 'gastos', 'ganhos'] loop
    execute format('create policy ler on public.%I for select to authenticated using (private.papel_em(controle_id) is not null)', t);
    execute format('create policy editar on public.%I for update to authenticated using (private.papel_em(controle_id) >= ''admin'') with check (private.papel_em(controle_id) >= ''admin'')', t);
    execute format('create policy apagar on public.%I for delete to authenticated using (private.papel_em(controle_id) >= ''admin'')', t);
  end loop;
end $$;
create policy inserir on public.transacoes for insert to authenticated with check (private.papel_em(controle_id) >= 'admin');
create policy inserir on public.gastos for insert to authenticated with check (private.papel_em(controle_id) >= 'lancador' and criado_por = (select auth.uid()) and transacao_id is null);
create policy inserir on public.ganhos for insert to authenticated with check (private.papel_em(controle_id) >= 'lancador' and criado_por = (select auth.uid()) and transacao_id is null);

revoke all on all tables in schema public from anon, authenticated;
grant select, delete on public.controles, public.transacoes, public.gastos, public.ganhos to authenticated;
grant select on public.membros to authenticated;
grant update (nome) on public.controles to authenticated;
grant insert on public.transacoes, public.gastos, public.ganhos to authenticated;
grant update (data, descricao, valor, tipo, motivo, categoria, conferir, revisado) on public.transacoes to authenticated;
grant update (data, local, descricao, quantidade, medida, valor_unitario, desconto_total, tipo_custo, categoria, subcategoria, transacao_id) on public.gastos to authenticated;
grant update (data, local, descricao, categoria, tipo_ganho, valor, transacao_id) on public.ganhos to authenticated;

-- O que conta de verdade: o detalhado, mais o genérico que ainda não tem detalhe.
create view public.movimentos with (security_invoker = true) as
  select id, controle_id, 'gasto' as natureza, data, local, descricao, categoria, valor_total as valor, true as detalhado, false as conferir from public.gastos
  union all
  select id, controle_id, 'ganho', data, local, descricao, categoria, valor, true, false from public.ganhos
  union all
  select t.id, t.controle_id, t.tipo, t.data, t.descricao, t.descricao, coalesce(t.categoria, 'Sem detalhe'), t.valor, false, t.conferir
  from public.transacoes t
  where t.tipo <> 'ignorar'
    and not exists (select 1 from public.gastos g where g.transacao_id = t.id)
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id);
revoke all on public.movimentos from anon, authenticated;
grant select on public.movimentos to authenticated;
