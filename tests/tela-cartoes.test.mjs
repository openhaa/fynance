// Ícones e cartões por tag, olho, sininho, lista por tag, cartões de crédito e mês da fatura. Uso: node tests/tela-cartoes.test.mjs [pasta-de-imagens]
import assert from 'node:assert/strict'; import { aba, abrir, nav, pasta, srv } from './navegador.mjs';

// Dados inventados, sempre em volta de hoje.
const encher = () => {
  const c = 'c1', T = window.T, hoje = new Date(), iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, ha = (n) => iso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - n)), mes = (i, x) => iso(new Date(hoje.getFullYear(), hoje.getMonth() - i, x)); let n = 0;
  T.gastos = []; T.ganhos = []; T.transacoes = [];
  const g = (data, local, descricao, valor, categoria, pagamento, instituicao, x = {}) => T.gastos.push({ id: `p${++n}`, controle_id: c, data, local, descricao, quantidade: 1, medida: 'UN', valor_unitario: valor, desconto_total: 0, valor_total: valor, tipo_custo: 'Variável', categoria, subcategoria: null, tags: [categoria], pagador: 'Bia', instituicao, pagamento, ...x });
  const t = (data, descricao, valor, instituicao = 'Nubank', origem = 'fatura') => T.transacoes.push({ id: `p${++n}`, controle_id: c, origem, data, descricao, valor, tipo: 'gasto', conferir: false, pagador: 'Bia', instituicao });
  for (let i = 5; i >= 0; i--) {
    const d = (x) => mes(i, x); T.ganhos.push({ id: `p${++n}`, controle_id: c, data: d(1), local: 'Empresa', descricao: 'Salário', categoria: 'Salário', tags: ['Salário'], tipo_ganho: 'Fixo', valor: 5200 });
    g(d(1), 'Imobiliária', 'Aluguel', 1400, 'Moradia', 'Pix', 'Itaú'); g(d(1), 'Mercado Azul', 'Compras do mês', 520 + i * 30, 'Alimentação', 'Crédito', 'Nubank'); g(d(1), 'Posto Sul', 'Gasolina', i ? 180 : 420, 'Transporte', 'Crédito', 'Nubank'); g(d(1), 'Drogaria Luz', 'Remédio', 75, 'Saúde', 'Débito', 'Itaú'); g(d(1), 'Cantina Sol', 'Almoço', 160, 'Restaurante', 'Crédito', 'C6 Bank'); g(d(1), 'Pet Feliz', 'Ração', 110, 'Pets', 'Pix', 'Itaú'); g(d(1), 'Streaming', 'Filmes', 44.9, 'Assinaturas', 'Crédito', 'C6 Bank'); g(d(1), 'Livraria', 'Livro', 60, 'Educação', 'Dinheiro', null);
  }
  t(ha(0), 'LOJA BOA - Parcela 2/6', 89.9); t(ha(0), 'OTICA CLARA - Parcela 3/10', 39.5, 'C6 Bank'); t(ha(1), 'PADARIA DO ZE', 22.5); t(ha(1), 'PADARIA DO ZE', 22.5); g(ha(0), 'Banco', 'Juros do cartão', 18.4, 'Juros e tarifas', 'Crédito', 'Nubank');
  T.contas = [{ controle_id: c, pessoa: 'Bia', instituicao: 'Nubank', vencimento: 13, fechamento: 6 }, { controle_id: c, pessoa: 'Bia', instituicao: 'C6 Bank' }, { controle_id: c, pessoa: 'Bia', instituicao: 'Itaú' }];
  T.ligacoes_banco = [{ id: 'l1', controle_id: c, ativa: true, pagador: 'Bia', instituicao: 'Itaú', situacao: 'LOGIN_ERROR', tentado_em: new Date().toISOString(), coletado_em: new Date().toISOString(), faturas: [] }];
  // Qualquer gravação recarrega; aqui basta trocar uma linha.
};
const largura = async (p, w) => p.setViewportSize({ width: w, height: 800 });
const conferirTela = async (p, nome) => { for (const w of [390, 1200]) { await largura(p, w); await p.waitForTimeout(80); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${nome}, ${w}`); } if (!pasta) return;
  for (const t of ['claro', 'escuro']) for (const w of [390, 1200]) { await largura(p, w); await p.evaluate((x) => TEMA.definir(x), t); await p.waitForTimeout(150); await p.screenshot({ path: `${pasta}/${nome}-${t}-${w}.png`, fullPage: !(await p.locator('dialog[open]').count()) }); } await largura(p, 1200); };
try {
  const [p, erros] = await abrir('dono', 1200); await p.evaluate(encher);
  // Salvar os dias da fatura recarrega tudo, com os dados novos.
  await aba(p, 'Pessoas'); await p.getByLabel('De quem', { exact: true }).fill('Bia'); await p.getByLabel('Instituição').fill('PicPay'); await p.getByRole('button', { name: 'Adicionar' }).click(); await p.waitForTimeout(300);

  // Painel: cartões por tag com ícone, meio de pagamento e filtro por banco.
  await aba(p, 'Painel'); const cartao = p.locator('.cartoes-tag li').filter({ hasText: 'Transporte' }); await cartao.getByText(/6 compras/).waitFor();
  assert.ok(await cartao.locator('img').evaluate((i) => i.decode().then(() => i.naturalWidth > 0 && /transporte\.webp$/.test(i.src)))); await p.getByRole('heading', { name: 'Cartão ou conta' }).waitFor(); await conferirTela(p, 'painel-tags');
  await p.locator('[name=p-banco]').selectOption('Itaú'); assert.equal(await p.locator('.cartoes-tag li').filter({ hasText: 'Transporte' }).count(), 0); assert.equal(await p.locator('.cartoes-tag li').count(), 3);
  await p.locator('.cartoes-tag li').filter({ hasText: 'Pets' }).getByRole('button').click(); await p.getByText('6 lançamentos').waitFor(); await aba(p, 'Painel'); await p.locator('[name=p-banco]').selectOption('');

  // Mês da fatura: só muda enquanto está escolhido.
  const total = () => p.locator('.cartoes-numero .numero').nth(1).locator('b').textContent(), normal = await total();
  await p.getByLabel('Contar as compras do cartão').selectOption('fatura'); await p.getByText(/contam no mês em que a fatura vence/).waitFor(); assert.notEqual(await total(), normal); await p.getByLabel('Contar as compras do cartão').selectOption(''); assert.equal(await total(), normal);

  // Gastos por tag, abertos ao toque.
  await aba(p, 'Resumo'); await aba(p, 'Gastos'); await p.getByRole('button', { name: 'Por tag' }).click(); const grupo = p.locator('.grupo-tag').filter({ hasText: 'Moradia' }); assert.equal(await grupo.locator('li').count(), 0);
  await grupo.locator('summary').click(); await grupo.getByText('Aluguel').waitFor(); await conferirTela(p, 'gastos-tag'); await grupo.getByRole('button', { name: 'Editar Aluguel' }).click(); await p.getByRole('button', { name: 'Fechar' }).click(); await p.getByRole('button', { name: 'Por dia' }).click(); await p.locator('.dia h2').first().waitFor();

  // Cartões: dias da fatura, parcelas que vêm e compras da fatura.
  await aba(p, 'Cartões'); assert.equal(await p.locator('.cartao-credito').count(), 2); await p.getByText('Informe o vencimento no lápis').waitFor();
  await p.getByRole('button', { name: 'Mudar os dias da fatura do C6 Bank de Bia' }).click(); await p.getByLabel('Dia do fechamento').fill('6'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Informe o dia do vencimento.').waitFor(); await p.getByLabel('Dia do vencimento').fill('13');
  await p.evaluate(() => { const l = T.contas, f = l.push; l.push = (...x) => { for (const y of x) { const v = l.find((c) => c.pessoa === y.pessoa && c.instituicao === y.instituicao); if (v) Object.assign(v, y); else f.call(l, y); } }; });
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Dias da fatura salvos.').waitFor(); await p.getByText('Informe o vencimento no lápis').waitFor({ state: 'detached' }); await p.locator('.proxima-fatura').getByText('parcela 3/6').waitFor(); await p.locator('.proxima-fatura').getByText('parcela 4/10').waitFor(); await conferirTela(p, 'cartoes');
  await p.locator('.banco-nubank .valor-cartao').click(); await p.getByText('Filtros (5)').waitFor(); assert.equal(await p.getByLabel('Pago com').inputValue(), 'fatura');

  // Sininho: conta o que é novo, abre o assunto e zera depois de visto.
  const sino = p.locator('header .sino'); assert.match(await sino.getAttribute('aria-label'), /\d+ novos/); await sino.click(); const avisos = p.locator('.avisos'); await avisos.getByText('Reconecte o Itaú').waitFor(); await avisos.getByText('Possível cobrança repetida').waitFor(); await avisos.getByText(/em juros e tarifas/).waitFor(); await conferirTela(p, 'avisos');
  await avisos.getByRole('button', { name: /cobrança repetida/ }).click(); await p.getByText('2 lançamentos').waitFor(); assert.equal(await sino.getAttribute('aria-label'), 'Avisos e dicas');
  await sino.click(); await avisos.getByRole('button', { name: /Reconecte o Itaú/ }).click(); await p.locator('main').getByText('Reconecte o Itaú').waitFor();

  // Olho: nenhum valor sobra em nenhuma tela, e a escolha continua depois de recarregar.
  await p.getByRole('button', { name: 'Esconder os valores' }).click();
  for (const a of ['Resumo', 'Painel', 'Gastos', 'Cartões', 'Ganhos', 'Recorrentes', 'Plano', 'Orçamento', 'Dívidas', 'Métricas', 'Importar']) { await aba(p, a); await p.waitForTimeout(60); const vaza = await p.evaluate(() => { const m = document.querySelector('main'), t = [m.textContent, ...[...m.querySelectorAll('[aria-label],[title]')].flatMap((x) => [x.getAttribute('aria-label') || '', x.title])].join(' '); return t.match(/R\$\s?\d[\d.,]*/); }); assert.equal(vaza, null, `valor à mostra em ${a}`); }
  await aba(p, 'Resumo'); await conferirTela(p, 'olho'); assert.equal(await p.evaluate(() => localStorage.getItem('fynance-oculto')), 'sim'); await p.getByRole('button', { name: 'Mostrar os valores' }).click(); assert.match(await p.locator('.saldo b').textContent(), /\d/);
  assert.deepEqual(erros.filter((e) => !/400/.test(e)), []); console.log('cartões ok');
} finally { await nav.close(); srv.close(); }
