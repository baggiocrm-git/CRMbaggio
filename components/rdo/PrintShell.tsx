'use client';

import React, { useEffect, useRef } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { PAPER_CSS } from '@/components/rdo/RdoPaper';

/** Página de visualização/impressão (Salvar como PDF) da folha A4. */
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

  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    if (!ready || !autoPrint || printed.current) return;
    printed.current = true;
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.rdo-print-area img'));
    Promise.all(
      imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((res) => ((img.onload = res), (img.onerror = res)))))
    ).then(() => setTimeout(() => window.print(), 300));
  }, [ready, autoPrint]);

  return (
    <div className="min-h-screen bg-[#2a2a2a] py-6">
      <style dangerouslySetInnerHTML={{ __html: PAPER_CSS }} />
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between px-2">
        <button onClick={() => window.history.back()} className="flex items-center gap-2 text-xs font-bold text-slate-300 hover:text-white">
          <ArrowLeft size={16} /> Voltar
        </button>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
        >
          <Printer size={14} /> Imprimir / Salvar PDF
        </button>
      </div>
      <div className="rdo-print-area">{children}</div>
      <p className="no-print mt-2 text-center text-[10px] text-slate-500">
        Para gerar o PDF, escolha &quot;Salvar como PDF&quot; na janela de impressão (tamanho A4, margens: nenhuma).
      </p>
    </div>
  );
}
