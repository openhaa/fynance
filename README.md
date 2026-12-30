# Fynance

Controle financeiro familiar, item a item. Site estático (GitHub Pages) com login e banco no Supabase: https://fynance.ynfra.pro

## Permissões
Cada controle pertence a quem o criou. O dono convida pessoas como administrador, só lançamento ou só leitura. Convites ainda não usados aparecem em Pessoas e podem ser cancelados; os de quem sai ou deixa de ser administrador são apagados.
As regras ficam no banco (`banco/`), com RLS em todas as tabelas. O repositório é público: nunca envie planilhas, extratos ou chaves secretas.

## Verificação em duas etapas
Cada pessoa ativa se quiser, em **Ajuda** (`js/duas-etapas.js`). Ao entrar, o site pede também o código de um aplicativo autenticador. Ativar encerra o acesso dos outros aparelhos.
O banco também exige o código (`banco/027-duas-etapas.sql`): há uma regra restritiva em cada tabela, e cada função chamada pelo site começa com `private.exige_etapas()`. Tabela ou função nova precisa do mesmo, e `tests/banco.sql` acusa quando falta. As Edge Functions leem o papel no banco com o acesso da pessoa, então seguem a mesma regra.
Perdeu o celular: a chave mostrada ao ativar recria os códigos em outro aparelho. Sem a chave, quem administra o projeto confirma que é mesmo a pessoa e remove o fator no painel do Supabase, em Authentication > Users.

## Quem está começando
- **Conta:** quem recebe o convite cria a conta com e-mail e senha, sem mensagem de confirmação (`supabase/functions/criar-conta`, publicada com `verify_jwt` desligado). Recuperar a senha ainda depende de um SMTP próprio no Supabase, porque o e-mail padrão só chega a quem é da equipe do projeto.
- **Modo simples:** menu curto, formulário com o essencial e três primeiros passos no Resumo. A tela Ajuda troca de modo, liga uma tela por vez e aumenta as letras (`js/tela-ajuda.js`). A escolha fica na conta da pessoa (`js/preferencias.js`).
- **Explicações:** cada tela se explica na primeira visita, e o botão de interrogação repete (`js/guia.js`). Os textos ficam em `js/guia-textos.js`: tela nova ganha uma entrada lá, e o que já foi explicado em outra tela não se repete.
- **Limite da IA:** por mês, 40 fotos ou páginas de nota, 20 perguntas e 300 nomes de itens. O limite é do dono do controle e soma todas as pessoas dele; nos controles do gestor, conta por pessoa. Gestor do site não tem limite. Os números ficam em `private.config` (`banco/021-convidados.sql`).

## Cópia de segurança
Todo dia uma cópia do banco, trancada com senha, vai para o Google Drive (`supabase/functions/copiar-banco`, publicada com `verify_jwt` desligado, e `copia/drive.gs`). Como instalar e restaurar: `copia/README.md`.

## Detalhado no lugar do genérico
Extratos e faturas entram como transações genéricas. Quando a compra detalhada aparece, ela substitui a genérica (valor igual e até 3 dias de diferença).
Se houver mais de uma compra possível, o lançamento vai para **Conferir**.

## Coleta do Dryver
Em **Importar**, quem usa o [Dryver](https://dryver.ynfra.pro) entra uma vez com o usuário de lá e coleta quando quiser. O navegador lê direto do banco do Dryver, com a permissão da própria pessoa, e grava só no controle escolhido (`js/dryver.js`, `banco/005-dryver.sql`, `banco/006-pix-de-passageiros.sql`, `banco/007-pagamento-misto.sql`).
O Dryver manda nesses registros: correções e exclusões de lá chegam na coleta seguinte. Pedágios da fatura, Pix de passageiros e repasses da Uber não contam em dobro.

## Leitura de notas
Em **Lançar gasto**, a pessoa envia fotos ou PDFs de notas, contas e recibos. A função `supabase/functions/ler-nota` lê os itens e a pessoa confere antes de salvar (`js/tela-nota.js`, regras em `js/notas.js`).
Os nomes sugeridos vêm dos itens que ela já lançou, e cada nome corrigido vale para as próximas notas. As imagens não ficam guardadas no Fynance. A função usa o segredo `ANTHROPIC_API_KEY`, criado no painel do Supabase.
Cupons de São Paulo (NFC-e) também entram pelo QR Code: a câmera lê o código no aparelho e a função `supabase/functions/ler-qr` busca os itens na consulta pública da Fazenda, uma nota por vez. Só os textos que nenhuma nota salva ensinou pedem sugestão de nome.
PDFs são divididos no navegador com [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT).

## Compras parceladas
A compra guarda o número de parcelas (`banco/008-parcelas.sql`) e o site mostra uma parcela em cada mês. Os itens ficam inteiros nas métricas de preço. Cada parcela que chega na fatura é reconhecida e não soma de novo.

Cada gasto pode dizer quem pagou e por qual instituição (`banco/013-quem-pagou.sql`, `js/campo-pagador.js`). As opções de cada controle ficam em **Pessoas**, em Contas e cartões. A fatura e o extrato importados também têm dono, e um gasto só é ligado à cobrança da mesma pessoa e da mesma instituição.

Uma compra pode ser paga por vários meios (`banco/014-dividir-pagamento.sql`). Os itens continuam uma vez só, e cada parte (forma, valor, parcelas, quem pagou e instituição) é ligada à sua própria cobrança. Dinheiro e vale não procuram cobrança.

Quando alguém transfere o dinheiro e a compra sai na conta de quem recebeu, a tela **Conferir** sugere os pares (`banco/015-dinheiro-de-outra-pessoa.sql`). Só depois da confirmação a transferência deixa de contar como ganho e a compra passa para o nome de quem mandou.

O vencimento continua guardado depois do pagamento. O Resumo soma o que está em atraso, e as Métricas mostram as contas vencidas, as pagas com atraso e o atraso médio (`atrasos` em `js/regras.js`).

A conta a pagar guarda a linha digitável e o Pix copia e cola (`banco/011-codigos-de-pagamento.sql`, `js/pagamento.js`). Os dígitos são conferidos antes de gravar, o QR Code é lido no próprio aparelho (`js/ler-qr.js`), e o site só mostra e copia os códigos: o pagamento é feito no aplicativo do banco. Bibliotecas em `vendor/`: jsQR (Apache 2.0), zxing-wasm (MIT, para a câmera) e qrcode-generator (MIT).

## Tags
Cada gasto ou ganho tem quantas tags forem precisas (`banco/022-tags.sql`, `js/tags.js`, `js/campo-tags.js`). A primeira é a principal: os gráficos por tag principal somam o total exato, e os que contam todas as tags repetem o lançamento em cada uma. Algumas trazem outra junto: IPTU, INSS e IOF também são Imposto. Em **Métricas**, o quadro "Por tag" soma tudo que tem as tags escolhidas. As tags do Dryver chegam pela coleta (`banco/023-tags-do-dryver.sql`), que só muda o que mudou lá e mantém as que a pessoa trocou aqui. O banco mantém `categoria` e `subcategoria` como cópia das duas primeiras tags e cria as tags de quem ainda manda só esses campos.

## Coleta dos bancos
Uma vez por dia, na primeira abertura do site, o Fynance traz saldo e lançamentos dos bancos ligados pelo [Pluggy](https://pluggy.ai) (Open Finance, só leitura). A Edge Function `supabase/functions/coletar-bancos` guarda as chaves nos segredos `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`; o navegador classifica (`js/bancos.js`) e grava com a permissão da pessoa (`banco/020-coletar-bancos.sql`).
Cada ligação é criada no banco de dados, com a data a partir da qual a coleta vale: antes dela, valem os arquivos já importados. Se um arquivo do mesmo período for importado depois, o que a coleta já trouxe não entra de novo.

A coleta também traz a situação da conexão e o total das faturas fechadas (`banco/024-cartoes-e-faturas.sql`). Quando o banco pede a autorização de novo, a tela **Importar** e o sininho avisam.

## Cartões e avisos
**Cartões** (`js/tela-cartoes.js`, contas em `js/faturas.js`) mostra a fatura de cada cartão, as parcelas já assumidas e as faturas seguintes. A pilha segue a Carteira do iPhone: o cartão tocado sobe e os outros se juntam embaixo; as posições vêm do JavaScript e o movimento, do CSS. O fechamento e o vencimento são informados por cartão; sem o fechamento, vale 7 dias antes do vencimento. No Painel e em Gastos, as compras do cartão podem contar no mês da fatura: é só uma forma de ver, os lançamentos não mudam.
O sininho (`js/sino.js`, regras em `js/avisos.js`) reúne avisos e dicas. O olho esconde os valores na tela, só naquele aparelho.

## Dívidas
**Painel** (`js/tela-painel.js`) mostra ganhos, gastos, ritmo do mês, tags, lugares e fontes de renda no período escolhido. As contas ficam em `js/painel.js` e os gráficos, em SVG e com tabela, em `js/graficos.js`. **Orçamento**, **Recorrentes** e **Plano** (próximos passos, metas e patrimônio) usam `banco/018-planejar.sql`, `js/planejar.js` e `js/recorrentes.js`. As ideias vieram do [Broke](https://github.com/nextwork-projects/broke) (MIT), reescritas para o Brasil.

Em **Conferir**, cada lançamento que só existe na fatura ou no extrato mostra tudo o que falta (o que foi, tags e tipo de custo). Completar grava um gasto detalhado já ligado à cobrança (`js/completar.js`). Os ganhos do extrato seguem o mesmo caminho, sem regra. Um pagamento pode ser separado em itens (aluguel, IPTU, multa); com vários pagamentos do mesmo lugar, cada um usa só os itens que fecham o seu valor, e o item principal que já estava anotado é ligado em vez de criado. **Métricas** soma à parte multas por atraso, IPTU e multas de trânsito. "Não sei o que é" tira o lançamento da conferência, guarda a dúvida em `transacoes.motivo` e mantém o valor na soma. As tags também podem ser dadas ao lugar inteiro: cada escolha vira uma regra (`js/regras-categoria.js`), aplicada na leitura, sem mudar o que veio do banco. **Importar** aceita OFX e CSV de qualquer banco (`js/extratos.js`).

O botão Perguntar à IA envia só somas para a Edge Function `perguntar` (`supabase/functions/perguntar`), que usa o mesmo segredo `ANTHROPIC_API_KEY` da leitura de notas.

Protestos, negativações e o que se deve a alguém ficam em **Dívidas** (`banco/016-dividas.sql`, `js/tela-dividas.js`), por pessoa e fora da soma dos gastos. Uma dívida pode apontar para a conta já lançada em Gastos: as duas contam uma vez, e pagar a conta quita a dívida. As contas em atraso aparecem na mesma tela.
Depois de 3 meses de atraso com uma empresa, a dívida mostra como negociar (`banco/017-negociar-dividas.sql`, `js/negociar.js`). O canal oficial de cada credor fica no banco, nunca no código. Cada proposta fica registrada, e o acordo fechado passa a valer no total no lugar do valor antigo. Uma proposta pode incluir várias dívidas do mesmo credor (`banco/019-acordo-varias-dividas.sql`).

## Interface
Cores e logo seguem a identidade visual do Fynance; os tons ficam no começo de `styles.css`. Há tema claro e escuro, em `js/tema.js`; sem escolha salva, segue o aparelho. As barras têm a ponta inclinada das barras do logo.
A revisão usou como guia [impeccable](https://github.com/pbakaus/impeccable), [unslop](https://github.com/heydamir/unslop) (Damir Sokolovsky, CC BY 4.0), [hallmark](https://github.com/Nutlope/hallmark) e [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill). Fonte Figtree (OFL) e ícones Lucide (ISC), servidos pelo próprio site.
Os logos das instituições ficam em `assets/logos` e a busca pelo nome, em `js/logos.js`. São marcas dos seus donos, usadas só para identificar cada conta. Os ícones das tags (`assets/tags`, `js/icones-tag.js`) são os Fluent Emoji da Microsoft (MIT).

## Testes
- `node --test tests/regras.test.mjs tests/metricas.test.mjs tests/dryver.test.mjs tests/notas.test.mjs tests/painel.test.mjs tests/bancos.test.mjs tests/tags.test.mjs tests/logos.test.mjs tests/faturas.test.mjs tests/avisos.test.mjs`
- `node tests/tela.test.mjs`, `node tests/tela-painel.test.mjs`, `node tests/tela-cartoes.test.mjs`, `node tests/tela-iniciante.test.mjs` e `node tests/tela-etapas.test.mjs` (precisam do Playwright)
- `psql -f tests/banco.sql` em um Postgres 16 vazio e descartável

Inspirado no [broke](https://github.com/nextwork-projects/broke), da NextWork.
