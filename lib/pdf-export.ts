/**
 * Gera o PDF da folha direto no navegador, sem a janela de impressão do Windows
 * (que força A4). Renderiza cada folha (.rdo-paper) em imagem e monta o PDF:
 *  - 'continuo': uma página só com a altura do conteúdo;
 *  - 'a4': páginas A4 (folhas maiores são divididas).
 * As bibliotecas são carregadas sob demanda (jsDelivr), sem precisar de npm install.
 */

const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';
const HTML_TO_IMAGE_URL = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js';

const PAGE_W_MM = 210;
const A4_H_MM = 297;
/** Limite de altura de uma página de PDF (14400 pt ≈ 5080 mm). */
export const MAX_PAGE_MM = 5000;

type JsPdfCtor = new (opts: { unit: string; format: [number, number] | string; orientation?: string; compress?: boolean }) => {
  addPage: (format?: [number, number] | string, orientation?: string) => void;
  addImage: (data: string, type: string, x: number, y: number, w: number, h: number, alias?: string, compression?: string) => void;
  save: (name: string) => void;
};

type HtmlToImage = {
  toCanvas: (node: HTMLElement, opts: Record<string, unknown>) => Promise<HTMLCanvasElement>;
};

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[data-src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.dataset.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Não foi possível carregar o gerador de PDF (${src}). Verifique a internet.`));
    document.head.appendChild(s);
  });
}

export async function carregarBibliotecas(urls?: { jspdf?: string; htmlToImage?: string }) {
  await Promise.all([loadScript(urls?.jspdf || JSPDF_URL), loadScript(urls?.htmlToImage || HTML_TO_IMAGE_URL)]);
  const w = window as unknown as { jspdf?: { jsPDF: JsPdfCtor }; htmlToImage?: HtmlToImage };
  if (!w.jspdf?.jsPDF || !w.htmlToImage?.toCanvas) throw new Error('Gerador de PDF indisponível.');
  return { jsPDF: w.jspdf.jsPDF, h2i: w.htmlToImage };
}

async function esperarImagens(root: HTMLElement) {
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) =>
      img.complete && img.naturalWidth > 0
        ? Promise.resolve()
        : new Promise<void>((res) => {
            img.addEventListener('load', () => res(), { once: true });
            img.addEventListener('error', () => res(), { once: true });
          })
    )
  );
}

/** Corta um canvas na vertical em pedaços de altura `sliceHpx`. */
function fatiar(canvas: HTMLCanvasElement, sliceHpx: number) {
  const partes: HTMLCanvasElement[] = [];
  for (let y = 0; y < canvas.height; y += sliceHpx) {
    const h = Math.min(sliceHpx, canvas.height - y);
    const c = document.createElement('canvas');
    c.width = canvas.width;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    partes.push(c);
  }
  return partes;
}

export async function gerarPdf(
  folhas: HTMLElement[],
  nomeArquivo: string,
  modo: 'continuo' | 'a4',
  urls?: { jspdf?: string; htmlToImage?: string }
) {
  if (folhas.length === 0) throw new Error('Nada para gerar.');
  const { jsPDF, h2i } = await carregarBibliotecas(urls);

  // 1) Renderiza cada folha em imagem (2x para nitidez)
  const canvases: HTMLCanvasElement[] = [];
  for (const folha of folhas) {
    await esperarImagens(folha);
    const canvas = await h2i.toCanvas(folha, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      skipFonts: true,
      style: { boxShadow: 'none', margin: '0' },
    });
    canvases.push(canvas);
  }

  const mmPorPx = (c: HTMLCanvasElement) => PAGE_W_MM / c.width;
  const alturaTotal = canvases.reduce((acc, c) => acc + c.height * mmPorPx(c), 0);
  const continuo = modo === 'continuo' && alturaTotal <= MAX_PAGE_MM;

  if (continuo) {
    // 2a) Uma página só com a altura de tudo
    const pdf = new jsPDF({ unit: 'mm', format: [PAGE_W_MM, alturaTotal], orientation: 'portrait', compress: true });
    let y = 0;
    canvases.forEach((c, i) => {
      const h = c.height * mmPorPx(c);
      pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, y, PAGE_W_MM, h, `folha${i}`, 'FAST');
      y += h;
    });
    pdf.save(nomeArquivo);
    return { paginas: 1, alturaMm: Math.round(alturaTotal) };
  }

  // 2b) Páginas A4; folha maior que A4 é dividida
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  let paginas = 0;
  canvases.forEach((c, i) => {
    const pxPorMm = c.width / PAGE_W_MM;
    // tolerância de 3 mm para não gerar uma página quase vazia
    const partes = c.height / pxPorMm <= A4_H_MM + 3 ? [c] : fatiar(c, Math.floor(A4_H_MM * pxPorMm));
    partes.forEach((p, j) => {
      if (paginas > 0) pdf.addPage('a4', 'portrait');
      const h = Math.min(p.height / pxPorMm, A4_H_MM);
      pdf.addImage(p.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PAGE_W_MM, h, `f${i}p${j}`, 'FAST');
      paginas += 1;
    });
  });
  pdf.save(nomeArquivo);
  return { paginas, alturaMm: Math.round(alturaTotal) };
}

export const nomePdf = (titulo: string) =>
  `${titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9 _.-]/g, '')
    .replace(/\s+/g, ' ')
    .trim() || 'documento'}.pdf`;
