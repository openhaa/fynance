\set ON_ERROR_STOP on
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, confirmation_sent_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('sub', auth.uid(), 'aal', coalesce(nullif(current_setting('t.aal', true), ''), 'aal1')) $$;
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, status text not null);
create index on auth.mfa_factors (user_id);
grant usage on schema auth, public to authenticated, anon;
\i banco/001-base.sql
\i banco/002-funcoes.sql
\i banco/003-ajustes.sql
\i banco/004-valor-minimo.sql
\i banco/005-dryver.sql
\i banco/006-pix-de-passageiros.sql
\i banco/007-pagamento-misto.sql
\i banco/008-parcelas.sql
\i banco/009-contas-e-empresas.sql
\i banco/010-descontos-do-holerite.sql
\i banco/011-codigos-de-pagamento.sql
\i banco/012-notas-do-mesmo-dia.sql
\i banco/013-quem-pagou.sql
\i banco/014-dividir-pagamento.sql
\i banco/015-dinheiro-de-outra-pessoa.sql
\i banco/016-dividas.sql
\i banco/017-negociar-dividas.sql
\i banco/018-planejar.sql
\i banco/019-acordo-varias-dividas.sql
\i banco/020-coletar-bancos.sql
\i banco/021-convidados.sql
-- Dados de antes das tags, para testar a conversão.
insert into auth.users (id, email) values ('99000000-0000-0000-0000-000000000009', 'antes@x.com');
insert into public.controles (id, nome) values ('99000000-0000-0000-0000-000000000001', 'Antes');
insert into public.gastos (controle_id, id_externo, data, local, descricao, valor_unitario, categoria, subcategoria, etiqueta) select '99000000-0000-0000-0000-000000000001', v.i, '2020-01-01', 'X', v.d, 10, v.c, v.s, v.e from (values
  ('t1', 'IPTU', 'Moradia', 'IPTU', null), ('t2', 'Multa por atraso', 'Juros e tarifas', 'Juros e multas', null), ('t3', 'Juros', 'Juros e tarifas', 'Juros e multas', null),
  ('t4', 'Sabão', 'Limpeza', 'Roupas', 'Ano Novo'), ('t5', 'INSS', 'Imposto', 'INSS', 'Holerite'), ('t6', 'Pão', 'Alimentação', null, 'alimentacao')) v(i, d, c, s, e);
insert into public.ganhos (controle_id, id_externo, data, local, descricao, valor, categoria) select '99000000-0000-0000-0000-000000000001', v.i, '2020-01-01', 'X', v.d, 10, v.c from (values
  ('t1', '13º salário', 'Salário'), ('t2', 'Volta', 'CashBack'), ('t3', 'FGTS depositado', 'Descontos do holerite'), ('t4', 'Ajuda', 'Família')) v(i, d, c);
\i banco/022-tags.sql
\i banco/023-tags-do-dryver.sql
\i banco/024-cartoes-e-faturas.sql
\i banco/025-acessos.sql
\i banco/026-contagem-antiga.sql
\i banco/027-duas-etapas.sql
create function pg_temp.igual(o text, a anyelement, b anyelement) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FALHOU %: % <> %', o, a, b; end if; raise notice 'ok %', o; end $$;
create function pg_temp.falha(o text, q text) returns void language plpgsql as $$
begin begin execute q; exception when others then raise notice 'ok % (%)', o, sqlerrm; return; end; raise exception 'FALHOU: % foi permitido', o; end $$;
create function pg_temp.sou(n int) returns void language sql as $$ select set_config('t.uid', '00000000-0000-0000-0000-00000000000' || n, false) $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'u' || n || '@x', now(), now() - interval '1 min' from generate_series(1, 6) n;
update auth.users set confirmation_sent_at = null where email = 'u6@x';
insert into public.controles (id, nome) values ('10000000-0000-0000-0000-000000000001', 'Casa'), ('10000000-0000-0000-0000-000000000006', 'Seis');
insert into private.reservas values ('10000000-0000-0000-0000-000000000001', 'U1@x', true), ('10000000-0000-0000-0000-000000000006', 'u6@x', true);
create temp table k (n text, v text); grant all on k to authenticated;
set role authenticated;
select pg_temp.sou(6); select public.iniciar();
select pg_temp.igual('sem prova de e-mail não recebe reserva', (select count(*) from public.controles), 0::bigint);
select pg_temp.sou(1); select public.iniciar();
select pg_temp.igual('dono recebe reserva', (select papel::text from public.membros), 'dono');
insert into k select 'adm', public.criar_convite('10000000-0000-0000-0000-000000000001', 'admin');
insert into k select 'lan', public.criar_convite('10000000-0000-0000-0000-000000000001', 'lancador');
insert into k select 'lei', public.criar_convite('10000000-0000-0000-0000-000000000001', 'leitor');
insert into k select 'conta', public.criar_convite();
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, quantidade, categoria) values
 ('10000000-0000-0000-0000-000000000001', '2026-01-10', 'Mercado Bom', 'Arroz', 10, 2, 'Alimentação'),
 ('10000000-0000-0000-0000-000000000001', '2026-01-10', 'Mercado Bom', 'Feijão', 5.5, 1, 'Alimentação');
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo) values
 ('10000000-0000-0000-0000-000000000001', 'fatura', 'a', '2026-01-11', 'MERCADO BOM LTDA', 25.50, 'gasto'),
 ('10000000-0000-0000-0000-000000000001', 'fatura', 'b', '2026-01-20', 'PADARIA', 8, 'gasto'),
 ('10000000-0000-0000-0000-000000000001', 'fatura', 'c', '2026-01-21', 'PADARIA', 8, 'gasto'),
 ('10000000-0000-0000-0000-000000000001', 'extrato', 'd', '2026-01-21', 'Pagamento da fatura', 900, 'ignorar');
select pg_temp.igual('total antes do cruzamento conta em dobro', (select sum(valor) from public.movimentos), 67.00);
select pg_temp.igual('cruza a compra', public.cruzar('10000000-0000-0000-0000-000000000001'), 1);
select pg_temp.igual('detalhe substitui o genérico', (select sum(valor) from public.movimentos), 41.50);
select pg_temp.igual('cruzar de novo não muda', public.cruzar('10000000-0000-0000-0000-000000000001'), 0);
select pg_temp.sou(2); select pg_temp.igual('estranho não vê nada', (select count(*) from public.movimentos), 0::bigint);
select pg_temp.falha('estranho criar controle', $$select public.criar_controle('x')$$);
select pg_temp.falha('estranho convidar', $$select public.criar_convite('10000000-0000-0000-0000-000000000001','admin')$$);
select pg_temp.falha('estranho lançar', $$insert into public.gastos (controle_id,data,local,descricao,valor_unitario,categoria) values ('10000000-0000-0000-0000-000000000001','2026-01-01','a','b',1,'c')$$);
select public.aceitar_convite((select v from k where n = 'lan'));
select pg_temp.igual('lançador vê', (select count(*) from public.gastos), 2::bigint);
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria) values ('10000000-0000-0000-0000-000000000001', '2026-01-20', 'Padaria', 'Pão', 8, 'Alimentação');
select public.cruzar('10000000-0000-0000-0000-000000000001');
select pg_temp.igual('ambíguo fica para conferir', (select count(*) from public.transacoes where conferir), 2::bigint);
with u as (update public.gastos set valor_unitario = 1 returning 1) select pg_temp.igual('lançador não edita', count(*), 0::bigint) from u;
with u as (delete from public.gastos returning 1) select pg_temp.igual('lançador não apaga', count(*), 0::bigint) from u;
select pg_temp.falha('lançador convidar', $$select public.criar_convite('10000000-0000-0000-0000-000000000001','leitor')$$);
select pg_temp.falha('lançador se promover', $$select public.mudar_papel('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','admin')$$);
select pg_temp.falha('lançador gravar membro direto', $$update public.membros set papel='admin'$$);
select pg_temp.falha('lançar em nome de outro', $$insert into public.gastos (controle_id,data,local,descricao,valor_unitario,categoria,criado_por) values ('10000000-0000-0000-0000-000000000001','2026-01-01','a','b',1,'c','00000000-0000-0000-0000-000000000001')$$);
select pg_temp.sou(3); select pg_temp.falha('convite usado duas vezes', $$select public.aceitar_convite((select v from k where n='lan'))$$);
select public.aceitar_convite((select v from k where n = 'lei'));
select pg_temp.igual('leitor vê', (select count(*) from public.gastos), 3::bigint);
select pg_temp.falha('leitor lançar', $$insert into public.gastos (controle_id,data,local,descricao,valor_unitario,categoria) values ('10000000-0000-0000-0000-000000000001','2026-01-01','a','b',1,'c')$$);
select pg_temp.falha('leitor cruzar', $$select public.cruzar('10000000-0000-0000-0000-000000000001')$$);
select pg_temp.sou(4); select public.aceitar_convite((select v from k where n = 'adm'));
with u as (update public.gastos set valor_unitario = 6 where descricao = 'Feijão' returning 1) select pg_temp.igual('admin edita', count(*), 1::bigint) from u;
select public.mudar_papel('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'lancador');
select pg_temp.falha('admin rebaixar o dono', $$select public.mudar_papel('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','leitor')$$);
select pg_temp.falha('admin remover o dono', $$select public.remover_membro('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001')$$);
with u as (delete from public.controles returning 1) select pg_temp.igual('admin não apaga o controle', count(*), 0::bigint) from u;
select pg_temp.falha('admin de controle convidar para o site', $$select public.criar_convite()$$);
select pg_temp.sou(5); select public.aceitar_convite((select v from k where n = 'conta')); select public.criar_controle('Da prima');
select pg_temp.igual('convidada vê só o dela', (select string_agg(nome, ',') from public.controles), 'Da prima');
select pg_temp.falha('mover lançamento para controle alheio', $$update public.gastos set controle_id='10000000-0000-0000-0000-000000000001'$$);
select pg_temp.sou(1); select pg_temp.igual('gestor não vê o controle da prima', (select string_agg(nome, ',') from public.controles), 'Casa');
select pg_temp.falha('ler convites', $$select * from private.convites$$);
-- Diferença de centavos com nome parecido liga; juros ou taxa pedem conferência.
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria) values
  ('10000000-0000-0000-0000-000000000001', '2025-03-01', 'Zema Crédito', 'Parcela', 944.87, 'Dívidas'),
  ('10000000-0000-0000-0000-000000000001', '2025-05-01', 'Consórcio Azul', 'Parcela', 455.35, 'Dívidas'),
  ('10000000-0000-0000-0000-000000000001', '2025-07-01', 'Amazon', 'Assinatura', 9.90, 'Serviços');
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo) values
  ('10000000-0000-0000-0000-000000000001', 'extrato', 'perto1', '2025-03-06', 'Pix - ZEMA CREDITO SA', 944.86, 'gasto'),
  ('10000000-0000-0000-0000-000000000001', 'extrato', 'perto2', '2025-05-02', 'Picpay*Naoinformado', 468.92, 'gasto'),
  ('10000000-0000-0000-0000-000000000001', 'fatura', 'perto3', '2025-07-02', 'Pedágio', 9.90, 'gasto');
select public.cruzar('10000000-0000-0000-0000-000000000001');
select pg_temp.igual('centavos com nome parecido liga', (select count(*) from public.gastos g join public.transacoes t on t.id = g.transacao_id where t.id_externo = 'perto1'), 1::bigint);
select pg_temp.igual('valor pequeno com outro nome pede conferência', (select conferir from public.transacoes where id_externo = 'perto3'), true);
select pg_temp.igual('taxa pede conferência', (select conferir from public.transacoes where id_externo = 'perto2'), true);
-- Coleta do Dryver.
create function pg_temp.dry(ganhos jsonb, gastos jsonb) returns jsonb language sql as $$ select jsonb_build_object('ganhos', ganhos, 'gastos', gastos) $$;
create function pg_temp.corrida(id text, dia text, valor numeric, pago numeric default null) returns jsonb language sql as $$ select jsonb_build_object('id_externo', id, 'data', dia, 'local', 'Uber', 'descricao', 'UberX', 'categoria', 'Corridas', 'tipo_ganho', 'Variável', 'valor', valor, 'valor_pago', pago) $$;
create function pg_temp.carro(id text, dia text, valor numeric, sub text) returns jsonb language sql as $$ select jsonb_build_object('id_externo', id, 'data', dia, 'local', sub, 'descricao', sub, 'quantidade', 1, 'medida', 'UN', 'valor_unitario', valor, 'desconto_total', 0, 'tipo_custo', 'Variável', 'categoria', 'Transporte', 'subcategoria', sub) $$;
create temp view d as select '10000000-0000-0000-0000-000000000001'::uuid as c,
  pg_temp.dry(jsonb_build_array(pg_temp.corrida('r1', '2024-02-01', 7.16, 10), pg_temp.corrida('r2', '2024-02-01', 30)),
    jsonb_build_array(pg_temp.carro('p1', '2024-02-02', 8.60, 'Pedágio'), pg_temp.carro('p2', '2024-02-02', 8.60, 'Pedágio'), pg_temp.carro('p3', '2024-02-03', 34.40, 'Pedágio'), pg_temp.carro('f1', '2024-02-05', 117.28, 'Combustível'))) as j;
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria) select c, '2024-02-05', 'Posto', 'Etanol', 117.28, 'Transporte' from d;
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo, motivo) select c, v.* from d, (values
  ('extrato', 'dx1', '2024-02-01'::date, 'Transferência recebida pelo Pix - Fulana', 10, 'ganho', null), ('extrato', 'dx2', '2024-02-02', 'Transferência recebida pelo Pix - Fulano', 30, 'ganho', null),
  ('extrato', 'dx3', '2024-02-04', 'Transferência recebida pelo Pix - UBER DO BRASIL TECNOLOGIA', 37.16, 'ganho', null), ('extrato', 'dx4', '2025-02-04', 'Transferência recebida pelo Pix - UBER DO BRASIL TECNOLOGIA', 50, 'ganho', null),
  ('fatura', 'dn1', '2024-02-02', 'Transação de NuTag', 8.60, 'gasto', null), ('fatura', 'dn2', '2024-02-02', 'Transação de NuTag', 8.60, 'gasto', null), ('fatura', 'dn3', '2024-02-03', 'Transação de NuTag', 34.40, 'ignorar', 'Compra estornada')) v;
select pg_temp.igual('coleta entra', (select public.coletar_dryver(c, j) from d), '{"gastos": 2, "ganhos": 2, "removidos": 0, "atualizados": 0}'::jsonb);
select public.cruzar(c) from d;
select pg_temp.igual('fevereiro conta uma vez só', (select sum(valor) from public.movimentos where data between '2024-02-01' and '2024-02-28'), 7.16 + 30 + 30 + 8.60 * 2 + 117.28);
select pg_temp.igual('Pix do passageiro liga à corrida', (select t.id_externo from public.ganhos g join public.transacoes t on t.id = g.transacao_id where g.id_externo = 'r1'), 'dx1');
select pg_temp.igual('corrida paga pela Uber não pega Pix de outra pessoa', (select transacao_id from public.ganhos where id_externo = 'r2'), null::uuid);
select pg_temp.igual('repasse fora do período coletado continua contando', (select tipo from public.transacoes where id_externo = 'dx4'), 'ganho');
select pg_temp.igual('coletar de novo não muda nada', (select public.coletar_dryver(c, j) from d), '{"gastos": 0, "ganhos": 0, "removidos": 0, "atualizados": 0}'::jsonb);
select pg_temp.igual('correção e exclusão no Dryver chegam', (select public.coletar_dryver(c, pg_temp.dry(jsonb_build_array(pg_temp.corrida('r1', '2024-02-01', 8, 10), pg_temp.corrida('r2', '2024-02-01', 30)), j -> 'gastos' #- '{1}')) from d), '{"gastos": 0, "ganhos": 0, "removidos": 1, "atualizados": 1}'::jsonb);
select pg_temp.falha('coleta vazia', $$select public.coletar_dryver(c, pg_temp.dry('[]', '[]')) from d$$);
select pg_temp.falha('coleta pela metade', $$select public.coletar_dryver(c, pg_temp.dry(jsonb_build_array(pg_temp.corrida('r1', '2024-02-01', 8)), '[]')) from d$$);
select pg_temp.igual('nada foi apagado', (select count(*) from public.ganhos where fonte = 'dryver'), 2::bigint);

-- Pix de passageiro com outro valor e combustível pago em partes. Em 10/03 há duas corridas pagas na mão; em 11/03, nenhuma.
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo, revisado) select c, v.* from d, (values
  ('extrato', 'pp1', '2024-03-10'::date, 'Transferência recebida pelo Pix - Ana - 1', 13.56, 'ganho', false), ('extrato', 'pp2', '2024-03-10', 'Transferência Recebida - Bia - 2', 60.01, 'ganho', false),
  ('extrato', 'pp3', '2024-03-11', 'Transferência Recebida - Caio - 3', 12, 'ganho', false), ('extrato', 'pp4', '2024-03-10', 'Transferência Recebida - Davi - 4', 14, 'ganho', true),
  ('extrato', 'pp5', '2024-03-10', 'Transferência Recebida - Eva - 5', 11, 'ganho', false), ('extrato', 'pp6', '2024-03-11', 'Transferência Recebida - Eva - 5', 11, 'ganho', false), ('extrato', 'pp7', '2024-03-12', 'Transferência Recebida - Eva - 5', 11, 'ganho', false),
  ('fatura', 'pc1', '2024-03-13', 'Auto Posto Tigre', 60.90, 'gasto', false), ('fatura', 'pc2', '2024-03-16', 'Auto Posto Tigre', 50, 'gasto', false), ('fatura', 'pc3', '2024-03-20', 'Auto Posto Tigre', 18.70, 'gasto', false)) v;
select public.coletar_dryver(c, pg_temp.dry(j -> 'ganhos' || jsonb_build_array(pg_temp.corrida('r3', '2024-03-10', 9, 15), pg_temp.corrida('r4', '2024-03-10', 12, 20)), j -> 'gastos' || jsonb_build_array(
  pg_temp.carro('c1', '2024-03-12', 75.90, 'Combustível') || '{"local":"Auto Posto Tigre De Itu"}', pg_temp.carro('c2', '2024-03-15', 110, 'Combustível') || '{"local":"Auto Posto Tigre De Itu"}', pg_temp.carro('c3', '2024-03-19', 40, 'Combustível') || '{"local":"Auto Posto Tigre De Itu"}'))) from d;
select public.cruzar(c) from d;
select pg_temp.igual('só o Pix de passageiro sai da soma', (select string_agg(id_externo, ',' order by id_externo) from public.transacoes where motivo = 'Pix de passageiro, corrida já contada'), 'pp1');
select public.cruzar(c) from d;
select pg_temp.igual('cruzar de novo dá o mesmo', (select string_agg(id_externo, ',' order by id_externo) from public.transacoes where motivo = 'Pix de passageiro, corrida já contada'), 'pp1');
select pg_temp.igual('combustível pago em partes liga pelos centavos', (select string_agg(g.id_externo || '=' || t.id_externo, ',') from public.gastos g join public.transacoes t on t.id = g.transacao_id where t.id_externo like 'pc%'), 'c1=pc1');
-- Pagamento misto escolhido no Dryver: c3 (40,00) liga à fatura de 18,70; só dinheiro não liga.
create function pg_temp.pagou(p text) returns bigint language sql as $$
  select public.coletar_dryver(c, pg_temp.dry(j -> 'ganhos', j -> 'gastos' || jsonb_build_array(pg_temp.carro('c3', '2024-03-19', 40, 'Combustível') || jsonb_build_object('local', 'Auto Posto Tigre De Itu', 'pagamento', p)))) from d;
  select public.cruzar(c) from d;
  select count(*) from public.gastos g join public.transacoes t on t.id = g.transacao_id where g.id_externo = 'c3' and t.id_externo = 'pc3' $$;
select pg_temp.igual('só dinheiro não liga à fatura', pg_temp.pagou('Dinheiro'), 0::bigint);
select pg_temp.igual('crédito + dinheiro liga ao mesmo posto', pg_temp.pagou('Crédito + Dinheiro'), 1::bigint);
-- Compra em 2 parcelas: cada parcela da fatura deixa de somar, mesmo com outro nome. As de outra compra continuam.
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria, parcelas) select c, '2024-05-10', 'Atacado Sol', x.i, x.v, 'Alimentação', 2 from d, (values ('Café', 60.01), ('Leite', 40)) x(i, v);
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo, revisado) select c, 'fatura', v.* from d, (values
  ('pa1', '2024-05-10'::date, 'WMS SUPERMERCADOS - Parcela 1/2', 50.01, 'gasto', false), ('pa2', '2024-06-06', 'WMS SUPERMERCADOS - Parcela 2/2', 50.00, 'gasto', false),
  ('pa3', '2024-05-10', 'Loja Azul - Parcela 1/3', 50.00, 'gasto', false), ('pa4', '2024-08-20', 'Outra - Parcela 2/2', 50.00, 'gasto', false), ('pa5', '2024-05-11', 'Outra a vista', 50.00, 'gasto', false)) v;
create function pg_temp.parcelas() returns text language sql as $$ select string_agg(id_externo, ',' order by id_externo) from public.transacoes where motivo = 'Parcela de compra já lançada' $$;
select public.cruzar(c) from d; select pg_temp.igual('parcelas da compra não somam de novo', pg_temp.parcelas(), 'pa1,pa2');
select public.cruzar(c) from d; select pg_temp.igual('cruzar de novo mantém as parcelas', pg_temp.parcelas(), 'pa1,pa2');
update public.gastos set parcelas = 1 where local = 'Atacado Sol'; select public.cruzar(c) from d;
select pg_temp.igual('compra à vista devolve as parcelas à soma', pg_temp.parcelas(), null::text);
select pg_temp.igual('parcela devolvida volta a ser gasto', (select tipo from public.transacoes where id_externo = 'pa1'), 'gasto');
select pg_temp.falha('zero parcelas', $$update public.gastos set parcelas = 0 where local = 'Atacado Sol'$$);
-- Conta pendente não some no vencimento; o extrato quita e leva a data do pagamento.
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria, a_pagar, vencimento) select c, '2024-09-10', 'Detran', 'Multa', 130.16, 'Transporte', true, '2024-09-10' from d;
select public.cruzar(c) from d;
select pg_temp.igual('conta vencida continua pendente', (select a_pagar from public.movimentos where local = 'Detran'), true);
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo) select c, 'extrato', 'mu1', '2024-09-09', 'Pagamento de boleto - DETRAN', 130.16, 'gasto' from d;
select public.cruzar(c) from d;
select pg_temp.igual('extrato quita a conta', (select row(a_pagar, data, vencimento)::text from public.gastos where local = 'Detran'), '(f,2024-09-09,2024-09-10)');
-- Duas contas da mesma empresa no mesmo dia, pagas 40 dias antes: cada pagamento quita a sua. O pagamento antigo, de mesmo valor, não conta.
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria, a_pagar, vencimento, fonte, id_externo) select c, current_date + 40, 'Telefonia Lua', 'Fatura', v, 'Comunicação', true, current_date + 40, 'nota', 'lua_' || v || '|1|F' from d, unnest(array[334.97, 117.62]) v;
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo) select c, 'extrato', 'lua0', current_date - 5, 'Pix - TELEFONIA LUA', 117.62, 'gasto' from d;
select public.cruzar(c) from d;
select pg_temp.igual('pagamento anterior à conta não quita', (select count(*) from public.gastos where local = 'Telefonia Lua' and a_pagar), 2::bigint);
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo) select c, 'extrato', 'lua1', current_date + 1, 'Pix - TELEFONIA LUA', 334.97, 'gasto' from d;
select public.cruzar(c) from d;
select pg_temp.igual('conta quitada bem antes do vencimento', (select string_agg(valor_total::text, ',') from public.gastos where local = 'Telefonia Lua' and a_pagar), '117.62');
select pg_temp.falha('código de barras incompleto', $$update public.gastos set codigo_barras = '123' where local = 'Telefonia Lua'$$);
select pg_temp.falha('pix que não é pix', $$update public.gastos set pix = 'https://exemplo.com' where local = 'Telefonia Lua'$$);
-- Duas notas da mesma loja no mesmo dia: cada cobrança liga à sua nota. Uma cobrança só, com a soma, liga às duas.
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria, fonte, id_externo) select c, x.d::date, x.l, 'Item', x.v, 'Pets', 'nota', x.k || '|' || x.n || '|ITEM' from d,
  (values ('2024-11-12', 'Pet Lua', 30.28, 'pa', 1), ('2024-11-12', 'Pet Lua', 12, 'pa', 2), ('2024-11-12', 'Pet Lua', 27.96, 'pb', 1), ('2024-11-12', 'Pet Lua', 20, 'pb', 2),
    ('2024-11-20', 'Mercado Rio', 31, 'ra', 1), ('2024-11-20', 'Mercado Rio', 44, 'rb', 1),
    ('2024-11-25', 'Padaria Sul', 61, 'sa', 1), ('2024-11-25', 'Padaria Sul', 52, 'sb', 1)) x(d, l, v, k, n);
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo) select c, 'fatura', x.id, x.d::date, x.t, x.v, 'gasto' from d,
  (values ('nd1', '2024-11-12', 'PET LUA', 42.28), ('nd2', '2024-11-12', 'PET LUA', 47.96), ('nd3', '2024-11-20', 'MERCADO RIO', 75), ('nd4', '2024-11-27', 'PADARIA SUL', 61.03), ('nd5', '2024-11-26', 'PADARIA SUL', 54)) x(id, d, t, v);
select public.cruzar(c) from d;
select pg_temp.igual('cada nota do dia liga à sua cobrança', (select string_agg(x, ' ' order by x) from (select t.id_externo || '=' || string_agg(split_part(g.id_externo, '|', 1) || split_part(g.id_externo, '|', 2), ',' order by g.id_externo) as x from public.gastos g join public.transacoes t on t.id = g.transacao_id where t.id_externo like 'nd%' group by t.id_externo) y), 'nd1=pa1,pa2 nd2=pb1,pb2 nd3=ra1,rb1 nd4=sa1');
select pg_temp.igual('valor quase igual ao de uma das notas pede conferência', (select conferir from public.transacoes where id_externo = 'nd5'), true);
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria, fonte, id_externo) select c, '2024-10-05', 'INSS', 'INSS', 700, 'Imposto', 'desconto', 'desc|1' from d;
insert into public.ganhos (controle_id, data, local, descricao, valor, categoria, fonte, id_externo) select c, '2024-10-05', 'Empresa', 'Descontos', 700, 'Salário', 'desconto', 'desc|1' from d;
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo) select c, 'extrato', v.id, '2024-10-05', 'Outra coisa', 700, v.tipo from d, (values ('ho1', 'gasto'), ('ho2', 'ganho')) v(id, tipo);
select public.cruzar(c) from d;
select pg_temp.igual('desconto do holerite não casa com o banco', (select count(*) from public.transacoes t where id_externo in ('ho1', 'ho2') and (conferir or exists (select 1 from public.gastos g where g.transacao_id = t.id) or exists (select 1 from public.ganhos g where g.transacao_id = t.id))), 0::bigint);
-- Quem pagou: o gasto da Bia não liga à fatura do Caio, nem a outro banco. Sem informação, liga e herda a conta.
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria, pagador, instituicao, parcelas) select c, '2025-02-10', x.l, 'Item', x.v, 'Pets', x.p, x.i, x.n from d,
  (values ('Loja Um', 51, 'Bia', null, 1), ('Loja Dois', 52, 'caio', 'Nubank', 1), ('Loja Tres', 53, 'Caio', 'Itaú', 1), ('Loja Quatro', 54, null, null, 1), ('Loja Cinco', 110, 'Bia', null, 2)) x(l, v, p, i, n);
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo, pagador, instituicao) select c, 'fatura', x.id, '2025-02-10', x.t, x.v, 'gasto', 'Caio', 'Nubank' from d,
  (values ('qp1', 'LOJA UM', 51), ('qp2', 'LOJA DOIS', 52), ('qp3', 'LOJA TRES', 53), ('qp4', 'LOJA QUATRO', 54), ('qp5', 'LOJA CINCO 1/2', 55)) x(id, t, v);
create function pg_temp.quem() returns text language sql as $$ select string_agg(t.id_externo, ',' order by t.id_externo) from public.transacoes t where t.id_externo like 'qp%' and (t.conferir or t.tipo = 'ignorar' or exists (select 1 from public.gastos g where g.transacao_id = t.id)) $$;
select public.cruzar(c) from d; select pg_temp.igual('só liga à conta de quem pagou', pg_temp.quem(), 'qp2,qp4');
select pg_temp.igual('gasto ligado herda a conta', (select pagador || '/' || instituicao from public.movimentos where local = 'Loja Quatro'), 'Caio/Nubank');
update public.gastos set pagador = 'Bia' where local = 'Loja Quatro'; select public.cruzar(c) from d;
select pg_temp.igual('mudar quem pagou desfaz a ligação', pg_temp.quem(), 'qp2');
select pg_temp.falha('pagador em branco', $$update public.gastos set pagador = ' ' where local = 'Loja Um'$$);
-- Pagamento dividido: cada parte liga à sua cobrança; dinheiro e vale não procuram; parcelas de uma parte não somam de novo.
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria) select c, x.d::date, x.l, x.i, x.v, 'Casa' from d,
  (values ('2025-03-10', 'Posto Ipe', 'Etanol', 100), ('2025-03-12', 'Loja Ipe', 'Mesa', 250.5), ('2025-03-12', 'Loja Ipe', 'Cadeira', 49.5), ('2025-03-15', 'Moveis Ipe', 'Sofa', 400)) x(d, l, i, v);
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo, pagador, instituicao) select c, x.o, x.id, x.d::date, x.t, x.v, 'gasto', 'Caio', x.b from d,
  (values ('fatura', 'dv1', '2025-03-10', 'POSTO IPE', 60, 'Nubank'), ('extrato', 'dv0', '2025-03-10', 'Pix - Outra', 40, 'Nubank'), ('fatura', 'dv2', '2025-03-12', 'LOJA IPE', 150, 'Nubank'), ('fatura', 'dv3', '2025-03-12', 'LOJA IPE', 150, 'Itaú'),
    ('extrato', 'dv4', '2025-03-15', 'Pix - MOVEIS IPE', 100, 'Nubank'), ('fatura', 'dv5', '2025-03-15', 'MOVEIS IPE 1/3', 100, 'Nubank'), ('fatura', 'dv6', '2025-04-14', 'MOVEIS IPE 2/3', 100, 'Nubank')) x(o, id, d, t, v, b);
create function pg_temp.dividir(l text, p jsonb) returns void language sql as $$ select public.dividir((select c from d), (select array_agg(id) from public.gastos where local = l), p) $$;
create function pg_temp.partes() returns text language sql as $$ select string_agg(t.id_externo, ',' order by t.id_externo) from public.pagamentos p join public.transacoes t on t.id = p.transacao_id $$;
select pg_temp.falha('partes que não fecham', $$select pg_temp.dividir('Posto Ipe', '[{"forma":"Dinheiro","valor":40},{"forma":"Pix","valor":50}]')$$);
select pg_temp.falha('uma parte só', $$select pg_temp.dividir('Posto Ipe', '[{"forma":"Pix","valor":100}]')$$);
select pg_temp.falha('parte negativa', $$select pg_temp.dividir('Posto Ipe', '[{"forma":"Pix","valor":-10},{"forma":"Pix","valor":110}]')$$);
select pg_temp.dividir('Posto Ipe', '[{"forma":"Dinheiro","valor":40,"pagador":"Caio"},{"forma":"Crédito","valor":60,"pagador":"Caio","instituicao":"Nubank"}]');
select pg_temp.dividir('Loja Ipe', '[{"forma":"Crédito","valor":150,"instituicao":"Itaú"},{"forma":"Crédito","valor":150,"instituicao":"Nubank"}]');
select pg_temp.dividir('Moveis Ipe', '[{"forma":"Pix","valor":100},{"forma":"Crédito","valor":300,"parcelas":3}]');
select public.cruzar(c) from d; select pg_temp.igual('cada parte liga à sua cobrança', pg_temp.partes(), 'dv1,dv2,dv3,dv4');
select pg_temp.igual('dois cartões ligam cada um ao seu banco', (select bool_and(p.instituicao = t.instituicao) from public.pagamentos p join public.transacoes t on t.id = p.transacao_id where p.instituicao is not null), true);
select pg_temp.igual('parcelas de uma parte não somam de novo', (select string_agg(id_externo, ',' order by id_externo) from public.transacoes where id_externo like 'dv%' and tipo = 'ignorar'), 'dv5,dv6');
select pg_temp.igual('compra dividida conta uma vez', (select sum(valor) from public.movimentos where local ilike '%ipe%'), 800.00);
select public.cruzar(c) from d; select pg_temp.igual('cruzar de novo mantém as partes', pg_temp.partes(), 'dv1,dv2,dv3,dv4');
select pg_temp.dividir('Posto Ipe', '[]'); select pg_temp.igual('desfazer a divisão devolve a cobrança', (select count(*) from public.movimentos where local = 'POSTO IPE'), 1::bigint);
delete from public.gastos where local = 'Loja Ipe'; select pg_temp.igual('apagar a compra leva as partes', (select count(*) from public.pagamentos), 2::bigint);
select pg_temp.falha('gravar parte direto', $$insert into public.pagamentos (controle_id, compra, forma, valor) select c, gen_random_uuid(), 'Pix', 1 from d$$);
select pg_temp.falha('mudar valor de uma parte direto', $$update public.pagamentos set valor = 1$$);
select pg_temp.sou(5); select pg_temp.igual('estranho não vê partes', (select count(*) from public.pagamentos), 0::bigint);
select pg_temp.falha('estranho divide', $$select public.dividir('10000000-0000-0000-0000-000000000001', array[gen_random_uuid()], '[]')$$);
select pg_temp.sou(2); select pg_temp.falha('lançador divide compra de outra pessoa', $$select pg_temp.dividir('Posto Ipe', '[{"forma":"Dinheiro","valor":40},{"forma":"Pix","valor":60}]')$$);
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria) values ('10000000-0000-0000-0000-000000000001', '2025-03-20', 'Bar Ipe', 'Suco', 30, 'Lazer');
select public.dividir('10000000-0000-0000-0000-000000000001', (select array_agg(id) from public.gastos where local = 'Bar Ipe'), '[{"forma":"Dinheiro","valor":10},{"forma":"Vale","valor":20}]');
select pg_temp.igual('lançador divide o que lançou', (select pagamento from public.gastos where local = 'Bar Ipe'), 'Dinheiro + Vale');
select pg_temp.sou(1);
insert into public.contas select c, 'Bia', 'Nubank' from d;
select pg_temp.sou(5); select pg_temp.igual('estranho não vê contas', (select count(*) from public.contas), 0::bigint);
select pg_temp.falha('estranho grava conta', $$insert into public.contas values ('10000000-0000-0000-0000-000000000001', 'X', 'Y')$$);
select pg_temp.sou(2); select pg_temp.falha('lançador grava conta', $$insert into public.contas values ('10000000-0000-0000-0000-000000000001', 'X', 'Y')$$);
select pg_temp.sou(1);
-- Dinheiro de outra pessoa: sugere, confirma, recusa e desfaz.
insert into public.transacoes (controle_id, origem, id_externo, data, descricao, valor, tipo, pagador, instituicao) select c, x.o, x.id, x.d::date, x.t, x.v, x.n, 'Caio', 'Nubank' from d,
  (values ('extrato', 'rp1', '2025-05-10', 'Transferência recebida pelo Pix - BIA SOUZA', 60, 'ganho'), ('fatura', 'rp2', '2025-05-11', 'LOJA RP', 59.4, 'gasto'), ('fatura', 'rp3', '2025-05-12', 'OUTRA RP', 60, 'gasto'),
    ('fatura', 'rp4', '2025-05-13', 'TARDE RP', 60, 'gasto'), ('fatura', 'rp5', '2025-05-11', 'PARCELA RP 1/3', 60, 'gasto'), ('extrato', 'rp6', '2025-05-10', 'Pix enviado - BIA SOUZA', 60, 'gasto'), ('fatura', 'rp7', '2025-05-11', 'CARA RP', 60.5, 'gasto')) x(o, id, d, t, v, n);
create function pg_temp.rp() returns text language sql as $$ select string_agg(t.id_externo, ',' order by t.id_externo) from d, public.sugerir_repasses(d.c) s join public.transacoes t on t.id = s.compra_id where s.data = '2025-05-10' $$;
create function pg_temp.decidir(l text, a boolean) returns void language sql as $$ select public.decidir_repasse((select c from d), (select id from public.transacoes where id_externo = 'rp1'), (select id from public.transacoes where id_externo = l), a) $$;
select pg_temp.igual('sugere só compras próximas e de valor próximo', pg_temp.rp(), 'rp2,rp3');
select pg_temp.falha('par fora das sugestões', $$select pg_temp.decidir('rp4', true)$$);
select pg_temp.decidir('rp3', false); select pg_temp.igual('recusado não volta', pg_temp.rp(), 'rp2');
select pg_temp.decidir('rp2', true); select pg_temp.igual('confirmado sai das sugestões', pg_temp.rp(), null);
select public.cruzar(c) from d; select pg_temp.igual('transferência deixa de ser ganho e a compra conta uma vez', (select string_agg(natureza || valor, ',' order by valor) from public.movimentos where local in ('LOJA RP') or local ilike '%recebida%BIA SOUZA'), 'gasto59.40');
insert into public.ganhos (controle_id, data, local, descricao, valor, categoria) select c, '2025-05-10', 'Bia RP', 'Ajuda', 60, 'Família' from d;
update public.ganhos set transacao_id = (select id from public.transacoes where id_externo = 'rp1') where local = 'Bia RP';
select pg_temp.igual('ganho lançado para a transferência também sai', (select count(*) from public.movimentos where local = 'Bia RP'), 0::bigint); delete from public.ganhos where local = 'Bia RP';
select pg_temp.decidir('rp2', null); select pg_temp.igual('desfazer devolve o ganho e a sugestão', (select count(*) from public.movimentos where local ilike '%recebida%BIA SOUZA' and natureza = 'ganho')::text || pg_temp.rp(), '1rp2');
select pg_temp.falha('gravar repasse direto', $$insert into public.repasses select c, gen_random_uuid(), gen_random_uuid(), 'Bia', true from d$$);
select pg_temp.sou(2); select pg_temp.falha('lançador confirma', $$select pg_temp.decidir('rp2', true)$$);
select pg_temp.sou(5); select pg_temp.falha('estranho vê sugestões', $$select * from public.sugerir_repasses('10000000-0000-0000-0000-000000000001')$$); select pg_temp.igual('estranho não vê repasses', (select count(*) from public.repasses), 0::bigint);
select pg_temp.sou(1);
insert into public.empresas select c, '11222333000181', 'LOJA LTDA', null, 'Loja' from d;
select pg_temp.falha('CNPJ incompleto', $$insert into public.empresas select c, '123', 'LOJA LTDA', null, 'Loja' from d$$);
select pg_temp.sou(5); select pg_temp.igual('estranho não vê empresas', (select count(*) from public.empresas), 0::bigint);
select pg_temp.falha('estranho grava empresa', $$insert into public.empresas values ('10000000-0000-0000-0000-000000000001', '11222333000262', 'X', null, 'X')$$);
select pg_temp.sou(2); select pg_temp.falha('lançador coletar', $$select public.coletar_dryver('10000000-0000-0000-0000-000000000001', '{"ganhos":[],"gastos":[]}')$$);
select pg_temp.sou(5); select pg_temp.falha('estranho coletar', $$select public.coletar_dryver('10000000-0000-0000-0000-000000000001', '{"ganhos":[],"gastos":[]}')$$);
-- Dívidas: lançador só insere, leitor só lê, e nada disso entra nos movimentos.
select pg_temp.sou(1); create temp table antes_dividas as select count(*) n from public.movimentos;
select pg_temp.sou(2); insert into public.dividas (controle_id, pessoa, tipo, credor, valor, id_externo) values ('10000000-0000-0000-0000-000000000001', 'Bia', 'negativacao', 'Loja', 100, 'dv1');
select pg_temp.falha('dívida em nome de outro usuário', $$insert into public.dividas (controle_id, pessoa, tipo, valor, criado_por) values ('10000000-0000-0000-0000-000000000001', 'Bia', 'outra', 1, '00000000-0000-0000-0000-000000000001')$$);
select pg_temp.falha('dívida repetida', $$insert into public.dividas (controle_id, pessoa, tipo, valor, id_externo) values ('10000000-0000-0000-0000-000000000001', 'Bia', 'outra', 1, 'dv1')$$);
with x as (update public.dividas set valor = 1 returning 1) select pg_temp.igual('lançador não edita dívida', (select count(*) from x), 0::bigint);
with x as (delete from public.dividas returning 1) select pg_temp.igual('lançador não apaga dívida', (select count(*) from x), 0::bigint);
select pg_temp.sou(5); select pg_temp.igual('estranho não vê dívidas', (select count(*) from public.dividas), 0::bigint);
select pg_temp.falha('estranho grava dívida', $$insert into public.dividas (controle_id, pessoa, tipo, valor) values ('10000000-0000-0000-0000-000000000001', 'X', 'outra', 1)$$);
select pg_temp.sou(1); select pg_temp.igual('dívida fora dos movimentos', (select count(*) from public.movimentos), (select n from antes_dividas));
select pg_temp.falha('data de pagamento sem estar paga', $$update public.dividas set paga_em = current_date where id_externo = 'dv1'$$);
select pg_temp.falha('conta de outro controle', $$update public.dividas set gasto_id = gen_random_uuid() where id_externo = 'dv1'$$);
update public.dividas set gasto_id = (select id from public.gastos where controle_id = '10000000-0000-0000-0000-000000000001' limit 1) where id_externo = 'dv1';
delete from public.gastos where id = (select gasto_id from public.dividas where id_externo = 'dv1');
select pg_temp.igual('apagar a conta mantém a dívida', (select count(*) from public.dividas where id_externo = 'dv1' and gasto_id is null), 1::bigint);
-- Negociação: só admin registra, e cada dívida tem no máximo um acordo.
insert into public.negociacoes (controle_id, divida_id, valor, situacao) select controle_id, id, 60, 'aceita' from public.dividas where id_externo = 'dv1';
insert into public.canais (controle_id, credor, link, orientacao) values ('10000000-0000-0000-0000-000000000001', 'Loja', 'https://loja.exemplo/', 'Negocie no site.');
select pg_temp.falha('segundo acordo na mesma dívida', $$insert into public.negociacoes (controle_id, divida_id, valor, situacao) select controle_id, id, 50, 'aceita' from public.dividas where id_externo = 'dv1'$$);
select pg_temp.falha('negociação de outro controle', $$insert into public.negociacoes (controle_id, divida_id, valor) values ('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 1)$$);
select pg_temp.falha('dívida com canal sem https', $$insert into public.canais (controle_id, credor, link, orientacao) values ('10000000-0000-0000-0000-000000000001', 'X', 'javascript:alert(1)', 'x')$$);
select pg_temp.sou(2); select pg_temp.igual('lançador lê negociações', (select count(*) from public.negociacoes), 1::bigint);
select pg_temp.falha('lançador registra negociação', $$insert into public.negociacoes (controle_id, divida_id, valor) select controle_id, id, 1 from public.dividas where id_externo = 'dv1'$$);
select pg_temp.falha('lançador muda canal de dívida', $$insert into public.canais (controle_id, credor, orientacao) values ('10000000-0000-0000-0000-000000000001', 'Y', 'x')$$);
select pg_temp.sou(5); select pg_temp.igual('estranho não vê negociações nem canais', (select count(*) from public.negociacoes) + (select count(*) from public.canais), 0::bigint);
select pg_temp.sou(1); delete from public.dividas where id_externo = 'dv1'; select pg_temp.igual('apagar a dívida apaga as negociações', (select count(*) from public.negociacoes), 0::bigint);
-- Planejar: só admin grava, lançador só lê, estranho não vê nada.
insert into public.orcamentos values ('10000000-0000-0000-0000-000000000001', 'Alimentação', 800);
insert into public.metas (controle_id, nome, valor) values ('10000000-0000-0000-0000-000000000001', 'Viagem', 3000);
insert into public.bens (id, controle_id, nome, tipo, reserva) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Poupança', 'conta', true);
insert into public.saldos (bem_id, controle_id, valor) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 500);
insert into public.regras_categoria values ('10000000-0000-0000-0000-000000000001', 'posto', 'Transporte');
insert into public.recorrentes_ocultos values ('10000000-0000-0000-0000-000000000001', 'gasto|loja');
insert into public.dividas (controle_id, pessoa, tipo, valor, juros_mes, parcela_mes) values ('10000000-0000-0000-0000-000000000001', 'Bia', 'outra', 100, 2.5, 20);
update public.dividas set juros_mes = 3 where juros_mes = 2.5;
insert into public.saldos (bem_id, controle_id, valor) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 700) on conflict (bem_id, data) do update set valor = excluded.valor;
select pg_temp.falha('regra com maiúscula', $$insert into public.regras_categoria values ('10000000-0000-0000-0000-000000000001', 'Posto', 'Transporte')$$);
select pg_temp.falha('bem como reserva', $$insert into public.bens (controle_id, nome, tipo, reserva) values ('10000000-0000-0000-0000-000000000001', 'Carro', 'bem', true)$$);
select pg_temp.falha('saldo de outro controle', $$insert into public.saldos (bem_id, controle_id, valor) values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 1)$$);
create function pg_temp.planejar() returns bigint language sql as $$ select (select count(*) from public.orcamentos) + (select count(*) from public.metas) + (select count(*) from public.bens) + (select count(*) from public.saldos) + (select count(*) from public.regras_categoria) + (select count(*) from public.recorrentes_ocultos) $$;
select pg_temp.sou(2); select pg_temp.igual('lançador lê o planejamento', pg_temp.planejar(), 6::bigint);
select pg_temp.falha('lançador grava ' || t, format('insert into public.%I select * from public.%I', t, t)) from unnest(array['orcamentos', 'metas', 'bens', 'saldos', 'regras_categoria', 'recorrentes_ocultos']) t;
with x as (update public.orcamentos set valor = 1 returning 1) select pg_temp.igual('lançador não edita orçamento', (select count(*) from x), 0::bigint);
with x as (delete from public.bens returning 1) select pg_temp.igual('lançador não apaga bem', (select count(*) from x), 0::bigint);
select pg_temp.sou(5); select pg_temp.igual('estranho não vê o planejamento', pg_temp.planejar(), 0::bigint);
select pg_temp.falha('estranho grava meta', $$insert into public.metas (controle_id, nome, valor) values ('10000000-0000-0000-0000-000000000001', 'X', 1)$$);
select pg_temp.sou(1); delete from public.bens; select pg_temp.igual('apagar o bem apaga os saldos', (select count(*) from public.saldos), 0::bigint);
-- Coleta dos bancos: só admin lê e grava, e repetir não duplica.
reset role; insert into public.ligacoes_banco (id, controle_id, item_id, pagador, instituicao, desde_extrato, desde_fatura) values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', gen_random_uuid(), 'Bia', 'Banco X', '2026-03-02', '2026-03-06'); set role authenticated;
create function pg_temp.coleta_tags(linhas jsonb, origem text default 'fatura') returns integer language sql as $$ select public.gravar_coleta('30000000-0000-0000-0000-000000000001', jsonb_build_object('saldo', 10.5, 'limite_livre', 3, 'origens', jsonb_build_array(jsonb_build_object('origem', origem, 'de', '2026-01-01', 'linhas', linhas)))) $$;
create function pg_temp.doX() returns bigint language sql as $$ select count(*) from public.transacoes where instituicao = 'Banco X' $$;
select pg_temp.sou(1);
select pg_temp.igual('coleta grava só depois do corte', pg_temp.coleta_tags('[{"id_externo":"pluggy|a","data":"2026-03-10","descricao":"Loja","valor":20,"tipo":"gasto","motivo":null},{"id_externo":"pluggy|b","data":"2026-03-12","descricao":"Posto","valor":50,"tipo":"gasto","motivo":null},{"id_externo":"pluggy|velha","data":"2026-03-05","descricao":"Antiga","valor":9,"tipo":"gasto","motivo":null}]'), 2);
insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria, criado_por) values ('10000000-0000-0000-0000-000000000001', '2026-03-10', 'Loja', 'Item da coleta', 20, 'Outros', '00000000-0000-0000-0000-000000000001');
update public.gastos set transacao_id = (select id from public.transacoes where id_externo = 'pluggy|a') where descricao = 'Item da coleta';
select pg_temp.igual('coleta com id novo não duplica', pg_temp.coleta_tags('[{"id_externo":"pluggy|a2","data":"2026-03-11","descricao":"Loja","valor":20,"tipo":"gasto","motivo":null},{"id_externo":"pluggy|b","data":"2026-03-12","descricao":"Posto","valor":55,"tipo":"gasto","motivo":null}]'), 0);
select pg_temp.igual('coleta mantém a ligação com a compra', (select count(*) from public.gastos g join public.transacoes t on t.id = g.transacao_id where g.descricao = 'Item da coleta' and t.id_externo = 'pluggy|a2'), 1::bigint);
select pg_temp.igual('coleta corrige o valor', (select valor from public.transacoes where id_externo = 'pluggy|b'), 55::numeric);
select pg_temp.igual('coleta vazia não grava', pg_temp.coleta_tags('[]'), 0); select pg_temp.igual('coleta vazia não apaga', pg_temp.doX(), 2::bigint);
select pg_temp.igual('coleta tira autorização cancelada', pg_temp.coleta_tags('[{"id_externo":"pluggy|c","data":"2026-03-13","descricao":"Bar","valor":7,"tipo":"gasto","motivo":null}]'), 1);
select pg_temp.igual('coleta não tira compra ligada', (select string_agg(id_externo, ',' order by id_externo) from public.transacoes where instituicao = 'Banco X'), 'pluggy|a2,pluggy|c');
select pg_temp.igual('coleta guarda a falha', public.gravar_coleta('30000000-0000-0000-0000-000000000001', '{"erro":"Banco fora do ar"}'), 0);
select pg_temp.igual('coleta que falhou mantém o saldo', (select erro || saldo from public.ligacoes_banco), 'Banco fora do ar10.50');
select pg_temp.falha('coleta com origem inventada', $$select pg_temp.coleta_tags('[]', 'outra')$$);
select pg_temp.falha('admin liga um banco pelo site', $$insert into public.ligacoes_banco (controle_id, item_id, pagador, instituicao, desde_extrato, desde_fatura) values ('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 'X', 'Y', '2026-01-01', '2026-01-01')$$);
select pg_temp.falha('admin troca a conexão', $$update public.ligacoes_banco set item_id = gen_random_uuid()$$);
select pg_temp.sou(2); select pg_temp.igual('lançador não vê ligações', (select count(*) from public.ligacoes_banco), 0::bigint); select pg_temp.falha('lançador grava coleta', $$select pg_temp.coleta_tags('[]')$$);
select pg_temp.sou(5); select pg_temp.falha('estranho grava coleta', $$select pg_temp.coleta_tags('[]')$$);
create function pg_temp.ia(t text, n int) returns boolean language sql as $$ select public.contar_ia((select controle_id from public.membros where user_id = auth.uid() order by papel desc limit 1), t, n) $$;
-- Convidados: o convite só é conferido pelo servidor, e a IA tem limite por pessoa.
select pg_temp.falha('pessoa comum confere convite', $$select public.conferir_convite('x')$$);
select pg_temp.falha('pessoa lê o uso da IA', $$select * from private.uso_ia$$);
select pg_temp.igual('foto cabe no limite', pg_temp.ia('foto', 8), true); select pg_temp.igual('mais fotos cabem', pg_temp.ia('foto', 32), true);
select pg_temp.igual('passou do limite', pg_temp.ia('foto', 1), false); select pg_temp.igual('pergunta conta à parte', pg_temp.ia('pergunta', 1), true);
select pg_temp.falha('uso negativo', $$select pg_temp.ia('foto', -5)$$); select pg_temp.falha('uso inventado', $$select pg_temp.ia('outro', 1)$$);
select pg_temp.sou(1); select pg_temp.ia('foto', 100); select pg_temp.igual('gestor não tem limite', pg_temp.ia('foto', 100), true);
create temp table c1 as select public.criar_convite() v; grant all on c1 to service_role;
reset role; grant usage on schema public to service_role; grant execute on all functions in schema pg_temp to service_role; set role service_role;
select pg_temp.igual('convite inventado', public.conferir_convite('x'), false);
select pg_temp.igual('convite vale cinco vezes', (select count(*) from generate_series(1, 7) n where public.conferir_convite((select v from c1) || left(n::text, 0))), 5::bigint);
reset role; set role anon;
select pg_temp.falha('anônimo confere convite', $$select public.conferir_convite('x')$$);
select pg_temp.falha('anônimo usa a IA', $$select pg_temp.ia('foto', 1)$$);
select pg_temp.falha('anônimo lê ligações', $$select * from public.ligacoes_banco$$);
select pg_temp.falha('anônimo grava coleta', $$select public.gravar_coleta(gen_random_uuid(), '{}')$$);
select pg_temp.falha('anônimo lê dívidas', $$select * from public.dividas$$);
select pg_temp.falha('anônimo lê negociações', $$select * from public.negociacoes$$);
select pg_temp.falha('anônimo ler', $$select * from public.gastos$$);
select pg_temp.falha('anônimo iniciar', $$select public.iniciar()$$);
select pg_temp.falha('anônimo lê ' || t, format('select * from public.%I', t)) from unnest(array['orcamentos', 'metas', 'bens', 'saldos', 'regras_categoria', 'recorrentes_ocultos']) t;

-- Tags: conversão do que já existia.
reset role;
create function pg_temp.tg(i text) returns text language sql as $$ select array_to_string(tags, '|') from public.gastos where controle_id = '99000000-0000-0000-0000-000000000001' and id_externo = i $$;
create function pg_temp.tn(i text) returns text language sql as $$ select array_to_string(tags, '|') from public.ganhos where controle_id = '99000000-0000-0000-0000-000000000001' and id_externo = i $$;
select pg_temp.igual('IPTU é Moradia e Imposto', pg_temp.tg('t1'), 'Moradia|IPTU|Imposto');
select pg_temp.igual('multa ganha a tag', pg_temp.tg('t2'), 'Juros e tarifas|Juros e multas|Multa por atraso|Multa');
select pg_temp.igual('juros não vira multa', pg_temp.tg('t3'), 'Juros e tarifas|Juros e multas');
select pg_temp.igual('roupa lavada não se mistura com vestuário', pg_temp.tg('t4'), 'Limpeza|Lavar roupa|Ano Novo');
select pg_temp.igual('imposto não repete', pg_temp.tg('t5'), 'Imposto|INSS|Holerite');
select pg_temp.igual('repetida sem acento sai', pg_temp.tg('t6'), 'Alimentação');
select pg_temp.igual('ganhos convertidos', concat_ws(';', pg_temp.tn('t1'), pg_temp.tn('t2'), pg_temp.tn('t3'), pg_temp.tn('t4')), 'Salário|13º salário;Cashback;Descontos do holerite|Holerite|FGTS;Família');
select pg_temp.igual('cópia guardada', (select count(*) from private.tags_antes), 10::bigint);
-- Daqui em diante.
update public.gastos set tags = array[' iptu ', 'IPTU', '', 'Casa'] where id_externo = 't1' and controle_id = '99000000-0000-0000-0000-000000000001';
select pg_temp.igual('limpa e copia para categoria', (select concat_ws('|', categoria, subcategoria) from public.gastos where id_externo = 't1' and controle_id = '99000000-0000-0000-0000-000000000001'), 'iptu|Casa');
update public.gastos set categoria = 'Lazer', subcategoria = 'Festa' where id_externo = 't4' and controle_id = '99000000-0000-0000-0000-000000000001';
select pg_temp.igual('página antiga muda a categoria sem perder as outras tags', pg_temp.tg('t4'), 'Lazer|Festa|Ano Novo');
update public.gastos set data = '2020-01-02' where id_externo = 't5' and controle_id = '99000000-0000-0000-0000-000000000001';
select pg_temp.igual('mudar outro campo não mexe nas tags', pg_temp.tg('t5'), 'Imposto|INSS|Holerite');
select pg_temp.falha('gasto sem tag', $$update public.gastos set tags = '{}' where id_externo = 't5' and controle_id = '99000000-0000-0000-0000-000000000001'$$);
insert into public.gastos (controle_id, id_externo, data, local, descricao, valor_unitario, categoria, subcategoria) values ('99000000-0000-0000-0000-000000000001', 't7', '2020-01-01', 'X', 'IOF', 1, 'Viagem', 'IOF');
select pg_temp.igual('importação antiga ganha tags', pg_temp.tg('t7'), 'Viagem|IOF|Imposto');
select pg_temp.igual('movimentos traz as tags', (select tags from public.movimentos where controle_id = '99000000-0000-0000-0000-000000000001' and descricao = 'IOF'), array['Viagem', 'IOF', 'Imposto']);
insert into public.regras_categoria (controle_id, texto, categoria) values ('99000000-0000-0000-0000-000000000001', 'loja x', 'IPTU');
select pg_temp.igual('regra antiga ganha tags', (select tags from public.regras_categoria where texto = 'loja x'), array['IPTU', 'Imposto']);

-- Tags do Dryver: a coleta traz as novas e respeita as mudadas aqui.
select set_config('t.uid', '99000000-0000-0000-0000-000000000009', false);
insert into public.membros (controle_id, user_id, papel, email) values ('99000000-0000-0000-0000-000000000001', '99000000-0000-0000-0000-000000000009', 'dono', 'antes@x.com') on conflict do nothing;
create function pg_temp.coleta_tags(sub text, tg jsonb, tc jsonb default null) returns jsonb language sql as $$ select public.coletar_dryver('99000000-0000-0000-0000-000000000001', pg_temp.dry(
  jsonb_build_array(pg_temp.corrida('dt1', '2026-01-01', 10) || jsonb_build_object('tags', tc)), jsonb_build_array(pg_temp.carro('dt2', '2026-01-01', 90, sub) || jsonb_build_object('local', 'Oficina', 'descricao', 'Item', 'tags', tg)))) $$;
select pg_temp.coleta_tags('Pedágio', null::jsonb);
select pg_temp.igual('sem tags no Dryver valem as do Fynance', concat_ws(';', pg_temp.tg('dt2'), pg_temp.tn('dt1')), 'Transporte|Pedágio;Corridas');
update public.gastos set tags = array['Transporte', 'Pedágio', 'Minha'] where id_externo = 'dt2';
select pg_temp.igual('tag nova atualiza', pg_temp.coleta_tags('Pedágio', '["Transporte","Pedágio","Viagem"]', '["Corridas","Chuva"]'), '{"gastos": 0, "ganhos": 0, "removidos": 0, "atualizados": 2}'::jsonb);
select pg_temp.igual('entra sem perder a da pessoa', concat_ws(';', pg_temp.tg('dt2'), pg_temp.tn('dt1')), 'Transporte|Pedágio|Minha|Viagem;Corridas|Chuva');
select pg_temp.igual('a mesma coleta não muda nada', pg_temp.coleta_tags('Pedágio', '["Transporte","Pedágio","Viagem"]', '["Corridas","Chuva"]'), '{"gastos": 0, "ganhos": 0, "removidos": 0, "atualizados": 0}'::jsonb);
update public.gastos set tags = array['Trabalho', 'Transporte', 'Pedágio', 'Minha'] where id_externo = 'dt2';
select pg_temp.coleta_tags('Estacionamento', '["Transporte","Estacionamento","Viagem"]', '["Corridas"]');
select pg_temp.igual('tipo corrigido chega, tag tirada não volta e a principal fica', concat_ws(';', pg_temp.tg('dt2'), pg_temp.tn('dt1')), 'Trabalho|Transporte|Minha|Estacionamento;Corridas');
select pg_temp.coleta_tags('Estacionamento', null::jsonb);
select pg_temp.igual('página antiga não apaga', pg_temp.tg('dt2'), 'Trabalho|Transporte|Minha|Estacionamento');

-- Cartões e faturas (024): origem nos movimentos, dias da fatura e situação da conexão.
reset role; set role authenticated; select pg_temp.sou(1);
select pg_temp.igual('movimentos diz se saiu do cartão', (select count(*) from public.movimentos m join public.transacoes t on t.id = m.id and not m.detalhado where m.origem is distinct from t.origem), 0::bigint);
select pg_temp.igual('gasto ligado herda a origem', (select origem from public.movimentos where descricao = 'Item da coleta'), 'fatura');
select public.gravar_coleta('30000000-0000-0000-0000-000000000001', '{"saldo":1,"origens":[],"situacao":{"estado":"UPDATED","atualizado_em":"2026-03-10T10:00:00Z"},"faturas":[{"vence":"2026-02-13","total":10},{"vence":"2026-03-13","total":20.5}]}');
select pg_temp.igual('coleta guarda as faturas, da mais nova para a mais antiga', (select situacao || (faturas #>> '{0,vence}') || (faturas #>> '{0,total}') from public.ligacoes_banco), 'UPDATED2026-03-1320.5');
select public.gravar_coleta('30000000-0000-0000-0000-000000000001', '{"erro":"Caiu","situacao":{"estado":"LOGIN_ERROR"}}');
select pg_temp.igual('falha guarda a situação e mantém as faturas', (select situacao || jsonb_array_length(faturas) from public.ligacoes_banco), 'LOGIN_ERROR2');
select public.gravar_coleta('30000000-0000-0000-0000-000000000001', '{"saldo":1,"origens":[],"situacao":null}');
select pg_temp.igual('página antiga não apaga a situação nem as faturas', (select situacao || jsonb_array_length(faturas) from public.ligacoes_banco), 'LOGIN_ERROR2');
insert into public.contas values ('10000000-0000-0000-0000-000000000001', 'Bia', 'Banco X') on conflict do nothing;
insert into public.contas (controle_id, pessoa, instituicao, vencimento, fechamento) values ('10000000-0000-0000-0000-000000000001', 'Bia', 'Banco X', 13, 6) on conflict (controle_id, pessoa, instituicao) do update set vencimento = excluded.vencimento, fechamento = excluded.fechamento;
select pg_temp.igual('admin informa os dias da fatura', (select vencimento * 100 + fechamento from public.contas where instituicao = 'Banco X'), 1306);
select pg_temp.falha('dia 32', $$update public.contas set vencimento = 32 where instituicao = 'Banco X'$$);
select pg_temp.sou(2); with x as (update public.contas set vencimento = 1 returning 1) select pg_temp.igual('lançador não muda os dias', (select count(*) from x), 0::bigint);
-- Convites e limite de IA (025).
reset role;
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'u' || n || '@x', now(), null from generate_series(7, 9) n; insert into public.controles (id, nome) values ('10000000-0000-0000-0000-000000000009', 'Convites');
insert into public.membros values ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', 'dono', 'u1@x'), ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000007', 'admin', 'u7@x');
create temp table c2 (n text, v text); grant all on c2 to authenticated, service_role; set role authenticated;
create function pg_temp.abertos(c uuid) returns bigint language sql as $$ select count(*) from public.listar_convites(c) $$;
\set conv '''10000000-0000-0000-0000-000000000009'''
select pg_temp.sou(7); insert into c2 select 'a', public.criar_convite(:conv, 'admin'); insert into c2 select 'b', public.criar_convite(:conv, 'leitor');
select pg_temp.igual('admin vê os convites abertos', pg_temp.abertos(:conv), 2::bigint); select pg_temp.falha('admin não vê convites de conta', $$select * from public.listar_convites()$$);
select pg_temp.sou(1); select pg_temp.igual('dono vê quem criou', (select min(criado_por) from public.listar_convites(:conv)), 'u7@x');
select public.mudar_papel(:conv, '00000000-0000-0000-0000-000000000007', 'lancador'); select pg_temp.igual('rebaixado perde os convites', pg_temp.abertos(:conv), 0::bigint);
select pg_temp.sou(8); select pg_temp.falha('convite de quem foi rebaixado', $$select public.aceitar_convite((select v from c2 where n = 'b'))$$);
select pg_temp.sou(1); select public.mudar_papel(:conv, '00000000-0000-0000-0000-000000000007', 'admin');
select pg_temp.sou(7); select pg_temp.igual('voltar a ser admin não revive o convite', pg_temp.abertos(:conv), 0::bigint); insert into c2 select 'c', public.criar_convite(:conv, 'admin');
select pg_temp.sou(1); select public.remover_membro(:conv, '00000000-0000-0000-0000-000000000007');
select pg_temp.sou(7); select pg_temp.falha('removido volta com o próprio convite', $$select public.aceitar_convite((select v from c2 where n = 'c'))$$); select pg_temp.falha('removido vê convites', $$select * from public.listar_convites('10000000-0000-0000-0000-000000000009')$$);
-- Mesmo que o convite sobre, ele não vale se quem criou não pode mais convidar.
reset role; insert into private.convites (hash, controle_id, papel, criado_por) values (sha256(convert_to('sobra', 'UTF8')), :conv, 'admin', '00000000-0000-0000-0000-000000000007');
set role service_role; select pg_temp.igual('sobra não cria conta', public.conferir_convite('sobra'), false); reset role; set role authenticated;
select pg_temp.falha('sobra não entra', $$select public.aceitar_convite('sobra')$$);
select pg_temp.sou(1); insert into c2 select 'd', public.criar_convite(:conv, 'leitor'); insert into c2 select 'id', id::text from public.listar_convites(:conv);
select pg_temp.sou(5); select pg_temp.falha('estranho cancela convite', $$select public.cancelar_convite((select v::uuid from c2 where n = 'id'))$$);
select pg_temp.sou(1); select public.cancelar_convite((select v::uuid from c2 where n = 'id')); select pg_temp.falha('cancelar duas vezes', $$select public.cancelar_convite((select v::uuid from c2 where n = 'id'))$$);
select pg_temp.sou(8); select pg_temp.falha('convite cancelado', $$select public.aceitar_convite((select v from c2 where n = 'd'))$$);
select pg_temp.sou(1); insert into c2 select 'e', public.criar_convite(:conv, 'lancador'); select pg_temp.sou(8); select pg_temp.igual('convite do dono continua valendo', public.aceitar_convite((select v from c2 where n = 'e')), :conv::uuid);
-- No controle do gestor o limite é de cada pessoa; no de um convidado, é de todos juntos.
select pg_temp.igual('no controle do gestor conta por pessoa', public.contar_ia(:conv, 'foto', 40), true); select pg_temp.igual('e acaba por pessoa', public.contar_ia(:conv, 'foto', 1), false);
select pg_temp.sou(5); insert into c2 select 'prima', controle_id::text from public.membros where user_id = auth.uid() and papel = 'dono'; insert into c2 select 'f', public.criar_convite((select v::uuid from c2 where n = 'prima'), 'lancador'); insert into c2 select 'g', public.criar_convite((select v::uuid from c2 where n = 'prima'), 'leitor');
select pg_temp.sou(9); select public.aceitar_convite((select v from c2 where n = 'f'));
select pg_temp.igual('conta convidada não ganha limite novo', public.contar_ia((select v::uuid from c2 where n = 'prima'), 'foto', 1), false); select pg_temp.igual('pergunta soma com a da dona', public.contar_ia((select v::uuid from c2 where n = 'prima'), 'pergunta', 20), false);
select pg_temp.falha('IA em controle alheio', $$select public.contar_ia('10000000-0000-0000-0000-000000000009', 'foto', 1)$$); select pg_temp.falha('contagem antiga', $$select public.contar_ia('foto', 1)$$);
-- Empresas: quem só lança cadastra, mas não renomeia.
select pg_temp.sou(8); insert into public.empresas values (:conv, '11222333000181', 'LOJA LTDA', null, 'Loja'); insert into public.empresas values (:conv, '11222333000181', 'LOJA LTDA', null, 'Trocada') on conflict (controle_id, cnpj) do nothing;
with x as (update public.empresas set nome = 'Trocada' where controle_id = :conv returning 1) select pg_temp.igual('lançador não renomeia empresa', (select count(*) from x), 0::bigint);
select pg_temp.falha('lançador regrava empresa', $$insert into public.empresas values ('10000000-0000-0000-0000-000000000009', '11222333000181', 'LOJA LTDA', null, 'Trocada') on conflict (controle_id, cnpj) do update set nome = excluded.nome$$);
select pg_temp.sou(1); with x as (update public.empresas set nome = 'Certa' where controle_id = :conv returning 1) select pg_temp.igual('dono renomeia empresa', (select count(*) from x), 1::bigint);
-- Duas etapas: com o fator confirmado, só a sessão que digitou o código chega aos dados.
reset role;
select pg_temp.igual('toda função do site confere as duas etapas', (select coalesce(string_agg(p.oid::regprocedure::text, ', '), '') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and p.prosrc !~ 'begin\s+perform private\.exige_etapas\(\);'), '');
select pg_temp.igual('toda tabela do site tem a regra das duas etapas', (select coalesce(string_agg(c.relname, ', '), '') from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not (c.relrowsecurity and exists (select 1 from pg_policies l where l.schemaname = 'public' and l.tablename = c.relname and l.permissive = 'RESTRICTIVE' and l.cmd = 'ALL' and concat(l.qual, l.with_check) ~ 'duas_etapas_ok.*duas_etapas_ok'))), '');
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-000000000001', 'unverified');
set role authenticated; select pg_temp.sou(1);
select pg_temp.igual('fator pela metade não bloqueia', (select count(*) > 0 from public.gastos), true);
reset role; update auth.mfa_factors set status = 'verified'; set role authenticated;
do $$ declare t text; n bigint; begin
  for t in select tablename from pg_tables where schemaname = 'public' union all select 'movimentos' loop
    execute format('select count(*) from public.%I', t) into n; perform pg_temp.igual('sem código não lê ' || t, n, 0::bigint);
  end loop;
end $$;
select pg_temp.falha('sem código: inserir', $$insert into public.gastos (controle_id, data, local, descricao, valor_unitario, categoria) values ('10000000-0000-0000-0000-000000000001', current_date, 'X', 'X', 1, 'X')$$);
with x as (delete from public.gastos returning 1) select pg_temp.igual('sem código não apaga', (select count(*) from x), 0::bigint);
select pg_temp.falha('sem código: iniciar', 'select public.iniciar()'); select pg_temp.falha('sem código: convite de conta', 'select public.criar_convite()'); select pg_temp.falha('sem código: listar convites', 'select * from public.listar_convites()');
select pg_temp.falha('sem código: aceitar convite', $$select public.aceitar_convite('x')$$); select pg_temp.falha('sem código: coletar', $$select public.coletar_dryver('10000000-0000-0000-0000-000000000001', '{}')$$);
select pg_temp.falha('sem código: contar IA', $$select public.contar_ia('10000000-0000-0000-0000-000000000001', 'foto', 1)$$); select pg_temp.falha('sem código: ler fatores', 'select * from auth.mfa_factors');
select set_config('t.aal', 'aal2', false);
select pg_temp.igual('com código lê', (select count(*) > 0 from public.gastos), true); select pg_temp.igual('com código inicia', (public.iniciar() ->> 'gestor')::boolean, true);
select set_config('t.aal', '', false); select pg_temp.sou(2);
select pg_temp.igual('fator de um não afeta outro', public.iniciar() is not null, true);
-- Celular perdido: quem administra remove o fator e a senha volta a bastar.
reset role; delete from auth.mfa_factors; set role authenticated; select pg_temp.sou(1);
select pg_temp.igual('sem fator volta a entrar só com a senha', (select count(*) > 0 from public.gastos), true);
