// Percorre as telas com um Supabase falso em memória. Uso: node tests/tela.test.mjs [pasta-de-imagens]
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import { aba, abrir, chaveQR, tags, tagsNa, montarChave, nav, pasta, srv, textoQR } from './navegador.mjs';
try {
  const [p, e] = await abrir('dono', 390);
  await p.getByText('sem os itens').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/resumo.png` });
  await aba(p, 'Gastos'); await p.getByText('Arroz <b>5kg</b>').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/gastos.png` });
  await p.getByRole('button', { name: 'Lançar gasto' }).click();
  await p.getByLabel('Local ou CNPJ').fill('Feira'); await p.getByLabel('Item').fill('Pão'); await p.getByLabel('Item').blur();
  assert.deepEqual(await tagsNa(p), ['Alimentação']);
  // Quantas tags quiser: IPTU traz Imposto junto, a grafia já usada vale, a repetida não entra e qualquer uma pode ser a principal.
  await tags(p, ['Moradia', 'iptu', 'IPTU'], true); assert.deepEqual(await tagsNa(p), ['Moradia', 'IPTU', 'Imposto']); await p.getByRole('button', { name: 'Usar Imposto como principal' }).click(); assert.deepEqual(await tagsNa(p), ['Imposto', 'Moradia', 'IPTU']);
  await p.getByRole('button', { name: 'Tirar a tag Imposto' }).click(); await tags(p, ['Balsa da ilha']); assert.deepEqual(await tagsNa(p), ['Moradia', 'IPTU', 'Balsa da ilha']); await tags(p, ['Alimentação', 'Básico'], true);
  await p.getByLabel('Quantidade').fill('0,5'); await p.getByLabel('Valor unitário').fill('12,40'); await p.getByText('Total: R$ 6,20').waitFor();
  if (pasta) await p.screenshot({ path: `${pasta}/lancar.png` });
  // As instituições seguem quem pagou.
  await p.getByLabel('Quem pagou').selectOption('Bia'); assert.deepEqual(await p.getByLabel('Por qual instituição').locator('option').allTextContents(), ['Não informada', 'Itaú', 'Outro nome…']); await p.getByLabel('Por qual instituição').selectOption('Itaú');
  if (pasta) await p.screenshot({ path: `${pasta}/pagou.png` });
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Feira · Bia, Itaú').waitFor(); await p.getByText('3 lançamentos').or(p.getByText('4 lançamentos')).waitFor();
  assert.equal(await p.evaluate(() => T.gastos.at(-1).quantidade), 0.5); assert.ok(await p.evaluate(() => R.some((r) => r[0] === 'cruzar')));
  // Pagamento dividido: a última parte recebe o que falta, e a soma precisa fechar.
  await p.getByRole('button', { name: /Editar Arroz/ }).click(); await p.getByRole('button', { name: 'Dividir pagamento' }).click();
  const parte = (n) => p.getByRole('group', { name: `Pagamento ${n}` });
  await parte(1).getByLabel('Forma').selectOption('Dinheiro'); await parte(1).getByLabel('Valor').fill('8,50'); assert.equal(await parte(2).getByLabel('Valor').inputValue(), '11,50'); assert.ok(await parte(1).getByLabel('Por qual instituição').isHidden());
  await parte(2).getByLabel('Quem pagou').selectOption('Caio'); await parte(2).getByLabel('Por qual instituição').selectOption('Nubank'); await parte(2).getByLabel('Valor').fill('10');
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Os pagamentos somam R$ 18,50').waitFor(); await parte(2).getByLabel('Valor').fill('11,5'); await p.getByText('As partes fecham').scrollIntoViewIfNeeded(); if (pasta) await p.screenshot({ path: `${pasta}/dividir.png` });
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Mercado · Dinheiro + Crédito Nubank').waitFor(); assert.deepEqual(await p.evaluate(() => T.pagamentos.map((x) => [x.forma, x.pagador, x.instituicao, x.valor, x.parcelas])), [['Dinheiro', null, null, 8.5, 1], ['Crédito', 'Caio', 'Nubank', 11.5, 1]]);
  await p.getByRole('button', { name: /Editar Arroz/ }).click(); assert.equal(await parte(2).getByLabel('Valor').inputValue(), '11,50'); await p.getByRole('button', { name: 'Foi um pagamento só' }).click(); await p.getByRole('button', { name: 'Salvar' }).click(); await p.waitForFunction(() => !T.pagamentos.length);
  await p.getByRole('button', { name: /Editar Arroz/ }).click(); await p.getByRole('button', { name: 'Apagar' }).click(); await p.getByRole('button', { name: 'Apagar de vez?' }).click();
  await p.waitForFunction(() => !T.gastos.some((g) => g.id === 'g1'));
  await aba(p, 'Métricas'); await p.getByRole('button', { name: 'Vida toda' }).click(); await p.getByText('Itens mais comprados').waitFor();
  await p.locator('.metricas .ranking').first().getByRole('button').first().click(); await p.getByText('Menor preço').waitFor(); await p.getByRole('button', { name: 'Fechar' }).click();
  await p.getByLabel('Buscar item').fill('pao'); await p.getByRole('button', { name: 'Ver preços de Pão' }).click(); await p.getByText('Evolução do preço').waitFor();
  await p.locator('svg.grafico').focus(); await p.keyboard.press('ArrowLeft'); assert.match(await p.locator('.leitura').innerText(), /R\$/); await p.getByRole('button', { name: 'Fechar' }).click();
  await p.evaluate(() => { const [x] = T.controles, d = T.gastos[0].data; T.transacoes.push({ id: 't8', controle_id: x.id, origem: 'extrato', data: d, descricao: 'Transferência recebida - BIA', valor: 60, tipo: 'ganho' }, { id: 't9', controle_id: x.id, origem: 'fatura', data: d, descricao: 'LOJA RP', valor: 59.4, tipo: 'gasto', pagador: 'Caio', instituicao: 'Nubank' });
    T.ganhos.push({ id: 'h8', controle_id: x.id, data: d, local: 'Bia', descricao: 'Ajuda', categoria: 'Família', tipo_ganho: 'Variável', valor: 60, transacao_id: 't8' }); SUG.push({ transferencia_id: 't8', data: d, valor: 60, pessoa: 'Bia', compra_id: 't9', compra_data: d, compra_local: 'LOJA RP', compra_valor: 59.4, compra_origem: 'fatura' }); });
  await aba(p, 'Conferir'); await p.getByLabel('Corresponde a').selectOption({ index: 1 }); await p.getByRole('button', { name: 'Confirmar' }).click();
  await p.waitForFunction(() => T.gastos.find((g) => g.id === 'g2').transacao_id === 't1');
  // Dinheiro de outra pessoa: confirma, a compra muda de nome e o ganho some; dá para desfazer.
  await p.getByText('Bia transferiu').waitFor(); await p.getByRole('heading', { name: 'Possíveis repetidos' }).waitFor({ state: 'detached' }); if (pasta) await p.screenshot({ path: `${pasta}/repasse.png` });
  // A compra mostra tudo o que falta. Preenchida pela metade, não confirma; completa, grava o gasto junto com o par.
  await p.getByText('Falta informar: o que foi, ao menos uma tag e tipo de custo').waitFor(); const cartao = p.locator('.conferencias > li').first(); await cartao.getByLabel('O que foi').fill('Tênis'); await p.getByRole('button', { name: 'Confirmar' }).click(); await p.getByText('Falta informar: ao menos uma tag e tipo de custo.').waitFor(); assert.equal(await p.evaluate(() => T.repasses.length), 0);
  await tags(cartao, ['Vestuário', 'Calçados', 'Presente']); await cartao.getByLabel('Tipo de custo').selectOption('Variável'); await p.getByText('Tudo informado').waitFor();
  if (pasta) for (const w of [390, 1200]) for (const t of ['claro', 'escuro']) { await p.setViewportSize({ width: w, height: 800 }); await p.evaluate((x) => TEMA.definir(x), t); await p.waitForTimeout(200); await p.screenshot({ path: `${pasta}/repasse-${t}-${w}.png`, fullPage: true }); }
  await p.getByRole('button', { name: 'Confirmar' }).click(); await p.getByText('Compras confirmadas (1)').click(); if (pasta) await p.screenshot({ path: `${pasta}/repasse-feito.png` });
  assert.deepEqual(await p.evaluate(() => R.filter((r) => r[0] === 'decidir_repasse').at(-1)[1]), { controle: 'c1', transferencia: 't8', compra: 't9', aceita: true });
  assert.deepEqual(await p.evaluate(() => { const g = T.gastos.find((x) => x.transacao_id === 't9'); return [g.descricao, g.tags, g.categoria, g.subcategoria, g.tipo_custo, g.valor_unitario]; }), ['Tênis', ['Vestuário', 'Calçados', 'Presente'], 'Vestuário', 'Calçados', 'Variável', 59.4]);
  await aba(p, 'Gastos'); await p.getByText('Bia, pela conta de Caio, Nubank').waitFor(); await aba(p, 'Ganhos'); assert.equal(await p.locator('main').getByText('Ajuda', { exact: true }).count(), 0);
  await aba(p, 'Conferir'); await p.getByText('Compras confirmadas (1)').click(); await p.getByRole('button', { name: /Desfazer Loja RP/i }).click(); await p.getByText('Bia transferiu').waitFor(); await p.getByText('Vestuário · Calçados · Presente · custo variável').waitFor();
  await p.evaluate(() => { SUG.length = 0; T.transacoes = T.transacoes.filter((x) => !['t8', 't9'].includes(x.id)); T.ganhos = T.ganhos.filter((x) => x.id !== 'h8'); T.gastos = T.gastos.filter((x) => x.transacao_id !== 't9'); });
  await aba(p, 'Importar'); await p.getByLabel('Arquivos').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('Data,Valor,Identificador,Descrição\n05/03/2020,-10.50,x1,Compra\n') });
  await p.locator('main').getByRole('button', { name: 'Importar' }).click(); await p.getByText('1 registros novos').waitFor();
  if (pasta) await p.screenshot({ path: `${pasta}/dryver-entrar.png` });
  await p.getByText('usa o Dryver?').click(); await p.getByLabel('E-mail do Dryver').fill('pessoa@exemplo.com'); await p.getByLabel('Senha do Dryver').fill('errada'); await p.getByRole('button', { name: 'Conectar e coletar' }).click(); await p.getByText('E-mail ou senha do Dryver incorretos.').waitFor();
  await p.evaluate(() => { window.ESPERA = 600; }); await p.getByLabel('Senha do Dryver').fill('dryver'); await p.getByRole('button', { name: 'Conectar e coletar' }).click(); await p.getByText('1 corrida e 1 gasto lido').waitFor();
  assert.ok(await p.getByRole('button', { name: 'Coletando…' }).isDisabled()); if (pasta) { await p.locator('.coleta').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${pasta}/dryver-andando.png` }); }
  await p.getByText('1 ganho novo, 1 gasto novo.').waitFor(); assert.match(await p.locator('.coleta table').innerText(), /Corridas Uber\s+\+1\s+1\s+R\$\s7,16/); assert.match(await p.locator('.entrou').innerText(), /Bolsão/);
  if (pasta) { await p.screenshot({ path: `${pasta}/dryver-status.png`, fullPage: true }); await p.evaluate(() => { document.documentElement.dataset.tema = 'escuro'; }); await p.screenshot({ path: `${pasta}/dryver-status-escuro.png`, fullPage: true }); }
  await p.evaluate(() => { window.FALHA = 'Banco fora do ar'; }); await p.getByRole('button', { name: 'Coletar agora' }).click(); await p.getByText('A coleta parou').waitFor(); await p.getByText('Banco fora do ar').waitFor(); await p.evaluate(() => { window.FALHA = ''; R.splice(0, R.length, ...R.slice(0, -1)); });
  const enviado = await p.evaluate(() => R.find((r) => r[0] === 'coletar_dryver')[1]); assert.equal(enviado.controle, 'c1'); assert.equal(enviado.dados.ganhos[0].valor, 7.16); assert.equal(await p.evaluate(() => R.at(-1)[0]), 'cruzar');
  if (pasta) await p.screenshot({ path: `${pasta}/dryver-conectado.png` });
  await aba(p, 'Ganhos'); await p.getByRole('button', { name: 'Coletar do Dryver' }).click(); await p.waitForFunction(() => R.filter((r) => r[0] === 'coletar_dryver').length === 2); await p.getByText('Nada novo desde a última coleta.').waitFor(); await p.getByRole('button', { name: 'Coletar do Dryver' }).waitFor();
  if (pasta) { await p.waitForTimeout(4000); await p.screenshot({ path: `${pasta}/dryver-ganhos.png` }); await p.setViewportSize({ width: 1200, height: 800 }); await p.screenshot({ path: `${pasta}/dryver-ganhos-pc.png` }); await p.setViewportSize({ width: 390, height: 800 }); }
  await p.getByRole('button', { name: 'Fechar o resumo da coleta' }).click(); await p.locator('.coleta').waitFor({ state: 'hidden' });
  await aba(p, 'Importar'); await p.getByText('Já coletado').waitFor(); await p.getByRole('button', { name: 'Desconectar' }).click(); await p.getByLabel('E-mail do Dryver').waitFor();
  // Bancos: a coleta grava e cruza; a falha aparece no painel sem apagar o saldo.
  await p.evaluate(() => { window.ESPERA = 0; window.LER0 = LER; const m = T.transacoes[0].data; T.ligacoes_banco.push({ id: 'l1', controle_id: 'c1', instituicao: 'Banco X', pagador: 'Bia', titular: 'Bia Exemplo', ativa: true, tentado_em: null, coletado_em: null, erro: null, saldo: null, limite_livre: null });
    LER.unshift(() => ({ bancos: [{ ligacao: 'l1', desde: { extrato: m, fatura: m }, contas: [{ origem: 'extrato', saldo: 111.01, limite_livre: null, transacoes: [{ id: 'z1', data: m, descricao: 'Transferência Recebida|Caio', valor: 38, moeda: 'BRL', tipo: 'CREDIT' }] }, { origem: 'fatura', saldo: 9, limite_livre: 3.78, transacoes: [] }] }] }), () => ({ erro: 'Faltam as chaves do Pluggy nos segredos do Supabase.' })); });
  await aba(p, 'Resumo'); await p.evaluate(() => document.querySelector('select[aria-label="Controle"]')?.dispatchEvent(new Event('change'))); await aba(p, 'Importar'); await p.getByText('Banco X de Bia').waitFor(); assert.equal(await p.locator('.entrou .logo').innerText(), 'B'); await p.getByRole('button', { name: 'Coletar agora' }).click();
  await p.getByText('1 lançamento novo do banco.').waitFor(); await p.getByText('Limite livre no cartão: R$\u00a03,78').waitFor(); await p.getByText('R$\u00a0111,01').waitFor(); assert.equal(await p.evaluate(() => R.at(-1)[0]), 'cruzar');
  if (pasta) await p.screenshot({ path: `${pasta}/bancos.png` });
  await p.getByRole('button', { name: 'Coletar agora' }).click(); await p.locator('main').getByText('Faltam as chaves do Pluggy').waitFor(); await p.getByText('R$\u00a0111,01').waitFor();
  await p.evaluate(() => { T.ligacoes_banco.length = 0; T.transacoes = T.transacoes.filter((x) => x.id !== 'pluggy|z1'); });
  // Nota: PDF de duas páginas, com falha em uma, conferência e gravação.
  const { PDFDocument } = createRequire(import.meta.url)('../vendor/pdf-lib.min.js'); const pdf = await PDFDocument.create(); pdf.addPage(); pdf.addPage();
  await aba(p, 'Gastos'); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); await p.getByRole('button', { name: 'Ler nota por QR Code ou foto' }).click();
  await p.getByLabel(/Tirar foto/).setInputFiles({ name: 'notas.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  await p.getByText('Muitas leituras seguidas.').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/nota-lendo.png` });
  await p.getByRole('button', { name: 'Tentar de novo' }).click(); await p.getByText('Os itens fecham com o total da nota: R$ 31,03').waitFor();
  const lidas = await p.evaluate(() => R.filter(([n]) => n === 'ler-nota').map(([, b]) => b));
  assert.equal(lidas.length, 3); assert.equal(lidas[0].partes.length, 1); assert.equal(lidas[0].partes[0].tipo, 'application/pdf'); assert.ok(lidas[0].nomes.includes('Pão'));
  assert.deepEqual(await p.locator('.nota-lida > .marcar input').evaluateAll((l) => l.map((x) => x.checked)), [true, false, true]);
  await p.getByRole('button', { name: 'Repartir R$ 1,00 como desconto' }).click(); await p.getByText('Os itens fecham com o total da nota: R$ 9,00').waitFor();
  assert.match(await p.locator('.rodape .total').textContent(), /3 itens: R\$\s40,03/);
  if (pasta) for (const t of ['claro', 'escuro']) for (const w of [390, 1200]) { await p.evaluate((x) => TEMA.definir(x), t); await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(300); await p.screenshot({ path: `${pasta}/nota-${t}-${w}.png` }); }
  await p.evaluate(() => TEMA.definir('auto')); await p.setViewportSize({ width: 390, height: 800 });
  // Fechar não perde a leitura.
  await p.getByRole('button', { name: 'Fechar' }).click(); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); if (pasta) await p.screenshot({ path: `${pasta}/nota-continuar.png` });
  await p.getByRole('button', { name: 'Continuar a nota enviada' }).click();
  await p.getByText('Queijo Mussarela').click(); if (pasta) await p.screenshot({ path: `${pasta}/nota-item.png` });
  const item = p.locator('.itens-nota li', { hasText: 'Queijo Mussarela' }); await item.getByLabel('Quantidade').fill('abc'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText(/Confira a quantidade de Queijo/).waitFor();
  await item.getByLabel('Quantidade').fill('0,206'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('3 itens salvos.').waitFor();
  const salvas = await p.evaluate(() => T.gastos.filter((g) => g.fonte === 'nota'));
  assert.deepEqual(salvas.map((g) => [g.descricao, g.categoria, g.desconto_total]), [['Arroz <b>5kg</b>', 'Mercearia', 1.9], ['Queijo Mussarela', 'Mercearia', 0], ['Pão', 'Alimentação', 1]]);
  assert.equal(await p.evaluate(() => R.at(-1)[0]), 'cruzar');
  // Parcelas: metade em cada mês, e dá para voltar a ser à vista.
  assert.deepEqual(salvas.map((g) => g.parcelas), [1, 1, 2]); await p.locator('.dia').getByText('Padaria · parcela 1/2').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/parcela.png` });
  await p.getByRole('button', { name: 'Próximo mês' }).click(); await p.getByText('Padaria · parcela 2/2').waitFor(); assert.match(await p.locator('.soma').textContent(), /1 lançamento.*4,50/);
  await p.getByRole('button', { name: 'Editar Pão' }).click(); assert.equal(await p.getByLabel(/^Parcelas/).inputValue(), '2'); if (pasta) await p.screenshot({ path: `${pasta}/parcela-editar.png` });
  await p.getByLabel(/^Parcelas/).fill('1'); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText(/Nenhum gasto em/).waitFor();
  await p.getByRole('button', { name: 'Mês anterior' }).click();
  await p.evaluate(() => { T.gastos = T.gastos.filter((g) => g.fonte !== 'nota'); });
  // Foto: reduzida no aparelho antes de enviar.
  await p.evaluate(() => { LER.push(() => ({ documentos: [] })); }); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); await p.getByRole('button', { name: 'Ler nota por QR Code ou foto' }).click();
  await p.getByLabel(/Tirar foto/).setInputFiles(new URL('../assets/icone-512.png', import.meta.url).pathname); await p.getByText('Não encontrei nenhuma nota').waitFor();
  assert.equal(await p.evaluate(() => R.at(-1)[1].partes[0].tipo), 'image/jpeg'); await p.getByRole('button', { name: 'Fechar' }).click();
  // Multa: fica pendente com o nome oficial, aparece no Resumo, e o comprovante quita.
  const ler = async (docs) => { await p.evaluate((x) => { LER.push(() => ({ documentos: x })); }, docs); await aba(p, 'Gastos'); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); await p.getByRole('button', { name: 'Ler nota por QR Code ou foto' }).click(); await p.getByLabel(/Tirar foto/).setInputFiles(new URL('../assets/icone-512.png', import.meta.url).pathname); await p.getByText('Conferir notas').waitFor(); };
  const daqui = (n) => { const d = new Date(Date.now() + n * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const multa = { tipo: 'conta', local: 'Depto', cnpj: '11222333000181', data: daqui(-9), vencimento: daqui(3), total: 130.16, desconto_geral: 0, pagamento: null, parcelas: null, pago: false, chave: null, alerta: null, itens: [{ texto: 'MULTA', nome: 'Multa: velocidade', quantidade: 1, medida: 'UN', valor_unitario: 130.16, valor: 130.16, desconto: 0, categoria: 'Transporte', subcategoria: 'Multa' }] };
  await ler([multa]); assert.equal(await p.getByLabel('Situação').inputValue(), 'pagar'); assert.equal(await p.getByLabel('Local', { exact: true }).inputValue(), 'Detran'); await p.getByText('Detran Exemplo, CNPJ 11.222.333/0001-81').waitFor();
  if (pasta) for (const t of ['claro', 'escuro']) { await p.evaluate((x) => TEMA.definir(x), t); await p.waitForTimeout(250); await p.screenshot({ path: `${pasta}/multa-${t}.png` }); }
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.waitForFunction(() => T.empresas.length === 1 && T.gastos.some((g) => g.a_pagar));
  await aba(p, 'Resumo'); await p.getByText('Vence em 3 dias').waitFor();
  if (pasta) for (const t of ['claro', 'escuro']) for (const w of [390, 1200]) { await p.evaluate((x) => TEMA.definir(x), t); await p.setViewportSize({ width: w, height: 1000 }); await p.waitForTimeout(250); await p.screenshot({ path: `${pasta}/contas-${t}-${w}.png` }); }
  await p.evaluate(() => TEMA.definir('auto')); await p.setViewportSize({ width: 390, height: 800 });
  await p.getByRole('button', { name: /^Pagar Multa/ }).click(); await p.getByLabel('Paga em').waitFor();
  // Códigos: um número errado é recusado; colado ou lido da foto, o código fica na conta.
  const { pixTeste, boletoTeste } = await import('./codigos.mjs'); await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.getByLabel('Código de barras ou Pix').fill(boletoTeste.replace(/.$/, (c) => String((Number(c) + 1) % 10))); await p.getByRole('button', { name: 'Salvar código' }).click(); await p.getByText('Este código não confere').waitFor();
  await p.getByLabel('Código de barras ou Pix').fill(boletoTeste); await p.getByRole('button', { name: 'Salvar código' }).click(); await p.getByRole('button', { name: 'Copiar código de barras' }).click(); await p.getByText('Código de barras copiado.').waitFor();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), boletoTeste);
  const foto = await p.evaluate(async (codigo) => { await new Promise((ok) => { const s = document.createElement('script'); s.src = 'vendor/qrcode.js'; s.onload = ok; document.head.append(s); }); const q = qrcode(0, 'M'); q.addData(codigo); q.make();
    const n = q.getModuleCount(), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1200; c.height = 3000; x.fillStyle = '#eee'; x.fillRect(0, 0, 1200, 3000); x.fillStyle = '#000'; for (let l = 0; l < n; l++) for (let k = 0; k < n; k++) if (q.isDark(l, k)) x.fillRect(150 + k * 6, 2300 + l * 6, 6, 6); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }, pixTeste);
  await p.getByText('Trocar ou adicionar código').click(); await p.getByLabel('Ler QR Code do Pix').setInputFiles({ name: 'qr.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(foto, 'base64') });
  await p.getByRole('button', { name: 'Copiar Pix' }).click(); await p.getByText('Pix copiado.').waitFor(); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), pixTeste);
  assert.deepEqual(await p.evaluate(() => { const g = T.gastos.find((x) => x.a_pagar); return [g.pix, g.codigo_barras]; }), [pixTeste, boletoTeste]);
  await p.locator('.pix canvas').waitFor(); if (pasta) for (const t of ['claro', 'escuro']) for (const w of [390, 1200]) { await p.evaluate((x) => TEMA.definir(x), t); await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(250); await p.screenshot({ path: `${pasta}/pagar-${t}-${w}.png` }); }
  await p.evaluate(() => TEMA.definir('auto')); await p.setViewportSize({ width: 390, height: 800 }); await p.getByRole('button', { name: 'Fechar' }).click();
  await ler([{ ...multa, tipo: 'recibo', vencimento: null, data: daqui(0), pago: true }]); assert.notEqual(await p.getByLabel('É o pagamento de uma conta?').inputValue(), ''); await p.getByText('1 conta paga').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/quitar.png` });
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.waitForFunction(() => !T.gastos.some((g) => g.a_pagar)); assert.deepEqual(await p.evaluate(() => T.gastos.filter((g) => /^Multa/.test(g.descricao)).length), 1);
  // Conta digitalizada em PDF: o QR Code é lido da foto da página, e o texto errado é descartado.
  const papel = await PDFDocument.create(), pg1 = papel.addPage([600, 1500]); pg1.drawImage(await papel.embedJpg(Buffer.from(foto, 'base64')), { x: 0, y: 0, width: 600, height: 1500 });
  await p.evaluate((x) => { LER.push(() => ({ documentos: [x] })); }, { ...multa, local: 'Água', cnpj: null, total: 82.6, pix: pixTeste.slice(0, -1) + 'x', linha_digitavel: boletoTeste, itens: [{ ...multa.itens[0], nome: 'Conta de água', valor: 82.6, valor_unitario: 82.6 }] });
  await aba(p, 'Gastos'); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); await p.getByRole('button', { name: 'Ler nota por QR Code ou foto' }).click();
  await p.getByLabel(/Tirar foto/).setInputFiles({ name: 'conta.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await papel.save()) }); await p.getByText('Para pagar: Pix para LOJA TESTE e código de barras.').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/conta-lida.png` });
  // Atraso: a vencida soma no total, e a paga depois do vencimento mostra os dias.
  await p.evaluate(([x, y, z]) => { const b = { controle_id: 'c1', quantidade: 1, medida: 'UN', desconto_total: 0, tipo_custo: 'Variável', categoria: 'Transporte', local: 'Amiga', descricao: 'Parcela do carro' }; T.gastos.push({ ...b, id: 'a1', data: x, vencimento: x, valor_unitario: 404.5, valor_total: 404.5, a_pagar: true }, { ...b, id: 'a2', data: y, vencimento: z, valor_unitario: 50, valor_total: 50, a_pagar: false }); }, [daqui(-40), daqui(0), daqui(-3)]);
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.waitForFunction((x) => T.gastos.some((g) => g.a_pagar && g.pix === x), pixTeste);
  await aba(p, 'Resumo'); await p.getByText('Em atraso: R$ 404,50 em 1 conta').waitFor(); await p.getByText('Venceu há 40 dias').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/atraso-resumo.png`, fullPage: true });
  await aba(p, 'Métricas'); await p.getByText('Contas em atraso').waitFor(); await p.getByText('Ver as pagas com atraso').click(); await p.getByText('paga 3 dias depois').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/atraso-metricas.png`, fullPage: true });
  await aba(p, 'Gastos'); await p.getByText('Paga com 3 dias de atraso').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/atraso-gastos.png` });
  // Dívidas: a conta ligada conta uma vez, o que pode ser repetido fica fora do total, e a conta em atraso aparece junto.
  await aba(p, 'Dívidas'); await p.getByRole('heading', { name: 'Contas em atraso' }).waitFor();
  const divida = async (campos, tipo, antes) => { await p.getByRole('button', { name: 'Lançar dívida' }).click(); await p.getByLabel('Tipo').selectOption(tipo); for (const [n, x] of Object.entries(campos)) await p.getByLabel(n, { exact: true }).fill(x); await antes?.(); await p.getByRole('button', { name: 'Salvar' }).click(); await p.locator('dialog').waitFor({ state: 'hidden' }); };
  await divida({ 'Quem deve': 'Bia', 'Valor (R$)': '1.000,50', Credor: 'Banco Exemplo', Vencimento: '2024-01-10' }, 'negativacao'); await p.getByText('Banco Exemplo').waitFor();
  await divida({ 'Quem deve': 'Bia', 'Valor (R$)': '300', 'Cartório': '1º Tabelião de Exemplo' }, 'protesto', () => p.getByLabel(/Somar no total/).uncheck()); await p.getByText('Credor não informado').waitFor();
  await divida({ 'Quem deve': 'Caio', 'Valor (R$)': '420', Credor: 'Amiga da faculdade' }, 'outra', () => p.getByLabel('Conta já lançada em Gastos').selectOption('a1')); await p.getByText('Amiga da faculdade').waitFor();
  const numerosD = await p.locator('.numeros').innerText(); assert.match(numerosD, /R\$\s1\.420,50/); assert.match(numerosD, /R\$\s300,00 ficaram fora/); assert.equal(await p.getByRole('heading', { name: 'Contas em atraso' }).count(), 0);
  if (pasta) for (const t of ['claro', 'escuro']) for (const w of [390, 1200]) { await p.evaluate((x) => TEMA.definir(x), t); await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(250); await p.screenshot({ path: `${pasta}/dividas-${t}-${w}.png`, fullPage: true }); }
  await p.setViewportSize({ width: 390, height: 800 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral em Dívidas');
  // Negociação: canal oficial do credor, proposta registrada e acordo com o valor novo.
  assert.equal(await p.getByRole('button', { name: 'Como negociar: Amiga da faculdade' }).count(), 0);
  await p.getByRole('button', { name: 'Como negociar: Banco Exemplo' }).click(); const site = p.getByRole('link', { name: 'Abrir o site: negocie.exemplo.com' }); assert.deepEqual([await site.getAttribute('href'), await site.getAttribute('rel')], ['https://negocie.exemplo.com/acordo', 'noopener noreferrer']);
  await p.getByLabel('Valor total negociado').fill('600'); await p.getByLabel('Parcelas (1').fill('6'); await p.getByRole('button', { name: 'Registrar', exact: true }).click(); await p.getByText('6x de R$ 100,00').waitFor(); assert.match(await p.locator('.numeros').innerText(), /R\$\s1\.420,50/);
  if (pasta) for (const t of ['claro', 'escuro']) { await p.evaluate((x) => TEMA.definir(x), t); await p.waitForTimeout(300); await p.locator('.corpo-janela').screenshot({ path: `${pasta}/negociar-${t}.png` }); }
  await p.getByRole('button', { name: 'Fechei' }).click(); await p.getByText('Acordo fechado').first().waitFor(); await p.getByRole('button', { name: 'Fechar', exact: true }).click();
  await p.getByText('acordo 6x de R$ 100,00, era R$ 1.000,50').waitFor(); assert.match(await p.locator('.numeros').innerText(), /R\$\s1\.020,00/); if (pasta) await p.screenshot({ path: `${pasta}/dividas-acordo.png`, fullPage: true });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral com acordo');
  await p.evaluate(() => { T.dividas.find((d) => d.credor === 'Banco Exemplo').situacao = 'contestada'; }); await p.getByRole('button', { name: 'Ver acordo: Banco Exemplo' }).click(); await p.getByRole('button', { name: /^Apagar acordo/ }).click(); await p.getByRole('button', { name: /^Apagar acordo/ }).click();
  await p.getByText('Não negocie nem pague').waitFor(); assert.equal(await p.getByRole('button', { name: 'Registrar', exact: true }).count(), 0); await p.getByRole('button', { name: 'Fechar', exact: true }).click();
  await p.getByRole('button', { name: 'Editar Banco Exemplo' }).click(); if (pasta) await p.waitForTimeout(400); if (pasta) await p.screenshot({ path: `${pasta}/divida-editar.png` }); await p.getByLabel('Situação').selectOption('paga'); await p.getByLabel('Paga em').fill(daqui(0)); await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('Dívidas pagas (1)').waitFor();
  // Uma proposta para duas parcelas do mesmo credor: as duas mostram a proposta, e o acordo conta uma vez.
  for (const [v, dia] of [['100', '2024-02-10'], ['110', '2024-03-10']]) await divida({ 'Quem deve': 'Bia', 'Valor (R$)': v, Credor: 'Loja Dupla', Vencimento: dia }, 'outra');
  const totalD = () => p.locator('.numeros b').first().innerText().then((t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'))), antesD = await totalD();
  await p.getByRole('button', { name: 'Como negociar: Loja Dupla' }).first().click(); await p.getByLabel('Valor total negociado').fill('250'); await p.locator('.parte').getByRole('checkbox').check(); if (pasta) await p.locator('.parte').scrollIntoViewIfNeeded(); if (pasta) await p.screenshot({ path: `${pasta}/negociar-duas.png` });
  await p.getByRole('button', { name: 'Registrar', exact: true }).click(); await p.getByText('inclui 2 dívidas').waitFor(); assert.equal(await totalD(), antesD); assert.equal(await p.getByText('proposta de R$ 250,00 por 2 dívidas').count(), 2); if (pasta) await p.waitForTimeout(3500);
  await p.getByRole('button', { name: 'Fechar', exact: true }).click(); if (pasta) await p.screenshot({ path: `${pasta}/dividas-duas.png`, fullPage: true });
  await p.getByRole('button', { name: 'Como negociar: Loja Dupla' }).last().click(); await p.getByRole('button', { name: 'Fechei' }).click(); await p.getByText('incluída no acordo de R$ 250,00').waitFor(); assert.equal(await totalD(), antesD + 40); await p.getByRole('button', { name: 'Fechar', exact: true }).click();
  await p.evaluate(() => { T.dividas = []; T.negociacoes = []; TEMA.definir('auto'); });
  // QR Code: a câmera lê, a Fazenda entrega os itens, e só o texto novo pede nome. Da segunda vez, a nota já está lançada.
  const daFazenda = { ...multa, tipo: 'compra', local: 'LOJA LTDA', vencimento: null, data: daqui(-1), total: 6.5, desconto_geral: 0.5, pagamento: 'Crédito', pago: true, chave: chaveQR, itens: [{ texto: 'REF COLA 2L', quantidade: 1, medida: 'UN', valor_unitario: 7, valor: 7, desconto: 0 }] };
  const camera = async (respostas) => { await p.evaluate((x) => { LER.push(...x.map((y) => () => y)); }, respostas); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); await p.getByRole('button', { name: 'Ler nota por QR Code ou foto' }).click(); if (pasta) await p.screenshot({ path: `${pasta}/qr-escolher.png` }); await p.getByRole('button', { name: 'Ler QR Code da nota' }).click(); };
  await aba(p, 'Gastos'); await camera([{ erro: 'A Fazenda não respondeu.' }]); await p.getByText('A Fazenda não respondeu.').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/qr-falhou.png` });
  await p.evaluate((x) => { LER.push(() => ({ documentos: [x] }), () => ({ itens: [{ n: 0, nome: 'Refrigerante Cola 2L', categoria: 'Bebida', subcategoria: 'Refrigerante' }] })); }, daFazenda); await p.getByRole('button', { name: 'Tentar de novo' }).click();
  await p.getByText('Os itens fecham com o total da nota: R$ 6,50').waitFor(); if (pasta) await p.screenshot({ path: `${pasta}/qr-conferir.png` });
  const pedidos = await p.evaluate(() => R.filter(([n]) => n === 'ler-qr').map(([, b]) => b)); assert.equal(pedidos[1].qr, textoQR); assert.deepEqual(pedidos[2].nomear.map((i) => i.texto), ['REF COLA 2L']);
  await p.getByRole('button', { name: 'Salvar' }).click(); await p.getByText('1 item salvo.').waitFor(); assert.ok(await p.evaluate((x) => T.gastos.some((g) => g.descricao === 'Refrigerante Cola 2L' && g.categoria === 'Bebida' && g.id_externo === `${x}|1|REF COLA 2L`), chaveQR));
  await camera([{ documentos: [daFazenda] }]); await p.getByText('Esta nota já foi lançada.').waitFor(); assert.equal(await p.evaluate(() => LER.length), 0); await p.getByRole('button', { name: 'Descartar' }).click(); await p.getByRole('button', { name: 'Descartar tudo?' }).click();
  // CNPJ digitado e data futura no lançamento à mão.
  await aba(p, 'Gastos'); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); await p.getByLabel('Local ou CNPJ').fill('11.222.333/0001-81'); await p.getByLabel('Local ou CNPJ').blur(); await p.getByText('Razão social: Detran Exemplo').waitFor();
  await p.getByLabel('Data').fill(daqui(5)); await p.getByLabel('Data').blur(); assert.equal(await p.getByLabel('Situação').inputValue(), 'pagar'); if (pasta) await p.screenshot({ path: `${pasta}/lancar-conta.png` }); await p.getByRole('button', { name: 'Fechar' }).click();
  await aba(p, 'Pessoas'); if (pasta) await p.screenshot({ path: `${pasta}/pessoas.png`, fullPage: true });
  await p.getByRole('button', { name: 'Gerar convite', exact: true }).click(); assert.match(await p.getByLabel('Link do convite').inputValue(), /#convite=a{64}$/);
  await p.getByRole('button', { name: 'Fechar' }).click();
  await p.getByRole('navigation').getByRole('button', { name: 'Mais' }).click(); await p.getByRole('button', { name: 'Claro' }).click();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'claro'); await p.reload();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'claro', 'a escolha não ficou salva');
  await p.emulateMedia({ colorScheme: 'dark' }); assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'claro', 'a escolha vale mais que o aparelho');
  await p.evaluate(() => TEMA.definir('auto')); assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'escuro');
  await p.emulateMedia({ colorScheme: 'light' }); await p.waitForFunction(() => document.documentElement.dataset.tema === 'claro');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral no celular');
  assert.deepEqual(e, []);
  const [l] = await abrir('lancador', 1200);
  assert.equal(await l.getByRole('navigation').getByRole('button', { name: /Importar|Conferir/ }).count(), 0);
  await aba(l, 'Gastos'); assert.equal(await l.getByRole('button', { name: /^Editar/ }).count(), 0); assert.equal(await l.getByRole('button', { name: 'Lançar gasto' }).count(), 1);
  const [r] = await abrir('leitor', 1200); await aba(r, 'Dívidas'); assert.equal(await r.getByRole('button', { name: 'Lançar dívida' }).count(), 0); await aba(r, 'Gastos'); assert.equal(await r.getByRole('button', { name: 'Lançar gasto' }).count(), 0);
  console.log('telas ok');
} finally { await nav.close(); srv.close(); }
