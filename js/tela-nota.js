// Lê notas por foto ou PDF e deixa a pessoa conferir antes de salvar.
import * as db from './dados.js';
import { h, icone } from './ui.js';
import { simples } from './preferencias.js';
import { reais, numero, hojeISO, dataBR, podeEditar } from './regras.js';
import { campoCategoria } from './campo-categoria.js';
import { campoPagamento } from './campo-pagador.js';
import { pixDaFoto, abrirCamera } from './ler-qr.js';
import { lerPix } from './pagamento.js';
import { consultar, formatarCnpj, opcoesNome } from './empresas.js';
import { aprender, notaDoQR, semNome, darNomes, vocabulario, classificarItem, preparar, comPix, marcarRepetidas, linhas, conferir, soma, valorItem, repartir, centavos, comEmpresa } from './notas.js';

const LADO = 2400, MAX_PARTES = 20, br = (n) => String(Number(n)).replace('.', ',');
let envio = null; // sobrevive ao fechar a janela, para não ler (e pagar) de novo
export const notaPendente = (controle) => Boolean(envio && envio.controle === controle && (envio.notas || envio.lendo));

const base64 = (blob) => new Promise((ok, erro) => { const l = new FileReader(); l.onload = () => ok(l.result.split(',')[1]); l.onerror = () => erro(new Error('Não consegui abrir o arquivo.')); l.readAsDataURL(blob); });
async function reduzir(arquivo) {
  let img; try { img = await createImageBitmap(arquivo); } catch { throw new Error('Formato de foto não aceito. Use JPG, PNG ou PDF.'); }
  const f = Math.min(1, LADO / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close();
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Não consegui preparar a foto.');
  return { tipo: 'image/jpeg', data: await base64(blob), fotos: [arquivo] };
}
// O leitor de PDF só é baixado quando alguém envia um PDF.
const abrirPDF = () => window.PDFLib || new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'vendor/pdf-lib.min.js'; s.onload = () => ok(window.PDFLib); s.onerror = () => { s.remove(); erro(new Error('Sem conexão com a internet.')); }; document.head.append(s); });
// Página digitalizada é uma foto dentro do PDF: é nela que se procura o QR Code do Pix.
function fotosDaPagina(pagina, { PDFName, PDFDict, PDFRawStream }) {
  try {
    const xs = pagina.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict); if (!xs) return [];
    return xs.keys().map((k) => xs.lookup(k)).filter((o) => o instanceof PDFRawStream && /DCTDecode\s*\]?$/.test(String(o.dict.get(PDFName.of('Filter')))) && o.contents.length > 5000).map((o) => new Blob([o.contents], { type: 'image/jpeg' })).slice(0, 4);
  } catch { return []; }
}
async function paginas(arquivo) {
  const PDFLib = await abrirPDF(), { PDFDocument } = PDFLib;
  let pdf; try { pdf = await PDFDocument.load(await arquivo.arrayBuffer()); } catch { throw new Error('Não consegui abrir o PDF. Ele pode ter senha.'); }
  if (pdf.getPageCount() > MAX_PARTES) throw new Error(`O PDF tem mais de ${MAX_PARTES} páginas.`);
  const partes = [];
  for (const i of pdf.getPageIndices()) {
    const um = await PDFDocument.create(); um.addPage((await um.copyPages(pdf, [i]))[0]);
    partes.push({ tipo: 'application/pdf', data: await base64(new Blob([await um.save()])), fotos: fotosDaPagina(pdf.getPage(i), PDFLib) });
  }
  return partes;
}

export function abrirNota(E, d) {
  const campo = (rotulo, attrs, el = 'input') => h('label', {}, rotulo, h(el, attrs));

  function escolher(erro) {
    const juntas = h('input', { type: 'checkbox' });
    d.abrirJanela('Ler nota',
      h('button', { type: 'button', class: 'forte ler-qr', onclick: escanear }, icone('qr'), 'Ler QR Code da nota'),
      h('p', { class: 'fraco' }, 'Serve para cupons de São Paulo: os itens vêm da Fazenda. Sem QR Code, fotografe a nota inteira, com boa luz. Você confere tudo antes de salvar.'),
      h('label', { class: 'marcar' }, juntas, 'As fotos ou páginas são partes da mesma nota'),
      h('label', { class: 'soltar' }, icone('foto'), h('b', {}, 'Tirar foto ou escolher arquivos'), h('span', { class: 'fraco' }, `JPG, PNG ou PDF, até ${MAX_PARTES} fotos ou páginas`),
        h('input', { type: 'file', multiple: true, accept: 'image/*,application/pdf', onchange: (ev) => { if (ev.target.files.length) comecar([...ev.target.files], juntas.checked); } })),
      erro && h('p', { class: 'erro-form', role: 'alert' }, erro));
  }

  async function escanear() {
    const video = h('video', { class: 'camera', playsinline: '', 'aria-label': 'Imagem da câmera' }); video.muted = true;
    const aviso = h('p', { class: 'fraco', role: 'status' }, 'Abrindo a câmera…'); let parar, lido = false;
    d.abrirJanela('Ler nota', video, aviso, h('button', { type: 'button', onclick: () => { parar?.(); lido = true; escolher(); } }, 'Voltar'));
    try {
      parar = await abrirCamera(video, (texto) => {
        if (lido) return; const nota = notaDoQR(texto); if (nota.aviso) { aviso.textContent = nota.aviso; return; }
        lido = true; parar?.(); buscar(texto);
      });
      if (lido || !video.isConnected) parar(); else aviso.textContent = 'Aponte para o QR Code da nota.';
    } catch (e) { if (video.isConnected) escolher(e.message); }
  }
  async function buscar(qr) {
    const este = envio = { controle: E.atual.id, lendo: true, qr: true, docs: [], tarefas: [{ nome: 'Nota do QR Code', qr, partes: [] }], lista: vocabulario(E.gastos) };
    d.abrirJanela('Ler nota'); await ler(este);
  }
  // A nota vem da Fazenda. Só os textos que nenhuma nota salva ensinou pedem sugestão de nome.
  async function lerQR(este, t) {
    const [doc] = (await db.lerQR({ controle: este.controle, qr: t.qr })).documentos, novos = semNome(doc, aprender(E.gastos, E.empresas), E.gastos);
    if (!novos.length) return [doc];
    try { return [darNomes(doc, novos, (await db.lerQR({ controle: este.controle, loja: doc.local, categorias: este.lista.categorias, nomear: novos })).itens)]; }
    catch { return [{ ...doc, alerta: ['Não consegui sugerir os nomes. Confira nome e categoria dos itens.', doc.alerta].filter(Boolean).join(' ') }]; }
  }

  async function comecar(arquivos, juntas) {
    const este = envio = { controle: E.atual.id, lendo: true, tarefas: [], docs: [], preparando: true };
    mostrarLeitura(este);
    try {
      const partes = [];
      for (const a of arquivos) {
        const pdf = a.type === 'application/pdf' || /\.pdf$/i.test(a.name), ps = pdf ? await paginas(a) : [await reduzir(a)];
        ps.forEach((p, i) => partes.push({ ...p, nome: ps.length > 1 ? `${a.name}, página ${i + 1}` : a.name }));
        if (partes.length > MAX_PARTES) throw new Error(`Envie até ${MAX_PARTES} fotos ou páginas por vez.`);
      }
      if (juntas && partes.length > 8) throw new Error('Uma nota pode ter até 8 partes.');
      este.tarefas = juntas ? [{ nome: `${partes.length} partes da mesma nota`, partes }] : partes.map((p) => ({ nome: p.nome, partes: [p] }));
      este.preparando = false; este.lista = vocabulario(E.gastos);
    } catch (e) { if (envio !== este) return; envio = null; if (d.aberta()) escolher(e.message); else d.avisar(e.message, true); return; }
    await ler(este);
  }

  // A primeira leitura deixa as listas da pessoa no cache; as outras aproveitam e custam menos.
  async function ler(este) {
    este.lendo = true; const fila = este.tarefas.filter((t) => t.estado !== 'feita');
    fila.forEach((t) => { t.estado = 'espera'; });
    const uma = async (t) => {
      t.estado = 'agora'; mostrarLeitura(este);
      try {
        t.docs = t.qr ? await lerQR(este, t) : (await db.lerNota({ controle: este.controle, hoje: hojeISO(), ...este.lista, partes: t.partes.map(({ tipo, data }) => ({ tipo, data })) })).documentos;
        t.estado = 'feita'; t.fotos = t.partes.flatMap((p) => p.fotos); t.partes = null;
      } catch (e) { t.estado = 'falhou'; t.erro = e.message; }
      mostrarLeitura(este);
    };
    if (fila.length) await uma(fila.shift());
    await Promise.all([0, 1, 2].map(async () => { while (fila.length) await uma(fila.shift()); }));
    este.lendo = false;
    if (envio !== este) return;
    if (este.tarefas.every((t) => t.estado === 'feita')) terminar(este); else mostrarLeitura(este);
  }
  async function terminar(este) {
    const docs = este.tarefas.flatMap((t) => t.docs || []);
    if (E.atual?.id !== este.controle) { envio = null; return; }
    if (!docs.length) { envio = null; if (d.aberta()) escolher('Não encontrei nenhuma nota. Tente uma foto mais nítida.'); return; }
    const sabe = aprender(E.gastos, E.empresas); let notas = [];
    // Só procura o QR Code nas contas em aberto que ainda estão sem o Pix.
    for (const t of este.tarefas) {
      const destas = (t.docs || []).map((x) => preparar(x, sabe)); notas.push(...destas);
      for (const foto of t.fotos || []) if (destas.some((n) => n.a_pagar && !n.pix)) comPix(destas, await pixDaFoto(foto).catch(() => null));
      t.fotos = null;
    }
    // Nome oficial de cada CNPJ. Se a consulta falhar, fica o nome impresso na nota.
    este.lendo = este.consultando = true; mostrarLeitura(este);
    const achadas = new Map(E.empresas.map((e) => [e.cnpj, e]));
    await Promise.all([...new Set(notas.map((n) => n.cnpj).filter((c) => c && !achadas.has(c)))].map(async (c) => { achadas.set(c, await consultar(c)); }));
    este.lendo = este.consultando = false; if (envio !== este) return; if (E.atual?.id !== este.controle) { envio = null; return; }
    notas = notas.map((n) => comEmpresa(n, achadas.get(n.cnpj), sabe));
    este.notas = marcarRepetidas(notas, E.gastos, podeEditar(E.papel)); este.sabe = sabe;
    if (d.aberta()) revisar(este); else d.avisar('Nota lida. Abra Lançar gasto para conferir.');
  }
  function mostrarLeitura(este) {
    if (envio !== este || !d.aberta('Ler nota')) return;
    const falhou = !este.lendo && este.tarefas.some((t) => t.estado === 'falhou'), deu = este.tarefas.some((t) => t.docs?.length);
    const estados = { feita: (t) => t.docs.length ? `${t.docs.length} ${t.docs.length === 1 ? 'nota' : 'notas'}, ${t.docs.reduce((s, x) => s + x.itens.length, 0)} itens` : 'Nenhuma nota encontrada', espera: () => 'Aguardando', agora: () => 'Lendo os itens…', falhou: (t) => t.erro };
    d.abrirJanela('Ler nota', h('p', { class: 'fraco', role: 'status' }, este.preparando ? 'Preparando as imagens…' : este.consultando ? 'Consultando o nome das empresas pelo CNPJ…' : falhou ? 'Parte da leitura não terminou.' : este.qr ? 'Buscando os itens na Fazenda. Você pode fechar esta janela sem perder a leitura.' : 'Notas longas podem levar mais de um minuto. Você pode fechar esta janela sem perder a leitura.'),
      h('ol', { class: 'etapas' }, este.tarefas.map((t) => h('li', { class: t.estado }, h('span', { class: 'sinal', 'aria-hidden': 'true' }), h('span', {}, t.nome, h('small', {}, estados[t.estado](t)))))),
      falhou && h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'forte', onclick: () => ler(este) }, 'Tentar de novo'), deu && h('button', { type: 'button', onclick: () => terminar(este) }, 'Conferir o que foi lido'),
        !deu && h('button', { type: 'button', onclick: () => { envio = null; escolher(); } }, este.qr ? 'Usar a foto' : 'Escolher outro arquivo')));
  }

  function revisar(este) {
    const erro = h('p', { class: 'erro-form', role: 'alert', hidden: true }), total = h('p', { class: 'total', 'aria-live': 'polite' });
    const salvar = h('button', { type: 'button', class: 'forte', onclick: () => d.tentar(async () => {
      erro.hidden = true; const usadas = este.notas.filter((n) => n.usar && n.itens.length);
      for (const n of usadas) { const falta = conferir(n); n.partes = !falta && n.pagou && (!n.a_pagar || n.quita) ? n.pagou.partes() : null; if (falta) throw new Error(usadas.length > 1 ? `${n.local || 'Nota'}: ${falta}` : falta); }
      const novas = usadas.filter((n) => !n.quita).flatMap((n) => { const ls = linhas(n, este.controle); if (n.partes) { for (const x of ls) { x.id = crypto.randomUUID(); x.parcelas = 1; } n.ids = ls.map((x) => x.id); } return ls; }), pagas = usadas.filter((n) => n.quita);
      if (new Set(pagas.map((n) => n.quita)).size < pagas.length) throw new Error('Duas notas estão pagando a mesma conta. Deixe só uma.');
      if (novas.length) await db.inserir('gastos', novas);
      envio = null; d.fechar();
      d.avisar([novas.length && `${novas.length} ${novas.length === 1 ? 'item salvo' : 'itens salvos'}.`, pagas.length && `${pagas.length} ${pagas.length === 1 ? 'conta paga' : 'contas pagas'}.`].filter(Boolean).join(' '));
      try {
        for (const n of pagas) await db.alterarVarios('gastos', n.quita.ids, { a_pagar: false, data: n.data, vencimento: n.quita.data, pagador: n.pagador || null, instituicao: n.instituicao || null });
        for (const n of usadas) if (n.partes) await db.dividir(este.controle, n.quita?.ids || n.ids, n.partes);
        const empresas = new Map(usadas.filter((n) => n.empresa).map((n) => [n.cnpj, { controle_id: este.controle, cnpj: n.cnpj, razao_social: n.empresa.razao_social, nome_fantasia: n.empresa.nome_fantasia, nome: n.local.trim() }]));
        if (empresas.size) await db.gravarEmpresas([...empresas.values()]);
      } catch (e) { d.avisar(e.message, true); }
      // Os itens já estão salvos: se o cruzamento falhar, ele se refaz no próximo lançamento.
      try { await db.rpc('cruzar', { controle: este.controle }); } finally { await d.recarregar(); }
    }, salvar, (m) => { erro.textContent = m; erro.hidden = false; }) }, 'Salvar');
    const somar = () => {
      const usadas = este.notas.filter((n) => n.usar), itens = usadas.filter((n) => !n.quita).flatMap((n) => n.itens), pagas = usadas.filter((n) => n.quita).length;
      total.textContent = [(itens.length || !pagas) && `${itens.length} ${itens.length === 1 ? 'item' : 'itens'}: ${reais(soma(itens))}`, pagas && `${pagas} ${pagas === 1 ? 'conta paga' : 'contas pagas'}`].filter(Boolean).join(' · '); salvar.disabled = !itens.length && !pagas;
    };

    const linhaItem = (nota, item, mudou) => {
      const nome = h('span', { class: 'nome' }), valor = h('span', { class: 'valor' }), conta = h('small', {});
      const pintar = () => { nome.textContent = item.nome || 'Sem nome'; valor.textContent = item.falta ? 'Sem valor' : reais(valorItem(item)); valor.className = `valor${item.falta ? ' alerta' : ''}`;
        conta.textContent = [item.categoria || 'Sem categoria', item.quantidade !== 1 || item.medida !== 'UN' ? `${br(item.quantidade)} ${item.medida} × ${reais(item.valor_unitario)}` : '', item.desconto > 0 ? `desconto ${reais(item.desconto)}` : ''].filter(Boolean).join(' · '); mudou(); };
      const num = (k) => (ev) => { item[k] = numero(ev.target.value || (k === 'desconto' ? '0' : '')) ?? NaN; if (k === 'valor_unitario') item.falta = Number.isNaN(item[k]); pintar(); };
      const txt = (k) => (ev) => { item[k] = ev.target.value; pintar(); };
      const cat = campoCategoria(E.gastos, item.categoria, item.subcategoria, (c, s) => { item.categoria = c; item.subcategoria = s; pintar(); });
      const corpo = h('div', { class: 'campos-item' }, item.texto && h('p', { class: 'fraco' }, `Na nota: ${item.texto}`),
        campo('Nome', { value: item.nome, list: 'n-item', oninput: txt('nome'), onchange: () => { Object.assign(item, classificarItem(item, este.sabe)); cat.definir(item.categoria, item.subcategoria); pintar(); } }),
        h('div', { class: 'dupla' }, campo('Quantidade', { value: br(item.quantidade), inputmode: 'decimal', oninput: num('quantidade') }), campo('Medida', { value: item.medida, list: 'n-medida', oninput: txt('medida') }),
          campo('Valor unitário (R$)', { value: item.falta ? '' : br(item.valor_unitario), inputmode: 'decimal', oninput: num('valor_unitario') }), campo('Desconto (R$)', { value: br(item.desconto), inputmode: 'decimal', oninput: num('desconto') }),
          ...cat.campos),
        h('button', { type: 'button', class: 'perigo', onclick: () => { nota.itens.splice(nota.itens.indexOf(item), 1); li.remove(); mudou(); } }, 'Tirar este item'));
      const li = h('li', {}, h('details', {}, h('summary', {}, nome, valor, conta), corpo)); pintar();
      return li;
    };
    const cartao = (nota) => {
      const porMes = h('p', { class: 'fraco por-mes', role: 'status' });
      const fecha = h('div', { class: 'fecha', role: 'status' }), lista = h('ul', { class: 'itens-nota' }), dentro = h('div', { class: 'dentro-nota' });
      const mudou = () => {
        nota.pagou.conferir();
        porMes.textContent = !nota.a_pagar && !nota.pagou.dividido() && nota.parcelas > 1 ? `${nota.parcelas} parcelas de cerca de ${reais(soma(nota.itens) / nota.parcelas)}, uma por mês` : '';
        const s = soma(nota.itens), dif = nota.total == null || Number.isNaN(s) ? 0 : centavos(s - nota.total);
        fecha.replaceChildren(...(Number.isNaN(s) ? [h('p', { class: 'alerta' }, 'Há um número que não consegui entender.')] : nota.total == null ? [h('p', { class: 'fraco' }, `Soma dos itens: ${reais(s)}. Não consegui ler o total da nota.`)]
          : Math.abs(dif) < 0.015 ? [h('p', { class: 'verde' }, `Os itens fecham com o total da nota: ${reais(nota.total)}`)]
            : [h('p', { class: 'alerta' }, `Os itens somam ${reais(s)}, e o total da nota é ${reais(nota.total)}. Confira os valores.`), dif > 0 && h('button', { type: 'button', onclick: () => { nota.itens = repartir(nota.itens, dif); encher(); } }, `Repartir ${reais(dif)} como desconto`)].filter(Boolean)));
        somar();
      };
      const encher = () => { lista.replaceChildren(...nota.itens.map((i) => linhaItem(nota, i, mudou))); mudou(); };
      const usar = h('input', { type: 'checkbox', checked: nota.usar, onchange: (ev) => { nota.usar = ev.target.checked; dentro.hidden = !nota.usar; somar(); } });
      const titulo = h('b', {}, nota.local || 'Nota sem local');
      const local = h('input', { value: nota.local, list: 'n-local', oninput: () => usarNome(local.value) }), nomes = h('div', { class: 'acoes nomes-empresa' });
      const usarNome = (n) => { nota.local = n; titulo.textContent = n || 'Nota sem local'; local.value = n;
        nomes.replaceChildren(...opcoesNome(nota.empresa, primeiro, nota.lido).filter((o) => o !== n).map((o) => h('button', { type: 'button', onclick: () => usarNome(o) }, `Usar “${o}”`))); };
      const primeiro = nota.local, compra = h('div', { class: 'dentro-nota' });
      nota.pagou = campoPagamento(E, nota, () => nota.quita?.total ?? (soma(nota.itens) || 0), () => { Object.assign(nota, nota.pagou.valor()); parcelas.hidden = nota.a_pagar || nota.pagou.dividido(); });
      const pagou = simples() ? h('details', { class: 'mais-detalhes' }, h('summary', {}, 'Quem pagou (opcional)'), nota.pagou.el) : nota.pagou.el, mostrarPagou = () => { pagou.hidden = nota.a_pagar && !nota.quita; nota.pagou.conferir(); };
      const quitar = (i) => { nota.quita = i === '' ? null : nota.quitacoes[i]; compra.hidden = Boolean(nota.quita); mostrarPagou(); somar(); };
      const situacao = h('select', { onchange: (ev) => { nota.a_pagar = ev.target.value === 'pagar'; mostrarParcelas(); } }, h('option', { value: 'paga' }, 'Paga'), h('option', { value: 'pagar' }, 'A pagar'));
      situacao.value = nota.a_pagar ? 'pagar' : 'paga';
      const parcelas = campo('Parcelas (1 = à vista)', { value: String(nota.parcelas), inputmode: 'numeric', oninput: (ev) => { nota.parcelas = /^\d+$/.test(ev.target.value.trim()) ? Number(ev.target.value) : NaN; mudou(); } });
      const pagarCom = h('p', { class: 'fraco' }, nota.pix || nota.boleto ? `Para pagar: ${[nota.pix && `Pix para ${lerPix(nota.pix).nome || 'recebedor não informado'}`, nota.boleto && 'código de barras'].filter(Boolean).join(' e ')}. Os códigos ficam no Resumo.` : 'Não li um código de pagamento. Dá para adicionar depois, no Resumo.');
      const mostrarParcelas = () => { parcelas.hidden = nota.a_pagar || nota.pagou.dividido(); pagarCom.hidden = !nota.a_pagar; mostrarPagou(); mudou(); };
      const conta = nota.quitacoes.length > 0 && campo('É o pagamento de uma conta?', { onchange: (ev) => quitar(ev.target.value) }, 'select');
      if (conta) { const s = conta.querySelector('select'); s.append(h('option', { value: '' }, 'Não, é outro gasto'), ...nota.quitacoes.map((c, i) => h('option', { value: String(i) }, `${c.ids.length > 1 ? c.local : c.descricao}, vence em ${dataBR(c.data)}`))); s.value = nota.quita ? String(nota.quitacoes.indexOf(nota.quita)) : ''; }
      usarNome(nota.local); compra.hidden = Boolean(nota.quita);
      dentro.append(h('div', { class: 'dupla' }, h('label', {}, 'Local', local),
        campo('Data', { type: 'date', value: nota.data, oninput: (ev) => { nota.data = ev.target.value; } })),
        nota.empresa ? h('p', { class: 'fraco' }, `${nota.empresa.razao_social}, CNPJ ${formatarCnpj(nota.cnpj)}`) : '', nomes, conta || '', pagou, compra);
      compra.append(h('div', { class: 'dupla' }, h('label', {}, 'Situação', situacao), parcelas), pagarCom, porMes, lista, fecha);
      dentro.hidden = !nota.usar; encher(); mostrarParcelas();
      return h('section', { class: 'nota-lida' }, h('label', { class: 'marcar' }, usar, h('span', { class: 'meio' }, titulo, h('small', {}, `${nota.itens.length} ${nota.itens.length === 1 ? 'item' : 'itens'}${nota.pagamento ? ` · ${nota.pagamento}` : ''}`)), h('span', { class: 'valor' }, reais(nota.total ?? soma(nota.itens)))),
        nota.avisos.length ? h('ul', { class: 'avisos-nota' }, nota.avisos.map((a) => h('li', {}, a))) : null, dentro);
    };
    const falhas = este.tarefas.filter((t) => t.estado === 'falhou').length;
    d.abrirJanela('Conferir notas', h('p', { class: 'fraco' }, 'Toque em um item para corrigir. Só as notas marcadas são salvas.'), falhas > 0 && h('p', { class: 'alerta' }, `${falhas} ${falhas === 1 ? 'arquivo não foi lido' : 'arquivos não foram lidos'}. Envie de novo depois de salvar.`), este.notas.map(cartao), erro,
      h('div', { class: 'rodape' }, total, h('button', { type: 'button', class: 'perigo', onclick: (ev) => {
        if (!ev.target.dataset.certeza) { ev.target.dataset.certeza = 1; ev.target.textContent = 'Descartar tudo?'; return; }
        envio = null; d.fechar();
      } }, 'Descartar'), salvar),
      d.sugestoes('n-local', d.unicos(E.gastos, 'local')), d.sugestoes('n-item', d.unicos(E.gastos, 'descricao')), d.sugestoes('n-medida', d.unicos(E.gastos, 'medida')));
    somar();
  }

  if (notaPendente(E.atual.id)) { if (envio.notas) revisar(envio); else { d.abrirJanela('Ler nota'); mostrarLeitura(envio); } } else { envio = null; escolher(); }
}
