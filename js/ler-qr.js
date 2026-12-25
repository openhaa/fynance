// Lê o QR Code do Pix em uma foto, no próprio aparelho: nada é enviado e não há custo.
import { lerPix } from './pagamento.js';

const prontos = {};
export const baixar = (arquivo, nome) => prontos[arquivo] ||= new Promise((ok, erro) => { const s = document.createElement('script'); s.src = `vendor/${arquivo}`; s.onload = () => ok(window[nome]); s.onerror = () => { s.remove(); delete prontos[arquivo]; erro(new Error('Sem conexão com a internet.')); }; document.head.append(s); });

// Tenta a foto inteira em três tamanhos e depois por partes, porque a conta pode ter mais de um QR Code.
export async function pixDaFoto(foto) {
  const jsQR = await baixar('jsqr.js', 'jsQR');
  let img; try { img = await createImageBitmap(foto); } catch { return null; }
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  const inteira = [0, 0, 1, 1], partes = [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5], [0, 0.25, 1, 0.5], [0, 0, 0.6, 0.6], [0.4, 0, 0.6, 0.6], [0, 0.4, 0.6, 0.6], [0.4, 0.4, 0.6, 0.6]];
  try {
    for (const [lado, [px, py, pw, ph]] of [...[1200, 1700, 2400].map((l) => [l, inteira]), ...partes.map((p) => [1200, p])]) {
      const w = img.width * pw, a = img.height * ph, f = Math.min(1, lado / Math.max(w, a));
      c.width = Math.round(w * f); c.height = Math.round(a * f); if (c.width < 40 || c.height < 40) continue;
      x.drawImage(img, img.width * px, img.height * py, w, a, 0, 0, c.width, c.height);
      const pix = lerPix(jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data);
      if (pix) return pix.codigo;
      await new Promise((ok) => setTimeout(ok)); // deixa a tela respirar entre as tentativas
    }
  } finally { img.close(); }
  return null;
}
