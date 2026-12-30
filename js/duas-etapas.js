// Verificação em duas etapas: liga e desliga em Ajuda e pede o código ao entrar. Quem recusa os dados sem o código é o banco (banco/027-duas-etapas.sql).
import * as db from './dados.js';
import { h, icone } from './ui.js';
import { logo } from './logos.js';

const APPS = [['google-authenticator', 'Google Authenticator', 'Android e iPhone'], ['senhas', 'Senhas', 'já vem no iPhone']];
const campoCodigo = (campo) => campo('Código de 6 números', 'codigo', { inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]{3} ?[0-9]{3}', maxlength: 7, required: true, title: 'Os 6 números que aparecem no aplicativo' });
export const etapasLigadas = (usuario) => Boolean(usuario?.factors?.some((f) => f.status === 'verified'));

export function painelEtapas(E, { abrirJanela, fechar, desenhar, avisar, tentar, formulario, campo, enviarBtn }) {
  const ligada = etapasLigadas(E.usuario), atualizar = async (msg) => { E.usuario = await db.sessao(); fechar(); desenhar(); avisar(msg); };
  const ligar = async () => {
    const { id, chave, qr, endereco } = await db.prepararEtapas(), celular = matchMedia('(pointer: coarse)').matches;
    abrirJanela('Ativar duas etapas', formulario(async (d) => { await db.enviarCodigo(d.codigo, id); await atualizar('Duas etapas ativadas. Nos outros aparelhos, entre de novo.'); },
      h('p', {}, 'Você precisa de um aplicativo de códigos no celular. Estes dois são gratuitos:'),
      h('ul', { class: 'lista pessoas' }, APPS.map(([arquivo, nome, nota]) => h('li', {}, logo(arquivo), h('span', { class: 'meio' }, nome, h('small', {}, nota))))),
      celular && h('a', { class: 'botao centro', href: endereco }, icone('celular'), 'Abrir no aplicativo deste celular'),
      h('p', {}, celular ? 'Se o botão não funcionar, copie a chave abaixo para o aplicativo. Em outro celular, dá para ler o QR Code.' : 'No aplicativo, adicione uma conta e leia este QR Code.'),
      h('img', { class: 'qr-etapas', src: qr, alt: 'QR Code para o aplicativo de códigos', width: 200, height: 200 }),
      h('div', {}, h('b', {}, 'Chave'), h('p', { class: 'chave-etapas' }, chave.match(/.{1,4}/g).join(' '))),
      h('button', { type: 'button', onclick: () => tentar(async () => { await navigator.clipboard.writeText(chave); avisar('Chave copiada.'); }) }, icone('copiar'), 'Copiar chave'),
      h('p', { class: 'fraco' }, 'Guarde a chave fora do celular, em um papel ou gerenciador de senhas. Se você perder o aparelho, é ela que recria os códigos em outro. Ela não aparece de novo.'),
      h('label', { class: 'marcar' }, h('input', { type: 'checkbox', required: true }), 'Guardei a chave em lugar seguro'),
      campoCodigo(campo), enviarBtn('Ativar')));
  };
  const desligar = (ev) => {
    const b = ev.currentTarget; if (!b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = 'Desativar mesmo?'; return; }
    tentar(async () => { await db.desligarEtapas(); await atualizar('Duas etapas desativadas. Agora só a senha protege a conta.'); }, b);
  };
  return h('section', { class: 'painel duas-etapas' }, h('h2', {}, 'Verificação em duas etapas', ligada && h('span', { class: 'etiqueta ligada' }, 'Ativada')),
    h('p', { class: 'fraco' }, ligada ? 'Ao entrar, o Fynance pede a sua senha e o código do aplicativo.' : 'Além da senha, o Fynance pede um código do seu celular, que muda a cada 30 segundos. Quem descobrir a sua senha não entra sem ele.'),
    ligada ? h('button', { type: 'button', class: 'perigo', onclick: desligar }, 'Desativar') : h('button', { type: 'button', onclick: (ev) => tentar(ligar, ev.currentTarget) }, 'Ativar'));
}

// Depois da senha. "seguir" abre o site ou, na recuperação, a tela de senha nova.
export function telaCodigo({ porta, formulario, campo, enviarBtn, sair, seguir }) {
  porta('Código de acesso', `Abra o aplicativo de códigos do seu celular e digite o número que aparece em "${db.NOME_NO_APP}".`,
    formulario(async (d) => { await db.enviarCodigo(d.codigo); await seguir(); }, campoCodigo(campo), enviarBtn('Entrar')),
    h('details', {}, h('summary', {}, 'Perdeu o celular?'), h('p', { class: 'fraco' }, 'Instale um aplicativo de códigos em outro aparelho e adicione a chave que você guardou ao ativar. Os códigos voltam na hora. Sem a chave, peça a quem administra o Fynance para desativar as duas etapas da sua conta.')),
    h('div', { class: 'acoes trocas' }, h('button', { type: 'button', class: 'link', onclick: sair }, 'Voltar para o começo')));
  document.querySelector('[name=codigo]').focus();
}
