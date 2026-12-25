-- Alguém transfere o dinheiro e a compra sai no cartão ou na conta de quem recebeu. O site sugere os pares e a pessoa confirma cada um.
-- Confirmado: a transferência deixa de contar como ganho, e a compra continua contando uma vez, em nome de quem mandou o dinheiro.
create table public.repasses (
  controle_id uuid not null references public.controles on delete cascade,
  transferencia_id uuid not null,
  compra_id uuid not null,
  pessoa text not null check (length(trim(pessoa)) between 1 and 60),
  aceito boolean not null,
  criado_em timestamptz not null default now(),
  primary key (transferencia_id, compra_id),
  foreign key (transferencia_id, controle_id) references public.transacoes (id, controle_id) on delete cascade,
  foreign key (compra_id, controle_id) references public.transacoes (id, controle_id) on delete cascade
);
create unique index on public.repasses (transferencia_id) where aceito;
create unique index on public.repasses (compra_id) where aceito;
create index on public.repasses (controle_id);
alter table public.repasses enable row level security;
create policy ler on public.repasses for select to authenticated using (private.papel_em(controle_id) is not null);
revoke all on public.repasses from anon, authenticated;
-- Só muda por public.decidir_repasse.
grant select on public.repasses to authenticated;

-- O ganho que a pessoa já tinha lançado para a mesma transferência também sai da soma.
create or replace view public.movimentos with (security_invoker = true) as
  select g.id, g.controle_id, 'gasto' as natureza, g.data, g.local, g.descricao, g.categoria, g.valor_total as valor, true as detalhado, false as conferir, g.a_pagar,
    coalesce(g.pagador, t.pagador) as pagador, coalesce(g.instituicao, t.instituicao) as instituicao
  from public.gastos g left join public.transacoes t on t.id = g.transacao_id
  union all
  select g.id, g.controle_id, 'ganho', data, local, descricao, categoria, valor, true, false, false, null, null from public.ganhos g
    where not exists (select 1 from public.repasses r where r.aceito and r.transferencia_id = g.transacao_id)
  union all
  select t.id, t.controle_id, t.tipo, t.data, t.descricao, t.descricao, coalesce(t.categoria, 'Sem detalhe'), t.valor, false, t.conferir, false, t.pagador, t.instituicao
  from public.transacoes t
  where t.tipo <> 'ignorar'
    and not exists (select 1 from public.gastos g where g.transacao_id = t.id)
    and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id);

-- Pares possíveis: Pix recebido de alguém cadastrado em Contas e cartões e uma saída do mesmo dia ou até 2 dias depois,
-- igual ou até R$ 1 menor, porque quem manda costuma arredondar. Abaixo de R$ 20 e em parcelas, coincide por acaso.
create function private.repasses_possiveis(c uuid) returns table (transferencia_id uuid, data date, valor numeric, pessoa text, compra_id uuid, compra_data date, compra_local text, compra_valor numeric, compra_origem text)
language sql stable set search_path = '' as $$
  select distinct on (t.data, t.id, f.data, f.id) t.id, t.data, t.valor, k.pessoa, f.id, f.data, coalesce((select min(g.local) from public.gastos g where g.transacao_id = f.id), f.descricao), f.valor, f.origem
  from public.transacoes t
    join public.contas k on k.controle_id = c and lower(k.pessoa) is distinct from lower(t.pagador)
      and length(private.norm(k.pessoa)) >= 3 and strpos(private.norm(t.descricao), private.norm(k.pessoa)) > 0
    join public.transacoes f on f.controle_id = c and f.tipo = 'gasto' and f.data between t.data and t.data + 2 and f.valor between t.valor - 1 and t.valor and f.valor >= 20
      and f.descricao !~ '\d{1,3}/\d{1,3}\s*$' and strpos(private.norm(f.descricao), private.norm(k.pessoa)) = 0
  where t.controle_id = c and t.tipo = 'ganho' and private.norm(t.descricao) like '%recebid%'
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id and g.fonte = 'dryver')
    and not exists (select 1 from public.pagamentos p where p.transacao_id = f.id)
    and not exists (select 1 from public.repasses r where r.aceito and (r.transferencia_id = t.id or r.compra_id = f.id))
    and not exists (select 1 from public.repasses r where r.transferencia_id = t.id and r.compra_id = f.id)
  order by t.data desc, t.id, f.data, f.id, length(k.pessoa) desc
$$;

create function public.sugerir_repasses(controle uuid) returns table (transferencia_id uuid, data date, valor numeric, pessoa text, compra_id uuid, compra_data date, compra_local text, compra_valor numeric, compra_origem text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exige(controle, 'admin');
  return query select * from private.repasses_possiveis(controle);
end $$;

-- aceita: true confirma, false recusa o par, null desfaz o que foi confirmado.
create function public.decidir_repasse(controle uuid, transferencia uuid, compra uuid, aceita boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare quem text;
begin
  perform private.exige(controle, 'admin');
  perform pg_advisory_xact_lock(hashtext(controle::text));
  if aceita is null then
    delete from public.repasses r where r.controle_id = controle and r.transferencia_id = transferencia and r.compra_id = compra and r.aceito;
    if not found then raise exception 'Este par não está confirmado.'; end if;
    update public.transacoes t set tipo = 'ganho', motivo = null, revisado = false where t.id = transferencia and t.controle_id = controle;
    return;
  end if;
  select p.pessoa into quem from private.repasses_possiveis(controle) p where p.transferencia_id = transferencia and p.compra_id = compra;
  if quem is null then raise exception 'Este par mudou. Atualize a página.'; end if;
  insert into public.repasses (controle_id, transferencia_id, compra_id, pessoa, aceito) values (controle, transferencia, compra, quem, aceita);
  if aceita then
    update public.transacoes t set tipo = 'ignorar', motivo = 'Dinheiro de outra pessoa para uma compra', revisado = true, conferir = false where t.id = transferencia and t.controle_id = controle;
  end if;
end $$;
revoke all on function private.repasses_possiveis(uuid), public.sugerir_repasses(uuid), public.decidir_repasse(uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.sugerir_repasses(uuid), public.decidir_repasse(uuid, uuid, uuid, boolean) to authenticated;
