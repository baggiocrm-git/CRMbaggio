'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PAPER_CSS } from '@/components/rdo/RdoPaper';

const A4_PX = 794; // 210mm a 96 dpi

/** Mostra a folha A4 reduzida para caber na largura da tela (celular). */
export default function ScaledSheet({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number | undefined>();

  useEffect(() => {
    const update = () => {
      const w = outer.current?.clientWidth || A4_PX;
      const s = Math.min(1, w / A4_PX);
      setScale(s);
      if (inner.current) setHeight(inner.current.scrollHeight * s);
    };
    update();
    const ro = new ResizeObserver(update);
    if (outer.current) ro.observe(outer.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={outer} style={{ width: '100%', height, overflow: 'hidden' }}>
      <style dangerouslySetInnerHTML={{ __html: PAPER_CSS }} />
      <div ref={inner} style={{ width: A4_PX, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        {children}
      </div>
    </div>
  );
}
