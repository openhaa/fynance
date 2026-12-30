// O que cada tela explica. Um assunto por balão, em linguagem comum.
// "id" é único e curto: passo já visto não volta. "alvo" pode ter alternativas, na ordem de preferência.
// Passos com id começado em "b-" são os comuns (mês, menu, ajuda): valem para o site todo e aparecem uma vez.
const T = '.cabecalho h1';
const mes = { id: 'b-mes', alvo: '.cabecalho .passo', titulo: 'Troque o mês aqui', texto: 'As setas andam um mês para trás ou para a frente. Tocar no nome do mês abre o ano inteiro.' };
const editar = { id: 'b-edi', alvo: '.dia .so-icone', titulo: 'Errou? É só corrigir', texto: 'Toque no lápis para mudar ou apagar o lançamento.' };

export const PASSOS = {
  resumo: { passos: [
    { id: 're-0', alvo: '.comeco', titulo: 'Comece por aqui', texto: 'Escolha uma destas opções. Com o primeiro lançamento, esta tela passa a mostrar quanto entrou, quanto saiu e quanto sobrou.' },
    { id: 're-1', alvo: '.painel.mes .conta', titulo: 'Quanto sobrou no mês', texto: 'O número grande é o que você ganhou menos o que gastou. Se ficar negativo, saiu mais do que entrou.' },
    { id: 'b-mais', alvo: ['nav .lancar', '.cabecalho button.forte'], titulo: 'O botão que você mais vai usar', texto: 'Comprou alguma coisa? Toque aqui, diga o que foi e quanto custou.' },
    mes,
    { id: 're-2', alvo: '.painel.contas', titulo: 'Contas que vão vencer', texto: 'Quando pagar uma conta, toque em Pagar. O Fynance só anota: o pagamento é feito no aplicativo do banco.' },
    { id: 're-3', alvo: '.aviso-conferir', titulo: 'Compras que podem estar repetidas', texto: 'A mesma compra pode ter vindo do banco e da sua anotação. Toque para dizer se é a mesma.' },
    { id: 're-4', alvo: '.ranking', titulo: 'Para onde o dinheiro foi', texto: 'Seus gastos do mês separados por assunto, do maior para o menor. Toque em um para ver cada compra.' },
    { id: 'b-menu', alvo: ['nav .menu', 'nav'], titulo: 'As outras telas', texto: 'Use este menu para ir de uma tela para outra. Cada tela se explica na primeira vez que você entra.' },
    { id: 'b-aju', alvo: '.cabecalho .ajuda', titulo: 'Ficou com dúvida?', texto: 'Este botão aparece em todas as telas e mostra a explicação de novo.' },
    { id: 'b-sin', alvo: 'header .sino', titulo: 'Avisos e dicas', texto: 'O número mostra quantos avisos novos pedem atenção: conta vencida, juros, cobrança repetida e outros. O olho, ao lado, esconde os valores da tela.' }] },
  painel: { passos: [
    { id: 'pa-1', alvo: T, titulo: 'Painel: suas contas em gráficos', texto: 'Serve para entender seus hábitos: onde gasta mais, em que dias e se está melhor ou pior que antes.' },
    { id: 'pa-2', alvo: '.periodo', titulo: 'Escolha o período', texto: 'Tudo na tela muda junto com o período marcado aqui.' },
    { id: 'pa-3', alvo: '.cartoes-tag', titulo: 'Toque para ver os gastos', texto: 'Cada cartão é um assunto. A seta mostra se você gastou mais ou menos nele que no período anterior.' },
    { id: 'pa-4', alvo: '.cabecalho > button:not(.ajuda)', titulo: 'Pergunte com suas palavras', texto: 'Por exemplo: onde consigo economizar? A resposta usa só os totais, nunca a lista das suas compras.' }] },
  gastos: { passos: [
    { id: 'ga-1', alvo: T, titulo: 'Gastos: tudo o que você pagou', texto: 'Cada compra ou conta fica nesta lista, separada por dia.' }, mes, editar,
    { id: 'ga-2', alvo: '.busca', titulo: 'Procure uma compra', texto: 'Digite o nome do produto, da loja ou do assunto. Por exemplo: mercado.' },
    { id: 'ga-3', alvo: '.mais-filtros', titulo: 'Filtros', texto: 'Para ver só um tipo de gasto, só uma pessoa ou só um cartão.' }] },
  cartoes: { passos: [
    { id: 'ct-1', alvo: '.carteira', titulo: 'Seus cartões, como na carteira', texto: 'Toque em um cartão para ver a fatura, os dias e as compras dele. Toque nele de novo para voltar a todos.' },
    { id: 'ct-2', alvo: '.detalhe-cartao .so-icone', titulo: 'Confira os dias', texto: 'No lápis, informe o vencimento e o fechamento que estão na sua fatura. Sem eles, a conta não fica certa.' },
    { id: 'ct-3', alvo: '.proxima-fatura', titulo: 'O que já está comprometido', texto: 'São as parcelas de compras que você já fez e que vão cair na próxima fatura.' }] },
  ganhos: { passos: [
    { id: 'gh-1', alvo: ['.cabecalho .forte', T], titulo: 'Ganhos: o dinheiro que entra', texto: 'Anote aqui salário, bicos, vendas e ajuda da família. Sem isso, o Resumo não sabe quanto sobrou.' }, mes, editar] },
  metricas: { passos: [
    { id: 'me-1', alvo: T, titulo: 'Métricas: compare preços', texto: 'Mostra o que você mais compra, o que saiu mais caro e em que lugar cada produto custa menos.' },
    { id: 'me-2', alvo: '.cabecalho .segmentos', titulo: 'Semana, mês, ano ou tudo', texto: 'Escolha o período que quer analisar.' },
    { id: 'me-4', alvo: '.por-tag', titulo: 'Some um assunto inteiro', texto: 'Escolha uma tag, como Imposto, e veja o total de tudo que tem ela, com o gráfico. Junte duas para ver só o que tem as duas.' },
    { id: 'me-3', alvo: '.metricas .busca', titulo: 'O preço de um produto', texto: 'Digite, por exemplo, arroz, e toque em Ver preços para ver o menor e o maior preço que já pagou.' }] },
  orcamento: { passos: [
    { id: 'or-1', alvo: T, titulo: 'Orçamento: um limite para gastar', texto: 'Você decide quanto quer gastar por mês em cada assunto, e o Fynance avisa quando estiver chegando perto.' },
    { id: 'or-2', alvo: '.cabecalho .forte', titulo: 'Crie um limite', texto: 'Comece por um só, como Restaurante. É mais fácil acompanhar um do que dez.' },
    { id: 'or-3', alvo: '.limite', titulo: 'Como ler a barra', texto: 'A parte colorida é o que já gastou. O traço mostra quanto do mês já passou: se a cor passar dele, você está gastando rápido.' }, mes] },
  recorrentes: { passos: [
    { id: 'rc-1', alvo: T, titulo: 'Recorrentes: o que se repete', texto: 'O Fynance descobre sozinho as assinaturas e contas que voltam todo mês. Precisa de uns três meses de lançamentos.' },
    { id: 'rc-2', alvo: '.numeros', titulo: 'Quanto já está comprometido', texto: 'É o que sai todo mês antes de qualquer outra compra.' },
    { id: 'rc-3', alvo: '.recorrentes li', titulo: 'Ainda usa?', texto: 'Se não usa mais, cancele com a empresa. Ocultar tira só desta lista, sem cancelar a assinatura.' }] },
  plano: { passos: [
    { id: 'pl-1', alvo: T, titulo: 'Plano: o que fazer com o que sobra', texto: 'Mostra uma ordem para arrumar as contas: primeiro o que está atrasado, depois uma reserva e, por fim, os sonhos.' },
    { id: 'pl-2', alvo: '.passos-plano', titulo: 'Um passo de cada vez', texto: 'O passo marcado com Agora é o que mais ajuda neste momento.' },
    { id: 'pl-3', alvo: '.painel:has(> .abaixo):not(.contas)', titulo: 'Metas', texto: 'Uma viagem, um conserto, um curso. Diga quanto custa e até quando, e veja quanto guardar por mês.' },
    { id: 'pl-4', alvo: '.painel.contas', titulo: 'O que você tem e o que deve', texto: 'Coloque o saldo das contas, a casa, o carro e os empréstimos. É opcional.' }] },
  dividas: { passos: [
    { id: 'di-1', alvo: T, titulo: 'Dívidas: o que está em aberto', texto: 'Junte aqui nome sujo, protestos e dinheiro emprestado. Nada daqui entra na soma dos gastos do mês.' },
    { id: 'di-2', alvo: ['.cabecalho .forte', '.vazio .forte'], titulo: 'Anote uma dívida', texto: 'Só o nome de quem deve e o valor são obrigatórios. O resto você completa quando souber.' },
    { id: 'di-3', alvo: '.dividas .meio .link', titulo: 'Como negociar', texto: 'Depois de três meses de atraso, aparece aqui o caminho para pedir desconto direto com a empresa.' }] },
  conferir: { passos: [
    { id: 'co-1', alvo: T, titulo: 'Conferir: tire as dúvidas', texto: 'O banco conta quanto você gastou, mas não o que comprou. Aqui você completa o que falta.' },
    { id: 'co-2', alvo: '.conferencias > li', titulo: 'É a mesma compra?', texto: 'Se já anotou essa compra, escolha ela na lista e confirme. Assim ela não conta duas vezes.' },
    { id: 'co-3', alvo: '.categorizar', titulo: 'Diga o que foi', texto: 'Escolha o assunto de cada lugar. O Fynance lembra e usa a mesma resposta nas próximas vezes. Se não souber, pode deixar.' }] },
  importar: { passos: [
    { id: 'im-1', alvo: T, titulo: 'Importar: traga os gastos do banco', texto: 'Em vez de digitar tudo, você baixa um arquivo no site do banco e envia aqui.' },
    { id: 'im-2', alvo: '.como-baixar', titulo: 'Não sabe pegar o arquivo?', texto: 'Toque aqui para ver o caminho no banco. Peça o extrato em OFX ou CSV: em PDF não funciona.' },
    { id: 'im-3', alvo: '.soltar', titulo: 'Escolha o arquivo', texto: 'Se enviar o mesmo arquivo duas vezes, não tem problema: nada entra repetido.' }] },
  pessoas: { passos: [
    { id: 'pe-1', alvo: T, titulo: 'Pessoas: quem pode ver', texto: 'Só quem está nesta lista vê os números deste controle. Os outros convidados do Fynance não veem nada daqui.' },
    { id: 'pe-2', alvo: '.convidar', titulo: 'Chame alguém da família', texto: 'Escolha o que a pessoa pode fazer, gere o convite e mande o link para ela.' },
    { id: 'pe-3', alvo: '.contas-cartoes', titulo: 'Contas e cartões', texto: 'Opcional. Serve para dizer quem pagou e com qual banco. Escreva só o nome, nunca o número nem a senha.' }] },
  ajuda: { passos: [
    { id: 'aj-1', alvo: '.modos', titulo: 'Simples ou completo', texto: 'O simples mostra só o básico. Você pode trocar quando quiser, sem perder nada.' },
    { id: 'aj-2', alvo: '.funcoes', titulo: 'Ligue uma tela por vez', texto: 'Aqui está para que serve cada tela. No modo simples, ligue só as que quiser usar.' },
    { id: 'aj-3', alvo: '.duas-etapas', titulo: 'Proteja a sua conta', texto: 'Com as duas etapas, só entra quem tem a senha e o seu celular. É opcional e leva uns dois minutos.' }] },

  // Janelas
  lancar: { janela: true, passos: [
    { id: 'la-1', alvo: '.ler-nota', titulo: 'Deixe a nota preencher para você', texto: 'Aponte a câmera para o QR Code do cupom ou tire uma foto da nota. O Fynance lê os produtos e os preços.' },
    { id: 'la-2', alvo: 'form', titulo: 'Estes campos vêm da nota', texto: 'Data, loja, produto, preço e tags chegam prontos, um para cada item. Você confere antes de salvar.', campos: [['[name=data]', 'Data da nota'], ['[name=local]', 'Mercado'], ['[name=descricao]', 'Arroz 5 kg'], ['[name=quantidade]', '1'], ['[name=valor_unitario]', '24,90'], ['[name=tags]', 'Alimentação']] },
    { id: 'la-3', alvo: '[name=descricao]', titulo: 'Sem nota? Digite', texto: 'Diga onde foi, o que comprou e quanto custou. Se já comprou antes, as tags vêm sozinhas.' },
    { id: 'la-4', alvo: '[name=situacao]', titulo: 'Já pagou ou vai pagar?', texto: 'Para uma conta que ainda vai vencer, troque aqui. Ela aparece no Resumo até você pagar.' },
    { id: 'la-5', alvo: '.mais-detalhes > summary', titulo: 'O resto é opcional', texto: 'Quantidade, parcelas e quem pagou ficam guardados aqui, para quando precisar.' }] },
  ganho: { janela: true, passos: [
    { id: 'gn-1', alvo: '[name=local]', titulo: 'De quem você recebeu', texto: 'Pode ser a empresa, um cliente ou uma pessoa da família.' },
    { id: 'gn-2', alvo: '[name=valor]', titulo: 'O valor que caiu na conta', texto: 'No salário, use o valor líquido, já com os descontos.' }] },
  nota: { janela: true, passos: [
    { id: 'no-1', alvo: '.ler-qr', titulo: 'O jeito mais rápido', texto: 'O QR Code é o quadrado de pontinhos no cupom. Funciona com cupons do estado de São Paulo.' },
    { id: 'no-2', alvo: '.soltar', titulo: 'Ou tire uma foto', texto: 'Serve para qualquer nota, conta de luz ou recibo, de qualquer estado. Deixe a nota reta, inteira e com boa luz.' },
    { id: 'no-3', alvo: '.marcar', titulo: 'Nota comprida?', texto: 'Tire mais de uma foto e marque esta opção, para o Fynance juntar tudo em uma nota só.' }] },
  conferirNota: { janela: true, passos: [
    { id: 'cn-1', alvo: '.nota-lida', titulo: 'Confira antes de salvar', texto: 'Veja se a loja, a data e o total estão certos. Nada foi salvo ainda.' },
    { id: 'cn-2', alvo: '.itens-nota li', titulo: 'Algo errado em um item?', texto: 'Toque nele para corrigir o nome, o preço ou as tags. O Fynance aprende para a próxima.' },
    { id: 'cn-3', alvo: '.rodape .forte', titulo: 'Tudo certo? Salve', texto: 'Os produtos entram nos seus gastos de uma vez.' }] },
  pagar: { janela: true, passos: [
    { id: 'pg-1', alvo: '.codigos', titulo: 'O código para pagar', texto: 'Guarde aqui o Pix ou o código de barras da conta e copie na hora de pagar no aplicativo do banco.' },
    { id: 'pg-2', alvo: 'form [type=submit]', titulo: 'Depois de pagar, avise aqui', texto: 'O Fynance não paga nada por você. Confirme só depois que o banco concluir o pagamento.' }] },
  divida: { janela: true, passos: [
    { id: 'dv-1', alvo: '[name=tipo]', titulo: 'Que tipo de dívida é?', texto: 'Protesto é registrado em cartório. Negativação é o nome sujo no Serasa ou no SPC. Para o resto, use Outra dívida.' },
    { id: 'dv-2', alvo: '[name=credor]', titulo: 'Para quem você deve', texto: 'Se não souber, deixe vazio e complete depois.' }] },
  negociar: { janela: true, passos: [
    { id: 'ne-1', alvo: ['.negociar', '.corpo-janela > p'], titulo: 'Cuidado com golpes', texto: 'Use só o site oficial da empresa. Desconfie de desconto que chega por mensagem.' },
    { id: 'ne-2', alvo: 'form [name=situacao]', titulo: 'Anote o que combinaram', texto: 'Guarde cada proposta para comparar. Ao fechar o acordo, a dívida passa a valer o novo valor.' }] },
  perguntar: { janela: true, passos: [
    { id: 'pi-1', alvo: ['.ideias', 'textarea'], titulo: 'Sem saber o que perguntar?', texto: 'Toque em uma destas ideias ou escreva como se falasse com alguém. A resposta pode errar, então confira.' }] },
  etapas: { janela: true, passos: [
    { id: 'et-1', alvo: '.qr-etapas', titulo: 'Leia com o aplicativo', texto: 'Ele passa a mostrar um número de 6 dígitos para o Fynance. É esse número que você digita no fim.' },
    { id: 'et-2', alvo: '.chave-etapas', titulo: 'Guarde esta chave', texto: 'Se perder o celular, ela recria os códigos em outro aparelho. Não mande para ninguém.' }] },
  meta: { janela: true, passos: [
    { id: 'mt-1', alvo: '[name=prazo]', titulo: 'Até quando?', texto: 'Com a data, o Fynance calcula quanto guardar por mês. Sem data, ele mostra só quanto falta.' }] },
};
// Janela que tem explicação, pelo título.
export const GUIA_DA_JANELA = { 'Lançar gasto': 'lancar', 'Lançar ganho': 'ganho', 'Ler nota': 'nota', 'Conferir notas': 'conferirNota', 'Pagar conta': 'pagar', 'Lançar dívida': 'divida', 'Negociar dívida': 'negociar', 'Perguntar à IA': 'perguntar', 'Nova meta': 'meta', 'Ativar duas etapas': 'etapas' };
