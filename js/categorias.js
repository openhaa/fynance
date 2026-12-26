// Vocabulário inicial das tags: assuntos principais e o que costuma acompanhar cada um. As que a pessoa criou se somam a estas (js/tags.js).
import { semAcento } from './regras.js';

const lista = (t) => t.split('|');
export const CATEGORIAS = {
  'Alimentação': lista('Básicos|Massas e farinhas|Grãos e castanhas|Carnes e ovos|Frios e embutidos|Laticínios|Frutas|Verduras e legumes|Molhos, temperos e conservas|Pães e salgados|Biscoitos|Doces e sobremesas|Salgadinhos|Congelados e prontos|Durante o trabalho'),
  'Assinaturas': lista('Streaming|Música|Nuvem e aplicativos|Inteligência artificial|Jogos|Jornais e revistas|Clubes de compras'),
  'Bebida': lista('Água|Refrigerante|Suco|Chá e café|Leite e iogurte|Energético e isotônico|Alcoólica|Durante o trabalho'),
  'Comunicação': lista('Internet|Celular|TV|Correios'),
  'Cuidados pessoais': lista('Cabelo e barba|Manicure|Estética|Cosméticos e perfumes|Academia'),
  'Diversão': lista('Cinema e shows|Jogos|Apostas|Brinquedos|Figurinhas e coleções|Festas|Passeios|Esporte'),
  'Doações': lista('Igreja|Caridade|Família'),
  'Educação': lista('Mensalidade escolar|Faculdade|Cursos|Livros|Material escolar|Uniforme'),
  'Empréstimo e consórcio': lista('Empréstimo|Consórcio|Financiamento|Renegociação'),
  'Filhos': lista('Babá|Creche|Atividades|Brinquedos|Enxoval|Mesada|Pensão alimentícia'),
  'Higiene': lista('Banho|Bucal|Cabelo|Desodorante|Papel higiênico|Íntima|Bebê e criança|Pele|Barba e depilação'),
  'Imposto': lista('INSS|Imposto de Renda|IOF|MEI|Contribuição sindical|Taxas do governo'),
  'Investimento': lista('FGTS|Reserva|Previdência privada|Renda fixa|Ações e fundos'),
  'Juros e tarifas': lista('Multa por atraso|Juros e multas|Taxas do cartão e parcelamento|Anuidade do cartão|Tarifa bancária|Cheque especial'),
  'Limpeza': lista('Casa|Cozinha|Banheiro|Lavar roupa|Aromatizantes'),
  'Moradia': lista('Aluguel|Financiamento|Condomínio|IPTU|Energia elétrica|Água e esgoto|Gás|Manutenção e reforma|Segurança|Seguro residencial'),
  'Outros': [],
  'Pets': lista('Ração|Petiscos|Veterinário|Remédio|Banho e tosa|Higiene|Acessórios|Transporte'),
  'Presente': lista('Aniversário|Datas comemorativas|Brinquedos|Fotos'),
  'Restaurante': lista('Refeição|Lanche|Pizza|Salgados|Sobremesa|Delivery|Taxa de serviço'),
  'Saúde': lista('Remédio|Consulta|Exame|Dentista|Plano de saúde|Plano odontológico|Terapia|Óculos e lentes|Vacina|Equipamentos'),
  'Serviços': lista('Frete e entrega|Reparos|Profissionais|Diarista|Cartório e documentos'),
  'Transporte': lista('Combustível|Pedágio|Estacionamento|Manutenção|Lavagem|Acessórios do carro|Seguro|IPVA e licenciamento|Multa|Aplicativo e táxi|Transporte público|Aluguel do carro|Compra do carro|Van escolar'),
  'Utilidades': lista('Cozinha|Descartáveis|Ferramentas|Elétrica e hidráulica|Eletrodomésticos|Eletrônicos|Móveis e decoração|Cama, mesa e banho|Escritório|Organização|Churrasco'),
  'Vestuário': lista('Roupas|Calçados|Roupa íntima|Acessórios|Infantil'),
  'Viagem': lista('Passagem|Hospedagem|Passeio|Seguro viagem'),
};

const juntar = (padrao, usadas) => {
  const vistas = new Map();
  for (const v of [...padrao, ...usadas]) if (v && !vistas.has(semAcento(v))) vistas.set(semAcento(v), v);
  return [...vistas.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
};
const igual = (a, b) => semAcento(a || '') === semAcento(b || '');
// Guarda o resultado por lista de gastos: a tela Conferir repete a mesma pergunta em cada cartão. Cada carga cria uma lista nova.
const contas = new WeakMap();
const lembrar = (gastos, chave, fazer) => { if (!contas.has(gastos)) contas.set(gastos, new Map()); const m = contas.get(gastos); if (!m.has(chave)) m.set(chave, fazer()); return m.get(chave); };
export const categorias = (gastos) => lembrar(gastos, '', () => juntar(Object.keys(CATEGORIAS), gastos.map((g) => g.categoria)));
export const subcategorias = (categoria, gastos) => lembrar(gastos, `>${semAcento(categoria || '')}`, () => {
  const padrao = Object.keys(CATEGORIAS).find((c) => igual(c, categoria));
  return juntar(padrao ? CATEGORIAS[padrao] : [], gastos.filter((g) => igual(g.categoria, categoria)).map((g) => g.subcategoria));
});
// Tags principais dos ganhos. O nome que a pessoa já usa vale antes do sugerido.
const DE_GANHOS = lista('Salário|Benefício|Serviços prestados|Aluguel recebido|Venda|Família|Presente|Reembolso|Restituição de imposto|FGTS|Empréstimo|Cashback|Rendimentos|Outros');
export const categoriasGanhos = (ganhos) => lembrar(ganhos, 'ganhos', () => juntar(ganhos.map((g) => g.categoria), DE_GANHOS));
// Lista "Categoria > Subcategoria" enviada para a leitura de notas.
export const caminhos = (gastos) => categorias(gastos).flatMap((c) => [c, ...subcategorias(c, gastos).map((s) => `${c} > ${s}`)]);
