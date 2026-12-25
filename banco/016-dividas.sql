-- Dívidas registradas em cartório, em cadastro de inadimplentes ou combinadas com alguém.
-- Ficam separadas dos gastos: não entram em public.movimentos, porque a compra que virou dívida pode já estar lançada.
alter table public.gastos add constraint gastos_id_controle unique (id, controle_id);

create table public.dividas (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  pessoa text not null check (length(trim(pessoa)) between 1 and 60),
  em_nome_de text check (length(trim(em_nome_de)) between 1 and 120), -- quando está no nome de outra pessoa ou empresa
  tipo text not null check (tipo in ('protesto', 'negativacao', 'outra')),
  credor text check (length(trim(credor)) between 1 and 120), -- nulo: o registro não informa
  cartorio text check (length(trim(cartorio)) between 1 and 120),
  contrato text check (length(trim(contrato)) between 1 and 60),
  vencimento date,
  registrado_em date,
  valor numeric(14,2) not null check (valor >= 0),
  situacao text not null default 'aberta' check (situacao in ('aberta', 'acordo', 'contestada', 'paga')),
  paga_em date,
  somar boolean not null default true, -- falso: pode ser a mesma dívida de outro registro
  gasto_id uuid, -- a conta que já está em gastos; quando ela é paga, a dívida também é
  observacao text check (length(observacao) <= 500),
  id_externo text,
  criado_por uuid default auth.uid() references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  check (paga_em is null or situacao = 'paga'),
  unique (controle_id, id_externo),
  foreign key (gasto_id, controle_id) references public.gastos (id, controle_id) on delete set null (gasto_id)
);
create unique index on public.dividas (gasto_id);
create index on public.dividas (criado_por);
alter table public.dividas enable row level security;
create policy ler on public.dividas for select to authenticated using (private.papel_em(controle_id) is not null);
create policy inserir on public.dividas for insert to authenticated with check (private.papel_em(controle_id) >= 'lancador' and criado_por = (select auth.uid()));
create policy editar on public.dividas for update to authenticated using (private.papel_em(controle_id) >= 'admin') with check (private.papel_em(controle_id) >= 'admin');
create policy apagar on public.dividas for delete to authenticated using (private.papel_em(controle_id) >= 'admin');
revoke all on public.dividas from anon, authenticated;
grant select, insert, delete on public.dividas to authenticated;
grant update (pessoa, em_nome_de, tipo, credor, cartorio, contrato, vencimento, registrado_em, valor, situacao, paga_em, somar, gasto_id, observacao) on public.dividas to authenticated;
