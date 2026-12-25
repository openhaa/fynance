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

// A câmera usa o zxing, que lê os QR Codes de nota impressos em papel térmico bem melhor que o jsQR.
async function leitor() {
  const z = await baixar('zxing.js', 'ZXingWASM');
  try { await z.prepareZXingModule({ overrides: { locateFile: () => new URL('vendor/zxing.wasm', document.baseURI).href }, fireImmediately: true }); }
  catch { throw new Error('Não consegui carregar o leitor de QR Code. Use a foto.'); }
  return async (imagem) => (await z.readBarcodes(imagem, { formats: ['QRCode'], tryHarder: true })).find((q) => q.text)?.text;
}

// Procura um QR Code na imagem da câmera, umas cinco vezes por segundo. Devolve a função que desliga a câmera.
export async function abrirCamera(video, aoLer) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador não abre a câmera. Use a foto.');
  const ler = await leitor(); let fluxo, ligada = true;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
  catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'A câmera está bloqueada. Libere o acesso nas permissões do navegador ou use a foto.' : 'Não consegui abrir a câmera. Use a foto.'); }
  const parar = () => { ligada = false; fluxo.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  video.srcObject = fluxo; video.play().catch(() => {});
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); let vez = 0;
  const olhar = async () => {
    if (!ligada) return; if (!video.isConnected) return parar(); // a janela foi fechada
    if (video.videoWidth) {
      // Alterna o meio da imagem com a imagem inteira, em dois tamanhos: cada QR Code sai melhor em um deles.
      const lado = vez % 4 < 2 ? 700 : 900, menor = Math.min(video.videoWidth, video.videoHeight), inteira = vez++ % 2, w = inteira ? video.videoWidth : menor * 0.7, a = inteira ? video.videoHeight : menor * 0.7, f = Math.min(1, lado / Math.max(w, a));
      c.width = Math.round(w * f); c.height = Math.round(a * f); x.drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - a) / 2, w, a, 0, 0, c.width, c.height);
      const texto = await ler(x.getImageData(0, 0, c.width, c.height)).catch(() => null); if (texto && ligada) aoLer(texto);
    }
    if (ligada) setTimeout(olhar, 180);
  };
  olhar(); return parar;
}
