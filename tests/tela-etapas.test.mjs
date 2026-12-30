// Verificação em duas etapas: ativar, entrar com o código, recuperar a senha e desativar. Uso: node tests/tela-etapas.test.mjs [pasta-de-imagens]
import assert from 'node:assert/strict'; import { aba, abrir, nav, pasta, srv } from './navegador.mjs';
const foto = async (p, nome) => { if (pasta) { await p.waitForTimeout(400); await p.screenshot({ path: `${pasta}/${nome}.png` }); } };
const cabe = async (p, onde) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral: ${onde}`);
try {
  for (const w of [390, 1200]) {
    const [p, e] = await abrir('dono', w), painel = p.locator('.duas-etapas'), codigo = p.getByLabel('Código de 6 números'), J = p.locator('#janela');
    // Ativar: sem guardar a chave ou com código errado, não ativa. Uma tentativa largada no meio não atrapalha a seguinte.
    await aba(p, 'Ajuda'); await painel.scrollIntoViewIfNeeded(); await foto(p, `etapas-ajuda-${w}`); await painel.getByRole('button', { name: 'Ativar' }).click(); await codigo.waitFor(); await p.getByRole('button', { name: 'Fechar' }).click();
    await painel.getByRole('button', { name: 'Ativar' }).click(); await codigo.waitFor(); assert.equal(await p.evaluate(() => EMISSOR), 'fynance by Ynfra.pro'); assert.match(await p.locator('.chave-etapas').innerText(), /^([A-Z2-7]{4} ?){8}$/);
    assert.ok(await p.locator('.qr-etapas').evaluate((i) => i.decode().then(() => i.naturalWidth > 0))); for (const i of await J.locator('img.logo').all()) assert.ok(await i.evaluate((x) => x.decode().then(() => x.naturalWidth > 0)));
    for (const t of ['claro', 'escuro']) { await p.evaluate((x) => TEMA.definir(x), t); await foto(p, `etapas-ativar-${w}-${t}`); }
    await codigo.fill('123456'); await J.getByRole('button', { name: 'Ativar' }).click(); assert.equal(await p.evaluate(() => F.nivel), 'aal1');
    await p.getByLabel('Guardei a chave').check(); await codigo.fill('000000'); await J.getByRole('button', { name: 'Ativar' }).click(); await p.getByText('Código incorreto.').waitFor(); await foto(p, `etapas-erro-${w}`);
    await codigo.fill('123 456'); await J.getByRole('button', { name: 'Ativar' }).click(); await painel.getByText('Ativada').waitFor(); await foto(p, `etapas-ligada-${w}`); await cabe(p, 'ajuda');
    // Desativar pede confirmação.
    await painel.getByRole('button', { name: 'Desativar' }).click(); await painel.getByRole('button', { name: 'Desativar mesmo?' }).click(); await painel.getByRole('button', { name: 'Ativar' }).waitFor(); assert.ok(await p.evaluate(() => !F.exige()));
    // Ativada em outro aparelho: este sai e volta para a entrada, sem mostrar um controle vazio.
    await p.evaluate(() => { F.nivel = 'aal1'; F.remoto = true; F.encerrada = true; }); await aba(p, 'Pessoas'); await p.getByRole('button', { name: 'Gerar convite de conta' }).click(); await p.getByLabel('E-mail').waitFor(); await p.getByText('ativadas em outro aparelho').waitFor();
    assert.deepEqual(await p.evaluate(() => R.filter(([n]) => n === 'sair').at(-1)), ['sair', 'local']); assert.deepEqual(e, []); await p.close();

    // Entrar: depois da senha vem o código, e nada do controle aparece antes dele.
    const [q, f] = await abrir('dono', w, false, true), pede = q.getByLabel('Código de 6 números'), entrar = q.getByRole('button', { name: 'Entrar', exact: true });
    assert.equal(await q.getByRole('navigation').count(), 0); assert.ok(await q.evaluate(() => !R.some(([n]) => n === 'iniciar'))); await foto(q, `etapas-entrar-${w}`); await q.getByText('Perdeu o celular?').click(); await foto(q, `etapas-perdeu-${w}`); await cabe(q, 'código');
    await pede.fill('111111'); await entrar.click(); await q.getByText('Código incorreto.').waitFor(); await pede.fill('123456'); await entrar.click(); await q.getByRole('button', { name: 'Resumo' }).waitFor();
    // Recuperar a senha: o link do e-mail não dispensa o código.
    await q.evaluate(() => { F.nivel = 'aal1'; AVISAR('PASSWORD_RECOVERY'); }); await pede.waitFor(); assert.equal(await q.getByLabel('Nova senha').count(), 0); await pede.fill('123456'); await entrar.click();
    await q.getByLabel('Nova senha').fill('outra-senha-longa'); await q.getByRole('button', { name: 'Salvar' }).click(); await q.getByRole('button', { name: 'Resumo' }).waitFor(); assert.ok(await q.evaluate(() => R.some(([n, s]) => n === 'senha' && s === 'outra-senha-longa')));
    assert.deepEqual(f, []); await q.close(); console.log(`ok ${w}`);
  }
} finally { await nav.close(); srv.close(); }
