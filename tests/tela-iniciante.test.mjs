// Percorre o caminho de quem chega pelo convite: conta, modo simples, explicações e primeiros passos. Uso: node tests/tela-iniciante.test.mjs [pasta-de-imagens]
import assert from 'node:assert/strict'; import { aba, abrir, nav, pasta, srv } from './navegador.mjs';
const foto = async (p, nome) => { if (pasta) { await p.waitForTimeout(1400); await p.screenshot({ path: `${pasta}/${nome}.png` }); } };
try {
  for (const w of [390, 1200]) {
    const [p, e] = await abrir('dono', w, true), guia = p.locator('dialog.guia'), seguir = () => guia.locator('.guia-botoes .forte').click();
    // O destaque e o balão ficam sempre inteiros dentro da tela, sem um cobrir o outro.
    const conferir = async (onde) => { await p.waitForTimeout(600); const r = await p.evaluate(() => { const q = (s) => { const c = document.querySelector(s).getBoundingClientRect(); return [c.left, c.top, c.right, c.bottom].map(Math.round); }; return { b: q('.guia-balao'), a: q('.guia-aro'), L: innerWidth, A: innerHeight, t: document.querySelector('#guia-titulo').textContent }; });
      const dentro = ([x, y, d, b]) => x >= 0 && y >= 0 && d <= r.L && b <= r.A; assert.ok(dentro(r.b) && dentro(r.a), `${onde}: fora da tela ${JSON.stringify(r)}`);
      assert.ok(r.b[0] >= r.a[2] || r.b[2] <= r.a[0] || r.b[1] >= r.a[3] || r.b[3] <= r.a[1], `${onde}: balão cobre o destaque ${JSON.stringify(r)}`); return r.t; };
    const passear = async (onde) => { const ts = []; while (await guia.count()) { ts.push(await conferir(onde)); await foto(p, `guia-${w}-${onde}-${ts.length}`); await seguir(); await p.waitForTimeout(60); } return ts; };

    // Conta pelo convite: a senha pode ser vista, e não há etapa de e-mail.
    await foto(p, `convite-${w}`); await p.getByLabel('E-mail').fill('nova@exemplo.com'); await p.getByLabel(/^Senha/).fill('senha-bem-longa'); await p.getByLabel('Mostrar a senha').check(); assert.equal(await p.getByLabel(/^Senha/).getAttribute('type'), 'text');
    await p.getByRole('button', { name: 'Criar conta', exact: true }).click(); await p.getByRole('button', { name: 'Criar controle' }).click();
    assert.deepEqual(await p.evaluate(() => R.find(([n]) => n === 'criar-conta')[1]), { convite: 'a'.repeat(64), email: 'nova@exemplo.com', senha: 'senha-bem-longa' });
    await p.getByText('Como você quer usar o Fynance?').waitFor(); await foto(p, `boas-vindas-${w}`); await p.getByRole('button', { name: /^Simples/ }).click();

    // Modo simples: menu curto e a explicação do Resumo vazio.
    await guia.waitFor(); const vistos = await passear('resumo'); assert.equal(vistos[0], 'Comece por aqui'); assert.ok(vistos.includes('Ficou com dúvida?'));
    await foto(p, `comeco-${w}`); const menu = await p.locator('nav button:visible').allInnerTexts(); for (const some of ['Painel', 'Métricas', 'Orçamento', 'Importar', 'Dívidas']) assert.ok(!menu.includes(some), some);

    // Lançar: mostra o botão da nota e os campos que ela preenche. O formulário de verdade continua vazio.
    await p.getByRole('button', { name: /Anote uma compra/ }).click(); await guia.waitFor(); assert.equal(await conferir('lancar'), 'Deixe a nota preencher para você'); await foto(p, `guia-${w}-lancar-1`); await seguir();
    assert.equal(await conferir('lancar'), 'Estes campos vêm da nota'); assert.equal(await p.locator('.guia-exemplo').count(), 5); await foto(p, `guia-${w}-lancar-2`); assert.equal(await p.locator('#janela [name=local]').inputValue(), '');
    await guia.getByRole('button', { name: 'Voltar' }).click(); assert.equal(await conferir('lancar'), 'Deixe a nota preencher para você'); await seguir(); await passear('lancar-resto');
    assert.ok(await p.getByLabel('Quantidade').isHidden()); await foto(p, `lancar-simples-${w}`);
    await p.getByLabel('Onde comprou').fill('Mercado'); await p.getByLabel('O que comprou').fill('Arroz'); await p.getByLabel('Valor (R$)').fill('24,90'); await p.getByRole('button', { name: 'Adicionar a tag Alimentação' }).click(); await p.getByRole('button', { name: 'Salvar' }).click();
    // Com o primeiro gasto, o Resumo explica só o que ainda não tinha aparecido.
    await guia.waitFor(); const depois = await passear('resumo-2'); assert.ok(depois.includes('Quanto sobrou no mês') && depois.every((t) => !vistos.includes(t))); await p.getByText('1 de 3 feitos').waitFor(); await foto(p, `resumo-simples-${w}`);
    const g = await p.evaluate(() => T.gastos[0]); assert.deepEqual([g.quantidade, g.medida, g.valor_unitario, g.parcelas, g.tipo_custo, g.a_pagar], [1, 'UN', 24.9, 1, 'Variável', false]);
    // Conta a vencer começa como "Ainda vou pagar". A janela já foi explicada e não repete.
    await p.getByRole('button', { name: /Anote uma conta/ }).click(); assert.equal(await p.getByLabel('Situação').inputValue(), 'pagar'); await p.waitForTimeout(300); assert.equal(await guia.count(), 0); await p.getByRole('button', { name: 'Fechar' }).click();
    // O que é igual em todas as telas não se repete, e pular vale para a tela inteira.
    await aba(p, 'Gastos'); await guia.waitFor(); const daLista = await passear('gastos'); assert.ok(!daLista.includes('Troque o mês aqui') && daLista.includes('Errou? É só corrigir'));
    await p.getByRole('button', { name: 'Explicar esta tela' }).click(); await guia.getByText('Troque o mês aqui').or(guia.getByText('Gastos: tudo o que você pagou')).waitFor(); await p.keyboard.press('Escape'); await guia.waitFor({ state: 'detached' });
    await aba(p, 'Ganhos'); await guia.getByRole('button', { name: 'Pular explicação' }).click(); await guia.waitFor({ state: 'detached' }); await aba(p, 'Gastos'); await aba(p, 'Ganhos'); await p.waitForTimeout(300); assert.equal(await guia.count(), 0);
    // Ajuda: liga uma tela, troca de modo e aumenta as letras.
    await aba(p, 'Ajuda'); await guia.waitFor(); await passear('ajuda'); if (pasta) await p.screenshot({ path: `${pasta}/ajuda-${w}.png`, fullPage: true });
    await p.getByLabel('Mostrar Orçamento no menu').check(); await aba(p, 'Orçamento'); await guia.waitFor(); await passear('orcamento');
    await aba(p, 'Ajuda'); await p.getByRole('button', { name: 'Grande', exact: true }).click(); assert.ok(await p.evaluate(() => document.documentElement.classList.contains('letra-grande') && document.documentElement.scrollWidth <= innerWidth)); await foto(p, `letra-grande-${w}`); await p.getByRole('button', { name: 'Normal', exact: true }).click();
    await p.getByRole('button', { name: /^Completo/ }).click();
    for (const a of ['Painel', 'Métricas', 'Recorrentes', 'Plano', 'Dívidas', 'Conferir', 'Importar', 'Pessoas']) { await aba(p, a); await guia.waitFor(); await passear(a.toLowerCase()); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${a}`); }
    for (const [a, b, n] of [['Dívidas', /Lançar dívida/, 'divida'], ['Plano', /Nova meta/, 'meta'], ['Painel', /Perguntar à IA/, 'perguntar'], ['Ganhos', /Lançar ganho/, 'ganho']]) { await aba(p, a); await p.waitForTimeout(150); await p.locator('main').getByRole('button', { name: b }).first().click(); await guia.waitFor(); await passear(n); await p.getByRole('button', { name: 'Fechar' }).click(); }
    // Ler nota, dentro de Lançar gasto.
    await aba(p, 'Gastos'); await p.getByRole('button', { name: 'Lançar gasto' }).first().click(); await p.getByRole('button', { name: 'Ler nota por QR Code ou foto' }).click(); await guia.waitFor(); await passear('nota');
    await p.evaluate(() => { LER[0]; }); await p.getByLabel(/Tirar foto/).setInputFiles(new URL('../assets/icone-512.png', import.meta.url).pathname); await p.getByText('Conferir notas').waitFor(); await guia.waitFor(); await passear('conferir-nota'); await p.getByRole('button', { name: 'Fechar' }).click();
    // A escolha fica guardada na conta, sem nada sobre dinheiro.
    await p.waitForTimeout(900); assert.deepEqual(await p.evaluate(() => { const c = Object.keys(localStorage).find((k) => k.startsWith('fynance-preferencias')); return Object.keys(JSON.parse(localStorage.getItem(c))).sort(); }), ['dispensou', 'em', 'extras', 'modo', 'semGuia', 'vistos']);
    // Convite pelo WhatsApp.
    await aba(p, 'Pessoas'); await p.getByRole('button', { name: 'Gerar convite de conta' }).click(); assert.match(await p.getByRole('link', { name: 'Enviar pelo WhatsApp' }).getAttribute('href'), /^https:\/\/wa\.me\/\?text=.*convite%3Da{64}$/); await foto(p, `whatsapp-${w}`);
    // Convite aberto aparece na lista e pode ser cancelado, com confirmação.
    await p.getByRole('button', { name: 'Fechar' }).click(); const convites = p.locator('section', { has: p.getByRole('heading', { name: 'Convites abertos' }) }); await convites.getByText('Conta nova no Fynance').waitFor(); await foto(p, `convites-${w}`);
    await convites.getByRole('button', { name: 'Cancelar' }).click(); await convites.getByRole('button', { name: 'Confirmar?' }).click(); await convites.waitFor({ state: 'detached' }); assert.ok(await p.evaluate(() => R.some(([n, a]) => n === 'cancelar_convite' && a.convite)));
    assert.deepEqual(e, []); await p.close(); console.log(`ok ${w}`);
  }
} finally { await nav.close(); srv.close(); }
