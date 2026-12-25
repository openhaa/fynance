-- Orçamento por categoria, metas, patrimônio, regras de categoria e recorrentes ocultos.
-- Nada daqui entra em public.movimentos: são escolhas de quem administra o controle, não lançamentos.
create table public.orcamentos (
  controle_id uuid not null references public.controles on delete cascade,
  categoria text not null check (length(trim(categoria)) between 1 and 60),
  valor numeric(14,2) not null check (valor > 0), -- limite por mês
  primary key (controle_id, categoria)
);

create table public.metas (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  valor numeric(14,2) not null check (valor > 0),
  guardado numeric(14,2) not null default 0 check (guardado >= 0),
  prazo date,
  criado_em timestamptz not null default now()
);
create index on public.metas (controle_id);

-- O que a pessoa tem ou deve a longo prazo. O valor de cada dia fica em saldos, para mostrar a evolução.
create table public.bens (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo text not null check (tipo in ('conta', 'investimento', 'bem', 'financiamento')),
  reserva boolean not null default false, -- faz parte da reserva de emergência
  criado_em timestamptz not null default now(),
  unique (id, controle_id),
  check (not reserva or tipo in ('conta', 'investimento'))
);
create index on public.bens (controle_id);
create table public.saldos (
  bem_id uuid not null,
  controle_id uuid not null references public.controles on delete cascade,
  data date not null default current_date,
  valor numeric(14,2) not null, -- conta no cheque especial fica negativa
  primary key (bem_id, data),
  foreign key (bem_id, controle_id) references public.bens (id, controle_id) on delete cascade
);
create index on public.saldos (controle_id, data);

-- Nome que aparece na fatura ou no extrato, sem acento e em minúsculas, e a categoria dele.
-- O site aplica na leitura: apagar a regra devolve tudo a "Sem detalhe".
create table public.regras_categoria (
  controle_id uuid not null references public.controles on delete cascade,
  texto text not null check (length(texto) between 3 and 120 and texto = lower(trim(texto))),
  categoria text not null check (length(trim(categoria)) between 1 and 60),
  primary key (controle_id, texto)
);

create table public.recorrentes_ocultos (
  controle_id uuid not null references public.controles on delete cascade,
  chave text not null check (length(chave) between 1 and 200),
  primary key (controle_id, chave)
);

do $$ declare t text; begin
  foreach t in array array['orcamentos', 'metas', 'bens', 'saldos', 'regras_categoria', 'recorrentes_ocultos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy ler on public.%I for select to authenticated using (private.papel_em(controle_id) is not null)', t);
    execute format('create policy inserir on public.%I for insert to authenticated with check (private.papel_em(controle_id) >= ''admin'')', t);
    execute format('create policy editar on public.%I for update to authenticated using (private.papel_em(controle_id) >= ''admin'') with check (private.papel_em(controle_id) >= ''admin'')', t);
    execute format('create policy apagar on public.%I for delete to authenticated using (private.papel_em(controle_id) >= ''admin'')', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, delete, update on public.%I to authenticated', t);
  end loop;
end $$;

-- Juros e parcela, para calcular quando a dívida acaba.
alter table public.dividas add column juros_mes numeric(6,3) check (juros_mes between 0 and 100);
alter table public.dividas add column parcela_mes numeric(14,2) check (parcela_mes > 0);
grant update (juros_mes, parcela_mes) on public.dividas to authenticated;
