-- Contas a pagar: ficam pendentes, mesmo depois do vencimento, até haver prova de pagamento.
-- Empresas: nome oficial de cada CNPJ e o nome que a pessoa escolheu usar.
alter table public.gastos add column a_pagar boolean not null default false, add column vencimento date, add column etiqueta text;
grant update (a_pagar, vencimento, etiqueta) on public.gastos to authenticated;

update public.gastos set a_pagar = true, vencimento = data
  where data > (now() at time zone 'America/Sao_Paulo')::date and transacao_id is null and parcelas = 1 and fonte <> 'dryver';

-- O pagamento apareceu no extrato ou na fatura: a conta deixa de estar pendente e passa para o dia em que foi paga.
create function private.quitar() returns trigger language plpgsql set search_path = '' as $$
declare dia date;
begin
  if new.a_pagar and new.transacao_id is not null then
    new.a_pagar := false; new.vencimento := coalesce(new.vencimento, new.data);
    select t.data into dia from public.transacoes t where t.id = new.transacao_id;
    new.data := coalesce(dia, new.data);
  end if;
  return new;
end $$;
create trigger quitar before update of transacao_id on public.gastos for each row execute function private.quitar();

create or replace view public.movimentos with (security_invoker = true) as
  select id, controle_id, 'gasto' as natureza, data, local, descricao, categoria, valor_total as valor, true as detalhado, false as conferir, a_pagar from public.gastos
  union all
  select id, controle_id, 'ganho', data, local, descricao, categoria, valor, true, false, false from public.ganhos
  union all
  select t.id, t.controle_id, t.tipo, t.data, t.descricao, t.descricao, coalesce(t.categoria, 'Sem detalhe'), t.valor, false, t.conferir, false
  from public.transacoes t
  where t.tipo <> 'ignorar'
    and not exists (select 1 from public.gastos g where g.transacao_id = t.id)
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id);

create table public.empresas (
  controle_id uuid not null references public.controles on delete cascade,
  cnpj text not null check (cnpj ~ '^\d{14}$'),
  razao_social text not null check (length(razao_social) between 1 and 200),
  nome_fantasia text check (length(nome_fantasia) <= 200),
  nome text not null check (length(trim(nome)) between 1 and 200),
  primary key (controle_id, cnpj)
);
alter table public.empresas enable row level security;
create policy ler on public.empresas for select to authenticated using (private.papel_em(controle_id) is not null);
create policy inserir on public.empresas for insert to authenticated with check (private.papel_em(controle_id) >= 'lancador');
create policy editar on public.empresas for update to authenticated using (private.papel_em(controle_id) >= 'lancador') with check (private.papel_em(controle_id) >= 'lancador');
revoke all on public.empresas from anon, authenticated;
grant select, insert, update on public.empresas to authenticated;
