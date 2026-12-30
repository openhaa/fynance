// Aba Ajuda: modo simples ou completo, para que serve cada tela, letras maiores e atalho no celular.
import { h, icone } from './ui.js';
import { podeEditar, podeLancar } from './regras.js';
import { painelEtapas } from './duas-etapas.js';
import { preferencias, mudarPreferencias, simples, letraGrande, mudarLetra } from './preferencias.js';

export const BASICAS = ['resumo', 'gastos', 'ganhos', 'pessoas', 'ajuda'], SO_EDITA = ['importar', 'conferir'];
const FUNCOES = { resumo: 'Quanto entrou, quanto saiu e quanto sobrou no mês.', gastos: 'A lista de tudo o que você pagou.', ganhos: 'Salário e todo dinheiro que entra.', cartoes: 'A fatura de cada cartão e as parcelas que ainda vêm.', painel: 'Gráficos para entender seus hábitos.', metricas: 'O que você mais compra e onde é mais barato.', orcamento: 'Um limite de gasto por mês para cada assunto.', recorrentes: 'Assinaturas e contas que se repetem.', plano: 'Próximos passos, metas e o que você tem.', dividas: 'Nome sujo, protestos e dinheiro emprestado.', importar: 'Traz os gastos do arquivo do banco.', conferir: 'Tira dúvidas sobre o que veio do banco.', pessoas: 'Quem pode ver e lançar.' };

// Telas do menu. As escondidas continuam funcionando por links; nenhum dado some.
export function telasDoMenu(todas, papel, temConferir) {
  const { extras } = preferencias(), mostra = (a) => !simples() || BASICAS.includes(a) || extras.includes(a) || (a === 'conferir' && (temConferir || extras.includes('importar')));
  return todas.filter((a) => (podeEditar(papel) || !SO_EDITA.includes(a)) && mostra(a));
}

const cartaoModo = (modo, titulo, texto, escolher) => h('button', { type: 'button', 'aria-pressed': String(preferencias().modo === modo || (modo === 'completo' && !simples())), onclick: () => escolher(modo) }, h('b', {}, titulo), h('span', {}, texto));
const modos = (escolher) => h('div', { class: 'modos', role: 'group', 'aria-label': 'Jeito de usar' },
  cartaoModo('simples', 'Simples', 'Só o básico: o que entrou, o que saiu e o que sobrou. Bom para começar.', escolher), cartaoModo('completo', 'Completo', 'Todas as telas: gráficos, limites, metas, dívidas e arquivos do banco.', escolher));

// Primeira visita: começa no simples, e a pessoa pode trocar já.
export function boasVindas({ abrirJanela, fechar, desenhar }) {
  mudarPreferencias({ modo: 'simples' });
  const escolher = (modo) => { mudarPreferencias({ modo }); fechar(); desenhar(); };
  abrirJanela('Como você quer usar o Fynance?', h('p', { class: 'fraco' }, 'Dá para trocar depois, em Ajuda. Nada se perde.'), modos(escolher));
}

// O navegador do Android oferece a instalação; no iPhone, o caminho é pelo menu do Safari.
let instalar = null;
addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); instalar = ev; });
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function atalho() {
  if (instalado()) return null;
  const iphone = /iPhone|iPad/.test(navigator.userAgent), passos = iphone ? ['Abra este site no Safari.', 'Toque no botão Compartilhar, o quadrado com uma seta para cima.', 'Escolha Adicionar à Tela de Início.'] : ['Abra este site no Chrome do celular.', 'Toque nos três pontinhos, no canto de cima.', 'Escolha Adicionar à tela inicial ou Instalar aplicativo.'];
  return h('section', { class: 'painel' }, h('h2', {}, 'Colocar o Fynance na tela do celular'), h('p', { class: 'fraco' }, 'Assim ele abre como qualquer aplicativo, sem digitar o endereço.'),
    instalar ? h('button', { type: 'button', onclick: async () => { await instalar.prompt(); instalar = null; } }, icone('celular'), 'Instalar agora') : h('ol', { class: 'passos-ajuda' }, passos.map((p) => h('li', {}, p))));
}

export function telaAjuda(E, pecas, ABAS) {
  const { cabecalho, desenhar, irPara, avisar } = pecas;
  const P = preferencias(), basico = simples(), mudar = (x) => { mudarPreferencias(x); desenhar(); };
  const telas = Object.keys(FUNCOES).filter((a) => podeEditar(E.papel) || !SO_EDITA.includes(a));
  const chave = (a) => { const fixa = !basico || BASICAS.includes(a); return !fixa && h('label', { class: 'marcar' }, h('input', { type: 'checkbox', checked: P.extras.includes(a), 'data-foco': `liga-${a}`, 'aria-label': `Mostrar ${ABAS[a][0]} no menu`, onchange: (ev) => mudar({ extras: ev.target.checked ? [...P.extras, a] : P.extras.filter((x) => x !== a) }) }), 'No menu'); };
  const letra = letraGrande(), tamanho = (sim, nome) => h('button', { type: 'button', 'aria-pressed': String(letra === sim), 'data-foco': `letra-${sim}`, onclick: () => { mudarLetra(sim); desenhar(); } }, nome);
  return [cabecalho('Ajuda'),
    h('div', { class: 'duas iguais' }, h('div', { class: 'pilha' },
      h('section', { class: 'painel' }, h('h2', {}, 'Como você quer usar'), modos((modo) => mudar({ modo }))),
      h('section', { class: 'painel' }, h('h2', {}, 'Tamanho das letras'), h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Tamanho das letras' }, tamanho(false, 'Normal'), tamanho(true, 'Grande'))),
      painelEtapas(E, pecas),
      atalho(),
      h('section', { class: 'painel' }, h('h2', {}, 'Explicações'), h('p', { class: 'fraco' }, 'Aparecem na primeira vez em cada tela. O botão com a interrogação mostra de novo quando quiser.'),
        h('div', { class: 'acoes' }, h('button', { type: 'button', onclick: () => { mudarPreferencias({ vistos: [], semGuia: false }); avisar('As explicações vão aparecer de novo.'); irPara('resumo'); } }, 'Ver tudo de novo'),
          h('button', { type: 'button', class: 'link', onclick: () => mudar({ semGuia: !P.semGuia }) }, P.semGuia ? 'Voltar a explicar' : 'Não explicar mais')))),
    h('section', { class: 'painel funcoes' }, h('h2', {}, 'Para que serve cada tela'), h('ul', { class: 'lista' }, telas.map((a) => h('li', {}, icone(a), h('span', { class: 'meio' }, h('button', { type: 'button', class: 'link', onclick: () => irPara(a) }, ABAS[a][0]), h('small', {}, FUNCOES[a])), chave(a))))))];
}

// Três primeiros passos, no Resumo, até a pessoa cumprir ou dispensar.
export function primeirosPassos(E, { editar, irPara, desenhar }) {
  if (!simples() || preferencias().dispensou || !podeLancar(E.papel)) return null;
  const passos = [['Anote uma compra', 'Pode ser a última que você fez.', E.gastos.some((g) => !g.a_pagar), () => editar('gastos')], ['Diga quanto você ganha', 'Salário ou outro dinheiro que entra.', E.ganhos.length > 0, () => editar('ganhos')], ['Anote uma conta que vai vencer', 'Luz, água ou aluguel. O Resumo lembra você.', E.gastos.some((g) => g.a_pagar || g.vencimento), () => editar('gastos', null, { a_pagar: true })]];
  const feitos = passos.filter((p) => p[2]).length; if (feitos === passos.length) return null;
  return h('section', { class: 'painel comeco' }, h('h2', {}, feitos ? 'Primeiros passos' : 'Vamos começar'), h('p', { class: 'fraco' }, `${feitos} de ${passos.length} feitos. Faça na ordem que quiser.`),
    h('ul', {}, passos.map(([nome, nota, feito, abrir]) => h('li', { class: feito ? 'feita' : null }, h('button', { type: 'button', disabled: feito, onclick: abrir }, h('span', { class: 'sinal', 'aria-hidden': 'true' }), h('span', { class: 'meio' }, h('b', {}, nome), h('small', {}, feito ? 'Feito' : nota)), !feito && icone('depois'))))),
    h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'link', onclick: () => irPara('ajuda') }, 'Ver ajuda'), feitos > 0 && h('button', { type: 'button', class: 'link', onclick: () => { mudarPreferencias({ dispensou: true }); desenhar(); } }, 'Dispensar')));
}
