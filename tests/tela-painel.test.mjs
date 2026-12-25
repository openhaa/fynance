// Painel, Orçamento, Recorrentes, Plano, categorias e importação. Uso: node tests/tela-painel.test.mjs [pasta-de-imagens]
import assert from 'node:assert/strict'; import { aba, abrir, nav, pasta, srv } from './navegador.mjs';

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
  }
};
const fotos = async (p, nome) => { if (!pasta) return; for (const t of ['claro', 'escuro']) for (const w of [390, 1200]) { await p.setViewportSize({ width: w, height: 800 }); await p.evaluate((x) => TEMA.definir(x), t); await p.waitForTimeout(150); await p.screenshot({ path: `${pasta}/${nome}-${t}-${w}.png`, fullPage: true }); } await p.setViewportSize({ width: 1200, height: 800 }); };
const semRolagem = async (p, nome) => { await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(80); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${nome}`); await p.setViewportSize({ width: 1200, height: 800 }); };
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
  // Uma categoria abre os gastos já filtrados.
  await p.getByRole('button', { name: /Alimentação/ }).first().click(); await p.getByRole('heading', { name: 'Gastos', exact: true }).waitFor(); assert.equal(await p.locator('[name=f-categoria]').inputValue(), 'Alimentação'); assert.equal(await p.getByText('Gasolina').count(), 0); await semRolagem(p, 'Gastos'); await fotos(p, 'filtros');
  await p.getByRole('button', { name: 'Limpar filtros' }).click(); await p.getByText('Gasolina').first().waitFor();

  await aba(p, 'Conferir'); await p.getByRole('heading', { name: 'Lugares sem categoria' }).waitFor(); await semRolagem(p, 'Conferir'); await fotos(p, 'categorias');
  await p.getByRole('button', { name: /^Aceitar 1 sugestão/ }).click(); await p.waitForFunction(() => T.regras_categoria.some((r) => r.categoria === 'Transporte'));
  await p.getByLabel(/^Categoria de Bar do Ze/i).selectOption('Diversão'); await p.getByText('Regras salvas (2)').waitFor(); assert.equal(await p.getByLabel(/^Categoria de Bar do Ze/i).count(), 0);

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
