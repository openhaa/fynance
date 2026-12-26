-- Coleta dos bancos pelo Pluggy (Open Finance). As chaves ficam só nos segredos das Edge Functions.
-- A ligação com cada banco é criada por quem administra o banco de dados: ninguém liga uma conta pelo site.
create table public.ligacoes_banco (
  id uuid primary key default gen_random_uuid(),
  controle_id uuid not null references public.controles on delete cascade,
  item_id uuid not null,
  pagador text not null check (length(trim(pagador)) between 1 and 60),
  instituicao text not null check (length(trim(instituicao)) between 1 and 60),
  titular text not null default '' check (length(titular) <= 120), -- nome no banco, para achar transferências entre contas próprias
  desde_extrato date not null, -- antes destas datas valem os arquivos já importados
  desde_fatura date not null,
  ativa boolean not null default true,
  tentado_em timestamptz,
  coletado_em timestamptz,
  erro text check (length(erro) <= 300),
  saldo numeric(14,2),
  limite_livre numeric(14,2),
  unique (controle_id, item_id),
  unique (controle_id, pagador, instituicao)
);
alter table public.ligacoes_banco enable row level security;
create policy ler on public.ligacoes_banco for select to authenticated using (private.papel_em(controle_id) >= 'admin');
revoke all on public.ligacoes_banco from anon, authenticated;
grant select on public.ligacoes_banco to authenticated;

-- Grava o que veio do banco. Repetir não duplica. O banco pode trocar o identificador de um lançamento (por exemplo, no
-- fechamento da fatura): o registro antigo é reaproveitado, para não perder a ligação com a compra detalhada.
-- dados: {"erro": texto} ou {"saldo", "limite_livre", "origens": [{"origem", "de", "linhas": [...]}]}
create function public.gravar_coleta(ligacao uuid, dados jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare l public.ligacoes_banco; o jsonb; x record; velha uuid; novas integer := 0; inicio date; quantas integer;
begin
  select * into l from public.ligacoes_banco where id = ligacao;
  if l.id is null or private.papel_em(l.controle_id) is null or private.papel_em(l.controle_id) < 'admin' then raise exception 'permission denied'; end if;
  perform pg_advisory_xact_lock(hashtext(l.controle_id::text));
  if dados ->> 'erro' is not null then
    update public.ligacoes_banco set tentado_em = now(), erro = left(dados ->> 'erro', 300) where id = l.id;
    return 0;
  end if;

  for o in select * from jsonb_array_elements(coalesce(dados -> 'origens', '[]')) loop
    if o ->> 'origem' not in ('extrato', 'fatura') then raise exception 'origem inválida'; end if;
    inicio := greatest((o ->> 'de')::date, case o ->> 'origem' when 'extrato' then l.desde_extrato else l.desde_fatura end);
    drop table if exists pg_temp.vindas;
    create temp table vindas on commit drop as
      select distinct on (r.id_externo) r.* from jsonb_to_recordset(o -> 'linhas') as r(id_externo text, data date, descricao text, valor numeric, tipo text, motivo text)
        where r.data >= inicio and r.id_externo like 'pluggy|%';
    select count(*) into quantas from pg_temp.vindas;
    -- Resposta vazia não apaga nada: pode ser falha do banco.
    continue when quantas = 0;

    -- Lançamento que mudou de identificador: mesmo valor, até 3 dias de diferença.
    for x in select v.* from pg_temp.vindas v where not exists (select 1 from public.transacoes t where t.controle_id = l.controle_id and t.origem = o ->> 'origem' and t.id_externo = v.id_externo) order by v.data, v.id_externo loop
      select t.id into velha from public.transacoes t
        where t.controle_id = l.controle_id and t.origem = o ->> 'origem' and t.id_externo like 'pluggy|%' and t.instituicao = l.instituicao and t.pagador = l.pagador
          and t.valor = x.valor and abs(t.data - x.data) <= 3 and not exists (select 1 from pg_temp.vindas v where v.id_externo = t.id_externo)
        order by (t.descricao = x.descricao) desc, abs(t.data - x.data), t.id limit 1;
      if velha is not null then
        update public.transacoes set id_externo = x.id_externo, data = x.data, descricao = x.descricao where id = velha;
      else
        insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo, motivo, pagador, instituicao, criado_por)
          values (l.controle_id, o ->> 'origem', x.id_externo, x.data, x.descricao, x.valor, x.tipo, x.motivo, l.pagador, l.instituicao, auth.uid());
        novas := novas + 1;
      end if;
    end loop;

    -- Valor ou data corrigidos pelo banco.
    update public.transacoes t set data = v.data, valor = v.valor, descricao = v.descricao from pg_temp.vindas v
      where t.controle_id = l.controle_id and t.origem = o ->> 'origem' and t.id_externo = v.id_externo and not t.revisado
        and (t.data, t.valor, t.descricao) is distinct from (v.data, v.valor, v.descricao);
    -- Autorização cancelada some do banco. Só sai daqui se ninguém revisou nem ligou a uma compra.
    delete from public.transacoes t
      where t.controle_id = l.controle_id and t.origem = o ->> 'origem' and t.id_externo like 'pluggy|%' and t.instituicao = l.instituicao and t.pagador = l.pagador
        and t.data >= inicio + 3 and not t.revisado and not exists (select 1 from pg_temp.vindas v where v.id_externo = t.id_externo)
        and not exists (select 1 from public.gastos g where g.transacao_id = t.id) and not exists (select 1 from public.ganhos g where g.transacao_id = t.id)
        and not exists (select 1 from public.pagamentos p where p.transacao_id = t.id) and not exists (select 1 from public.repasses r where t.id in (r.transferencia_id, r.compra_id));
  end loop;
  update public.ligacoes_banco set tentado_em = now(), coletado_em = now(), erro = null, saldo = (dados ->> 'saldo')::numeric, limite_livre = (dados ->> 'limite_livre')::numeric where id = l.id;
  return novas;
end $$;
revoke all on function public.gravar_coleta(uuid, jsonb) from public, anon;
grant execute on function public.gravar_coleta(uuid, jsonb) to authenticated;
