'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { PAPER_CSS } from '@/components/rdo/RdoPaper';

const PX_TO_MM = 25.4 / 96;
/** Limite de altura de uma página de PDF (≈ 5 m). Acima disso volta para A4. */
const MAX_PAGE_MM = 5000;

/**
 * Página de visualização/impressão (Salvar como PDF) da folha.
 * Padrão: folha única contínua, com a altura do conteúdo (sem cortar em A4).
 */
export default function PrintShell({
  title,
  ready,
  autoPrint,
  children,
}: {
  title: string;
  ready: boolean;
  autoPrint?: boolean;
  children: React.ReactNode;
}) {
  const printed = useRef(false);
  const areaRef = useRef<HTMLDivElement>(null);
  const [modo, setModo] = useState<'continuo' | 'a4'>('continuo');
  const [alturaMm, setAlturaMm] = useState(0);

  useEffect(() => {
    document.title = title;
  }, [title]);

  /** Define o tamanho da página de impressão conforme o modo escolhido. */
  const aplicarPagina = useCallback(() => {
    let tag = document.getElementById('rdo-page-size') as HTMLStyleElement | null;
    if (!tag) {
      tag = document.createElement('style');
      tag.id = 'rdo-page-size';
      document.head.appendChild(tag);
    }
    const area = areaRef.current;
    const h = area ? Math.ceil(area.scrollHeight * PX_TO_MM) + 2 : 297;
    setAlturaMm(h);
    const continuo = modo === 'continuo' && h <= MAX_PAGE_MM;
    tag.textContent = continuo ? `@media print{@page{size:210mm ${h}mm;margin:0}}` : '@media print{@page{size:A4;margin:0}}';
  }, [modo]);

  useEffect(() => {
    aplicarPagina();
    window.addEventListener('beforeprint', aplicarPagina);
    return () => window.removeEventListener('beforeprint', aplicarPagina);
  }, [aplicarPagina, ready]);

  const imprimir = useCallback(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.rdo-print-area img'));
    Promise.all(
      imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((res) => ((img.onload = res), (img.onerror = res)))))
    ).then(() => {
      aplicarPagina();
      setTimeout(() => window.print(), 150);
    });
  }, [aplicarPagina]);

  useEffect(() => {
    if (!ready || !autoPrint || printed.current) return;
    printed.current = true;
    setTimeout(imprimir, 300);
  }, [ready, autoPrint, imprimir]);

  const grande = alturaMm > MAX_PAGE_MM;

  return (
    <div className="min-h-screen bg-[#2a2a2a] py-6">
      <style dangerouslySetInnerHTML={{ __html: PAPER_CSS }} />
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-2">
        <button onClick={() => window.history.back()} className="flex items-center gap-2 text-xs font-bold text-slate-300 hover:text-white">
          <ArrowLeft size={16} /> Voltar
        </button>
        <div className="flex items-center gap-2">
          <div className="flex overflow-hidden rounded-xl border border-slate-600 text-[10px] font-black uppercase tracking-widest">
            <button onClick={() => setModo('continuo')} className={`px-3 py-2 ${modo === 'continuo' ? 'bg-white text-black' : 'text-slate-300'}`}>
              Folha única
            </button>
            <button onClick={() => setModo('a4')} className={`px-3 py-2 ${modo === 'a4' ? 'bg-white text-black' : 'text-slate-300'}`}>
              Páginas A4
            </button>
          </div>
          <button
            onClick={imprimir}
            className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
          >
            <Printer size={14} /> Imprimir / Salvar PDF
          </button>
        </div>
      </div>
      <div ref={areaRef} className={`rdo-print-area ${modo === 'continuo' && !grande ? 'rdo-continuous' : ''}`}>
        {children}
      </div>
      <p className="no-print mt-2 text-center text-[10px] text-slate-500">
        {modo === 'continuo' && !grande
          ? 'Folha única: o PDF sai num arquivo de uma página só, com a altura do conteúdo. Na janela de impressão escolha "Salvar como PDF" e margens: nenhuma.'
          : grande
            ? 'O documento é grande demais para uma página só; será salvo em páginas A4.'
            : 'Páginas A4: na janela de impressão escolha "Salvar como PDF", tamanho A4, margens: nenhuma.'}
      </p>
    </div>
  );
}
