// Códigos para pagar uma conta pelo aplicativo do banco. O Fynance não movimenta dinheiro: só mostra e copia os códigos.
import * as db from './dados.js';
import { h, icone } from './ui.js';
import { reais } from './regras.js';
import { lerBoleto, lerPix, formatarLinha } from './pagamento.js';
import { baixar, pixDaFoto } from './ler-qr.js';

async function desenharQR(tela, codigo) {
  const qr = (await baixar('qrcode.js', 'qrcode'))(0, 'M'); qr.addData(codigo); qr.make();
  const n = qr.getModuleCount(), p = 6, borda = 4; tela.width = tela.height = (n + borda * 2) * p;
  const x = tela.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, tela.width, tela.height); x.fillStyle = '#000';
  for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) if (qr.isDark(l, c)) x.fillRect((c + borda) * p, (l + borda) * p, p, p);
}

export function codigosDaConta(conta, { avisar, tentar, mudou }) {
  const caixa = h('section', { class: 'codigos' });
  const copiar = (texto, aviso) => (ev) => { const b = ev.currentTarget; tentar(async () => { await navigator.clipboard.writeText(texto); avisar(aviso); }, b); };
  const guardar = async (texto) => {
    const pix = lerPix(texto), boleto = pix ? null : lerBoleto(texto);
    if (!pix && !boleto) throw new Error('Este código não confere. Copie de novo, completo.');
    const linha = pix ? { pix: pix.codigo } : { codigo_barras: boleto.linha };
    await db.alterarVarios('gastos', conta.ids, linha); Object.assign(conta, linha); mudou(linha); avisar('Código salvo.'); pintar();
  };
  function pintar() {
    const pix = lerPix(conta.pix), boleto = lerBoleto(conta.codigo_barras), tem = Boolean(pix || boleto);
    const outro = [pix?.valor, boleto?.valor].find((v) => v && Math.abs(v - conta.total) >= 0.01);
    const texto = h('input', { name: 'codigo', autocomplete: 'off', spellcheck: 'false' });
    const juntar = h('div', { class: 'juntar-codigo' }, h('label', {}, 'Código de barras ou Pix copia e cola', texto),
      h('div', { class: 'acoes' }, h('button', { type: 'button', onclick: (ev) => { const b = ev.currentTarget; tentar(() => guardar(texto.value), b); } }, 'Salvar código'),
        h('label', { class: 'botao-arquivo' }, icone('foto'), 'Ler QR Code do Pix', h('input', { type: 'file', accept: 'image/*', onchange: (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) tentar(async () => {
          avisar('Procurando o QR Code…'); const achado = await pixDaFoto(f); if (!achado) throw new Error('Não achei um QR Code do Pix. Fotografe só o código, de perto.'); await guardar(achado); }); } }))));
    const tela = pix && h('canvas', { role: 'img', 'aria-label': 'QR Code do Pix' });
    caixa.replaceChildren(...[
      pix && h('div', { class: 'pix' }, tela, h('div', {}, h('p', {}, 'Pix para ', h('b', {}, pix.nome || 'recebedor não informado'), pix.valor ? `, ${reais(pix.valor)}` : ''),
        h('button', { type: 'button', class: 'forte', onclick: copiar(pix.codigo, 'Pix copiado. Cole no aplicativo do banco.') }, icone('copiar'), 'Copiar Pix'))),
      boleto && h('div', { class: 'boleto' }, h('p', { class: 'linha-digitavel' }, formatarLinha(boleto.linha)),
        h('button', { type: 'button', class: pix ? null : 'forte', onclick: copiar(boleto.linha, 'Código de barras copiado.') }, icone('copiar'), 'Copiar código de barras')),
      outro && h('p', { class: 'alerta' }, `O código cobra ${reais(outro)}, e a conta está lançada com ${reais(conta.total)}.`),
      tem && h('p', { class: 'fraco' }, 'Antes de confirmar no banco, confira o recebedor e o valor.'),
      tem ? h('details', {}, h('summary', {}, 'Trocar ou adicionar código'), juntar) : juntar].filter(Boolean));
    if (tela) desenharQR(tela, pix.codigo).catch(() => tela.remove());
  }
  pintar(); return caixa;
}
