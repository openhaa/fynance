// Um ícone colorido para cada tag principal. São os Fluent Emoji 3D da Microsoft (MIT, licença em assets/LICENCA-fluent-emoji.txt).
import { h } from './ui.js';
import { semAcento } from './regras.js';
import { CATEGORIAS } from './categorias.js';

const ICONES = {
  'Alimentação': 'mercado', 'Assinaturas': 'assinaturas', 'Bebida': 'bebida', 'Comunicação': 'comunicacao', 'Cuidados pessoais': 'cuidados', 'Diversão': 'diversao', 'Doações': 'doacoes', 'Educação': 'educacao',
  'Empréstimo e consórcio': 'emprestimo', 'Filhos': 'filhos', 'Higiene': 'higiene', 'Imposto': 'imposto', 'Investimento': 'investimento', 'Juros e tarifas': 'juros', 'Limpeza': 'limpeza', 'Moradia': 'moradia', 'Outros': 'outros',
  'Pets': 'pets', 'Presente': 'presente', 'Restaurante': 'restaurante', 'Saúde': 'saude', 'Serviços': 'servicos', 'Transporte': 'transporte', 'Utilidades': 'utilidades', 'Vestuário': 'vestuario', 'Viagem': 'viagem',
  'Sem detalhe': 'sem-detalhe', 'Multa': 'multa', 'Multa por atraso': 'multa', 'Combustível': 'combustivel', 'Energia elétrica': 'energia', 'Água e esgoto': 'agua',
  'Salário': 'salario', 'Benefício': 'beneficio', 'Serviços prestados': 'trabalho', 'Aluguel recebido': 'aluguel', 'Venda': 'venda', 'Família': 'familia', 'Reembolso': 'reembolso', 'Restituição de imposto': 'restituicao', 'FGTS': 'emprestimo',
  'Empréstimo': 'emprestimo', 'Cashback': 'cashback', 'Rendimentos': 'investimento', 'Corridas': 'corridas', 'Descontos do holerite': 'holerite', 'Extra': 'extra',
};
const mapa = new Map();
// Tag secundária usa o ícone do assunto a que pertence; a própria sempre vale antes.
for (const [principal, outras] of Object.entries(CATEGORIAS)) for (const t of outras) if (!mapa.has(semAcento(t))) mapa.set(semAcento(t), ICONES[principal]);
for (const [t, i] of Object.entries(ICONES)) mapa.set(semAcento(t), i);
// Tag criada pela pessoa fica com a etiqueta.
export const arquivoTag = (nome) => mapa.get(semAcento(nome || '').trim()) || 'etiqueta';
// Decorativo: o nome da tag sempre aparece ao lado.
export const iconeTag = (nome) => h('img', { class: 'icone-tag', src: `assets/tags/${arquivoTag(nome)}.webp`, alt: '', width: 32, height: 32, loading: 'lazy' });
