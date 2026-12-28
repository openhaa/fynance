-- Cartões e faturas: por onde cada gasto saiu, dias de fechamento e vencimento, faturas informadas pelo banco e situação da conexão.
alter table public.contas add column fechamento smallint check (fechamento between 1 and 31), add column vencimento smallint check (vencimento between 1 and 31);
create policy editar on public.contas for update to authenticated using (private.papel_em(controle_id) >= 'admin') with check (private.papel_em(controle_id) >= 'admin');
grant update on public.contas to authenticated;

alter table public.ligacoes_banco
  add column situacao text check (length(situacao) <= 40), -- estado da conexão no Pluggy
  add column atualizado_em timestamptz, -- última vez que o banco mandou dados ao Pluggy
  add column consentimento_ate timestamptz,
  add column faturas jsonb not null default '[]' check (jsonb_typeof(faturas) = 'array'); -- [{"vence", "total"}], da mais nova para a mais antiga

-- "origem" diz se saiu do cartão (fatura) ou da conta (extrato).
create or replace view public.movimentos with (security_invoker = true) as
  select g.id, g.controle_id, 'gasto' as natureza, g.data, g.local, g.descricao, g.categoria, g.valor_total as valor, true as detalhado, false as conferir, g.a_pagar,
    coalesce(g.pagador, t.pagador) as pagador, coalesce(g.instituicao, t.instituicao) as instituicao, g.tags, t.origem
  from public.gastos g left join public.transacoes t on t.id = g.transacao_id
  union all
  select g.id, g.controle_id, 'ganho', data, local, descricao, categoria, valor, true, false, false, null, null, g.tags, null from public.ganhos g
    where not exists (select 1 from public.repasses r where r.aceito and r.transferencia_id = g.transacao_id)
  union all
  select t.id, t.controle_id, t.tipo, t.data, t.descricao, t.descricao, coalesce(t.categoria, 'Sem detalhe'), t.valor, false, t.conferir, false, t.pagador, t.instituicao,
    case when t.categoria is null then '{}' else array[t.categoria] end, t.origem
  from public.transacoes t
  where t.tipo <> 'ignorar'
    and not exists (select 1 from public.gastos g where g.transacao_id = t.id)
    and not exists (select 1 from public.pagamentos y where y.transacao_id = t.id)
    and not exists (select 1 from public.ganhos g where g.transacao_id = t.id);

-- dados ganha {"situacao": {"estado", "atualizado_em", "consentimento_ate"}, "faturas": [{"vence", "total"}]}
create or replace function public.gravar_coleta(ligacao uuid, dados jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare l public.ligacoes_banco; o jsonb; x record; velha uuid; novas integer := 0; inicio date; quantas integer;
begin
  select * into l from public.ligacoes_banco where id = ligacao;
  if l.id is null or private.papel_em(l.controle_id) is null or private.papel_em(l.controle_id) < 'admin' then raise exception 'permission denied'; end if;
  perform pg_advisory_xact_lock(hashtext(l.controle_id::text));
  if dados ->> 'erro' is not null then
    update public.ligacoes_banco set tentado_em = now(), erro = left(dados ->> 'erro', 300), situacao = coalesce(left(dados #>> '{situacao,estado}', 40), situacao) where id = l.id;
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
  update public.ligacoes_banco set tentado_em = now(), coletado_em = now(), erro = null, saldo = (dados ->> 'saldo')::numeric, limite_livre = (dados ->> 'limite_livre')::numeric,
    -- Coleta que não trouxe a situação ou as faturas mantém o que já se sabia.
    situacao = coalesce(left(dados #>> '{situacao,estado}', 40), situacao), atualizado_em = coalesce((dados #>> '{situacao,atualizado_em}')::timestamptz, atualizado_em),
    consentimento_ate = coalesce((dados #>> '{situacao,consentimento_ate}')::timestamptz, consentimento_ate),
    faturas = coalesce((select jsonb_agg(jsonb_build_object('vence', f.vence, 'total', f.total) order by f.vence desc) from
      (select q.vence, q.total from jsonb_to_recordset(case when jsonb_typeof(dados -> 'faturas') = 'array' then dados -> 'faturas' else '[]' end) as q(vence date, total numeric) where q.vence is not null order by q.vence desc limit 12) f), faturas)
    where id = l.id;
  return novas;
end $$;
