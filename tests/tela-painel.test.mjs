// Painel, Orçamento, Recorrentes, Plano, categorias e importação. Uso: node tests/tela-painel.test.mjs [pasta-de-imagens]
import assert from 'node:assert/strict'; import { aba, abrir, nav, pasta, srv, tags, tagsNa } from './navegador.mjs';

// Quatorze meses inventados: salário, contas, mercado, assinatura que subiu e compras que só existem na fatura.
const encher = () => {
  const c = 'c1', hoje = new Date(), T = window.T, z = (n) => String(n).padStart(2, '0'); T.gastos = []; T.ganhos = []; T.transacoes = []; let n = 0;
  const g = (data, local, descricao, valor, categoria, tipo = 'Variável') => T.gastos.push({ id: `p${++n}`, controle_id: c, data, local, descricao, quantidade: 1, medida: 'UN', valor_unitario: valor, desconto_total: 0, valor_total: valor, tipo_custo: tipo, categoria, subcategoria: null, pagador: n % 3 ? 'Bia' : 'Caio', instituicao: n % 3 ? 'Itaú' : 'Nubank' });
  const t = (data, descricao, valor) => T.transacoes.push({ id: `p${++n}`, controle_id: c, origem: 'fatura', data, descricao, valor, tipo: 'gasto', conferir: false, pagador: 'Caio', instituicao: 'Nubank' });
  for (let i = 13; i >= 0; i--) {
    const m = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1), d = (x) => `${m.getFullYear()}-${z(m.getMonth() + 1)}-${z(x)}`, ate = i ? 28 : hoje.getDate(), se = (x, f) => x <= ate && f(d(x));
    se(1, (x) => T.ganhos.push({ id: `p${++n}`, controle_id: c, data: x, local: 'Empresa', descricao: 'Salário', categoria: 'Salário', tipo_ganho: 'Fixo', valor: 5200 }));
    se(1, (x) => g(x, 'Imobiliária', 'Aluguel', 1500, 'Moradia', 'Fixo')); se(1, (x) => g(x, 'Energia', 'Conta de luz', 180 + (i % 4) * 25, 'Moradia', 'Fixo'));
    for (const x of [1, 6, 11, 16, 21, 26]) { se(x, (y) => g(y, 'Mercado Azul', 'Compras', 120 + ((i * 37 + x * 13) % 90), 'Alimentação')); se(x, (y) => g(y, 'Posto Sul', 'Gasolina', 60 + ((i * 11 + x) % 40), 'Transporte')); }
    se(1, (x) => t(x, 'NETFLIX.COM', i > 0 ? 44.9 : 59.9)); se(1, (x) => t(x, 'BAR DO ZE', 70 + i * 3)); se(1, (x) => t(x, 'POSTO SUL', 90)); se(1, (x) => t(x, 'FARMACIA LUZ', 35 + (i % 5) * 20));
    if (i < 3) T.transacoes.push({ id: `dora${i}`, controle_id: c, origem: 'extrato', data: d(1), descricao: `Transferência ${i % 2 ? 'Recebida - Dora Exemplo' : 'recebida pelo Pix - DORA EXEMPLO'} - •••.111.222-•• - BANCO Agência: 1 Conta: 2-3`, valor: 30 - i * 10 || 5, tipo: 'ganho', conferir: false, pagador: 'Caio', instituicao: 'Nubank' });
  }
};
const fotos = async (p, nome) => { if (!pasta) return; for (const t of ['claro', 'escuro']) for (const w of [390, 1200]) { await p.setViewportSize({ width: w, height: 800 }); await p.evaluate((x) => TEMA.definir(x), t); await p.waitForTimeout(150); await p.screenshot({ path: `${pasta}/${nome}-${t}-${w}.png`, fullPage: true }); } await p.setViewportSize({ width: 1200, height: 800 }); };
const semRolagem = async (p, nome) => { await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(80); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${nome}`); await p.setViewportSize({ width: 1200, height: 800 }); };
// Completar um lugar inteiro, só um lançamento, retirar por dúvida e voltar.
const completar = async (p) => {
  const doBar = () => p.evaluate(() => T.gastos.filter((g) => /^bar do ze$/i.test(g.local))), li = p.locator('.categorizar li').filter({ hasText: 'Bar do Ze' }).first();
  await li.getByText('Falta informar: o que foi e tipo de custo').waitFor(); await p.getByRole('button', { name: 'Completar Bar do Ze' }).click();
  const quantos = await p.evaluate(() => T.transacoes.filter((t) => t.descricao === 'BAR DO ZE').length);
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Marque para quais lançamentos vale.').waitFor(); assert.equal((await doBar()).length, 0);
  await li.locator('.escolhas input').first().check(); await li.getByLabel('O que foi').fill('Jantar'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Falta informar: tipo de custo.').waitFor();
  assert.deepEqual(await tagsNa(li), ['Diversão']); await tags(li, ['Passeios']); await li.getByLabel('Tipo de custo').selectOption('Variável'); await li.getByText('Tudo informado').waitFor(); await semRolagem(p, 'Completar'); await fotos(p, 'completar');
  // A ligação falha uma vez: o gasto criado sai, e repetir grava um só.
  await p.evaluate(() => { const a = T.gastos, f = a.push; a.push = function (...x) { a.push = f; for (const l of x) Object.defineProperty(l, 'transacao_id', { configurable: true, set() { throw new Error('caiu'); }, get() { return null; } }); return f.apply(a, x); }; });
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText(/Não consegui salvar um lançamento/).waitFor(); assert.equal((await doBar()).length, 0);
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Lançamento completo.').waitFor();
  const [g, ...mais] = await doBar(); assert.equal(mais.length, 0); assert.deepEqual([g.descricao, g.categoria, g.subcategoria, g.tipo_custo, g.pagador, g.instituicao], ['Jantar', 'Diversão', 'Passeios', 'Variável', 'Caio', 'Nubank']); assert.ok(await p.evaluate((x) => { const t = T.transacoes.find((y) => y.id === x.transacao_id); return t.descricao === 'BAR DO ZE' && t.valor === x.valor_unitario && t.data === x.data; }, g));
  await p.getByRole('button', { name: 'Completar Bar do Ze' }).click(); await li.locator('.escolhas input').first().check(); await li.getByRole('button', { name: 'Não sei o que é' }).click(); await p.getByText('Retirados por dúvida (1)').click();
  assert.equal(await p.evaluate(() => T.transacoes.filter((t) => t.motivo === 'Não sei o que é' && t.tipo === 'gasto').length), 1); await p.getByRole('button', { name: 'Voltar BAR DO ZE' }).click(); await p.getByText('Retirados por dúvida').waitFor({ state: 'detached' });
  await p.getByRole('button', { name: 'Completar Bar do Ze' }).click(); await li.getByLabel(/^Todos os/).check(); await li.getByRole('button', { name: /^Usar Diversão, Passeios, custo variável/ }).click(); await li.getByLabel('O que foi').fill('Jantar'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText(/lançamentos completos/).waitFor();
  const todos = await doBar(); assert.ok(todos.length >= 12 && todos.length <= quantos); assert.equal(new Set(todos.map((x) => x.transacao_id)).size, todos.length);
  assert.deepEqual(g.tags, ['Diversão', 'Passeios']);
};
// Aluguel com IPTU e, às vezes, multa: separa em lote com valores diferentes, liga o que já estava anotado e soma à parte nas Métricas.
const dividir = async (p) => {
  await p.evaluate(() => { const h = new Date(), d = (n) => new Date(h - n * 864e5).toISOString().slice(0, 10), t = (id, n, valor) => T.transacoes.push({ id, controle_id: 'c1', origem: 'extrato', data: d(n), descricao: 'CASA AZUL IMOVEIS', valor, tipo: 'gasto', conferir: false, pagador: 'Caio', instituicao: 'Nubank' });
    t('r1', 5, 1250); t('r2', 35, 1100); t('r3', 65, 1100); t('r4', 95, 1000); t('r5', 125, 1077);
    T.gastos.push({ id: 'anotado', controle_id: 'c1', data: d(70), local: 'Casa Azul Imoveis', descricao: 'Aluguel anotado', quantidade: 1, medida: 'UN', valor_unitario: 1000, desconto_total: 0, valor_total: 1000, tipo_custo: 'Fixo', categoria: 'Moradia', subcategoria: 'Aluguel', fonte: 'planilha' }); });
  await aba(p, 'Resumo'); await p.evaluate(() => T.regras_categoria.push({ controle_id: 'c1', texto: 'zzz', categoria: 'Outros' }));
  // Qualquer gravação recarrega a lista.
  await aba(p, 'Plano'); await p.getByRole('button', { name: 'Editar meta Viagem' }).click(); await p.getByRole('button', { name: 'Salvar' }).click(); await p.waitForTimeout(300); await aba(p, 'Conferir');
  const li = p.locator('.categorizar li').filter({ hasText: /casa azul/i }).first(), doLugar = () => p.evaluate(() => T.gastos.filter((g) => /^casa azul/i.test(g.local)).map((g) => [g.transacao_id, g.descricao, g.valor_total, g.categoria, g.subcategoria, g.tipo_custo, g.id]));
  await li.getByRole('button', { name: /^Completar/ }).click(); await li.getByLabel(/^Todos os/).check();
  // Marca só alguns: pelo valor, ou um a um.
  await li.getByRole('button', { name: 'Só os 2 de R$ 1.100,00' }).click(); await li.getByText('2 de 5 marcados, R$ 2.200,00').waitFor(); await li.locator('.escolhas input').first().check(); await li.getByText('3 de 5 marcados, R$ 3.450,00').waitFor(); await semRolagem(p, 'Marcar vários'); await fotos(p, 'marcar'); await li.getByLabel(/^Todos os/).check(); await li.getByText(/^5 de 5 marcados/).waitFor();
  await li.getByLabel('O que foi').fill('Aluguel'); await tags(li, ['Moradia', 'Aluguel']); await li.getByLabel('Tipo de custo').selectOption('Fixo');
  await li.getByRole('button', { name: 'Separar IPTU' }).click(); await li.getByRole('button', { name: 'Separar multa' }).click();
  const parte = (n) => li.locator('fieldset.parte').nth(n);
  assert.equal(await li.getByLabel('Valor do item principal (R$)').inputValue(), '1000,00'); await parte(0).getByLabel('Valor (R$)').fill('100'); await parte(1).getByLabel('Valor (R$)').fill('15');
  await li.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('O item 3 não entra em nenhum pagamento. Confira o valor.').waitFor(); assert.equal((await doLugar()).length, 1);
  await parte(1).getByLabel('Valor (R$)').fill('150'); await li.getByText('Aluguel R$ 1.000,00 + IPTU R$ 100,00 + Multa por atraso R$ 150,00').waitFor(); await li.getByText('2 pagamentos, R$ 1.100,00').waitFor(); await li.getByText('Não fecha com estes itens').waitFor(); await li.getByText(/já estava anotado e será ligado/).waitFor();
  await semRolagem(p, 'Separar itens'); await fotos(p, 'separar');
  await li.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('4 lançamentos completos. Um não fechou com os itens e continua na lista.').waitFor();
  const gs = await doLugar(), de = (t) => gs.filter((g) => g[0] === t).map((g) => [g[1], g[2]]).sort((a, b) => b[1] - a[1]);
  assert.deepEqual(de('r1'), [['Aluguel', 1000], ['Multa por atraso', 150], ['IPTU', 100]]); assert.deepEqual(de('r2'), [['Aluguel', 1000], ['IPTU', 100]]); assert.deepEqual(de('r3'), [['Aluguel anotado', 1000], ['IPTU', 100]]); assert.deepEqual(de('r4'), [['Aluguel', 1000]]); assert.deepEqual(de('r5'), []);
  assert.deepEqual(gs.find((g) => g[1] === 'Multa por atraso').slice(3, 6), ['Juros e tarifas', 'Multa por atraso', 'Variável']);
  // Um pagamento só: o principal fica com o que sobra.
  await li.getByRole('button', { name: /^Completar/ }).click(); await li.getByRole('button', { name: 'Separar multa' }).click(); await parte(0).getByLabel('Valor (R$)').fill('77'); assert.equal(await li.getByLabel('Valor do item principal (R$)').inputValue(), '1000,00'); await parte(0).getByRole('button', { name: 'Tirar o item 2' }).click(); assert.equal(await li.locator('fieldset.parte').count(), 0);
  await aba(p, 'Métricas'); await p.getByRole('button', { name: 'Vida toda' }).click(); const t = p.locator('.por-tag');
  // Imposto reúne o IPTU, que também é Moradia. Outra tag estreita, e o botão abre a lista já filtrada.
  assert.deepEqual(await tagsNa(t), ['Imposto']); assert.match(await t.innerText(), /Gastos\s*R\$\s300,00\s*3 lançamentos/); await t.getByRole('button', { name: /^Moradia/ }).click(); assert.deepEqual(await tagsNa(t), ['Imposto', 'Moradia']); await semRolagem(p, 'Por tag');
  await t.getByRole('button', { name: 'Ver os gastos' }).click(); await p.getByText('3 lançamentos').waitFor(); assert.deepEqual(await tagsNa(p.locator('.filtro-tags')), ['Imposto', 'Moradia']); await aba(p, 'Métricas'); const m = p.locator('.multas'); assert.match(await m.innerText(), /Multas por atraso\s*R\$\s150,00[\s\S]*IPTU\s*R\$\s300,00/); await m.getByText('Ver IPTU').click(); await semRolagem(p, 'Multas'); await fotos(p, 'multas'); await aba(p, 'Conferir');
};
// Ganhos do extrato: as grafias da mesma pessoa ficam juntas, sem subcategoria e sem criar regra.
const completarGanhos = async (p) => {
  const li = p.locator('.categorizar li').filter({ hasText: 'Dora Exemplo' }).first(), regras = await p.evaluate(() => T.regras_categoria.length), da = () => p.evaluate(() => T.ganhos.filter((g) => /^dora exemplo$/i.test(g.local)));
  await li.getByText('Falta informar: o que foi, ao menos uma tag e tipo de ganho').waitFor(); await li.getByText('3 vezes').waitFor(); await li.getByRole('button', { name: 'Completar Dora Exemplo' }).click();
  await li.locator('.escolhas input').first().check(); await li.getByLabel('O que foi').fill('Ajuda nas contas'); await li.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Falta informar: ao menos uma tag e tipo de ganho.').waitFor(); assert.equal((await da()).length, 0);
  await tags(li, ['Família']); await li.getByLabel('Tipo de ganho').selectOption('Variável'); await li.getByText('Tudo informado').waitFor(); await semRolagem(p, 'Completar ganho'); await fotos(p, 'completar-ganho');
  await li.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Lançamento completo.').waitFor(); const [g] = await da(); assert.deepEqual([g.descricao, g.categoria, g.tipo_ganho, g.valor, 'subcategoria' in g], ['Ajuda nas contas', 'Família', 'Variável', 30, false]); assert.ok(g.transacao_id.startsWith('dora'));
  await li.getByRole('button', { name: 'Completar Dora Exemplo' }).click(); await li.locator('.escolhas input').first().check(); await li.getByRole('button', { name: 'Não sei o que é' }).click(); await p.getByText('Retirados por dúvida (1)').click(); await p.getByText('R$ 20,00 recebidos').waitFor(); await p.getByRole('button', { name: /^Voltar Transfer/ }).click();
  await p.getByText('Retirados por dúvida').waitFor({ state: 'detached' }); await li.getByRole('button', { name: 'Completar Dora Exemplo' }).click(); await li.getByLabel(/^Todos os/).check(); await li.getByRole('button', { name: /^Usar Família, ganho variável/ }).click(); await li.getByLabel('O que foi').fill('Ajuda nas contas'); await li.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('2 lançamentos completos.').waitFor();
  assert.equal((await da()).length, 3); assert.equal(await p.evaluate(() => T.regras_categoria.length), regras); assert.equal(await p.locator('.categorizar li').filter({ hasText: 'Dora Exemplo' }).count(), 0);
};
try {
  const [p, e] = await abrir('dono', 1200); await p.evaluate(encher); p.setDefaultTimeout(8000);
  await aba(p, 'Pessoas'); await p.evaluate(() => { T.bens.push(); }); await aba(p, 'Plano');
  // Um salvamento qualquer recarrega os dados inventados.
  await p.getByRole('button', { name: 'Nova meta' }).click(); await p.getByLabel('Nome').fill('Viagem'); await p.getByLabel('Quanto precisa').fill('3.000,00'); await p.getByLabel('Já guardado').fill('750'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('R$ 750,00 de R$ 3.000,00').waitFor();
  assert.equal(await p.evaluate(() => T.metas[0].valor), 3000);

  await aba(p, 'Painel'); await p.getByRole('heading', { name: 'Ganhos e gastos' }).waitFor(); assert.ok(await p.locator('.quadro svg').count() >= 3); await semRolagem(p, 'Painel'); await fotos(p, 'painel');
  // Dica pelo teclado e pelo mouse, e a tabela de cada gráfico.
  const q = p.locator('.quadro').first(); await q.focus(); await p.keyboard.press('ArrowRight'); await q.locator('.dica').waitFor(); assert.match(await q.locator('.dica').innerText(), /Ganhos[\s\S]*Gastos/); if (pasta) await q.screenshot({ path: `${pasta}/dica.png` }); await p.keyboard.press('Escape'); assert.ok(await q.locator('.dica').isHidden());
  await q.hover(); await q.locator('.dica').waitFor(); await p.getByText('Ver em tabela').first().click(); await p.getByRole('columnheader', { name: 'Sobra' }).waitFor();
  await p.getByRole('button', { name: 'Este mês', exact: true }).click(); assert.equal(await p.getByRole('button', { name: 'Este mês', exact: true }).getAttribute('aria-pressed'), 'true');
  await p.getByRole('button', { name: 'Escolher datas' }).click(); await p.getByLabel('De', { exact: true }).waitFor(); await p.getByRole('button', { name: '12 meses' }).click();
  // Todas as tags no lugar da principal.
  await p.getByRole('button', { name: 'Todas as tags', exact: true }).click(); await p.getByRole('heading', { name: 'Todas as tags mês a mês' }).waitFor(); await semRolagem(p, 'Todas as tags'); await p.getByRole('button', { name: 'Tag principal', exact: true }).click();
  // Uma tag abre os gastos já filtrados.
  await p.getByRole('button', { name: /Alimentação/ }).first().click(); await p.getByRole('heading', { name: 'Gastos', exact: true }).waitFor(); assert.deepEqual(await tagsNa(p.locator('.filtro-tags')), ['Alimentação']); assert.ok(await p.getByLabel('Só quando é a tag principal').isChecked()); assert.equal(await p.getByText('Gasolina').count(), 0); await semRolagem(p, 'Gastos'); await fotos(p, 'filtros');
  await p.getByRole('button', { name: 'Limpar filtros' }).click(); await p.getByText('Gasolina').first().waitFor();

  await aba(p, 'Conferir'); await p.getByRole('heading', { name: 'Gastos incompletos' }).waitFor(); await semRolagem(p, 'Conferir'); await fotos(p, 'categorias');
  await p.getByRole('button', { name: /^Aceitar 1 sugestão/ }).click(); await p.waitForFunction(() => T.regras_categoria.some((r) => r.categoria === 'Transporte'));
  await p.getByLabel(/^Tag de Bar do Ze/i).selectOption('Diversão'); await p.getByText('Regras salvas (2)').waitFor(); assert.equal(await p.getByLabel(/^Tag de Bar do Ze/i).inputValue(), 'Diversão');
  await completar(p); await completarGanhos(p); await dividir(p);

  await aba(p, 'Orçamento'); await p.getByRole('button', { name: 'Ver sugestões' }).click(); await p.getByLabel('Limite de Alimentação').fill('100'); await p.getByRole('button', { name: 'Usar estes limites' }).click(); await p.getByText('Passou do limite').first().waitFor(); assert.ok(await p.evaluate(() => T.orcamentos.length >= 3)); await semRolagem(p, 'Orçamento'); await fotos(p, 'orcamento');
  await aba(p, 'Recorrentes'); await p.getByRole('heading', { name: /Assinaturas/ }).waitFor(); await p.getByText('Subiu de R$ 44,90 para R$ 59,90').waitFor(); await semRolagem(p, 'Recorrentes'); await fotos(p, 'recorrentes');
  await p.getByRole('button', { name: /^Ocultar Netflix/i }).click(); await p.getByText('Ocultos (1)').click(); await p.getByRole('button', { name: /^Mostrar Netflix/i }).click(); await p.getByText('Ocultos (1)').waitFor({ state: 'detached' });

  await aba(p, 'Plano'); await p.getByRole('button', { name: 'Adicionar conta ou bem' }).click(); await p.getByLabel('Nome').fill('Poupança'); await p.getByLabel('Valor (R$)').fill('2.500,00'); await p.getByLabel('Faz parte da reserva de emergência').check(); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Poupança').waitFor();
  assert.deepEqual(await p.evaluate(() => [T.bens[0].reserva, T.saldos[0].valor, T.saldos[0].bem_id === T.bens[0].id]), [true, 2500, true]);
  await p.evaluate(() => { const b = T.bens[0].id; for (let i = 1; i < 9; i++) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); T.saldos.push({ bem_id: b, controle_id: 'c1', data: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`, valor: 2500 - i * 220 }); } });
  await p.getByRole('button', { name: 'Editar meta Viagem' }).click(); await p.getByLabel('Prazo').fill(`${new Date().getFullYear() + 1}-06-30`); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Evolução, sem contar').waitFor(); await semRolagem(p, 'Plano'); await fotos(p, 'plano');

  await aba(p, 'Dívidas'); await p.getByRole('button', { name: 'Lançar dívida' }).click(); await p.getByLabel('Quem deve').fill('Bia'); await p.locator('[name=credor]').fill('Financeira Exemplo'); await p.locator('dialog [name=valor]').fill('1000'); await p.getByLabel('Juros por mês').fill('2'); await p.getByLabel('Quanto paga por mês').fill('100'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.waitForFunction(() => T.dividas[0]?.juros_mes === 2 && T.dividas[0].parcela_mes === 100);
  await aba(p, 'Plano'); await p.getByText(/Acaba em 12 meses/).waitFor();

  await aba(p, 'Painel'); await p.evaluate(() => { LER.unshift(() => ({ resposta: 'Alimentação pesa mais.\n\n- Mercado: R$ 900' })); }); await p.getByRole('button', { name: 'Perguntar à IA' }).click(); await p.getByRole('button', { name: 'Onde consigo economizar mais?' }).click(); await p.getByRole('button', { name: 'Perguntar', exact: true }).click(); await p.getByText('Alimentação pesa mais.').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/perguntar.png` });
  const [nome, corpo] = await p.evaluate(() => R.at(-1)); assert.equal(nome, 'perguntar'); assert.ok(JSON.stringify(corpo).length < 20000); assert.ok(!JSON.stringify(corpo).includes('Bia')); await p.getByRole('button', { name: 'Fechar' }).click();

  const ofx = Buffer.from('OFXHEADER:100\n<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20200305<TRNAMT>-12.34<FITID>f1<MEMO>LOJA X</STMTTRN></BANKTRANLIST></OFX>');
  { const texto = '1 registros novos'; await aba(p, 'Importar'); await p.getByLabel('Arquivos').setInputFiles({ name: 'e.ofx', mimeType: 'text/plain', buffer: ofx }); await p.locator('[name=instituicao]').fill('Banco Exemplo'); if (pasta) await p.screenshot({ path: `${pasta}/importar.png` }); await p.locator('main').getByRole('button', { name: 'Importar' }).click(); await p.getByText(texto).waitFor(); }
  assert.deepEqual(await p.evaluate(() => { const x = T.transacoes.at(-1); return [x.valor, x.instituicao, x.tipo]; }), [12.34, 'Banco Exemplo', 'gasto']);
  assert.deepEqual(e, []);
  const [l] = await abrir('leitor', 390); await aba(l, 'Painel'); assert.equal(await l.getByRole('button', { name: 'Perguntar à IA' }).count(), 0); await aba(l, 'Orçamento'); assert.equal(await l.getByRole('button', { name: /limite|sugest/i }).count(), 0); await aba(l, 'Plano'); assert.equal(await l.getByRole('button', { name: /Nova meta|Adicionar/ }).count(), 0);
  console.log('painel ok');
} finally { await nav.close(); srv.close(); }
