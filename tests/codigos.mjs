// Códigos inventados para os testes. Nenhum paga conta de verdade.
import { crc16, lerBoleto } from '../js/pagamento.js';
const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
export const montarPix = (nome, valor) => {
  const t = `000201${campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', '00000000-0000-4000-8000-000000000000'))}520400005303986${valor ? campo('54', valor) : ''}5802BR${campo('59', nome)}${campo('60', 'Itu')}${campo('62', campo('05', 'TESTE'))}6304`;
  return t + crc16(t);
};
export const pixTeste = montarPix('LOJA TESTE', '82.60');
// Acha o dígito geral que torna o código de 44 números válido.
export const montarBoleto = (antes, depois) => [...'0123456789'].map((d) => lerBoleto(antes + d + depois)).find(Boolean).linha;
export const boletoTeste = montarBoleto('826', '0000000826000000000000000000000000000000');
// Chave de nota inventada, com o dígito certo no fim.
export const montarChave = (p) => { const s = [...p].reverse().reduce((x, n, i) => x + n * (2 + (i % 8)), 0), d = 11 - (s % 11); return p + (d > 9 ? 0 : d); };
