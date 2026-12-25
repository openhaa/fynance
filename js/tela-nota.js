// Lê notas por foto ou PDF e deixa a pessoa conferir antes de salvar.
import * as db from './dados.js';
import { h, icone } from './ui.js';
import { reais, numero, hojeISO } from './regras.js';
import { aprender, vocabulario, classificarItem, preparar, marcarRepetidas, linhas, conferir, soma, valorItem, repartir, centavos } from './notas.js';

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
  return { tipo: 'image/jpeg', data: await base64(blob) };
}
// O leitor de PDF só é baixado quando alguém envia um PDF.
const abrirPDF = () => window.PDFLib || new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'vendor/pdf-lib.min.js'; s.onload = () => ok(window.PDFLib); s.onerror = () => { s.remove(); erro(new Error('Sem conexão com a internet.')); }; document.head.append(s); });
async function paginas(arquivo) {
  const { PDFDocument } = await abrirPDF();
  let pdf; try { pdf = await PDFDocument.load(await arquivo.arrayBuffer()); } catch { throw new Error('Não consegui abrir o PDF. Ele pode ter senha.'); }
  if (pdf.getPageCount() > MAX_PARTES) throw new Error(`O PDF tem mais de ${MAX_PARTES} páginas.`);
  const partes = [];
  for (const i of pdf.getPageIndices()) {
    const um = await PDFDocument.create(); um.addPage((await um.copyPages(pdf, [i]))[0]);
    partes.push({ tipo: 'application/pdf', data: await base64(new Blob([await um.save()])) });
  }
  return partes;
}

export function abrirNota(E, d) {
  const campo = (rotulo, attrs, el = 'input') => h('label', {}, rotulo, h(el, attrs));

  function escolher(erro) {
    const juntas = h('input', { type: 'checkbox' });
    d.abrirJanela('Ler nota',
      h('p', { class: 'fraco' }, 'Fotografe a nota inteira, com boa luz. Você confere tudo antes de salvar.'),
      h('label', { class: 'marcar' }, juntas, 'As fotos ou páginas são partes da mesma nota'),
      h('label', { class: 'soltar' }, icone('foto'), h('b', {}, 'Tirar foto ou escolher arquivos'), h('span', { class: 'fraco' }, `JPG, PNG ou PDF, até ${MAX_PARTES} fotos ou páginas`),
        h('input', { type: 'file', multiple: true, accept: 'image/*,application/pdf', onchange: (ev) => { if (ev.target.files.length) comecar([...ev.target.files], juntas.checked); } })),
      erro && h('p', { class: 'erro-form', role: 'alert' }, erro));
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
        t.docs = (await db.lerNota({ controle: este.controle, hoje: hojeISO(), ...este.lista, partes: t.partes.map(({ tipo, data }) => ({ tipo, data })) })).documentos;
        t.estado = 'feita'; t.partes = null;
      } catch (e) { t.estado = 'falhou'; t.erro = e.message; }
      mostrarLeitura(este);
    };
    if (fila.length) await uma(fila.shift());
    await Promise.all([0, 1, 2].map(async () => { while (fila.length) await uma(fila.shift()); }));
    este.lendo = false;
    if (envio !== este) return;
    if (este.tarefas.every((t) => t.estado === 'feita')) terminar(este); else mostrarLeitura(este);
  }
  function terminar(este) {
    const docs = este.tarefas.flatMap((t) => t.docs || []);
    if (E.atual?.id !== este.controle) { envio = null; return; }
    if (!docs.length) { envio = null; if (d.aberta()) escolher('Não encontrei nenhuma nota. Tente uma foto mais nítida.'); return; }
    const sabe = aprender(E.gastos);
    este.notas = marcarRepetidas(docs.map((x) => preparar(x, sabe)), E.gastos); este.sabe = sabe;
    if (d.aberta()) revisar(este); else d.avisar('Nota lida. Abra Lançar gasto para conferir.');
  }
  function mostrarLeitura(este) {
    if (envio !== este || !d.aberta('Ler nota')) return;
    const falhou = !este.lendo && este.tarefas.some((t) => t.estado === 'falhou'), deu = este.tarefas.some((t) => t.docs?.length);
    const estados = { feita: (t) => t.docs.length ? `${t.docs.length} ${t.docs.length === 1 ? 'nota' : 'notas'}, ${t.docs.reduce((s, x) => s + x.itens.length, 0)} itens` : 'Nenhuma nota encontrada', espera: () => 'Aguardando', agora: () => 'Lendo os itens…', falhou: (t) => t.erro };
    d.abrirJanela('Ler nota', h('p', { class: 'fraco', role: 'status' }, este.preparando ? 'Preparando as imagens…' : falhou ? 'Parte da leitura não terminou.' : 'Notas longas podem levar mais de um minuto. Você pode fechar esta janela sem perder a leitura.'),
      h('ol', { class: 'etapas' }, este.tarefas.map((t) => h('li', { class: t.estado }, h('span', { class: 'sinal', 'aria-hidden': 'true' }), h('span', {}, t.nome, h('small', {}, estados[t.estado](t)))))),
      falhou && h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'forte', onclick: () => ler(este) }, 'Tentar de novo'), deu && h('button', { type: 'button', onclick: () => terminar(este) }, 'Conferir o que foi lido'),
        !deu && h('button', { type: 'button', onclick: () => { envio = null; escolher(); } }, 'Escolher outro arquivo')));
  }

  function revisar(este) {
    const erro = h('p', { class: 'erro-form', role: 'alert', hidden: true }), total = h('p', { class: 'total', 'aria-live': 'polite' });
    const salvar = h('button', { type: 'button', class: 'forte', onclick: () => d.tentar(async () => {
      erro.hidden = true; const usadas = este.notas.filter((n) => n.usar && n.itens.length);
      for (const n of usadas) { const falta = conferir(n); if (falta) throw new Error(usadas.length > 1 ? `${n.local || 'Nota'}: ${falta}` : falta); }
      const novas = usadas.flatMap((n) => linhas(n, este.controle));
      await db.inserir('gastos', novas); envio = null;
      d.fechar(); d.avisar(`${novas.length} ${novas.length === 1 ? 'item salvo' : 'itens salvos'}.`);
      // Os itens já estão salvos: se o cruzamento falhar, ele se refaz no próximo lançamento.
      try { await db.rpc('cruzar', { controle: este.controle }); } finally { await d.recarregar(); }
    }, salvar, (m) => { erro.textContent = m; erro.hidden = false; }) }, 'Salvar');
    const somar = () => {
      const usadas = este.notas.filter((n) => n.usar), itens = usadas.flatMap((n) => n.itens);
      total.textContent = `${itens.length} ${itens.length === 1 ? 'item' : 'itens'}: ${reais(soma(itens))}`; salvar.disabled = !itens.length;
    };
    const cats = d.unicos(E.gastos, 'categoria');

    const linhaItem = (nota, item, mudou) => {
      const nome = h('span', { class: 'nome' }), valor = h('span', { class: 'valor' }), conta = h('small', {});
      const pintar = () => { nome.textContent = item.nome || 'Sem nome'; valor.textContent = item.falta ? 'Sem valor' : reais(valorItem(item)); valor.className = `valor${item.falta ? ' alerta' : ''}`;
        conta.textContent = [item.categoria || 'Sem categoria', item.quantidade !== 1 || item.medida !== 'UN' ? `${br(item.quantidade)} ${item.medida} × ${reais(item.valor_unitario)}` : '', item.desconto > 0 ? `desconto ${reais(item.desconto)}` : ''].filter(Boolean).join(' · '); mudou(); };
      const num = (k) => (ev) => { item[k] = numero(ev.target.value || (k === 'desconto' ? '0' : '')) ?? NaN; if (k === 'valor_unitario') item.falta = Number.isNaN(item[k]); pintar(); };
      const txt = (k) => (ev) => { item[k] = ev.target.value; pintar(); };
      const cat = h('input', { value: item.categoria, list: 'n-cat', oninput: txt('categoria') }), sub = h('input', { value: item.subcategoria, list: 'n-sub', oninput: txt('subcategoria') });
      const corpo = h('div', { class: 'campos-item' }, item.texto && h('p', { class: 'fraco' }, `Na nota: ${item.texto}`),
        campo('Nome', { value: item.nome, list: 'n-item', oninput: txt('nome'), onchange: () => { Object.assign(item, classificarItem(item, este.sabe)); cat.value = item.categoria; sub.value = item.subcategoria; pintar(); } }),
        h('div', { class: 'dupla' }, campo('Quantidade', { value: br(item.quantidade), inputmode: 'decimal', oninput: num('quantidade') }), campo('Medida', { value: item.medida, list: 'n-medida', oninput: txt('medida') }),
          campo('Valor unitário (R$)', { value: item.falta ? '' : br(item.valor_unitario), inputmode: 'decimal', oninput: num('valor_unitario') }), campo('Desconto (R$)', { value: br(item.desconto), inputmode: 'decimal', oninput: num('desconto') }),
          h('label', {}, 'Categoria', cat), h('label', {}, 'Subcategoria', sub)),
        h('button', { type: 'button', class: 'perigo', onclick: () => { nota.itens.splice(nota.itens.indexOf(item), 1); li.remove(); mudou(); } }, 'Tirar este item'));
      const li = h('li', {}, h('details', {}, h('summary', {}, nome, valor, conta), corpo)); pintar();
      return li;
    };
    const cartao = (nota) => {
      const porMes = h('p', { class: 'fraco por-mes', role: 'status' });
      const fecha = h('div', { class: 'fecha', role: 'status' }), lista = h('ul', { class: 'itens-nota' }), dentro = h('div', { class: 'dentro-nota' });
      const mudou = () => {
        porMes.textContent = nota.parcelas > 1 ? `${nota.parcelas} parcelas de cerca de ${reais(soma(nota.itens) / nota.parcelas)}, uma por mês` : '';
        const s = soma(nota.itens), dif = nota.total == null || Number.isNaN(s) ? 0 : centavos(s - nota.total);
        fecha.replaceChildren(...(Number.isNaN(s) ? [h('p', { class: 'alerta' }, 'Há um número que não consegui entender.')] : nota.total == null ? [h('p', { class: 'fraco' }, `Soma dos itens: ${reais(s)}. Não consegui ler o total da nota.`)]
          : Math.abs(dif) < 0.015 ? [h('p', { class: 'verde' }, `Os itens fecham com o total da nota: ${reais(nota.total)}`)]
            : [h('p', { class: 'alerta' }, `Os itens somam ${reais(s)}, e o total da nota é ${reais(nota.total)}. Confira os valores.`), dif > 0 && h('button', { type: 'button', onclick: () => { nota.itens = repartir(nota.itens, dif); encher(); } }, `Repartir ${reais(dif)} como desconto`)].filter(Boolean)));
        somar();
      };
      const encher = () => { lista.replaceChildren(...nota.itens.map((i) => linhaItem(nota, i, mudou))); mudou(); };
      const usar = h('input', { type: 'checkbox', checked: nota.usar, onchange: (ev) => { nota.usar = ev.target.checked; dentro.hidden = !nota.usar; somar(); } });
      const titulo = h('b', {}, nota.local || 'Nota sem local');
      dentro.append(h('div', { class: 'dupla' }, campo('Local', { value: nota.local, list: 'n-local', oninput: (ev) => { nota.local = ev.target.value; titulo.textContent = nota.local || 'Nota sem local'; } }),
        campo('Data', { type: 'date', value: nota.data, oninput: (ev) => { nota.data = ev.target.value; } })),
        h('div', { class: 'dupla' }, campo('Parcelas (1 = à vista)', { value: String(nota.parcelas), inputmode: 'numeric', oninput: (ev) => { nota.parcelas = /^\d+$/.test(ev.target.value.trim()) ? Number(ev.target.value) : NaN; mudou(); } }), porMes), lista, fecha);
      dentro.hidden = !nota.usar; encher();
      return h('section', { class: 'nota-lida' }, h('label', { class: 'marcar' }, usar, h('span', { class: 'meio' }, titulo, h('small', {}, `${nota.itens.length} ${nota.itens.length === 1 ? 'item' : 'itens'}${nota.pagamento ? ` · ${nota.pagamento}` : ''}`)), h('span', { class: 'valor' }, reais(nota.total ?? soma(nota.itens)))),
        nota.avisos.length ? h('ul', { class: 'avisos-nota' }, nota.avisos.map((a) => h('li', {}, a))) : null, dentro);
    };
    const falhas = este.tarefas.filter((t) => t.estado === 'falhou').length;
    d.abrirJanela('Conferir notas', h('p', { class: 'fraco' }, 'Toque em um item para corrigir. Só as notas marcadas são salvas.'), falhas > 0 && h('p', { class: 'alerta' }, `${falhas} ${falhas === 1 ? 'arquivo não foi lido' : 'arquivos não foram lidos'}. Envie de novo depois de salvar.`), este.notas.map(cartao), erro,
      h('div', { class: 'rodape' }, total, h('button', { type: 'button', class: 'perigo', onclick: (ev) => {
        if (!ev.target.dataset.certeza) { ev.target.dataset.certeza = 1; ev.target.textContent = 'Descartar tudo?'; return; }
        envio = null; d.fechar();
      } }, 'Descartar'), salvar),
      d.sugestoes('n-local', d.unicos(E.gastos, 'local')), d.sugestoes('n-item', d.unicos(E.gastos, 'descricao')), d.sugestoes('n-cat', cats), d.sugestoes('n-sub', d.unicos(E.gastos, 'subcategoria')), d.sugestoes('n-medida', d.unicos(E.gastos, 'medida')));
    somar();
  }

  if (notaPendente(E.atual.id)) { if (envio.notas) revisar(envio); else { d.abrirJanela('Ler nota'); mostrarLeitura(envio); } } else { envio = null; escolher(); }
}
