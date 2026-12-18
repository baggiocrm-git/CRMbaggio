'use client';

import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

type Pos = { top?: number; bottom?: number; left: number; width: number; maxH: number };

/**
 * Lista flutuante presa a um campo, desenhada por cima de tudo (fora dos cards e tabelas
 * com rolagem). Abre para baixo; se não couber, abre para cima. Acompanha rolagem e redimensionamento.
 */
export default function FloatingPanel({
  anchorRef,
  panelRef,
  children,
  maxHeight = 288,
  minWidth = 0,
  className = '',
}: {
  anchorRef: React.RefObject<HTMLElement | null>;
  panelRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
  maxHeight?: number;
  minWidth?: number;
  className?: string;
}) {
  const [pos, setPos] = useState<Pos | null>(null);

  useLayoutEffect(() => {
    const atualizar = () => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(Math.max(r.width, minWidth), vw - 16);
      const left = Math.max(8, Math.min(r.left, vw - width - 8));
      const abaixo = vh - r.bottom - 12;
      const acima = r.top - 12;
      const paraCima = abaixo < Math.min(maxHeight, 220) && acima > abaixo;
      const maxH = Math.max(120, Math.min(maxHeight, paraCima ? acima : abaixo));
      setPos(paraCima ? { bottom: vh - r.top + 4, left, width, maxH } : { top: r.bottom + 4, left, width, maxH });
    };
    atualizar();
    window.addEventListener('scroll', atualizar, true);
    window.addEventListener('resize', atualizar);
    return () => {
      window.removeEventListener('scroll', atualizar, true);
      window.removeEventListener('resize', atualizar);
    };
  }, [anchorRef, maxHeight, minWidth]);

  if (!pos || typeof document === 'undefined') return null;
  return createPortal(
    <div
      ref={panelRef}
      style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, maxHeight: pos.maxH, zIndex: 1000 }}
      className={`overflow-y-auto rounded-xl border border-slate-700 bg-[#1a1a1a] shadow-2xl ${className}`}
    >
      {children}
    </div>,
    document.body
  );
}
