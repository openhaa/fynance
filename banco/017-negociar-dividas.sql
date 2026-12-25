-- Como negociar cada dívida e o que já foi negociado.
alter table public.dividas add column credor_empresa boolean not null default true;
grant update (credor_empresa) on public.dividas to authenticated;
alter table public.dividas add constraint dividas_id_controle unique (id, controle_id);

-- Canal oficial de cada credor. Vale para todas as dívidas com ele neste controle.
create table public.canais (
  controle_id uuid not null references public.controles on delete cascade,
  credor text not null check (length(trim(credor)) between 1 and 120),
  link text check (link ~ '^https://[^\s]+$' and length(link) <= 300),
  orientacao text not null check (length(trim(orientacao)) between 1 and 600),
  conferido_em date not null default current_date,
  primary key (controle_id, credor)
);

-- Cada proposta ou acordo. O valor do acordo aceito passa a valer no lugar do valor da dívida, que continua guardado.
create table public.negociacoes (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  divida_id uuid not null,
  data date not null default current_date,
  situacao text not null default 'proposta' check (situacao in ('proposta', 'aceita', 'recusada')),
  valor numeric(14,2) not null check (valor >= 0),
  parcelas integer not null default 1 check (parcelas between 1 and 120),
  primeiro_vencimento date,
  observacao text check (length(observacao) <= 500),
  criado_por uuid default auth.uid() references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  foreign key (divida_id, controle_id) references public.dividas (id, controle_id) on delete cascade
);
create unique index um_acordo_por_divida on public.negociacoes (divida_id) where situacao = 'aceita';
create index on public.negociacoes (controle_id);
create index on public.negociacoes (divida_id);
create index on public.negociacoes (criado_por);

do $$ declare t text; begin
  foreach t in array array['canais', 'negociacoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy ler on public.%I for select to authenticated using (private.papel_em(controle_id) is not null)', t);
    execute format('create policy editar on public.%I for update to authenticated using (private.papel_em(controle_id) >= ''admin'') with check (private.papel_em(controle_id) >= ''admin'')', t);
    execute format('create policy apagar on public.%I for delete to authenticated using (private.papel_em(controle_id) >= ''admin'')', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, delete on public.%I to authenticated', t);
  end loop;
end $$;
create policy inserir on public.canais for insert to authenticated with check (private.papel_em(controle_id) >= 'admin');
create policy inserir on public.negociacoes for insert to authenticated with check (private.papel_em(controle_id) >= 'admin' and criado_por = (select auth.uid()));
grant update on public.canais to authenticated;
grant update (data, situacao, valor, parcelas, primeiro_vencimento, observacao) on public.negociacoes to authenticated;
