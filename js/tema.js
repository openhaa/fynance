// Aparência automática, clara ou escura. Roda antes de a página aparecer, para não piscar na cor errada.
(() => {
  const CHAVE = 'fynance-tema', sistema = matchMedia('(prefers-color-scheme: light)');
  const ler = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
  let escolha = ['claro', 'escuro'].includes(ler()) ? ler() : 'auto';
  const aplicar = () => {
    const claro = escolha === 'claro' || (escolha === 'auto' && sistema.matches);
    document.documentElement.dataset.tema = claro ? 'claro' : 'escuro';
    document.querySelector('meta[name=theme-color]').content = claro ? '#F6F4FA' : '#0B0A14';
  };
  sistema.addEventListener('change', aplicar);
  aplicar();
  window.TEMA = { atual: () => escolha, definir(t) { escolha = t; try { localStorage.setItem(CHAVE, t); } catch { /* sem armazenamento, vale só nesta visita */ } aplicar(); } };
})();
