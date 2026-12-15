'use client';

import React from 'react';

/** Estilos da folha A4 com papel timbrado (cabeçalho + marca d'água), tela e impressão. */
export const PAPER_CSS = `
.rdo-paper{width:210mm;min-height:297mm;margin:0 auto 16px;background:#fff;color:#111;position:relative;
  padding:7mm 10mm 10mm;box-sizing:border-box;font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;font-size:8.5pt;
  box-shadow:0 10px 30px rgba(0,0,0,.35);-webkit-print-color-adjust:exact;print-color-adjust:exact;overflow:hidden}
.rdo-paper *{box-sizing:border-box}
.rdo-paper .rdo-head{display:block;width:100%;height:auto;max-height:30mm;object-fit:contain;margin-bottom:2mm}
.rdo-paper .rdo-mark{position:absolute;left:50%;top:52%;width:150mm;transform:translate(-50%,-50%);opacity:.55;pointer-events:none;z-index:0}
.rdo-paper .rdo-body{position:relative;z-index:1}
.rdo-paper h1{font-size:9pt;font-weight:700;text-align:center;margin:0 0 1.5mm}
.rdo-paper table{width:100%;border-collapse:collapse;margin-bottom:2.5mm;background:rgba(255,255,255,.55)}
.rdo-paper td,.rdo-paper th{border:.6pt solid #333;padding:.4mm 1.2mm;vertical-align:middle;font-weight:400;line-height:1.25}
.rdo-paper th{font-weight:700;text-align:center}
.rdo-paper .lbl{font-weight:700;white-space:nowrap;width:1%}
.rdo-paper .sec{background:#d9d9d9;font-weight:700;text-align:left}
.rdo-paper .c{text-align:center}.rdo-paper .r{text-align:right}.rdo-paper .b{font-weight:700}
.rdo-paper .noborder td{border:none}
.rdo-paper .fotos{display:grid;grid-template-columns:1fr 1fr;gap:2mm;padding:2mm;border:.6pt solid #333;border-top:none;margin-bottom:3mm}
.rdo-paper .fotos img{width:100%;height:54mm;object-fit:cover;display:block}
.rdo-paper .assin{display:flex;justify-content:space-around;gap:10mm;margin-top:2mm;break-inside:avoid;text-align:center;font-size:8pt}
.rdo-paper .assin>div{width:70mm}
.rdo-paper .assin img{height:14mm;max-width:100%;object-fit:contain;display:block;margin:0 auto}
.rdo-paper .assin .linha{border-top:.6pt solid #333;margin-top:1mm;padding-top:.8mm}
.rdo-paper .pend{height:14mm;display:flex;align-items:flex-end;justify-content:center;color:#999;font-style:italic}
.rdo-paper .pg{position:absolute;right:10mm;bottom:5mm;font-size:7pt;color:#444}
@media print{
  @page{size:A4;margin:0}
  html,body{background:#fff!important}
  body *{visibility:hidden}
  .rdo-print-area,.rdo-print-area *{visibility:visible}
  .rdo-print-area{position:absolute;left:0;top:0}
  .rdo-paper{box-shadow:none;margin:0;page-break-after:always;break-after:page}
  .rdo-paper:last-child{page-break-after:auto;break-after:auto}
  .no-print{display:none!important}
  /* Modo folha única: tudo numa página só, sem quebra A4 */
  .rdo-continuous .rdo-paper{page-break-after:auto;break-after:auto;page-break-inside:auto;break-inside:auto}
}
.rdo-continuous .rdo-paper{min-height:0;margin-bottom:0}
.rdo-continuous .rdo-paper+.rdo-paper{border-top:1px dashed #bbb}
`;

export function Paper({ children, page }: { children: React.ReactNode; page?: string }) {
  return (
    <div className="rdo-paper">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="rdo-mark" src="/rdo/marca-dagua.png" alt="" />
      <div className="rdo-body">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="rdo-head" src="/rdo/cabecalho.png" alt="Construtora Baggio Silveira" />
        {children}
      </div>
      {page && <div className="pg">{page}</div>}
    </div>
  );
}

export function Assinaturas({
  empresa,
  cliente,
}: {
  empresa: { nome?: string | null; img?: string | null; em?: string | null; cargo?: string | null };
  cliente: { nome?: string | null; img?: string | null; em?: string | null; pendente?: string };
}) {
  const fmt = (v?: string | null) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
  return (
    <div className="assin">
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {empresa.img ? <img src={empresa.img} alt="Assinatura da construtora" /> : <div className="pend">{empresa.nome ? '' : 'aguardando assinatura'}</div>}
        <div className="linha">
          <b>{empresa.nome || 'Construtora Baggio Silveira'}</b>
          <br />
          {empresa.cargo || 'Construtora Baggio Silveira'}
          {empresa.em && (
            <>
              <br />
              Assinado digitalmente em {fmt(empresa.em)}
            </>
          )}
        </div>
      </div>
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {cliente.img ? <img src={cliente.img} alt="Assinatura do cliente" /> : <div className="pend">{cliente.pendente || 'aguardando assinatura do cliente'}</div>}
        <div className="linha">
          <b>{cliente.nome || 'Cliente'}</b>
          <br />
          Aceite do cliente
          {cliente.em && (
            <>
              <br />
              Assinado digitalmente em {fmt(cliente.em)}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
