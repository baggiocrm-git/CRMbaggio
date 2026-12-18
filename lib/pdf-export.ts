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
  setFontSize: (size: number) => void;
  setTextColor: (r: number, g: number, b: number) => void;
  text: (text: string, x: number, y: number, options?: { align?: 'left' | 'right' | 'center' }) => void;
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

  // Folha única só se couber numa página de PDF; senão sai em A4
  const mmDe = (el: HTMLElement) => (el.getBoundingClientRect().height * PAGE_W_MM) / Math.max(el.getBoundingClientRect().width, 1);
  const continuo = modo === 'continuo' && folhas.reduce((acc, f) => acc + mmDe(f), 0) <= MAX_PAGE_MM;

  const opcoes = { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true, skipFonts: true };

  // 1) Renderiza cada folha em imagem (2x para nitidez). Em A4, o rodapé de assinaturas
  //    (.rdo-rodape-assin) sai separado para ser repetido no pé de todas as páginas.
  type Render = { canvas: HTMLCanvasElement; rodape: { canvas: HTMLCanvasElement; xMm: number; wMm: number; hMm: number } | null };
  const renders: Render[] = [];
  for (const folha of folhas) {
    await esperarImagens(folha);
    const rodapeEl = continuo ? null : folha.querySelector<HTMLElement>('.rdo-rodape-assin');
    let rodape: Render['rodape'] = null;
    let esconder: HTMLElement | null = null;
    if (rodapeEl) {
      const fr = folha.getBoundingClientRect();
      const rr = rodapeEl.getBoundingClientRect();
      const mmPx = PAGE_W_MM / fr.width;
      const canvasRodape = await h2i.toCanvas(rodapeEl, opcoes);
      rodape = { canvas: canvasRodape, xMm: (rr.left - fr.left) * mmPx, wMm: rr.width * mmPx, hMm: rr.height * mmPx };
      esconder = (rodapeEl.closest('tfoot') as HTMLElement | null) || rodapeEl;
      esconder.style.display = 'none';
      // sem a altura mínima de A4, para não sobrar uma página em branco
      folha.style.minHeight = '0';
    }
    try {
      const canvas = await h2i.toCanvas(folha, { ...opcoes, style: { boxShadow: 'none', margin: '0' } });
      renders.push({ canvas, rodape });
    } finally {
      if (esconder) {
        esconder.style.display = '';
        folha.style.minHeight = '';
      }
    }
  }

  const mmPorPx = (c: HTMLCanvasElement) => PAGE_W_MM / c.width;
  const alturaTotal = renders.reduce((acc, r) => acc + r.canvas.height * mmPorPx(r.canvas), 0);

  if (continuo) {
    // 2a) Uma página só com a altura de tudo
    const pdf = new jsPDF({ unit: 'mm', format: [PAGE_W_MM, alturaTotal], orientation: 'portrait', compress: true });
    let y = 0;
    renders.forEach(({ canvas: c }, i) => {
      const h = c.height * mmPorPx(c);
      pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, y, PAGE_W_MM, h, `folha${i}`, 'FAST');
      y += h;
    });
    pdf.save(nomeArquivo);
    return { paginas: 1, alturaMm: Math.round(alturaTotal) };
  }

  // 2b) Páginas A4; folha maior que A4 é dividida. Com rodapé de assinaturas,
  //     cada página reserva o espaço do rodapé e recebe os selos + "Página x de y".
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  let paginas = 0;
  renders.forEach(({ canvas: c, rodape }, i) => {
    const pxPorMm = c.width / PAGE_W_MM;
    const reservaMm = rodape ? rodape.hMm + 9 : 0;
    const util = A4_H_MM - reservaMm;
    // tolerância de 3 mm para não gerar uma página quase vazia
    const partes = c.height / pxPorMm <= util + 3 ? [c] : fatiar(c, Math.floor(util * pxPorMm));
    const imgRodape = rodape ? rodape.canvas.toDataURL('image/png') : null;
    partes.forEach((p, j) => {
      if (paginas > 0) pdf.addPage('a4', 'portrait');
      const h = Math.min(p.height / pxPorMm, A4_H_MM);
      pdf.addImage(p.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PAGE_W_MM, h, `f${i}p${j}`, 'FAST');
      if (rodape && imgRodape) {
        pdf.addImage(imgRodape, 'PNG', rodape.xMm, A4_H_MM - rodape.hMm - 7, rodape.wMm, rodape.hMm, `r${i}`, 'FAST');
        pdf.setFontSize(7);
        pdf.setTextColor(68, 68, 68);
        pdf.text(`Página ${j + 1} de ${partes.length}`, PAGE_W_MM - 10, A4_H_MM - 3, { align: 'right' });
      }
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
