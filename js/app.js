import * as db from './dados.js';
import { reais, dataBR, hojeISO, semAcento, numero, PAPEIS, podeLancar, podeEditar, lerNubank, lerPacote, resumo } from './regras.js';

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), janela = $('#janela');
const E = { usuario: null, acesso: {}, controles: [], atual: null, papel: null, aba: 'resumo', gastos: [], ganhos: [], movs: [], membros: [], transacoes: [], mes: hojeISO().slice(0, 7), busca: '', limite: 60 };

// Monta elementos sem innerHTML: descrição de nota ou extrato nunca vira código.
function h(tag, attrs = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v === 'boolean') el[k] = v;
    else if (k === 'value') el.value = v;
    else if (v != null) el.setAttribute(k, v);
  }
  el.append(...filhos.flat().filter((f) => f != null && f !== false));
  return el;
}
const campo = (rotulo, nome, attrs = {}) => h('label', {}, rotulo, h('input', { name: nome, ...attrs }));
const escolha = (rotulo, nome, ops, valor, attrs = {}) => {
  const s = h('select', { name: nome, ...attrs }, ops.map(([v, t]) => h('option', { value: v }, t)));
  if (valor != null) s.value = valor;
  return h('label', {}, rotulo, s);
};
let relogio;
function avisar(msg, erro = false) {
  const a = $('#aviso'); a.textContent = msg; a.className = `ver${erro ? ' erro' : ''}`;
  clearTimeout(relogio); relogio = setTimeout(() => { a.className = ''; }, erro ? 7000 : 3500);
}
async function tentar(fn, botao) {
  if (botao) botao.disabled = true;
  try { return await fn(); } catch (e) { avisar(e.message || String(e), true); } finally { if (botao) botao.disabled = false; }
}
const formulario = (enviar, ...filhos) => h('form', { onsubmit: (ev) => {
  ev.preventDefault(); const f = ev.currentTarget;
  tentar(() => enviar(Object.fromEntries(new FormData(f)), f), f.querySelector('[type=submit]'));
} }, ...filhos);
const enviarBtn = (t) => h('button', { type: 'submit', class: 'forte' }, t);

// ---------- entrada ----------
const CHAVE_CONVITE = 'fynance-convite';
function guardarConvite() {
  const m = location.hash.match(/^#convite=([0-9a-f]{64})$/);
  if (m) { localStorage.setItem(CHAVE_CONVITE, m[1]); history.replaceState(null, '', location.pathname); }
}
function telaEntrada(modo = localStorage.getItem(CHAVE_CONVITE) ? 'criar' : 'entrar') {
  const criar = modo === 'criar', esqueci = modo === 'esqueci';
  app.replaceChildren(h('div', { class: 'entrada' },
    h('img', { src: 'assets/icone-192.png', alt: '' }), h('h1', {}, 'Fynance'),
    h('p', { class: 'fraco' }, localStorage.getItem(CHAVE_CONVITE) ? 'Você recebeu um convite. Crie sua conta ou entre para aceitar.' : 'Controle financeiro item a item.'),
    formulario(async (d) => {
      if (esqueci) { await db.recuperar(d.email); avisar('Se houver conta com este e-mail, o link chega em instantes.'); return; }
      if (criar) {
        const r = await db.cadastrar(d.email, d.senha);
        if (!r.session) { avisar('Enviamos um link para confirmar o seu e-mail.'); telaEntrada('entrar'); return; }
      } else await db.entrar(d.email, d.senha);
      await abrir();
    },
    campo('E-mail', 'email', { type: 'email', required: true, autocomplete: 'email' }),
    !esqueci && campo('Senha', 'senha', { type: 'password', required: true, minlength: criar ? 10 : 1, autocomplete: criar ? 'new-password' : 'current-password' }),
    enviarBtn(esqueci ? 'Enviar link' : criar ? 'Criar conta' : 'Entrar')),
    h('div', { class: 'acoes' },
      h('button', { class: 'link', onclick: () => telaEntrada(criar || esqueci ? 'entrar' : 'criar') }, criar || esqueci ? 'Já tenho conta' : 'Criar conta'),
      !esqueci && h('button', { class: 'link', onclick: () => telaEntrada('esqueci') }, 'Esqueci a senha'))));
}
function telaNovaSenha() {
  app.replaceChildren(h('div', { class: 'entrada' }, h('h1', {}, 'Nova senha'), formulario(async (d) => {
    await db.trocarSenha(d.senha); avisar('Senha trocada.'); await abrir();
  }, campo('Nova senha', 'senha', { type: 'password', required: true, minlength: 10, autocomplete: 'new-password' }), enviarBtn('Salvar'))));
}

// ---------- carga ----------
async function abrir() {
  E.usuario = await db.sessao();
  if (!E.usuario) return telaEntrada();
  E.acesso = await db.rpc('iniciar');
  const convite = localStorage.getItem(CHAVE_CONVITE);
  if (convite) {
    localStorage.removeItem(CHAVE_CONVITE);
    await tentar(async () => { const c = await db.rpc('aceitar_convite', { token: convite }); E.acesso = await db.rpc('iniciar'); if (c) localStorage.setItem('fynance-controle', c); avisar('Convite aceito.'); });
  }
  E.controles = await db.controles();
  E.atual = E.controles.find((c) => c.id === localStorage.getItem('fynance-controle')) || E.controles[0] || null;
  if (E.atual) await carregar();
  desenhar();
}
async function carregar() {
  const c = E.atual.id;
  localStorage.setItem('fynance-controle', c);
  const [gastos, ganhos, movs, membros] = await Promise.all([db.todos('gastos', c), db.todos('ganhos', c), db.todos('movimentos', c), db.membros(c)]);
  if (E.atual?.id !== c) return;
  Object.assign(E, { gastos, ganhos, movs, membros, papel: membros.find((m) => m.user_id === E.usuario.id)?.papel });
  E.transacoes = movs.some((m) => m.conferir) && podeEditar(E.papel) ? (await db.todos('transacoes', c)).filter((t) => t.conferir) : [];
}
async function recarregar() { await carregar(); desenhar(); }

// ---------- telas ----------
const ABAS = { resumo: ['Resumo', telaResumo], gastos: ['Gastos', () => telaLista('gastos')], ganhos: ['Ganhos', () => telaLista('ganhos')], conferir: ['Conferir', telaConferir], importar: ['Importar', telaImportar], pessoas: ['Pessoas', telaPessoas] };
function desenhar() {
  if (!E.atual) {
    app.replaceChildren(h('div', { class: 'entrada' }, h('h1', {}, 'Bem-vindo ao Fynance'),
      E.acesso.pode_criar ? formNovoControle() : h('p', {}, 'Para começar, abra o link de convite que você recebeu. Sem convite, peça um a quem administra o site.'),
      h('button', { class: 'link', onclick: sair }, 'Sair')));
    return;
  }
  const visiveis = Object.keys(ABAS).filter((a) => podeEditar(E.papel) || !['importar', 'conferir'].includes(a)).filter((a) => a !== 'conferir' || E.transacoes.length);
  if (!visiveis.includes(E.aba)) E.aba = 'resumo';
  const sel = h('select', { 'aria-label': 'Controle', onchange: (ev) => {
    if (ev.target.value === '+') { ev.target.value = E.atual.id; abrirJanela('Novo controle', formNovoControle()); return; }
    E.atual = E.controles.find((c) => c.id === ev.target.value); E.limite = 60; tentar(recarregar);
  } }, E.controles.map((c) => h('option', { value: c.id }, c.nome)), E.acesso.pode_criar && h('option', { value: '+' }, 'Novo controle…'));
  sel.value = E.atual.id;
  app.replaceChildren(
    h('header', {}, h('img', { src: 'assets/icone-192.png', alt: 'Fynance' }), sel, h('button', { class: 'fim', onclick: sair }, 'Sair')),
    h('nav', { 'aria-label': 'Seções' }, h('div', {}, visiveis.map((a) => h('button', { 'aria-current': a === E.aba ? 'page' : null, onclick: () => { E.aba = a; E.busca = ''; E.limite = 60; desenhar(); } }, ABAS[a][0])))),
    h('main', {}, ABAS[E.aba][1]()));
}
const sair = () => tentar(async () => { await db.sair(); location.reload(); });
const formNovoControle = () => formulario(async (d) => {
  const id = await db.rpc('criar_controle', { nome: d.nome });
  localStorage.setItem('fynance-controle', id); janela.close(); await abrir();
}, campo('Nome do controle', 'nome', { required: true, maxlength: 80, placeholder: 'Casa' }), enviarBtn('Criar controle'));
const campoMes = () => h('label', {}, 'Mês', h('input', { type: 'month', value: E.mes, onchange: (ev) => { E.mes = ev.target.value; E.limite = 60; desenhar(); } }));

function telaResumo() {
  const r = resumo(E.movs, E.mes || hojeISO().slice(0, 7), hojeISO());
  const cats = Object.entries(r.categorias).sort((a, b) => b[1] - a[1]);
  return [
    h('div', { class: 'barra' }, campoMes(), podeLancar(E.papel) && h('button', { class: 'forte', onclick: () => editar('gastos') }, 'Lançar gasto')),
    h('div', { class: 'numeros' },
      h('div', {}, 'Ganhos', h('b', { class: 'verde' }, reais(r.ganhos))), h('div', {}, 'Gastos', h('b', {}, reais(r.gastos))),
      h('div', {}, 'Saldo', h('b', { class: r.ganhos < r.gastos ? 'alerta' : 'verde' }, reais(r.ganhos - r.gastos))), h('div', {}, 'A pagar no mês', h('b', {}, reais(r.aPagar)))),
    r.genericos > 0 && h('p', { class: 'fraco' }, `${reais(r.genericos)} dos gastos ainda vêm só da fatura ou do extrato, sem os itens.`),
    h('section', {}, h('h2', {}, 'Gastos por categoria'), cats.length
      ? h('ul', { class: 'lista' }, cats.map(([c, v]) => h('li', {}, h('span', { class: 'meio' }, c), h('span', { class: 'valor' }, reais(v)))))
      : h('p', { class: 'fraco' }, 'Nenhum gasto neste mês.'))];
}

function telaLista(tabela) {
  const gasto = tabela === 'gastos', natureza = gasto ? 'gasto' : 'ganho';
  const linhasEl = h('div');
  const pintar = () => {
    const q = semAcento(E.busca);
    const genericas = E.movs.filter((m) => !m.detalhado && m.natureza === natureza);
    const linhas = [...E[tabela], ...genericas].filter((l) => (!E.mes || l.data.startsWith(E.mes)) && (!q || semAcento(`${l.descricao} ${l.local} ${l.categoria} ${l.subcategoria || ''}`).includes(q)))
      .sort((a, b) => b.data.localeCompare(a.data));
    const total = linhas.reduce((s, l) => s + Number(l.valor_total ?? l.valor), 0);
    linhasEl.replaceChildren(h('p', { class: 'fraco' }, `${linhas.length} ${linhas.length === 1 ? 'lançamento' : 'lançamentos'}, ${reais(total)}`),
      h('ul', { class: 'lista' }, linhas.slice(0, E.limite).map((l) => {
        const generica = l.detalhado === false;
        return h('li', {}, h('span', { class: 'meio' }, l.descricao,
          h('small', {}, generica ? `${dataBR(l.data)} · sem detalhe dos itens` : `${dataBR(l.data)} · ${l.local} · ${l.categoria}${gasto && Number(l.quantidade) !== 1 ? ` · ${Number(l.quantidade).toLocaleString('pt-BR')} ${l.medida}` : ''}${l.data > hojeISO() ? ' · a pagar' : ''}`)),
        h('span', { class: 'valor' }, reais(l.valor_total ?? l.valor)),
        !generica && podeEditar(E.papel) && h('button', { 'aria-label': `Editar ${l.descricao}`, onclick: () => editar(tabela, l) }, 'Editar'));
      })),
      linhas.length > E.limite ? h('button', { onclick: () => { E.limite += 100; pintar(); } }, 'Mostrar mais') : '');
  };
  pintar();
  return [h('div', { class: 'barra' }, h('label', {}, 'Buscar', h('input', { type: 'search', value: E.busca, placeholder: 'Item, local ou categoria', oninput: (ev) => { E.busca = ev.target.value; pintar(); } })), campoMes(),
    E.mes && h('button', { onclick: () => { E.mes = ''; desenhar(); } }, 'Todos os meses'),
    podeLancar(E.papel) && h('button', { class: 'forte', onclick: () => editar(tabela) }, gasto ? 'Lançar gasto' : 'Lançar ganho')), linhasEl];
}

function abrirJanela(titulo, ...conteudo) {
  janela.replaceChildren(h('h2', {}, titulo), ...conteudo.flat(), h('button', { class: 'link', onclick: () => janela.close() }, 'Fechar'));
  if (!janela.open) janela.showModal();
}
const unicos = (lista, c) => [...new Set(lista.map((l) => l[c]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const sugestoes = (id, vs) => h('datalist', { id }, vs.map((v) => h('option', { value: v })));
const br = (n) => (n == null ? '' : String(Number(n)).replace('.', ','));

function editar(tabela, l = null) {
  const gasto = tabela === 'gastos', v = l || {}, base = E[tabela];
  const exigir = (t, nome) => { const n = numero(t); if (n === null || n < 0) throw new Error(`Confira o campo ${nome}.`); return n; };
  const total = h('p', { class: 'fraco' });
  const f = formulario(async (d) => {
    const linha = gasto
      ? { data: d.data, local: d.local.trim(), descricao: d.descricao.trim(), quantidade: exigir(d.quantidade, 'Quantidade'), medida: d.medida.trim(), valor_unitario: exigir(d.valor_unitario, 'Valor unitário'), desconto_total: exigir(d.desconto_total || '0', 'Desconto'), tipo_custo: d.tipo, categoria: d.categoria.trim(), subcategoria: d.subcategoria.trim() || null }
      : { data: d.data, local: d.local.trim(), descricao: d.descricao.trim(), categoria: d.categoria.trim(), tipo_ganho: d.tipo, valor: exigir(d.valor, 'Valor') };
    if (l) await db.alterar(tabela, l.id, linha); else await db.inserir(tabela, { ...linha, controle_id: E.atual.id });
    if (!l) await db.rpc('cruzar', { controle: E.atual.id });
    janela.close(); avisar('Salvo.'); await recarregar();
  },
  h('div', { class: 'dupla' }, campo('Data', 'data', { type: 'date', required: true, value: v.data || hojeISO() }), campo('Local', 'local', { required: true, list: 'd-local', value: v.local || '' })),
  campo(gasto ? 'Item' : 'Descrição', 'descricao', { required: true, list: 'd-item', value: v.descricao || '' }),
  gasto && h('div', { class: 'dupla' }, campo('Quantidade', 'quantidade', { required: true, inputmode: 'decimal', value: br(v.quantidade ?? 1) }), campo('Medida', 'medida', { required: true, list: 'd-medida', value: v.medida || 'UN' })),
  gasto ? h('div', { class: 'dupla' }, campo('Valor unitário (R$)', 'valor_unitario', { required: true, inputmode: 'decimal', value: br(v.valor_unitario) }), campo('Desconto total (R$)', 'desconto_total', { inputmode: 'decimal', value: br(v.desconto_total ?? 0) }))
    : campo('Valor (R$)', 'valor', { required: true, inputmode: 'decimal', value: br(v.valor) }),
  h('div', { class: 'dupla' }, campo('Categoria', 'categoria', { required: true, list: 'd-cat', value: v.categoria || '' }),
    gasto ? campo('Subcategoria', 'subcategoria', { list: 'd-sub', value: v.subcategoria || '' }) : null,
    escolha(gasto ? 'Tipo de custo' : 'Tipo de ganho', 'tipo', [['Variável', 'Variável'], ['Fixo', 'Fixo']], v.tipo_custo || v.tipo_ganho || 'Variável')),
  gasto && total,
  h('div', { class: 'acoes' }, enviarBtn('Salvar'), l && h('button', { type: 'button', class: 'perigo', onclick: (ev) => {
    if (ev.target.dataset.certeza) return tentar(async () => { await db.apagar(tabela, l.id); janela.close(); avisar('Apagado.'); await recarregar(); }, ev.target);
    ev.target.dataset.certeza = 1; ev.target.textContent = 'Apagar de vez?';
  } }, 'Apagar')),
  sugestoes('d-local', unicos(base, 'local')), sugestoes('d-item', unicos(base, 'descricao')), sugestoes('d-cat', unicos(base, 'categoria')),
  gasto && sugestoes('d-medida', unicos(base, 'medida')), gasto && sugestoes('d-sub', unicos(base, 'subcategoria')));
  if (gasto) {
    const conta = () => { const [q, u, d] = ['quantidade', 'valor_unitario', 'desconto_total'].map((n) => numero(f.elements[n].value) || 0); total.textContent = `Total: ${reais(q * u - d)}`; };
    f.addEventListener('input', conta); conta();
    // Item já comprado traz a última classificação.
    if (!l) f.elements.descricao.addEventListener('change', () => {
      const a = base.find((g) => semAcento(g.descricao) === semAcento(f.elements.descricao.value));
      if (a) { f.elements.categoria.value = a.categoria; f.elements.subcategoria.value = a.subcategoria || ''; f.elements.medida.value = a.medida; f.elements.tipo.value = a.tipo_custo; }
    });
  }
  abrirJanela(l ? 'Editar' : gasto ? 'Lançar gasto' : 'Lançar ganho', f);
}

function telaConferir() {
  return [h('p', { class: 'fraco' }, 'Estes lançamentos da fatura ou do extrato têm mais de uma compra detalhada possível. Escolha a certa para não contar em dobro.'),
    h('ul', { class: 'lista' }, E.transacoes.map((t) => {
      const tabela = t.tipo === 'ganho' ? 'ganhos' : 'gastos', grupos = {};
      const perto = E[tabela].filter((g) => !g.transacao_id && Math.abs(Date.parse(g.data) - Date.parse(t.data)) <= 3 * 864e5);
      for (const g of perto) {
        const v = Number(g.valor_total ?? g.valor);
        if (v === Number(t.valor)) grupos[g.id] = { rotulo: `${dataBR(g.data)} · ${g.local} · ${g.descricao}`, ids: [g.id] };
      }
      const compras = {};
      for (const g of perto) { const k = `${g.data}|${g.local}`; (compras[k] ||= []).push(g); }
      for (const [k, gs] of Object.entries(compras)) if (gs.length > 1 && Math.abs(gs.reduce((s, g) => s + Number(g.valor_total ?? g.valor), 0) - t.valor) < 0.005) grupos[k] = { rotulo: `${dataBR(gs[0].data)} · ${gs[0].local} · ${gs.length} itens`, ids: gs.map((g) => g.id) };
      const s = escolha('Corresponde a', 'g', [['', 'Nenhuma: é outra compra'], ...Object.entries(grupos).map(([k, g]) => [k, g.rotulo])]);
      return h('li', {}, h('div', { class: 'meio' }, `${t.descricao} · ${reais(t.valor)}`, h('small', {}, dataBR(t.data)), s),
        h('button', { onclick: (ev) => tentar(async () => {
          for (const id of grupos[$('select', s).value]?.ids || []) await db.alterar(tabela, id, { transacao_id: t.id });
          await db.alterar('transacoes', t.id, { conferir: false, revisado: true }); await recarregar();
        }, ev.target) }, 'Confirmar'));
    }))];
}

function telaImportar() {
  const andamento = h('p', { class: 'fraco', role: 'status' });
  return [h('section', {}, h('h2', {}, 'Importar arquivo'),
    h('p', { class: 'fraco' }, 'Aceita o CSV do extrato ou da fatura do Nubank e o pacote de importação do Fynance. Repetir o mesmo arquivo não duplica nada.'),
    formulario(async (d, f) => {
      const arquivos = [...f.elements.arquivo.files]; let novas = 0;
      for (const a of arquivos) {
        const texto = await a.text();
        const p = a.name.endsWith('.json') ? lerPacote(texto) : { transacoes: lerNubank(texto, d.titular) };
        for (const [t, linhas] of Object.entries(p)) novas += await db.importar(t, E.atual.id, linhas, (n, de) => { andamento.textContent = `${a.name}: ${t} ${n} de ${de}`; });
      }
      andamento.textContent = 'Cruzando com o que já existe…';
      const ligadas = await db.rpc('cruzar', { controle: E.atual.id });
      await recarregar(); avisar(`${novas} registros novos. ${ligadas} compras ligadas à fatura ou ao extrato.`);
    },
    campo('Seu nome como aparece no banco', 'titular', { placeholder: 'Para não contar transferências entre suas contas', autocomplete: 'name' }),
    campo('Arquivos', 'arquivo', { type: 'file', multiple: true, required: true, accept: '.csv,.json' }), enviarBtn('Importar')), andamento)];
}

function telaPessoas() {
  const manda = podeEditar(E.papel), papeis = ['admin', 'lancador', 'leitor'].map((p) => [p, `${PAPEIS[p][0]}: ${PAPEIS[p][1]}`]);
  const mostrarLink = (token, texto) => {
    const link = `${location.origin}${location.pathname}#convite=${token}`;
    abrirJanela('Convite criado', h('p', {}, texto), h('input', { readonly: true, value: link, 'aria-label': 'Link do convite', onfocus: (ev) => ev.target.select() }),
      h('button', { class: 'forte', onclick: () => tentar(async () => { await navigator.clipboard.writeText(link); avisar('Link copiado.'); }) }, 'Copiar link'));
  };
  return [h('section', {}, h('h2', {}, `Quem acessa ${E.atual.nome}`), h('ul', { class: 'lista pessoas' }, E.membros.map((m) => {
    const eu = m.user_id === E.usuario.id, fixo = m.papel === 'dono' || !manda || eu;
    return h('li', {}, h('span', { class: 'meio' }, m.email, h('small', {}, eu ? `${PAPEIS[m.papel][0]} (você)` : PAPEIS[m.papel][0])),
      !fixo && h('select', { 'aria-label': `Permissão de ${m.email}`, onchange: (ev) => tentar(async () => { await db.rpc('mudar_papel', { controle: E.atual.id, pessoa: m.user_id, novo: ev.target.value }); avisar('Permissão alterada.'); }).finally(() => tentar(recarregar)) },
        papeis.map(([v, t]) => { const o = h('option', { value: v }, t.split(':')[0]); if (v === m.papel) o.setAttribute('selected', ''); return o; })),
      m.papel !== 'dono' && (manda || eu) && h('button', { class: 'perigo', onclick: (ev) => {
        if (!ev.target.dataset.certeza) { ev.target.dataset.certeza = 1; ev.target.textContent = 'Confirmar?'; return; }
        tentar(async () => { await db.rpc('remover_membro', { controle: E.atual.id, pessoa: m.user_id }); if (eu) await abrir(); else await recarregar(); }, ev.target);
      } }, eu ? 'Sair do controle' : 'Remover'));
  }))),
  manda && h('section', {}, h('h2', {}, 'Convidar para este controle'), formulario(async (d) => {
    mostrarLink(await db.rpc('criar_convite', { controle: E.atual.id, papel: d.papel }), `Quem abrir o link entra em ${E.atual.nome} como ${PAPEIS[d.papel][0].toLowerCase()}. Vale por 7 dias, para uma pessoa.`);
  }, escolha('Permissão', 'papel', papeis, 'lancador'), enviarBtn('Gerar convite'))),
  E.acesso.gestor && h('section', {}, h('h2', {}, 'Convidar para o Fynance'), h('p', { class: 'fraco' }, 'A pessoa cria o próprio controle, do zero. Você não vê os dados dela no app.'),
    h('button', { onclick: (ev) => tentar(async () => mostrarLink(await db.rpc('criar_convite', {}), 'Quem abrir o link cria o próprio controle. Vale por 7 dias, para uma pessoa.'), ev.target) }, 'Gerar convite de conta'))];
}

guardarConvite();
let trocando = false;
db.aoMudar((ev) => { if (ev === 'PASSWORD_RECOVERY') { trocando = true; telaNovaSenha(); } });
tentar(async () => {
  try { const u = await db.sessao(); if (trocando) return; if (u) await abrir(); else telaEntrada(); }
  catch (e) { app.replaceChildren(h('div', { class: 'entrada' }, h('h1', {}, 'Não consegui abrir'), h('p', {}, e.message), h('button', { class: 'forte', onclick: () => location.reload() }, 'Tentar de novo'))); }
});
