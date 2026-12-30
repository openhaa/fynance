import * as db from './dados.js';
import { h, icone, botaoIcone, marca, seletorTema, nomeMes, somaMes } from './ui.js';
import { codigosDaConta } from './tela-pagar.js';
import { telaResumo } from './tela-resumo.js';
import { telaMetricas } from './tela-metricas.js';
import { telaDividas, janelaDivida } from './tela-dividas.js';
import { janelaNegociar } from './negociar.js';
import { telaPainel } from './tela-painel.js';
import { iconeTag } from './icones-tag.js';
import { botoesDoTopo } from './sino.js';
import { dosCartoes, naVisao, telaCartoes, VISOES } from './tela-cartoes.js';
import { ORIGENS, origemDe } from './faturas.js';
import { telaOrcamento } from './tela-orcamento.js';
import { telaRecorrentes } from './tela-recorrentes.js';
import { telaPlano } from './tela-plano.js';
import { classificacao, secaoCategorias } from './tela-categorizar.js';
import { janelaPerguntar } from './perguntar.js';
import { DUVIDA, ficha, retirar } from './completar.js';
import { aplicarRegras } from './regras-categoria.js';
import { SEM_DETALHE, camposTags, comTags, tagsDe, tagsUsadas, temTodas } from './tags.js';
import { apelidos } from './metricas.js';
import { carregarPreferencias, mudarPreferencias, preferencias, simples } from './preferencias.js';
import { rever, talvezGuiar, temGuia } from './guia.js';
import { GUIA_DA_JANELA } from './guia-textos.js';
import { boasVindas, primeirosPassos, telaAjuda, telasDoMenu } from './tela-ajuda.js';
import { decodificar, FOLGA, lerCSVBanco, lerOFX, semRepetidos } from './extratos.js';
import { coletarSozinha, painelBancos } from './tela-bancos.js';
import { abrirNota, notaPendente } from './tela-nota.js';
import * as dryver from './dryver.js';
import { telaCodigo } from './duas-etapas.js';
import { logo, logoDe } from './logos.js';
import { daMesmaNota } from './notas.js';
import { campoTags } from './campo-tags.js';
import { campoPagamento } from './campo-pagador.js';
import { cnpjValido, consultar } from './empresas.js';
import { candidatos, contasDe, dePagador, diasDeAtraso, emDias, mesmasPartes, BANCOS, parcelar, reais, dataBR, hojeISO, semAcento, numero, PAPEIS, podeLancar, podeEditar, ehNubank, lerNubank, lerPacote } from './regras.js';

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), janela = $('#janela');
const E = { usuario: null, acesso: {}, controles: [], atual: null, papel: null, aba: 'resumo', gastos: [], ganhos: [], movs: [], membros: [], convites: [], contas: [], pagamentos: [], dividas: [], canais: [], negociacoes: [], orcamentos: [], metas: [], bens: [], saldos: [], regras_categoria: [], recorrentes_ocultos: [], nomes: {}, filtros: {}, porFatura: false, gruposAbertos: new Set(), transacoes: [], mes: hojeISO().slice(0, 7), busca: '', limite: 60 };

const campo = (rotulo, nome, attrs = {}) => h('label', {}, rotulo, h('input', { name: nome, ...attrs }));
const escolha = (rotulo, nome, ops, valor, attrs = {}) => {
  const s = h('select', { name: nome, ...attrs }, ops.map(([v, t]) => h('option', { value: v }, t)));
  if (valor != null) s.value = valor;
  return h('label', {}, rotulo, s);
};
let relogio;
const mostrarAviso = (sim) => { try { $('#aviso')[sim ? 'showPopover' : 'hidePopover'](); } catch { /* já está assim, ou o navegador não tem popover */ } };
// Reabrir coloca o aviso por cima da janela que estiver aberta.
function avisar(msg, erro = false) {
  const a = $('#aviso'); mostrarAviso(false); a.className = `ver${erro ? ' erro' : ''}`; mostrarAviso(true); a.textContent = msg;
  clearTimeout(relogio); relogio = setTimeout(() => { a.className = ''; mostrarAviso(false); }, erro ? 7000 : 3500);
}
async function tentar(fn, botao, falhar = (m) => avisar(m, true)) {
  if (botao) { botao.disabled = true; botao.setAttribute('aria-busy', 'true'); }
  try { return await fn(); } catch (e) { if (db.faltouCodigo(e)) await tentar(abrir); else falhar(e.message || String(e)); } finally { if (botao) { botao.disabled = false; botao.removeAttribute('aria-busy'); } }
}
// O erro aparece dentro do formulário, junto do botão.
const formulario = (enviar, ...filhos) => {
  const erro = h('p', { class: 'erro-form', role: 'alert', hidden: true });
  const f = h('form', { onsubmit: (ev) => {
    ev.preventDefault(); erro.hidden = true;
    tentar(() => enviar(Object.fromEntries(new FormData(f)), f), f.querySelector('[type=submit]'), (m) => { erro.textContent = m; erro.hidden = false; });
  } }, ...filhos);
  const fim = f.querySelector('[type=submit]')?.closest('.rodape, .acoes') || f.querySelector('[type=submit]');
  if (fim) fim.before(erro);
  return f;
};
const enviarBtn = (t) => h('button', { type: 'submit', class: 'forte' }, t);
// Telas fora do controle: entrada, senha nova, boas-vindas e erro.
const porta = (titulo, texto, ...conteudo) => app.replaceChildren(h('div', { class: 'porta' },
  h('div', { class: 'vitrine' }, h('img', { class: 'simbolo', src: 'assets/simbolo.webp', alt: '', width: 480, height: 507 }), h('img', { class: 'nome-logo', src: 'assets/nome.webp', alt: 'Fynance', width: 420, height: 113 })),
  h('main', { class: 'entrada' }, h('h1', {}, titulo), texto && h('p', { class: 'fraco' }, texto), ...conteudo.flat())));

// ---------- entrada ----------
const CHAVE_CONVITE = 'fynance-convite';
function guardarConvite() {
  const m = location.hash.match(/^#convite=([0-9a-f]{64})$/);
  if (m) { localStorage.setItem(CHAVE_CONVITE, m[1]); history.replaceState(null, '', location.pathname); }
}
function telaEntrada(modo = localStorage.getItem(CHAVE_CONVITE) ? 'criar' : 'entrar') {
  const criar = modo === 'criar', esqueci = modo === 'esqueci', convite = localStorage.getItem(CHAVE_CONVITE);
  const mostrar = h('input', { type: 'checkbox', onchange: () => { $('[name=senha]').type = mostrar.checked ? 'text' : 'password'; } });
  porta(esqueci ? 'Recuperar a senha' : criar ? 'Criar conta' : 'Entrar',
    convite ? (criar ? 'Você recebeu um convite. Escreva o seu e-mail e invente uma senha: é só isso.' : 'Você recebeu um convite. Entre com a sua conta para aceitar.') : esqueci ? 'Enviamos um link para você criar uma senha nova.' : 'Controle financeiro item a item.',
    formulario(async (d) => {
      if (esqueci) { await db.recuperar(d.email); avisar('Se houver conta com este e-mail, o link chega em instantes.'); return; }
      // O link do convite já prova que a pessoa foi chamada: a conta fica pronta na hora, sem e-mail de confirmação.
      if (criar && convite) { await db.criarConta({ convite, email: d.email.trim(), senha: d.senha }); await db.entrar(d.email.trim(), d.senha); }
      else if (criar) {
        const r = await db.cadastrar(d.email, d.senha);
        if (!r.session) { avisar('Enviamos um link para confirmar o seu e-mail.'); telaEntrada('entrar'); return; }
      } else await db.entrar(d.email, d.senha);
      await abrir();
    },
    campo('E-mail', 'email', { type: 'email', required: true, autocomplete: 'email' }),
    !esqueci && campo(criar ? 'Senha (10 caracteres ou mais)' : 'Senha', 'senha', { type: 'password', required: true, minlength: criar ? 10 : 1, autocomplete: criar ? 'new-password' : 'current-password' }),
    !esqueci && h('label', { class: 'marcar' }, mostrar, 'Mostrar a senha'),
    criar && convite && h('p', { class: 'fraco' }, 'Confira se o e-mail está certo. Você vai usar os dois para entrar.'),
    enviarBtn(esqueci ? 'Enviar link' : criar ? 'Criar conta' : 'Entrar')),
    h('div', { class: 'acoes trocas' },
      h('button', { class: 'link', onclick: () => telaEntrada(criar || esqueci ? 'entrar' : 'criar') }, criar || esqueci ? 'Já tenho conta' : 'Criar conta'),
      !esqueci && h('button', { class: 'link', onclick: () => telaEntrada('esqueci') }, 'Esqueci a senha')));
}
function telaNovaSenha() {
  porta('Nova senha', 'Use 10 caracteres ou mais.', formulario(async (d) => {
    await db.trocarSenha(d.senha); avisar('Senha trocada.'); await abrir();
  }, campo('Nova senha', 'senha', { type: 'password', required: true, minlength: 10, autocomplete: 'new-password' }), enviarBtn('Salvar')));
}

function pedirCodigo(seguir = abrir) {
  E.atual = null; janela.close();
  telaCodigo({ porta, formulario, campo, enviarBtn, seguir, sair: () => tentar(async () => { await dryver.desconectar(); await db.sairDaqui(); location.reload(); }) });
}

// ---------- carga ----------
async function abrir() {
  E.usuario = await db.sessao();
  if (!E.usuario) return telaEntrada();
  if (await db.faltaCodigo()) return pedirCodigo();
  carregarPreferencias(E.usuario);
  try { E.acesso = await db.rpc('iniciar'); } catch (e) {
    // As duas etapas foram ativadas em outro aparelho enquanto este estava aberto.
    if (!db.faltouCodigo(e)) throw e;
    if (!await db.acessoEncerrado()) return pedirCodigo();
    E.atual = null; janela.close(); await db.sairDaqui(); telaEntrada(); avisar('As duas etapas foram ativadas em outro aparelho. Entre de novo.'); return;
  }
  const convite = localStorage.getItem(CHAVE_CONVITE);
  if (convite) {
    localStorage.removeItem(CHAVE_CONVITE);
    await tentar(async () => { const c = await db.rpc('aceitar_convite', { token: convite }); E.acesso = await db.rpc('iniciar'); if (c) localStorage.setItem('fynance-controle', c); avisar('Convite aceito.'); });
  }
  E.controles = await db.controles();
  E.atual = E.controles.find((c) => c.id === localStorage.getItem('fynance-controle')) || E.controles[0] || null;
  if (E.atual) await carregar();
  desenhar();
  // Quem já usa o Fynance no próprio controle continua com tudo; quem chega agora começa no simples.
  if (E.atual && !preferencias().modo) { if (E.papel === 'dono' && E.movs.length) mudarPreferencias({ modo: 'completo' }); else boasVindas(pecas()); talvezGuiar(E.aba); }
  coletarSozinha(E, pecas());
}
async function carregar() {
  const c = E.atual.id;
  localStorage.setItem('fynance-controle', c);
  const [gastosLidos, ganhosLidos, movsLidos, membros, empresas, contas, pagamentos, repasses, dividas, canais, negociacoes, orcamentos, metas, bens, saldos, regras_categoria, recorrentes_ocultos, ligacoes] = await Promise.all([db.todos('gastos', c, '*,transacoes(descricao,pagador,instituicao,origem,valor,data)'), db.todos('ganhos', c), db.todos('movimentos', c), db.membros(c), db.empresas(c), db.contas(c), db.pagamentos(c), db.repasses(c), db.todos('dividas', c, '*', {}, 'criado_em'), db.canais(c), db.todos('negociacoes', c), db.tabela('orcamentos', c), db.tabela('metas', c), db.tabela('bens', c), db.saldos(c), db.tabela('regras_categoria', c), db.tabela('recorrentes_ocultos', c), db.tabela('ligacoes_banco', c)]);
  if (E.atual?.id !== c) return;
  const gastos = gastosLidos.map(comTags), todosGanhos = ganhosLidos.map(comTags), movs = movsLidos.map(comTags);
  // Gasto ligado ao banco herda a conta de lá.
  for (const g of gastos) { g.pagador ||= g.transacoes?.pagador; g.instituicao ||= g.transacoes?.instituicao; g.origem = origemDe(g); }
  marcarRepasses(repasses, gastos, movs);
  const repassadas = new Set(repasses.map((r) => r.transferencia_id)), ganhos = todosGanhos.filter((g) => !repassadas.has(g.transacao_id));
  const partes = Map.groupBy ? Map.groupBy(pagamentos, (p) => p.compra) : pagamentos.reduce((m, p) => m.set(p.compra, [...(m.get(p.compra) || []), p]), new Map());
  for (const g of gastos) if (partes.has(g.compra)) g.partes = partes.get(g.compra);
  const parcelados = parcelar(gastos), porId = {};
  for (const g of parcelados) if (g.parcela) (porId[g.id] ||= []).push(g);
  const doGasto = new Map(gastos.map((g) => [g.id, g]));
  for (const m of movs) if (m.detalhado && m.natureza === 'gasto') { const g = doGasto.get(m.id); if (g) { m.origem ||= g.origem; if (g.partes) m.partes = g.partes; } }
  const emMeses = movs.flatMap((m) => (m.detalhado && m.natureza === 'gasto' && porId[m.id] ? porId[m.id].map((g) => ({ ...m, data: g.data, valor: g.valor_total, parcela: g.parcela })) : [m]));
  Object.assign(E, { empresas, contas, pagamentos, repasses, dividas, canais, negociacoes, orcamentos, metas, bens, saldos, regras_categoria, recorrentes_ocultos, ligacoes, nomes: apelidos(gastos), gastos, parcelados, ganhos, movs: aplicarRegras(emMeses, regras_categoria), membros, papel: membros.find((m) => m.user_id === E.usuario.id)?.papel });
  // O que a pessoa retirou por dúvida sai de todas as listas da tela Conferir.
  const semLigacao = new Set(movs.filter((m) => !m.detalhado).map((m) => m.id)), edita = podeEditar(E.papel);
  E.duvidas = edita ? (await db.todos('transacoes', c, 'id,data,descricao,valor,tipo', { motivo: DUVIDA })).filter((t) => semLigacao.has(t.id)) : [];
  const fora = new Set(E.duvidas.map((t) => t.id));
  E.transacoes = movs.some((m) => m.conferir) && edita ? (await db.todos('transacoes', c, '*', { conferir: true })).filter((t) => t.conferir && !fora.has(t.id)) : [];
  E.convites = [...(edita ? await db.rpc('listar_convites', { controle: c }) : []), ...(E.acesso.gestor ? await db.rpc('listar_convites', {}) : [])];
  E.sugestoes = edita ? (await db.sugerirRepasses(c)).filter((s) => !fora.has(s.compra_id)) : [];
}
// A compra paga com dinheiro de outra pessoa mostra quem mandou o dinheiro.
function marcarRepasses(repasses, gastos, movs) {
  const de = new Map(repasses.map((r) => [r.compra_id, r.pessoa]));
  if (de.size) { for (const g of gastos) if (de.has(g.transacao_id)) g.dinheiro_de = de.get(g.transacao_id); for (const m of movs) if (!m.detalhado && de.has(m.id)) m.dinheiro_de = de.get(m.id); }
}
const paraConferir = () => E.transacoes.length + E.sugestoes.length;
async function recarregar() { app.setAttribute('aria-busy', 'true'); try { await carregar(); } finally { app.removeAttribute('aria-busy'); } if (!E.membros.length) return abrir(); desenhar(); }

// ---------- telas ----------
const pecas = () => ({ sugestoes, cabecalho, seletorMes, irPara, desenhar, abrirJanela, fechar: () => janela.close(), formulario, campo, escolha, enviarBtn, avisar, tentar, recarregar, perguntar: () => janelaPerguntar(E, { abrirJanela, formulario, enviarBtn }) });
const ABAS = { resumo: ['Resumo', () => telaResumo(E, { cabecalho, seletorMes, editar, irPara, mudarMes, pagar, primeiros: primeirosPassos(E, { editar, irPara, desenhar }) })], painel: ['Painel', () => telaPainel(E, pecas())], gastos: ['Gastos', () => telaLista('gastos')], cartoes: ['Cartões', () => telaCartoes(E, pecas())], ganhos: ['Ganhos', () => telaLista('ganhos')], metricas: ['Métricas', () => telaMetricas(E, { cabecalho, desenhar, abrirJanela, irPara })], orcamento: ['Orçamento', () => telaOrcamento(E, pecas())], recorrentes: ['Recorrentes', () => telaRecorrentes(E, pecas())], plano: ['Plano', () => telaPlano(E, pecas())], dividas: ['Dívidas', () => telaDividas(E, { cabecalho, abrirDivida, negociar })], conferir: ['Conferir', telaConferir], importar: ['Importar', telaImportar], pessoas: ['Pessoas', telaPessoas], ajuda: ['Ajuda', () => telaAjuda(E, pecas(), ABAS)] };
function desenhar() {
  if (!E.atual) {
    porta(E.acesso.pode_criar ? 'Crie seu primeiro controle' : 'Falta um convite',
      E.acesso.pode_criar ? 'Um controle reúne os gastos e ganhos de uma casa ou de uma pessoa.' : 'Para começar, abra o link de convite que você recebeu. Sem convite, peça um a quem administra o site.',
      E.acesso.pode_criar && formNovoControle(), h('button', { class: 'link', onclick: sair }, 'Sair'));
    return;
  }
  if (!ABAS[E.aba] || (!podeEditar(E.papel) && ['importar', 'conferir'].includes(E.aba))) E.aba = 'resumo';
  const basico = simples(), visiveis = telasDoMenu(Object.keys(ABAS), E.papel, paraConferir() > 0);
  const sel = h('select', { 'aria-label': 'Controle', onchange: (ev) => {
    if (ev.target.value === '+') { ev.target.value = E.atual.id; abrirJanela('Novo controle', formNovoControle()); return; }
    E.atual = E.controles.find((c) => c.id === ev.target.value); E.limite = 60; tentar(recarregar);
  } }, E.controles.map((c) => h('option', { value: c.id }, c.nome)), E.acesso.pode_criar && h('option', { value: '+' }, 'Novo controle…'));
  sel.value = E.atual.id;
  const foco = document.activeElement?.dataset?.foco, item = (a, extra) => h('button', { class: extra ? 'extra' : null, 'data-foco': `aba-${a}`, 'aria-current': a === E.aba ? 'page' : null, onclick: () => irPara(a) },
    icone(a), h('span', {}, ABAS[a][0]), a === 'conferir' && paraConferir() > 0 && h('span', { class: 'conta-itens' }, String(paraConferir())));
  const principais = basico ? ['resumo', 'gastos', 'ganhos'] : ['resumo', 'painel', 'gastos'], resto = visiveis.filter((a) => !principais.includes(a));
  const abrirMais = () => abrirJanela('Mais', h('div', { class: 'mais-opcoes' }, resto.map((a) => h('button', { onclick: () => { janela.close(); irPara(a); } }, icone(a), ABAS[a][0], a === 'conferir' && paraConferir() > 0 && h('span', { class: 'conta-itens' }, String(paraConferir())))),
    h('button', { onclick: sair }, icone('sair'), 'Sair da conta')), h('div', { class: 'aparencia' }, h('h3', {}, 'Aparência'), seletorTema(true)));
  const itens = visiveis.map((a) => item(a, !principais.includes(a)));
  if (podeLancar(E.papel)) itens.splice(visiveis.indexOf(basico ? 'ganhos' : 'gastos'), 0, h('button', { class: 'lancar', 'aria-label': 'Lançar gasto', onclick: () => editar('gastos') }, icone('mais')));
  app.replaceChildren(h('div', { class: 'casca' },
    h('div', { class: 'lateral' }, h('header', {}, marca(), h('div', { class: 'troca-controle' }, sel), botoesDoTopo(E, pecas())),
      h('nav', { 'aria-label': 'Seções' }, itens, h('button', { class: 'menu', 'aria-current': resto.includes(E.aba) ? 'page' : null, onclick: abrirMais }, icone('menu'), h('span', {}, 'Mais')),
        h('div', { class: 'extra pe-menu' }, seletorTema()),
        h('button', { class: 'extra sair', onclick: sair }, icone('sair'), h('span', {}, 'Sair')))),
    h('main', { class: `tela-${E.aba}` }, ABAS[E.aba][1]())));
  if (foco) app.querySelector(`[data-foco="${foco}"]`)?.focus({ preventScroll: true });
  talvezGuiar(E.aba);
}
function irPara(aba, busca = '', filtros = {}) { E.aba = aba; E.busca = busca; E.filtros = filtros; if (filtros.de) E.mes = ''; else if (aba === 'gastos' && !E.mes) E.mes = hojeISO().slice(0, 7); E.limite = 60; desenhar(); scrollTo(0, 0); }
const mudarMes = (mes) => { E.mes = mes; E.filtros = { ...E.filtros, de: '', ate: '' }; E.limite = 60; desenhar(); };
const cabecalho = (titulo, ...acoes) => h('div', { class: 'cabecalho' }, h('h1', {}, titulo), temGuia(E.aba) && botaoIcone('ajuda', 'Explicar esta tela', () => rever(E.aba), { class: 'so-icone ajuda' }), ...acoes);

// Anda mês a mês ou abre a grade de meses. "" quer dizer todos os meses.
function seletorMes(mes, comTodos = false) {
  const base = mes || hojeISO().slice(0, 7);
  const abrirGrade = () => {
    let ano = Number(base.slice(0, 4)); const grade = h('div');
    const escolher = (m) => { janela.close(); mudarMes(m); };
    const pintar = () => grade.replaceChildren(
      h('div', { class: 'passo largo' }, botaoIcone('antes', 'Ano anterior', () => { ano--; pintar(); }), h('b', { 'aria-live': 'polite' }, String(ano)), botaoIcone('depois', 'Próximo ano', () => { ano++; pintar(); })),
      h('div', { class: 'grade-meses' }, Array.from({ length: 12 }, (_, i) => { const m = `${ano}-${String(i + 1).padStart(2, '0')}`; return h('button', { 'aria-pressed': String(m === mes), 'aria-label': nomeMes(m), onclick: () => escolher(m) }, nomeMes(m, { month: 'short' }).replace('.', '')); })),
      h('div', { class: 'acoes' }, h('button', { onclick: () => escolher(hojeISO().slice(0, 7)) }, 'Mês atual'), comTodos && h('button', { 'aria-pressed': String(!mes), onclick: () => escolher('') }, 'Todos os meses')));
    pintar(); abrirJanela('Escolher mês', grade);
  };
  return h('div', { class: 'passo' }, mes ? botaoIcone('antes', 'Mês anterior', () => mudarMes(somaMes(base, -1)), { 'data-foco': 'mes-antes' }) : null,
    h('button', { class: 'qual', 'data-foco': 'mes-qual', 'aria-haspopup': 'dialog', onclick: abrirGrade }, icone('calendario'), mes ? nomeMes(mes) : 'Todos os meses'),
    mes ? botaoIcone('depois', 'Próximo mês', () => mudarMes(somaMes(base, 1)), { 'data-foco': 'mes-depois' }) : null);
}
const sair = () => tentar(async () => { await dryver.desconectar(); await db.sair(); location.reload(); });
const formNovoControle = () => formulario(async (d) => {
  const id = await db.rpc('criar_controle', { nome: d.nome });
  localStorage.setItem('fynance-controle', id); janela.close(); await abrir();
}, campo('Nome do controle', 'nome', { required: true, maxlength: 80, value: E.controles.length ? '' : 'Minha casa', placeholder: 'Casa' }), enviarBtn('Criar controle'));

// Agrupa por dia, com o total de cada dia. Cada linha mostra o que a planilha detalha.
function telaLista(tabela) {
  const gasto = tabela === 'gastos', natureza = gasto ? 'gasto' : 'ganho', hoje = hojeISO(), valor = (l) => Number(l.valor_total ?? l.valor);
  const linhasEl = h('div'), porTag = localStorage.getItem('fynance-lista') === 'tag';
  const linha = (l) => {
    const generica = l.detalhado === false, medida = `${Number(l.quantidade).toLocaleString('pt-BR')} ${l.medida}`;
    return h('li', { class: generica ? 'generica' : null }, h('span', { class: 'nome' }, l.descricao, gasto && (l.a_pagar || l.data > hoje) && h('span', { class: 'etiqueta' }, l.a_pagar && l.data < hoje ? 'Em atraso' : 'A pagar'), gasto && diasDeAtraso(l) > 0 && h('span', { class: 'etiqueta' }, `Paga com ${emDias(diasDeAtraso(l))} de atraso`)),
      h('span', { class: 'onde' }, [porTag && dataBR(l.data).slice(0, E.mes ? 5 : 10), l.comprada && `comprado em ${dataBR(l.comprada).slice(0, 5)}`, generica ? (l.regra ? 'Fatura ou extrato' : 'Fatura ou extrato, sem detalhe dos itens') : l.local, l.parcela && `parcela ${l.parcela}`, dePagador(l)].filter(Boolean).join(' · ')), h('span', { class: 'cat' }, generica && !l.regra ? '' : l.tags.map((t) => h('span', { class: 'tag' }, t))),
      h('span', { class: 'qtd' }, gasto && !generica && Number(l.quantidade) !== 1 ? medida : ''),
      h('span', { class: `valor${gasto ? '' : ' verde'}` }, reais(valor(l))),
      !generica && podeEditar(E.papel) && botaoIcone('editar', `Editar ${l.descricao}`, () => editar(tabela, E[tabela].find((x) => x.id === l.id))));
  };
  // Agrupado por tag principal: cada grupo abre ao toque e só então monta as linhas.
  const grupos = (linhas) => {
    const r = new Map(); for (const l of linhas) { const k = l.categoria || SEM_DETALHE; r.has(k) ? r.get(k).push(l) : r.set(k, [l]); }
    const soma = (ls) => ls.reduce((s, l) => s + valor(l), 0), total = soma(linhas) || 1;
    return [h('div', { class: 'grupos-tag' }, [...r].map(([nome, ls]) => [nome, ls, soma(ls)]).sort((a, b) => b[2] - a[2]).map(([nome, ls, t]) => {
      const corpo = h('ul'); let n = 0;
      const mais = () => { corpo.querySelector('.resto')?.remove(); corpo.append(...ls.slice(n, n + 60).map(linha)); n += 60; if (n < ls.length) corpo.append(h('li', { class: 'resto' }, h('button', { type: 'button', class: 'link', onclick: mais }, `Mostrar mais (${ls.length - n} restantes)`))); };
      const abre = () => { if (!n) mais(); }, aberto = E.gruposAbertos.has(nome); if (aberto) abre();
      return h('details', { class: 'dia grupo-tag', open: aberto, ontoggle: (ev) => { if (ev.target.open) { E.gruposAbertos.add(nome); abre(); } else E.gruposAbertos.delete(nome); } },
        h('summary', {}, iconeTag(nome), h('span', { class: 'meio' }, h('b', {}, nome), h('small', {}, `${ls.length} ${ls.length === 1 ? 'lançamento' : 'lançamentos'} · ${Math.round((t / total) * 100)}%`)), h('span', { class: 'valor' }, reais(t)), icone('depois')), corpo);
    }))];
  };
  const pintar = () => {
    const q = semAcento(E.busca), F = E.filtros, iguais = (a, b) => semAcento(a || '') === semAcento(b);
    const passa = (l) => (!F.tags?.length || (F.principal ? iguais(l.categoria, F.tags[0]) : temTodas(l, F.tags))) && (!F.pessoa || iguais(l.dinheiro_de || l.pagador, F.pessoa) || l.partes?.some((p) => iguais(p.pagador, F.pessoa))) && (!F.conta || iguais(l.instituicao, F.conta) || l.partes?.some((p) => iguais(p.instituicao, F.conta))) && (!F.meio || origemDe(l) === F.meio || l.partes?.some((p) => origemDe({ pagamento: p.forma }) === F.meio)) && (!F.de || l.data >= F.de) && (!F.ate || l.data <= F.ate);
    const genericas = (gasto ? naVisao(E, E.movs) : E.movs).filter((m) => !m.detalhado && m.natureza === natureza);
    const linhas = [...(gasto ? naVisao(E, E.parcelados) : E.ganhos), ...genericas].filter((l) => (!E.mes || l.data.startsWith(E.mes)) && passa(l) && (!q || semAcento(`${l.descricao} ${l.local} ${l.tags.join(' ')} ${dePagador(l)} ${l.partes?.map((p) => p.pagador || '').join(' ') || ''}`).includes(q)))
      .sort((a, b) => b.data.localeCompare(a.data));
    const totais = {}, dias = new Map();
    for (const l of linhas) totais[l.data] = (totais[l.data] || 0) + valor(l);
    for (const l of linhas.slice(0, E.limite)) dias.has(l.data) ? dias.get(l.data).push(l) : dias.set(l.data, [l]);
    const dia = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', ...(E.mes ? {} : { year: 'numeric' }) });
    linhasEl.replaceChildren(...(linhas.length ? [
      h('p', { class: 'soma' }, h('span', {}, `${linhas.length} ${linhas.length === 1 ? 'lançamento' : 'lançamentos'}`), h('b', {}, reais(linhas.reduce((s, l) => s + valor(l), 0)))),
      ...(porTag ? grupos(linhas) : []), ...(porTag ? [] : [...dias]).map(([d, ls]) => h('section', { class: 'dia' }, h('h2', {}, h('span', {}, dia(d), d > hoje && !gasto && h('span', { class: 'etiqueta' }, 'A receber')), h('span', {}, reais(totais[d]))), h('ul', {}, ls.map(linha)))),
      !porTag && linhas.length > E.limite ? h('button', { class: 'mostrar-mais', onclick: () => { E.limite += 100; pintar(); } }, `Mostrar mais (${linhas.length - E.limite} restantes)`) : ''] : [
      h('div', { class: 'vazio' }, h('h2', {}, E.busca ? `Nada encontrado para “${E.busca}”` : `Nenhum ${natureza}${E.mes ? ` em ${nomeMes(E.mes)}` : ''}`),
        h('p', {}, E.busca && E.mes ? `A busca olhou só ${nomeMes(E.mes)}.` : E.busca ? 'Tente outra palavra.' : 'Escolha outro mês ou faça um lançamento.'),
        E.busca && E.mes && h('button', { onclick: () => mudarMes('') }, 'Buscar em todos os meses'))]));
  };
  // Tags, pessoa, conta e datas. Ficam abertos quando algum está em uso.
  const F = E.filtros, usados = Object.entries(F).filter(([k, v]) => k !== 'principal' && (Array.isArray(v) ? v.length : v)).length + (gasto && E.porFatura ? 1 : 0), mudou = (k) => (ev) => { E.filtros = { ...E.filtros, [k]: ev.target.value }; if (k === 'de' || k === 'ate') E.mes = ''; E.limite = 60; desenhar(); };
  const opcoes = (vs, v) => [['', 'Todas'], ...[...new Set([...vs, v].filter(Boolean))].map((x) => [x, x])], contas = contasDe(E.contas, E.movs);
  const filtros = !(simples() && !usados) && h('details', { class: 'mais-filtros', open: usados > 0 || Boolean(E.filtrosAbertos), ontoggle: (ev) => { E.filtrosAbertos = ev.target.open; } }, h('summary', {}, icone('filtro'), usados ? `Filtros (${usados})` : 'Filtros'), h('div', { class: 'campos-filtro' },
    h('div', { class: 'filtro-tags' }, campoTags(E[tabela], F.tags, (tags) => { E.filtros = { ...E.filtros, tags, principal: F.principal && tags.length === 1 }; E.limite = 60; desenhar(); }, { filtro: true, foco: 'f-tags', rotulo: 'Tem todas estas tags', opcoes: [...new Set([...tagsUsadas(E[tabela]), ...tagsUsadas(E.regras_categoria), SEM_DETALHE])] }).el,
      F.tags?.length === 1 && h('label', { class: 'marcar' }, h('input', { type: 'checkbox', checked: Boolean(F.principal), 'data-foco': 'f-principal', onchange: (ev) => { E.filtros = { ...E.filtros, principal: ev.target.checked }; E.limite = 60; desenhar(); } }), 'Só quando é a tag principal')),
    gasto && escolha('De quem', 'f-pessoa', opcoes(contas.keys(), F.pessoa), F.pessoa || '', { onchange: mudou('pessoa'), 'data-foco': 'f-pessoa' }), gasto && escolha('Conta ou cartão', 'f-conta', opcoes([...contas.values()].flatMap((x) => [...x]), F.conta), F.conta || '', { onchange: mudou('conta'), 'data-foco': 'f-conta' }), gasto && escolha('Pago com', 'f-meio', [['', 'Todos'], ...Object.entries(ORIGENS)], F.meio || '', { onchange: mudou('meio'), 'data-foco': 'f-meio' }),
    gasto && dosCartoes(E).cartoes.some((c) => c.vencimento) && escolha('Contar as compras do cartão', 'f-visao', VISOES, E.porFatura ? 'fatura' : '', { onchange: (ev) => { E.porFatura = Boolean(ev.target.value); E.limite = 60; desenhar(); }, 'data-foco': 'f-visao' }),
    campo('Desde', 'f-de', { type: 'date', value: F.de || '', onchange: mudou('de'), 'data-foco': 'f-de' }), campo('Até o dia', 'f-ate', { type: 'date', value: F.ate || '', onchange: mudou('ate'), 'data-foco': 'f-ate' }),
    usados > 0 && h('button', { type: 'button', class: 'link', onclick: () => { E.filtros = {}; E.porFatura = false; if (!E.mes) E.mes = hojeISO().slice(0, 7); desenhar(); } }, 'Limpar filtros')));
  pintar(); if (!gasto) pintarColeta();
  return [cabecalho(gasto ? 'Gastos' : 'Ganhos', seletorMes(E.mes, true), !gasto && botaoDryver('Coletar do Dryver'), podeLancar(E.papel) && h('button', { class: `forte${gasto ? ' so-largo' : ''}`, onclick: () => editar(tabela) }, icone('mais'), gasto ? 'Lançar gasto' : 'Lançar ganho')), !gasto && painelColeta,
    h('label', { class: 'busca' }, h('span', { class: 'so-leitor' }, 'Buscar'), icone('buscar'), h('input', { type: 'search', value: E.busca, placeholder: 'Item, local ou tag', oninput: (ev) => { E.busca = ev.target.value; E.limite = 60; pintar(); } })), filtros,
    h('div', { class: 'segmentos agrupar', role: 'group', 'aria-label': 'Juntar a lista' }, [['dia', 'Por dia'], ['tag', 'Por tag']].map(([v, t]) => h('button', { type: 'button', 'data-foco': `lista-${v}`, 'aria-pressed': String((v === 'tag') === porTag), onclick: () => { localStorage.setItem('fynance-lista', v); desenhar(); } }, t))), linhasEl];
}

const negociar = (id) => { const d = E.dividas.find((x) => x.id === id); if (d) janelaNegociar(E, d, { abrirJanela, formulario, campo, escolha, enviarBtn, avisar, tentar, recarregar, reabrir: negociar }); };
const abrirDivida = (d) => janelaDivida(E, d, { abrirJanela, fechar: () => janela.close(), formulario, campo, escolha, sugestoes, enviarBtn, avisar, tentar, recarregar });

function abrirJanela(titulo, ...conteudo) {
  const guia = GUIA_DA_JANELA[titulo];
  janela.replaceChildren(h('div', { class: 'topo-janela' }, h('h2', { id: 'titulo-janela' }, titulo), guia && botaoIcone('ajuda', 'Explicar esta janela', () => rever(guia), { class: 'so-icone ajuda' }), botaoIcone('fechar', 'Fechar', () => janela.close())), h('div', { class: 'corpo-janela' }, ...conteudo.flat().filter(Boolean)));
  if (!janela.open) janela.showModal();
  if (guia) talvezGuiar(guia);
}
janela.addEventListener('close', () => { if (E.atual) talvezGuiar(E.aba); });
const unicos = (lista, c) => [...new Set(lista.map((l) => l[c]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const sugestoes = (id, vs) => h('datalist', { id }, vs.map((v) => h('option', { value: v })));
const br = (n) => (n == null ? '' : String(Number(n)).replace('.', ','));

const lerNota = () => abrirNota(E, { abrirJanela, avisar, tentar, unicos, sugestoes, recarregar, fechar: () => janela.close(),
  aberta: (titulo) => janela.open && (titulo ? $('#titulo-janela').textContent === titulo : /nota/.test($('#titulo-janela').textContent)) });

// Dá a conta como paga no dia escolhido. O vencimento continua guardado.
function pagar(conta) {
  const pagou = campoPagamento(E, {}, () => conta.total), codigos = codigosDaConta(conta, { avisar, tentar, mudou: (linha) => E.gastos.forEach((g) => { if (conta.ids.includes(g.id)) Object.assign(g, linha); }) });
  abrirJanela('Pagar conta', h('p', {}, `${conta.ids.length > 1 ? conta.local : `${conta.descricao}, ${conta.local}`}: ${reais(conta.total)}, com vencimento em ${dataBR(conta.data)}.`), codigos, formulario(async (d) => {
    if (d.data > hojeISO()) throw new Error('A data do pagamento não pode ser no futuro.');
    const partes = pagou.partes();
    await db.alterarVarios('gastos', conta.ids, { a_pagar: false, data: d.data, vencimento: conta.data, ...pagou.valor() });
    if (partes) await db.dividir(E.atual.id, conta.ids, partes);
    await db.rpc('cruzar', { controle: E.atual.id });
    janela.close(); avisar('Conta paga.'); await recarregar();
  }, h('h3', {}, 'Já pagou?'), campo('Paga em', 'data', { type: 'date', required: true, max: hojeISO(), value: conta.data < hojeISO() ? conta.data : hojeISO() }), pagou.el, enviarBtn('Confirmar pagamento')));
}

// "inicial" preenche um lançamento novo, por exemplo uma conta a pagar.
function editar(tabela, l = null, inicial = null) {
  const gasto = tabela === 'gastos', v = l || inicial || {}, base = E[tabela], basico = simples();
  const exigir = (t, nome) => { const n = numero(t); if (n === null || n < 0) throw new Error(`Confira o campo ${nome}.`); return n; };
  const lerParcelas = (t) => { const n = numero(t); if (!Number.isInteger(n) || n < 1 || n > 120) throw new Error('Confira o campo Parcelas.'); return n; };
  let empresa = null, mexeu = Boolean(inicial), f; const oficial = h('p', { class: 'fraco', role: 'status', hidden: true }), cat = campoTags(base, tagsDe(v), undefined, { ganho: !gasto });
  const irmaos = gasto && l ? (l.compra ? E.gastos.filter((g) => g.compra === l.compra) : daMesmaNota(l, E.gastos)) : [];
  // O pagamento é da compra inteira: soma os outros itens ao que está no formulário.
  const doItem = () => { const [q, u, d] = ['quantidade', 'valor_unitario', 'desconto_total'].map((n) => numero(f?.elements[n].value) || 0); return Math.round((q * u - d) * 100) / 100; };
  const pagou = gasto && campoPagamento(E, v, () => Math.round((doItem() + irmaos.filter((g) => g.id !== l?.id).reduce((s, g) => s + Number(g.valor_total), 0)) * 100) / 100, () => mostrarParcelas());
  const mostrarParcelas = () => { if (f) f.elements.parcelas.closest('label').hidden = pagou.dividido(); };
  const total = h('p', { class: 'total', 'aria-live': 'polite' });
  // No modo simples, o que quase nunca muda fica recolhido em "Mais detalhes", já preenchido.
  const quantidade = gasto && campo('Quantidade', 'quantidade', { required: true, inputmode: 'decimal', value: br(v.quantidade ?? 1) }), medida = gasto && campo('Medida', 'medida', { required: true, list: 'd-medida', value: v.medida || 'UN' });
  const unitario = gasto && campo(basico ? 'Valor (R$)' : 'Valor unitário (R$)', 'valor_unitario', { required: true, inputmode: 'decimal', value: br(v.valor_unitario) }), desconto = gasto && campo('Desconto total (R$)', 'desconto_total', { inputmode: 'decimal', value: br(v.desconto_total ?? 0) });
  const valor = !gasto && campo('Valor (R$)', 'valor', { required: true, inputmode: 'decimal', value: br(v.valor) });
  const tipo = escolha(gasto ? 'Tipo de custo' : 'Tipo de ganho', 'tipo', [['Variável', 'Variável'], ['Fixo', 'Fixo']], v.tipo_custo || v.tipo_ganho || 'Variável');
  const parcelas = gasto && campo('Parcelas (1 = à vista)', 'parcelas', { required: true, inputmode: 'numeric', value: String(v.parcelas || 1) }), situacao = gasto && escolha('Situação', 'situacao', [['paga', basico ? 'Já paguei' : 'Paga'], ['pagar', basico ? 'Ainda vou pagar' : 'A pagar']], v.a_pagar ? 'pagar' : 'paga', { onchange: () => { mexeu = true; } });
  const dupla = (...c) => h('div', { class: 'dupla' }, ...c), detalhes = (...c) => { const d = h('details', { class: 'mais-detalhes' }, h('summary', {}, 'Mais detalhes (opcional)'), h('div', { class: 'pilha' }, ...c)); d.addEventListener('invalid', () => { d.open = true; }, true); return d; };
  const camposValor = basico ? (gasto ? [dupla(unitario, situacao), cat.el, detalhes(dupla(quantidade, medida, desconto, tipo, parcelas), pagou.el)] : [valor, cat.el, detalhes(tipo)])
    : gasto ? [dupla(quantidade, medida), dupla(unitario, desconto), cat.el, dupla(tipo, parcelas, situacao), pagou.el] : [dupla(valor, tipo), cat.el];
  f = formulario(async (d) => {
    const tags = cat.valor(); if (!tags.length) throw new Error('Escolha ao menos uma tag.');
    const partes = gasto ? pagou.partes() : null, divide = gasto && !mesmasPartes(partes, v.partes);
    const linha = gasto
      ? { data: d.data, local: d.local.trim(), descricao: d.descricao.trim(), quantidade: exigir(d.quantidade, 'Quantidade'), medida: d.medida.trim(), valor_unitario: exigir(d.valor_unitario, 'Valor unitário'), desconto_total: exigir(d.desconto_total || '0', 'Desconto'), tipo_custo: d.tipo, ...camposTags(tags), parcelas: partes ? 1 : lerParcelas(d.parcelas), a_pagar: d.situacao === 'pagar', ...pagou.valor() }
      : { data: d.data, local: d.local.trim(), descricao: d.descricao.trim(), ...camposTags(tags, true), tipo_ganho: d.tipo, valor: exigir(d.valor, 'Valor') };
    if (linha.a_pagar) {
      if (partes) throw new Error('Conta a pagar ainda não tem pagamento para dividir. Escolha Paga.');
      if (linha.parcelas > 1) throw new Error('Compra parcelada não fica a pagar: cada parcela já entra no seu mês. Escolha Paga ou 1 parcela.');
      linha.vencimento = linha.data;
    }
    let novo = null;
    if (l) await db.alterar(tabela, l.id, linha); else { novo = partes ? crypto.randomUUID() : null; await db.inserir(tabela, { ...linha, controle_id: E.atual.id, ...(novo ? { id: novo } : {}) }); }
    const outros = irmaos.filter((g) => g.id !== l?.id && g.parcelas !== linha.parcelas).map((g) => g.id);
    if (outros.length) await db.alterarVarios('gastos', outros, { parcelas: linha.parcelas });
    // Quem pagou vale para a nota inteira.
    const outraConta = gasto && l && !partes && !v.partes && dePagador(linha) !== dePagador(l), pagos = outraConta ? irmaos.filter((g) => g.id !== l.id).map((g) => g.id) : [];
    if (pagos.length) await db.alterarVarios('gastos', pagos, pagou.valor());
    // A situação vale para a conta inteira, não só para um item dela.
    const conta = gasto && l && linha.a_pagar !== Boolean(l.a_pagar) ? irmaos.filter((g) => g.id !== l.id).map((g) => g.id) : [];
    if (conta.length) await db.alterarVarios('gastos', conta, { a_pagar: linha.a_pagar, data: linha.data, ...(linha.a_pagar ? { vencimento: linha.data } : {}) });
    if (divide) {
      const ids = l ? irmaos.map((g) => g.id) : [novo];
      await db.dividir(E.atual.id, ids, partes); if (!partes) await db.alterarVarios('gastos', ids, pagou.valor());
    }
    if (empresa) await db.gravarEmpresas([{ ...empresa, nome: linha.local, controle_id: E.atual.id }], podeEditar(E.papel));
    if (!l || conta.length || outraConta || divide || (gasto && Math.max(linha.parcelas, l.parcelas) > 1)) await db.rpc('cruzar', { controle: E.atual.id });
    janela.close(); avisar('Salvo.'); await recarregar();
  },
  h('div', { class: 'dupla' }, campo('Data', 'data', { type: 'date', required: true, value: v.data || hojeISO() }), campo(!basico ? 'Local ou CNPJ' : gasto ? 'Onde comprou' : 'De quem recebeu', 'local', { required: true, list: 'd-local', value: v.local || '' })), oficial,
  campo(basico ? (gasto ? 'O que comprou' : 'O que foi') : gasto ? 'Item' : 'Descrição', 'descricao', { required: true, list: 'd-item', value: v.descricao || '' }),
  ...camposValor,
  irmaos.length > 1 && h('p', { class: 'fraco' }, `As parcelas e quem pagou valem para os ${irmaos.length} itens desta nota.`),
  h('div', { class: 'rodape' }, gasto && total, l && h('button', { type: 'button', class: 'perigo', onclick: (ev) => {
    if (ev.target.dataset.certeza) return tentar(async () => { await db.apagar(tabela, l.id); if (gasto && l.parcelas > 1) await db.rpc('cruzar', { controle: E.atual.id }); janela.close(); avisar('Apagado.'); await recarregar(); }, ev.target);
    ev.target.dataset.certeza = 1; ev.target.textContent = 'Apagar de vez?';
  } }, 'Apagar'), enviarBtn('Salvar')),
  sugestoes('d-local', unicos(base, 'local')), sugestoes('d-item', unicos(base, 'descricao')),
  gasto && sugestoes('d-medida', unicos(base, 'medida')));
  if (gasto) {
    const conta = () => { const [q, u, d] = ['quantidade', 'valor_unitario', 'desconto_total'].map((n) => numero(f.elements[n].value) || 0); total.textContent = `Total: ${reais(q * u - d)}`; pagou.conferir(); };
    f.addEventListener('input', conta); conta(); mostrarParcelas();
    // Data no futuro começa como conta a pagar.
    if (!l) f.elements.data.addEventListener('change', () => { if (!mexeu) f.elements.situacao.value = f.elements.data.value > hojeISO() ? 'pagar' : 'paga'; });
    // Item já comprado traz a última classificação.
    if (!l) f.elements.descricao.addEventListener('change', () => {
      const a = base.find((g) => semAcento(g.descricao) === semAcento(f.elements.descricao.value));
      if (a) { cat.definir(a.tags); f.elements.medida.value = a.medida; f.elements.tipo.value = a.tipo_custo; }
    });
  }
  // CNPJ digitado no lugar do nome vira o nome oficial da empresa.
  const local = f.elements.local;
  local.addEventListener('change', async () => {
    const cnpj = cnpjValido(local.value), digitado = local.value; empresa = null; oficial.hidden = !cnpj; if (!cnpj) return;
    const sabida = E.empresas.find((x) => x.cnpj === cnpj); oficial.textContent = 'Consultando o CNPJ…';
    const e = sabida || await consultar(cnpj); if (local.value !== digitado) return;
    if (!e) { oficial.textContent = 'Não encontrei este CNPJ. Digite o nome.'; return; }
    empresa = { cnpj, razao_social: e.razao_social, nome_fantasia: e.nome_fantasia }; local.value = e.nome; oficial.textContent = `Razão social: ${e.razao_social}`;
  });
  abrirJanela(l ? 'Editar' : gasto ? 'Lançar gasto' : 'Lançar ganho', gasto && !l && h('button', { type: 'button', class: 'ler-nota', onclick: lerNota }, icone('foto'), h('span', {}, notaPendente(E.atual.id) ? 'Continuar a nota enviada' : 'Ler nota por QR Code ou foto')), f);
}

// Transferência recebida que parece cobrir uma compra. Nada muda até a pessoa confirmar o par.
function telaRepasses() {
  const decidir = (s, aceita, f, mov) => async () => {
    const completa = aceita && f && !f.vazia();
    if (completa) await f.salvar([mov]);
    await db.decidirRepasse(E.atual.id, s.transferencia_id, s.compra_id, aceita);
    await recarregar(); avisar(!aceita ? 'Par recusado.' : f && !completa ? `Compra em nome de ${s.pessoa}. Os dados que faltam continuam pendentes.` : `Compra em nome de ${s.pessoa}.`);
  };
  // Compra que já tem gasto detalhado mostra o que foi informado; a que só existe no banco mostra os campos que faltam.
  const cartao = (s) => {
    const itens = E.gastos.filter((g) => g.transacao_id === s.compra_id), mov = itens.length ? null : E.movs.find((m) => !m.detalhado && m.id === s.compra_id), f = mov && ficha(E, mov);
    return h('li', { class: 'painel' }, linha(`${s.pessoa} transferiu`, dataBR(s.data), s.valor), linha(s.compra_local, `${dataBR(s.compra_data)} · ${onde[s.compra_origem] || ''}`, s.compra_valor),
      f ? f.el : itens.length > 0 && h('div', { class: 'ficha' }, h('ul', { class: 'lista' }, itens.map((g) => h('li', {}, h('span', { class: 'meio' }, g.descricao, h('small', {}, classificacao(g))))))),
      h('div', { class: 'acoes' }, h('button', { class: 'forte', onclick: (ev) => tentar(decidir(s, true, f, mov), ev.target) }, 'Confirmar'), h('button', { onclick: (ev) => tentar(decidir(s, false), ev.target) }, 'Não foi isso'), mov && botaoDuvida([mov])));
  };
  const linha = (nome, quando, valor) => h('div', { class: 'banco' }, h('span', { class: 'meio' }, nome, h('small', {}, quando)), h('span', { class: 'valor' }, reais(valor)));
  const onde = { fatura: 'no crédito', extrato: 'no extrato' };
  const desfazer = (r) => { const m = E.movs.find((x) => x.id === r.compra_id), g = E.gastos.find((x) => x.transacao_id === r.compra_id), l = g || m;
    return h('li', {}, h('span', { class: 'meio' }, l?.local || 'Compra', h('small', {}, `${l ? `${dataBR(l.data)} · ` : ''}dinheiro de ${r.pessoa}`)),
      h('button', { 'aria-label': `Desfazer ${l?.local || 'compra'}`, onclick: (ev) => tentar(async () => { await db.decidirRepasse(E.atual.id, r.transferencia_id, r.compra_id, null); await recarregar(); }, ev.target) }, 'Desfazer')); };
  return [E.sugestoes.length > 0 && h('h2', {}, 'Dinheiro de outra pessoa'),
    E.sugestoes.length > 0 && h('p', { class: 'explica' }, 'Estas transferências recebidas parecem cobrir uma compra sua. Ao confirmar, a transferência deixa de contar como ganho e a compra fica em nome de quem mandou o dinheiro. Preencha também o que falta na compra. Se não lembrar, use Não sei o que é: ela sai daqui, mas o valor continua na soma.'),
    E.sugestoes.length > 0 && h('ul', { class: 'conferencias' }, E.sugestoes.map(cartao)),
    E.repasses.length > 0 && h('details', { class: 'painel' }, h('summary', {}, `Compras confirmadas (${E.repasses.length})`), h('ul', { class: 'lista' }, E.repasses.map(desfazer)))].filter(Boolean);
}

const botaoDuvida = (movs) => h('button', { type: 'button', onclick: (ev) => tentar(async () => { await retirar(movs); await recarregar(); avisar('Retirado da conferência. O valor continua na soma.'); }, ev.target) }, DUVIDA);
function telaConferir() {
  return [cabecalho('Conferir'), sugestoes('d-item-conferir', unicos(E.gastos, 'descricao')), sugestoes('d-ganho-conferir', unicos(E.ganhos.filter((g) => !['dryver', 'desconto'].includes(g.fonte)), 'descricao')), ...telaRepasses(), E.transacoes.length > 0 && h('h2', {}, 'Possíveis repetidos'), E.transacoes.length > 0 && h('p', { class: 'explica' }, 'Estes lançamentos da fatura ou do extrato podem ser uma compra que você já detalhou. Até você confirmar, os dois valores entram na soma. Escolha a certa para não contar em dobro.'),
    h('ul', { class: 'conferencias' }, E.transacoes.map((t) => {
      const tabela = t.tipo === 'ganho' ? 'ganhos' : 'gastos';
      // Compra dividida: quem procura a cobrança é cada parte, não os itens.
      const partes = tabela === 'gastos' ? E.pagamentos.filter((p) => !['Dinheiro', 'Vale'].includes(p.forma)).flatMap((p) => { const g = E.gastos.find((x) => x.compra === p.compra); return g ? [{ id: p.id, transacao_id: p.transacao_id, data: g.data, local: `${g.local} (${[p.forma, p.instituicao].filter(Boolean).join(' ')})`, descricao: 'parte do pagamento', valor: p.valor }] : []; }) : [], daParte = new Set(partes.map((p) => p.id));
      const grupos = Object.fromEntries(candidatos(t, [...E[tabela].filter((g) => !g.compra), ...partes]).map((g) => [g.ids[0] + g.ids.length, { ids: g.ids,
        rotulo: `${dataBR(g.data)} · ${g.local} · ${g.ids.length > 1 ? `${g.ids.length} itens` : g.descricao} · ${reais(g.total)}` }]));
      const s = escolha('Corresponde a', 'g', [['', t.tipo === 'ganho' ? 'Nenhum: é outro ganho' : 'Nenhuma: é outra compra'], ...Object.entries(grupos).map(([k, g]) => [k, g.rotulo])]);
      const mov = E.movs.find((m) => !m.detalhado && m.id === t.id), f = mov && ficha(E, mov);
      // Os campos só valem quando é outra compra: a que já existe tem os dados dela.
      if (f) $('select', s).addEventListener('change', (ev) => { f.el.hidden = Boolean(ev.target.value); });
      return h('li', { class: 'painel' }, h('div', { class: 'banco' }, h('span', { class: 'meio' }, t.descricao, h('small', {}, dataBR(t.data))), h('span', { class: 'valor' }, reais(t.valor))), s, f && f.el,
        h('div', { class: 'acoes' }, h('button', { class: 'forte', onclick: (ev) => tentar(async () => {
          if (f && !$('select', s).value && !f.vazia()) await f.salvar([mov]);
          for (const id of grupos[$('select', s).value]?.ids || []) await db.alterar(daParte.has(id) ? 'pagamentos' : tabela, id, { transacao_id: t.id });
          await db.alterar('transacoes', t.id, { conferir: false, revisado: true }); await recarregar();
        }, ev.target) }, 'Confirmar'), mov && botaoDuvida([mov])));
    })), ...secaoCategorias(E, pecas())].filter(Boolean);
}

// ---------- Dryver ----------
// O andamento fica num painel único, que acompanha a pessoa em Importar e em Ganhos.
const ETAPAS = ['Ler o Dryver', 'Gravar no Fynance', 'Cruzar com o extrato e a fatura'];
const painelColeta = h('section', { class: 'painel estreito coleta', role: 'status' });
let coleta = null;
const coletando = () => Boolean(coleta && !coleta.fim);
const contar = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const diaBR = (d) => d.split('-').reverse().join('/');

// Soma o que está gravado, por tipo. Tudo que entra numa coleta tem o mesmo criado_em.
function resumoDryver() {
  const doDryver = (l) => l.fonte === 'dryver', ganhos = E.ganhos.filter(doDryver), gastos = E.gastos.filter(doDryver), todos = [...ganhos, ...gastos];
  if (!todos.length) return null;
  const ultima = todos.reduce((m, l) => (l.criado_em > m ? l.criado_em : m), ''), nova = (l) => l.criado_em === ultima;
  const grupos = (linhas, nome, campoValor) => {
    const m = new Map();
    for (const l of linhas) { const k = nome(l), g = m.get(k) || { nome: k, n: 0, valor: 0, novos: 0 }; g.n++; g.valor += Number(l[campoValor]); if (nova(l)) g.novos++; m.set(k, g); }
    return [...m.values()].sort((a, b) => b.valor - a.valor);
  };
  const datas = todos.map((l) => l.data).sort();
  return { gastos: grupos(gastos, (l) => l.tags[1] || l.tags[0], 'valor_total'), ganhos: grupos(ganhos, (l) => (['Uber', '99', 'Lalamove'].includes(l.local) ? `Corridas ${l.local}` : 'Corridas particulares'), 'valor'),
    nGastos: gastos.length, de: datas[0], ate: datas.at(-1), novas: todos.filter(nova).sort((a, b) => b.data.localeCompare(a.data)) };
}
function tabelaDryver(r, comNovos) {
  const parte = (titulo, gs) => gs.length > 0 && h('tbody', {}, h('tr', {}, h('th', { colspan: comNovos ? '4' : '3', scope: 'rowgroup' }, titulo)),
    gs.map((g) => h('tr', {}, h('td', {}, g.nome), comNovos && h('td', { class: g.novos ? 'novos' : 'fraco' }, g.novos ? `+${g.novos.toLocaleString('pt-BR')}` : '0'), h('td', {}, g.n.toLocaleString('pt-BR')), h('td', {}, reais(g.valor)))),
    h('tr', { class: 'total' }, h('td', {}, 'Total'), comNovos && h('td', {}, `+${gs.reduce((s, g) => s + g.novos, 0).toLocaleString('pt-BR')}`), h('td', {}, gs.reduce((s, g) => s + g.n, 0).toLocaleString('pt-BR')), h('td', {}, reais(gs.reduce((s, g) => s + g.valor, 0)))));
  return [h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Tipo'), comNovos && h('th', { scope: 'col' }, 'Novos'), h('th', { scope: 'col' }, 'Ao todo'), h('th', { scope: 'col' }, 'Valor'))), parte('Ganhos', r.ganhos), parte('Gastos', r.gastos)),
    h('p', { class: 'fraco' }, `Registros de ${diaBR(r.de)} a ${diaBR(r.ate)}.`)];
}
function pintarColeta() {
  for (const b of document.querySelectorAll('[data-foco="dryver"]')) { b.disabled = coletando(); b.lastChild.textContent = coletando() ? 'Coletando…' : b.dataset.texto; }
  painelColeta.hidden = !coleta || coleta.controle !== E.atual?.id;
  if (painelColeta.hidden) return;
  const c = coleta, r = c.fim && !c.erro ? resumoDryver() : null, veio = c.resultado && c.resultado.ganhos + c.resultado.gastos;
  const mudou = c.resultado ? [[c.resultado.ganhos, 'ganho novo', 'ganhos novos'], [c.resultado.gastos, 'gasto novo', 'gastos novos'], [c.resultado.atualizados, 'atualizado', 'atualizados'], [c.resultado.removidos, 'removido', 'removidos']].filter(([n]) => n).map((x) => contar(...x)) : [];
  const fora = r && c.lidos ? c.lidos.gastos - r.nGastos : 0;
  painelColeta.replaceChildren(...[
    c.fim && botaoIcone('fechar', 'Fechar o resumo da coleta', () => { coleta = null; desenhar(); }),
    h('h2', {}, c.erro ? 'A coleta parou' : c.fim ? 'Coleta concluída' : 'Coletando do Dryver'),
    c.erro && h('p', { class: 'erro-form' }, c.erro),
    r && h('p', { class: 'fraco' }, `${mudou.length ? `${mudou.join(', ')}.` : 'Nada novo desde a última coleta.'} Terminou às ${c.fim.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`),
    h('ol', { class: 'etapas' }, ETAPAS.map((nome, i) => {
      const estado = i < c.etapa ? 'feita' : i > c.etapa ? 'espera' : c.erro ? 'falhou' : 'agora';
      return h('li', { class: estado }, h('span', { class: 'sinal', 'aria-hidden': 'true' }), h('span', {}, nome, h('small', {}, c.detalhes[i] || { feita: 'Pronto', espera: 'Aguardando', falhou: 'Não terminou', agora: 'Em andamento…' }[estado])));
    })),
    r && tabelaDryver(r, veio > 0),
    fora > 0 && h('p', { class: 'fraco' }, `${contar(fora, 'gasto lido não entrou', 'gastos lidos não entraram')}: já existia no Fynance por outra fonte, ou o pedágio foi estornado.`),
    r && veio > 0 && h('div', {}, h('h3', {}, veio > 5 ? 'Novos mais recentes' : 'O que entrou'),
      h('ul', { class: 'entrou' }, r.novas.slice(0, 5).map((l) => h('li', {}, h('span', {}, `${diaBR(l.data)}, ${l.local}`, h('small', {}, l.descricao)), h('b', { class: l.valor_total == null ? 'verde' : null }, reais(Number(l.valor_total ?? l.valor))))))),
  ].flat().filter(Boolean));
}
async function coletarDryver() {
  if (coletando()) return;
  const controle = E.atual.id, c = coleta = { controle, etapa: 0, detalhes: [] };
  const passou = (detalhe) => { c.detalhes[c.etapa++] = detalhe; pintarColeta(); };
  pintarColeta(); painelColeta.scrollIntoView({ block: 'nearest' });
  try {
    const dados = await dryver.buscar(); c.lidos = { ganhos: dados.ganhos.length, gastos: dados.gastos.length };
    passou(`${contar(c.lidos.ganhos, 'corrida', 'corridas')} e ${contar(c.lidos.gastos, 'gasto lido', 'gastos lidos')}`);
    const r = await db.rpc('coletar_dryver', { controle, dados });
    passou(r.ganhos + r.gastos + r.atualizados + r.removidos ? `${contar(r.ganhos + r.gastos, 'novo', 'novos')}, ${contar(r.atualizados, 'atualizado', 'atualizados')}, ${contar(r.removidos, 'removido', 'removidos')}` : 'Nada mudou');
    const ligadas = await db.rpc('cruzar', { controle });
    if (E.atual?.id === controle) await carregar();
    c.resultado = r; c.fim = new Date();
    passou(ligadas ? contar(ligadas, 'nova ligação com o banco', 'novas ligações com o banco') : 'Nenhuma ligação nova');
    if (E.atual?.id === controle) desenhar();
  } catch (e) {
    c.erro = e.message || String(e); c.fim = new Date(); pintarColeta();
    if (!dryver.ligadoA(controle)) desenhar();
  }
}
const botaoDryver = (texto, classe) => podeEditar(E.papel) && dryver.ligadoA(E.atual.id) && h('button', { type: 'button', class: classe, 'data-foco': 'dryver', 'data-texto': texto, disabled: coletando(), onclick: coletarDryver }, icone('coletar'), h('span', {}, coletando() ? 'Coletando…' : texto));
function painelDryver() {
  const guardado = resumoDryver();
  const explica = h('p', { class: 'fraco' }, 'Traz corridas, combustível, pedágios e despesas do carro. Repetir não duplica. Para corrigir um desses registros, corrija no Dryver e colete de novo.');
  if (dryver.ligadoA(E.atual.id)) return h('section', { class: 'painel estreito' }, h('h2', { class: 'com-logo' }, logo('dryver'), 'Dryver'), explica, h('div', { class: 'acoes' }, botaoDryver('Coletar agora', 'forte'),
    h('button', { type: 'button', class: 'link', onclick: (ev) => { if (!coletando()) tentar(async () => { await dryver.desconectar(); coleta = null; desenhar(); }, ev.currentTarget); } }, 'Desconectar')),
    !coleta && guardado && h('div', { class: 'coleta' }, h('h3', {}, 'Já coletado'), tabelaDryver(guardado)));
  // O Dryver é um serviço à parte: quem nunca usou vê só o título, recolhido.
  return h('details', { class: 'painel estreito', open: Boolean(guardado || coleta) }, h('summary', {}, h('span', { class: 'com-logo' }, logo('dryver'), 'Dirige por aplicativo e usa o Dryver?')), explica,
    h('p', { class: 'fraco' }, `Entre uma vez com o seu usuário do Dryver. Os dados vão só para o controle ${E.atual.nome}.`),
    formulario(async (d) => { await dryver.conectar(E.atual.id, d.email, d.senha); desenhar(); await coletarDryver(); },
      campo('E-mail do Dryver', 'email', { type: 'email', required: true, autocomplete: 'section-dryver username' }),
      campo('Senha do Dryver', 'senha', { type: 'password', required: true, autocomplete: 'section-dryver current-password' }), enviarBtn('Conectar e coletar')));
}

const outroDia = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
const comoBaixar = () => h('details', { class: 'como-baixar' }, h('summary', {}, 'Como pegar o arquivo no meu banco'), h('ol', { class: 'passos-ajuda' }, [
  'Entre no site do banco pelo computador. Em alguns bancos, o aplicativo também tem essa opção.', 'Abra o extrato da conta ou a fatura do cartão.', 'Escolha o período. Se for a primeira vez, os últimos três meses já ajudam bastante.', 'Procure Exportar, Baixar ou Salvar e escolha OFX. Se não houver, escolha CSV. Alguns bancos chamam o OFX de Money.', 'Volte aqui e envie o arquivo.'].map((p) => h('li', {}, p))),
  h('p', { class: 'fraco' }, 'Se o seu banco só oferece PDF, anote os gastos com o botão Lançar gasto, pela foto da nota ou digitando.'));
function telaImportar() {
  const andamento = h('p', { class: 'fraco', role: 'status' });
  const nomes = h('span', { class: 'fraco' }, 'Arquivo OFX ou CSV do banco');
  pintarColeta();
  const arquivo = h('section', { class: 'painel estreito' }, h('h2', {}, 'Arquivo do banco'),
    h('p', { class: 'fraco' }, 'Aceita OFX e CSV de extrato ou fatura de qualquer banco. Repetir o mesmo arquivo não duplica nada.'),
    comoBaixar(),
    formulario(async (d, f) => {
      const arquivos = [...f.elements.arquivo.files], dono = d.dono?.trim() || null, instituicao = d.instituicao.trim(); let novas = 0, repetidos = 0;
      for (const a of arquivos) {
        const titular = [d.titular, ...E.ligacoes.filter((l) => l.pagador === dono).map((l) => l.titular)].filter(Boolean).join(';');
        const texto = decodificar(await a.arrayBuffer()), nome = a.name.toLowerCase(), ofx = nome.endsWith('.ofx') || /<OFX>/i.test(texto.slice(0, 2000));
        let p;
        if (nome.endsWith('.json')) p = lerPacote(texto);
        else {
          const nubank = !ofx && ehNubank(texto), doBanco = nubank ? 'Nubank' : instituicao, lidas = (nubank ? lerNubank(texto, titular) : ofx ? lerOFX(texto, titular) : lerCSVBanco(texto, titular, d.tipo === 'fatura')).map((t) => ({ ...t, pagador: dono, instituicao: doBanco }));
          if (!doBanco) throw new Error('Informe de qual banco é o arquivo.');
          const datas = lidas.map((t) => t.data).sort(), limpas = semRepetidos(lidas, await db.transacoesEntre(E.atual.id, outroDia(datas[0], -FOLGA), outroDia(datas.at(-1), FOLGA))); repetidos += lidas.length - limpas.length; p = { transacoes: limpas };
        }
        for (const [t, linhas] of Object.entries(p)) novas += await db.importar(t, E.atual.id, linhas, (n, de) => { andamento.textContent = `${a.name}: ${t} ${n} de ${de}`; });
      }
      andamento.textContent = 'Cruzando com o que já existe…';
      const ligadas = await db.rpc('cruzar', { controle: E.atual.id });
      await recarregar(); avisar(`${novas} registros novos. ${ligadas} compras ligadas à fatura ou ao extrato.${repetidos ? ` ${repetidos} já tinham entrado por outro arquivo.` : ''}`);
    },
    campo('Seu nome como aparece no banco', 'titular', { placeholder: 'Se tiver empresa: Seu Nome; Nome da Empresa', autocomplete: 'name' }),
    campo('De quem é a conta ou o cartão', 'dono', { required: true, maxlength: 60, list: 'd-dono', placeholder: 'Ex.: seu primeiro nome', value: [...contasDe(E.contas, E.movs)].find(([, is]) => is.includes('Nubank'))?.[0] || '' }), sugestoes('d-dono', [...contasDe(E.contas, E.movs).keys()]),
    h('div', { class: 'dupla' }, campo('Banco', 'instituicao', { maxlength: 60, list: 'd-instituicao', required: true, value: 'Nubank' }), escolha('Se for CSV, é', 'tipo', [['extrato', 'Extrato da conta'], ['fatura', 'Fatura do cartão']])), sugestoes('d-instituicao', [...new Set([...E.contas.map((c) => c.instituicao), ...BANCOS])]),
    h('label', { class: 'soltar' }, icone('arquivo'), h('b', {}, 'Arquivos: escolha ou solte aqui'), nomes,
      h('input', { type: 'file', name: 'arquivo', multiple: true, required: true, accept: '.csv,.json,.ofx,.txt', onchange: (ev) => { nomes.textContent = [...ev.target.files].map((a) => a.name).join(', ') || 'Nenhum arquivo escolhido'; } })), enviarBtn('Importar')), andamento);
  return [cabecalho('Importar'), painelBancos(E, pecas()), arquivo, painelDryver(), painelColeta];
}

function telaPessoas() {
  const manda = podeEditar(E.papel), papeis = ['admin', 'lancador', 'leitor'].map((p) => [p, `${PAPEIS[p][0]}: ${PAPEIS[p][1]}`]);
  const mostrarLink = (token, texto) => {
    const link = `${location.origin}${location.pathname}#convite=${token}`, recado = `Oi! Este é o seu convite para o Fynance, para cuidar do dinheiro sem complicação. Toque no link, escreva o seu e-mail e invente uma senha: ${link}`;
    abrirJanela('Convite criado', h('p', {}, texto), h('input', { readonly: true, value: link, 'aria-label': 'Link do convite', onfocus: (ev) => ev.target.select() }),
      h('button', { class: 'forte', onclick: () => tentar(async () => { await navigator.clipboard.writeText(link); avisar('Link copiado.'); }) }, icone('copiar'), 'Copiar link'),
      h('a', { class: 'botao centro', href: `https://wa.me/?text=${encodeURIComponent(recado)}`, target: '_blank', rel: 'noopener noreferrer' }, 'Enviar pelo WhatsApp'),
      h('p', { class: 'fraco' }, 'Mande só para a pessoa convidada. Quem abrir o link primeiro usa o convite. Dá para cancelar em Pessoas enquanto ninguém usar.'));
    tentar(recarregar);
  };
  return [cabecalho('Pessoas'), h('div', { class: 'duas pessoas-colunas' }, h('section', { class: 'painel' }, h('h2', {}, `Quem acessa ${E.atual.nome}`), h('ul', { class: 'lista pessoas' }, E.membros.map((m) => {
    const eu = m.user_id === E.usuario.id, fixo = m.papel === 'dono' || !manda || eu;
    return h('li', {}, h('span', { class: 'meio' }, m.email, h('small', {}, eu ? `${PAPEIS[m.papel][0]} (você)` : PAPEIS[m.papel][0])),
      !fixo && h('select', { 'aria-label': `Permissão de ${m.email}`, onchange: (ev) => tentar(async () => { await db.rpc('mudar_papel', { controle: E.atual.id, pessoa: m.user_id, novo: ev.target.value }); avisar('Permissão alterada.'); }).finally(() => tentar(recarregar)) },
        papeis.map(([v, t]) => { const o = h('option', { value: v }, t.split(':')[0]); if (v === m.papel) o.setAttribute('selected', ''); return o; })),
      m.papel !== 'dono' && (manda || eu) && h('button', { class: 'perigo', onclick: (ev) => {
        if (!ev.target.dataset.certeza) { ev.target.dataset.certeza = 1; ev.target.textContent = 'Confirmar?'; return; }
        tentar(async () => { await db.rpc('remover_membro', { controle: E.atual.id, pessoa: m.user_id }); if (eu) await abrir(); else await recarregar(); }, ev.target);
      } }, eu ? 'Sair do controle' : 'Remover'));
  }))),
  h('div', { class: 'pilha' }, h('section', { class: 'painel contas-cartoes' }, h('h2', {}, 'Contas e cartões'), h('p', { class: 'fraco' }, 'São as opções de quem pagou e por qual instituição. Só o nome: nunca número de conta, cartão ou senha.'),
    E.contas.length > 0 && h('ul', { class: 'lista pessoas' }, [...E.contas].sort((a, b) => a.pessoa.localeCompare(b.pessoa, 'pt-BR') || a.instituicao.localeCompare(b.instituicao, 'pt-BR')).map((c) => h('li', {}, logoDe(c.instituicao), h('span', { class: 'meio' }, c.instituicao, h('small', {}, c.pessoa)),
      manda && botaoIcone('fechar', `Tirar ${c.instituicao} de ${c.pessoa}`, (ev) => tentar(async () => { await db.apagarConta(c); await recarregar(); }, ev.currentTarget))))),
    manda && formulario(async (d) => { await db.gravarConta({ controle_id: E.atual.id, pessoa: d.pessoa.trim(), instituicao: d.instituicao.trim() }); await recarregar(); },
      h('div', { class: 'dupla' }, campo('De quem', 'pessoa', { required: true, maxlength: 60, list: 'd-pessoa' }), campo('Instituição', 'instituicao', { required: true, maxlength: 60, list: 'd-banco' })),
      sugestoes('d-pessoa', [...contasDe(E.contas, E.movs).keys()]), sugestoes('d-banco', BANCOS), enviarBtn('Adicionar'))),
  E.convites.length > 0 && h('section', { class: 'painel' }, h('h2', {}, 'Convites abertos'), h('p', { class: 'fraco' }, 'Links que ninguém usou ainda. Se mandou para a pessoa errada, cancele e gere outro.'), h('ul', { class: 'lista pessoas' }, E.convites.map((c) => h('li', {},
    h('span', { class: 'meio' }, c.papel ? PAPEIS[c.papel][0] : 'Conta nova no Fynance', h('small', {}, `Criado por ${c.criado_por || 'alguém que saiu'}. Vale até ${new Date(c.expira_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`)),
    h('button', { class: 'perigo', onclick: (ev) => {
      if (!ev.target.dataset.certeza) { ev.target.dataset.certeza = 1; ev.target.textContent = 'Confirmar?'; return; }
      tentar(async () => { try { await db.rpc('cancelar_convite', { convite: c.id }); avisar('Convite cancelado. O link não funciona mais.'); } finally { await recarregar(); } }, ev.target);
    } }, 'Cancelar'))))),
  manda && h('section', { class: 'painel convidar' }, h('h2', {}, 'Convidar para este controle'), formulario(async (d) => {
    mostrarLink(await db.rpc('criar_convite', { controle: E.atual.id, papel: d.papel }), `Quem abrir o link entra em ${E.atual.nome} como ${PAPEIS[d.papel][0].toLowerCase()}. Vale por 7 dias, para uma pessoa.`);
  }, escolha('Permissão', 'papel', papeis, 'lancador'), enviarBtn('Gerar convite'))),
  E.acesso.gestor && h('section', { class: 'painel' }, h('h2', {}, 'Convidar para o Fynance'), h('p', { class: 'fraco' }, 'A pessoa cria o próprio controle, do zero, e começa no modo simples. Você não vê os dados dela no app.'),
    h('button', { onclick: (ev) => tentar(async () => mostrarLink(await db.rpc('criar_convite', {}), 'Quem abrir o link cria o próprio controle. Vale por 7 dias, para uma pessoa.'), ev.target) }, 'Gerar convite de conta'))))];
}

guardarConvite();
let trocando = false;
db.aoMudar((ev) => { if (ev !== 'PASSWORD_RECOVERY') return; trocando = true;
  // Com duas etapas, a senha nova também exige o código. Fora do aviso, porque o Supabase não aceita outra chamada dentro dele.
  setTimeout(() => tentar(async () => { if (await db.faltaCodigo()) pedirCodigo(telaNovaSenha); else telaNovaSenha(); }));
});
tentar(async () => {
  try { const u = await db.sessao(); if (trocando) return; if (u) await abrir(); else telaEntrada(); }
  catch (e) { porta('Não consegui abrir', e.message, h('button', { class: 'forte', onclick: () => location.reload() }, 'Tentar de novo')); }
});
