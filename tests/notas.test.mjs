import test from 'node:test'; import assert from 'node:assert/strict';
import { crc16, lerBoleto, lerPix, formatarLinha } from '../js/pagamento.js';
import { pixTeste, boletoTeste, montarPix, montarBoleto } from './codigos.mjs';
import { contasAPagar } from '../js/regras.js';
import { enderecoDaNota, lerPagina } from '../supabase/functions/ler-qr/nfce.js';
import { notaDoQR, parecidos, semNome, darNomes, chaveValida, aprender, vocabulario, preparar, marcarRepetidas, linhas, conferir, soma, repartir, valorItem, localConhecido, daMesmaNota, comEmpresa, quitacoes, comPix } from '../js/notas.js';

const montar = (p) => { const s = [...p].reverse().reduce((x, n, i) => x + n * (2 + (i % 8)), 0), d = 11 - (s % 11); return p + (d > 9 ? 0 : d); };
const CNPJ = '11222333000181', CHAVE = montar(`352612${CNPJ}65001000000123112345678`.padEnd(43, '0'));
const item = (o) => ({ texto: 'X', nome: 'X', quantidade: 1, medida: 'UN', valor_unitario: 1, valor: 1, desconto: 0, categoria: 'Alimentação', subcategoria: null, ...o });
const doc = (o) => ({ tipo: 'compra', local: 'Mercado', cnpj: CNPJ, data: '2026-12-10', vencimento: null, total: null, desconto_geral: 0, pagamento: 'Crédito', parcelas: null, pago: true, chave: null, alerta: null, itens: [item()], ...o });
const nada = aprender([]), HOJE = '2026-12-24';

test('chave: confere o dígito e recusa número mal lido', () => {
  assert.equal(chaveValida(CHAVE.replace(/(.{4})/g, '$1 ')), CHAVE);
  assert.equal(chaveValida(CHAVE.slice(0, 20) + ((Number(CHAVE[20]) + 1) % 10) + CHAVE.slice(21)), null);
  assert.equal(chaveValida('123'), null); assert.equal(chaveValida(null), null);
});
test('itens por peso e com desconto fecham com o total', () => {
  const n = preparar(doc({ total: 32.19, itens: [item({ quantidade: 1.052, medida: 'KG', valor_unitario: 12.98, valor: 13.65 }), item({ quantidade: 0.47, medida: 'KG', valor_unitario: 47.43, valor: 22.29, desconto: 3.75 })] }), nada, HOJE);
  assert.equal(soma(n.itens), 32.19);
});
test('quando a conta não bate, vale o valor cobrado na linha', () => {
  const n = preparar(doc({ itens: [item({ quantidade: 3, valor_unitario: 3.33, valor: 10 }), item({ quantidade: null, valor_unitario: null, valor: 5 })] }), nada, HOJE);
  assert.deepEqual(n.itens.map(valorItem), [10, 5]);
});
test('desconto no total é repartido sem perder centavos', () => {
  const n = preparar(doc({ total: 9, desconto_geral: 1, itens: [item({ valor_unitario: 3.33, valor: 3.33 }), item({ valor_unitario: 3.33, valor: 3.33 }), item({ valor_unitario: 3.34, valor: 3.34 })] }), nada, HOJE);
  assert.equal(soma(n.itens), 9);
  assert.equal(soma(repartir(Array.from({ length: 7 }, () => ({ quantidade: 1, valor_unitario: 0.05, desconto: 0 })), 0.03)), 0.32);
});
test('orçamento e gasto de outra pessoa não vêm marcados', () => {
  assert.equal(preparar(doc({ tipo: 'orcamento' }), nada, HOJE).usar, false); assert.equal(preparar(doc({ tipo: 'outro' }), nada, HOJE).usar, false);
  assert.equal(preparar(doc(), nada, HOJE).usar, true); assert.equal(preparar(doc({ itens: [] }), nada, HOJE).usar, false);
});
test('conta entra no vencimento; data ilegível vira hoje, com aviso', () => {
  assert.equal(preparar(doc({ tipo: 'conta', vencimento: '2027-02-10' }), nada, HOJE).data, '2027-02-10');
  const n = preparar(doc({ data: '2026-02-31' }), nada, HOJE); assert.equal(n.data, HOJE); assert.match(n.avisos.join(), /data/);
});
test('aprende o nome, a classificação e a loja das notas salvas', () => {
  const g = [{ data: '2026-12-01', descricao: 'Pão Francês', local: 'São Vicente', categoria: 'Alimentação', subcategoria: 'Pão', tipo_custo: 'Variável', medida: 'KG', fonte: 'nota', id_externo: `${CHAVE}|1|PAO FRANCES KG`, valor_total: 5 }];
  const n = preparar(doc({ chave: CHAVE, local: 'Outra razão social', itens: [item({ texto: 'PAO  FRANCES KG', nome: 'Pãozinho', categoria: 'Padaria' })] }), aprender(g), HOJE);
  assert.equal(n.local, 'São Vicente'); assert.equal(n.itens[0].nome, 'Pão Francês'); assert.equal(n.itens[0].subcategoria, 'Pão'); assert.equal(n.itens[0].categoria, 'Alimentação');
  const v = vocabulario(g); assert.deepEqual([v.nomes, v.locais], [['Pão Francês'], ['São Vicente']]); assert.ok(v.categorias.includes('Alimentação > Pão') && v.categorias.includes('Transporte > Multa') && v.categorias.length <= 300);
});
test('não lança duas vezes a mesma compra', () => {
  const n = preparar(doc({ chave: CHAVE, total: 1 }), nada, HOJE);
  const [a, b] = marcarRepetidas([n, n], []); assert.equal(a.usar, true); assert.equal(b.usar, false);
  assert.equal(marcarRepetidas([n], [{ fonte: 'nota', id_externo: `${CHAVE}|1|X`, data: '2020-01-01', local: 'Y', valor_total: 9 }])[0].usar, false);
  assert.equal(marcarRepetidas([n], [{ fonte: 'dryver', data: '2026-12-10', local: 'Posto', valor_total: 1 }])[0].usar, false);
  const partes = [0.4, 0.6].map((v) => ({ fonte: 'planilha', data: '2026-12-10', local: 'Mercado', valor_total: v }));
  assert.match(marcarRepetidas([n], partes)[0].avisos[0], /Mercado/);
  assert.equal(marcarRepetidas([n], [{ fonte: 'manual', data: '2026-12-11', local: 'Mercado', valor_total: 1 }])[0].usar, true);
});
test('linhas têm identificador único e a conferência aponta o que falta', () => {
  const n = preparar(doc({ itens: [item(), item(), item({ categoria: '' })] }), nada, HOJE), l = linhas(n, 'c');
  assert.equal(new Set(l.map((x) => x.id_externo)).size, 3); assert.equal(l[0].pagamento, 'Crédito');
  assert.match(conferir(n), /categoria/); n.itens[2].categoria = 'Bebida'; assert.equal(conferir(n), null);
  assert.match(conferir(preparar(doc({ itens: [item({ valor: null, valor_unitario: null })] }), nada, HOJE)), /valor/);
});
test('reaproveita o local que a pessoa já usa', () => {
  const l = new Map([['Eletrosol', 10], ['Uber', 90], ['Claro', 5]]);
  assert.equal(localConhecido('Eletro Sol Comércio de Peças', l), 'Eletrosol');
  assert.equal(localConhecido('Eletrosol de Embalagens', l), 'Eletrosol de Embalagens');
  assert.equal(localConhecido('Uberlândia Doces', l), 'Uberlândia Doces'); assert.equal(localConhecido('CLARO', l), 'Claro'); assert.equal(localConhecido('', l), '');
});
test('parcelas lidas vão para todos os itens da nota', () => {
  const n = preparar(doc({ parcelas: 2, itens: [item(), item()] }), nada, HOJE); assert.deepEqual(linhas(n, 'c').map((x) => x.parcelas), [2, 2]);
  assert.equal(preparar(doc(), nada, HOJE).parcelas, 1); assert.match(conferir({ ...n, parcelas: NaN }), /parcelas/);
  const g = [{ fonte: 'nota', id_externo: 'a|1|X' }, { fonte: 'nota', id_externo: 'a|2|Y' }, { fonte: 'nota', id_externo: 'ab|1|X' }];
  assert.equal(daMesmaNota(g[0], g).length, 2); assert.equal(daMesmaNota({ fonte: 'manual' }, g).length, 1);
});

test('multa sem prova de pagamento fica pendente no vencimento, e o comprovante quita', () => {
  const multa = preparar(doc({ tipo: 'conta', data: '2026-12-20', vencimento: '2027-01-20', pago: false, total: 130.16, itens: [item({ nome: 'Multa: velocidade', valor_unitario: 130.16, valor: 130.16 })] }), nada, HOJE);
  assert.deepEqual([multa.a_pagar, multa.data, multa.usar], [true, '2027-01-20', true]);
  const [l] = linhas(multa, 'c'); assert.deepEqual([l.a_pagar, l.vencimento, l.parcelas], [true, '2027-01-20', 1]);
  const g = { ...l, id: 'm', valor_total: 130.16 }, recibo = preparar(doc({ tipo: 'recibo', data: '2027-01-15', total: 130.16, itens: [item({ valor_unitario: 130.16, valor: 130.16 })] }), nada, '2027-01-15');
  const [r] = marcarRepetidas([recibo], [g]); assert.deepEqual([r.usar, r.quita.ids], [true, ['m']]);
  assert.equal(marcarRepetidas([recibo], [g], false)[0].quita, null, 'quem só lança não altera a conta');
  assert.equal(marcarRepetidas([{ ...recibo, tipo: 'compra' }], [g])[0].quita, null, 'compra só sugere'); assert.equal(marcarRepetidas([{ ...recibo, tipo: 'compra' }], [g])[0].quitacoes.length, 1);
  assert.equal(marcarRepetidas([multa], [g])[0].usar, false, 'a mesma multa não entra duas vezes');
  assert.equal(quitacoes({ ...recibo, data: '2027-06-01' }, [{ ids: ['m'], data: '2027-01-20', total: 130.16 }]).length, 0);
  assert.equal(preparar(doc({ tipo: 'conta', vencimento: '2027-01-20', pago: true }), nada, HOJE).a_pagar, false);
});
test('empresa nova recebe o nome oficial; a conhecida continua com o nome da pessoa', () => {
  const e = { cnpj: CNPJ, razao_social: 'Loja Exemplo', nome_fantasia: 'Exemplo', nome: 'Exemplo' };
  assert.equal(comEmpresa(preparar(doc({ local: 'LJ EX' }), nada, HOJE), e, nada).local, 'Exemplo');
  const sabe = aprender([], [{ ...e, nome: 'Lojinha' }]); assert.equal(comEmpresa(preparar(doc(), sabe, HOJE), e, sabe).local, 'Lojinha');
});

test('códigos de pagamento: só vale o que passa na conferência dos dígitos', () => {
  assert.equal(crc16('123456789'), '29B1'); // valor de referência do CRC-16/CCITT-FALSE
  // Exemplo público de linha digitável, com valor de R$ 1,00.
  const banco = '00190.50095 40144.816069 06809.350314 3 37370000000100'; assert.equal(lerBoleto(banco).valor, 1); assert.equal(formatarLinha(lerBoleto(banco).linha), banco);
  assert.equal(lerBoleto(banco.replace('40144', '40145')), null); assert.equal(lerBoleto(banco.replace(' 3 ', ' 4 ')), null);
  assert.equal(boletoTeste.length, 48); assert.equal(lerBoleto(boletoTeste).valor, 82.6); assert.equal(lerBoleto(formatarLinha(boletoTeste)).linha, boletoTeste);
  for (let i = 0; i < 48; i++) assert.equal(lerBoleto(boletoTeste.slice(0, i) + ((Number(boletoTeste[i]) + 1) % 10) + boletoTeste.slice(i + 1)), null, `dígito ${i} trocado`);
  assert.equal(montarBoleto('848', '0000000100000000000000000000000000000000').length, 48);
  assert.deepEqual(lerPix(` ${pixTeste}\n`), { codigo: pixTeste, nome: 'LOJA TESTE', valor: 82.6 }); assert.equal(lerPix(pixTeste.replace('82.60', '92.60')), null); assert.equal(lerPix(montarPix('X', '')).valor, null);
  for (const t of ['', null, undefined, '000201', 'abc', '1'.repeat(44)]) { assert.equal(lerPix(t), null); assert.equal(lerBoleto(t), null); }
});

test('conta em aberto guarda os códigos, e o QR Code vai para a conta do mesmo valor', () => {
  const conta = (total, extra = {}) => preparar({ tipo: 'conta', local: 'Água', cnpj: null, data: '2026-12-01', vencimento: '2027-01-10', total, desconto_geral: 0, pago: false, itens: [{ texto: 'AGUA', nome: 'Água', quantidade: 1, medida: 'UN', valor_unitario: total, valor: total, desconto: 0, categoria: 'Moradia', subcategoria: null }], ...extra }, aprender([]), '2026-12-25');
  const a = conta(50), b = conta(82.6, { linha_digitavel: formatarLinha(boletoTeste), pix: 'lido errado' }); comPix([a, b], pixTeste);
  assert.equal(a.pix, null); assert.equal(b.pix, pixTeste); const [l] = linhas(b, 'c'); assert.equal(l.pix, pixTeste); assert.equal(l.codigo_barras, boletoTeste);
  const paga = conta(82.6, { pago: true, pix: pixTeste }); assert.equal(linhas(paga, 'c')[0].pix, null);
  assert.equal(contasAPagar([{ ...l, id: '1', valor_total: 82.6 }])[0].pix, pixTeste);
});

// Página inventada, no formato da consulta pública da NFC-e de São Paulo.
const linhaSP = (t, q, un, vu, v) => `<tr id="Item + 1"><td valign="top"> <span class="txtTit">${t}</span> <span class="RCod"> (Código: 789 ) </span> <br> <span class="Rqtd"> <strong>Qtde.:</strong>${q}</span> <span class="RUN"> <strong>UN: </strong>${un}</span> <span class="RvlUnit"> <strong>Vl. Unit.:</strong> ${vu}</span> </td> <td align="right" class="txtTit noWrap"> Vl. Total <br><span class="valor">${v}</span></td></tr>`;
const paginaSP = (chave, formas = '<div id="linhaTotal"> <label class="tx"> Cartão de Crédito </label> <span class="totalNumb">1.012,97</span> </div>') => `<div id="u20" class="txtTopo">MERCADO TESTE &amp; CIA LTDA</div><table border="0" id="tabResult" class="filterable">${linhaSP('PAO FRANCES &lt;b&gt;', '0,446', 'Kg', '17,90', '7,98')}${linhaSP('REF RST 2L', '1', 'UN', '1.006,49', '1.006,49')}</table>
 <div id="linhaTotal"> <label>Valor total R$:</label> <span class="totalNumb">1.014,47</span> </div><div id="linhaTotal"> <label>Descontos R$:</label> <span class="totalNumb">1,50</span> </div><div id="linhaTotal" class="linhaShade"> <label>Valor a pagar R$:</label> <span class="totalNumb txtMax">1.012,97</span> </div>${formas}<div id="linhaTotal"> <label class="tx">Troco </label> <span class="totalNumb">NaN</span> </div>
 <li><strong>Número: </strong>1<strong> Série: </strong>4<strong> Emissão: </strong>19/12/2026 19:58:06 - Via Consumidor</li><span class="chave">${chave.replace(/(.{4})/g, '$1 ')}</span><li> <strong>CPF: </strong>000.000.000-00</li>`;

test('QR Code: o endereço da Fazenda é montado aqui, nunca copiado', () => {
  const u = (qr) => enderecoDaNota(qr);
  assert.equal(u(`https://www.nfce.fazenda.sp.gov.br/qrcode?p=${CHAVE}|3|1`).url, `https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=${CHAVE}|3|1`);
  assert.ok(u(`https://golpe.exemplo/?p=${CHAVE}|2|1|1|ABC123`).url.startsWith('https://www.nfce.fazenda.sp.gov.br/')); assert.equal(u(`https://www.nfce.fazenda.sp.gov.br/qrcode?p=${CHAVE}%7C3%7C1`).chave, CHAVE);
  for (const ruim of [CHAVE, `x?p=${CHAVE}|3|1&url=http://a`, `x?p=${CHAVE}|3|1#a`, `x?p=${CHAVE.slice(0, 43)}${(Number(CHAVE[43]) + 1) % 10}|3|1`, `x?p=${montar(`332612${CNPJ}65001000000123112345678`.padEnd(43, '0'))}|3|1`, '', null]) assert.equal(u(ruim), null);
});
test('QR Code: explica quando não é um cupom que dá para buscar', () => {
  assert.equal(notaDoQR(`https://www.nfce.fazenda.sp.gov.br/qrcode?p=${CHAVE}|3|1`).chave, CHAVE); assert.match(notaDoQR(pixTeste).aviso, /Pix/); assert.match(notaDoQR('https://exemplo.com').aviso, /não é de nota/);
  assert.match(notaDoQR(`${montar(`352012${CNPJ}59001000000123112345678`.padEnd(43, '0'))}|20201201|10.00||x`).aviso, /SAT/); assert.match(notaDoQR(`https://x.rj.gov.br/?p=${montar(`332612${CNPJ}65001000000123112345678`.padEnd(43, '0'))}|2|1|1|A`).aviso, /São Paulo/);
});
test('página da Fazenda vira nota, sem CPF, e fecha com o total', () => {
  const d = lerPagina(paginaSP(CHAVE), CHAVE); assert.ok(!JSON.stringify(d).includes('000.000'));
  assert.deepEqual([d.local, d.data, d.total, d.desconto_geral, d.pagamento, d.itens[0].texto, d.itens[0].quantidade, d.itens[0].medida, d.itens[1].valor], ['MERCADO TESTE & CIA LTDA', '2026-12-19', 1012.97, 1.5, 'Crédito', 'PAO FRANCES <b>', 0.446, 'KG', 1006.49]);
  const n = preparar(d, nada, HOJE); assert.equal(n.chave, CHAVE); assert.equal(soma(n.itens), 1012.97); assert.equal(n.usar, true);
  assert.equal(lerPagina('<form>Consulta</form>', CHAVE), null); assert.equal(lerPagina(paginaSP(CHAVE), CHAVE.replace(/^35/, '36')), null);
  const forma = (f) => `<div id="linhaTotal"> <label class="tx"> ${f} </label> <span class="totalNumb">1,00</span> </div>`;
  assert.equal(lerPagina(paginaSP(CHAVE, forma('Dinheiro') + forma('Cartão de Débito')), CHAVE).pagamento, 'Misto'); assert.equal(lerPagina(paginaSP(CHAVE, forma('Outros')), CHAVE).pagamento, null);
});
test('só pede nome para texto novo, com os parecidos da pessoa', () => {
  const g = [{ data: '2026-12-01', descricao: 'Pão Francês', local: 'X', categoria: 'Alimentação', fonte: 'nota', id_externo: `${CHAVE}|1|PAO FRANCES KG`, valor_total: 5 }, { data: '2026-12-01', descricao: 'Cerveja Império Zero 350ml', local: 'X', categoria: 'Bebida', valor_total: 5 }];
  const d = doc({ itens: ['PAO FRANCES KG', 'CERV IMP ZERO 350ML', 'CERV IMP ZERO 350ML'].map((texto) => ({ texto, medida: 'UN', quantidade: 1, valor_unitario: 1, valor: 1, desconto: 0 })) }), novos = semNome(d, aprender(g), g);
  assert.deepEqual(novos.map((n) => [n.texto, n.parecidos]), [['CERV IMP ZERO 350ML', ['Cerveja Império Zero 350ml']]]);
  const n = preparar(darNomes(d, novos, [{ n: 0, nome: 'Cerveja Império Zero 350ml', categoria: 'Outros', subcategoria: null }, { n: 9, nome: 'x' }]), aprender(g), HOJE);
  assert.deepEqual(n.itens.map((i) => [i.nome, i.categoria]), [['Pão Francês', 'Alimentação'], ['Cerveja Império Zero 350ml', 'Bebida'], ['Cerveja Império Zero 350ml', 'Bebida']]); assert.deepEqual(parecidos('XYZ 350ML', ['Cerveja 350ml']), []);
});
test('nota já lançada por foto sem chave é reconhecida no QR Code', () => {
  const foto = preparar(doc({ data: '2026-12-19', total: 1012.97, itens: [item({ texto: 'TUDO', valor: 1012.97, valor_unitario: 1012.97 })] }), nada, HOJE), salvos = linhas(foto, 'c').map((l) => ({ ...l, valor_total: 1012.97 }));
  const [n] = marcarRepetidas([preparar(lerPagina(paginaSP(CHAVE), CHAVE), nada, HOJE)], salvos); assert.equal(n.usar, false); assert.match(n.avisos[0], /Já existe/);
});
