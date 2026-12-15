'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, Loader2, Mail, X } from 'lucide-react';

export interface EmailDraft {
  para: string;
  assunto: string;
  corpo: string;
  link: string;
}

const inp = 'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-1 focus:ring-[#d4ff3f]/40';
const lbl = 'mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500';

/**
 * Janela de envio do link ao cliente. Não depende de programa de e-mail instalado:
 * abre o Gmail no navegador, o programa padrão (Outlook) ou copia o texto.
 */
export default function EnviarEmailModal({
  draft,
  emailCadastro,
  onClose,
  onSalvarEmail,
}: {
  draft: EmailDraft;
  emailCadastro?: string | null;
  onClose: () => void;
  onSalvarEmail?: (email: string) => Promise<void>;
}) {
  const [para, setPara] = useState(draft.para);
  const [assunto, setAssunto] = useState(draft.assunto);
  const [corpo, setCorpo] = useState(draft.corpo);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    setPara(draft.para);
    setAssunto(draft.assunto);
    setCorpo(draft.corpo);
  }, [draft]);

  const emailMudou = Boolean(onSalvarEmail) && para.trim() !== '' && para.trim().toLowerCase() !== (emailCadastro || '').trim().toLowerCase();

  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(para)}&su=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  const mailto = `mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;

  const copiar = async (texto: string, qual: string) => {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = texto;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiado(qual);
    setTimeout(() => setCopiado(null), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6 text-white">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-black">
            <Mail size={18} /> Enviar ao cliente
          </h3>
          <button onClick={onClose} className="text-slate-500 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div>
          <label className={lbl}>Para</label>
          <input value={para} onChange={(e) => setPara(e.target.value)} className={inp} placeholder="email@cliente.com.br" />
          {!para.trim() && <p className="mt-1 text-[10px] font-bold text-amber-400">O solicitante está sem e-mail no cadastro. Digite aqui.</p>}
          {emailMudou && (
            <button
              onClick={async () => {
                if (!onSalvarEmail) return;
                setSalvando(true);
                await onSalvarEmail(para.trim());
                setSalvando(false);
                setSalvo(true);
              }}
              disabled={salvando}
              className="mt-1 flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f] hover:underline"
            >
              {salvando ? <Loader2 size={11} className="animate-spin" /> : null} Salvar este e-mail no cadastro do solicitante
            </button>
          )}
          {salvo && !emailMudou && (
            <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-emerald-400">
              <CheckCircle2 size={11} /> E-mail salvo no cadastro.
            </p>
          )}
        </div>
        <div>
          <label className={lbl}>Assunto</label>
          <input value={assunto} onChange={(e) => setAssunto(e.target.value)} className={inp} />
        </div>
        <div>
          <label className={lbl}>Mensagem</label>
          <textarea rows={9} value={corpo} onChange={(e) => setCorpo(e.target.value)} className={`${inp} resize-none`} />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a
            href={gmail}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-xl bg-[#d4ff3f] px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
          >
            <ExternalLink size={13} /> Abrir no Gmail
          </a>
          <a href={mailto} className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-[10px] font-black uppercase tracking-widest">
            <Mail size={13} /> Programa de e-mail (Outlook)
          </a>
          <button
            onClick={() => copiar(`Para: ${para}\nAssunto: ${assunto}\n\n${corpo}`, 'msg')}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-[10px] font-black uppercase tracking-widest"
          >
            {copiado === 'msg' ? <CheckCircle2 size={13} className="text-emerald-400" /> : <Copy size={13} />} {copiado === 'msg' ? 'Mensagem copiada' : 'Copiar mensagem'}
          </button>
          <button
            onClick={() => copiar(draft.link, 'link')}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-[10px] font-black uppercase tracking-widest"
          >
            {copiado === 'link' ? <CheckCircle2 size={13} className="text-emerald-400" /> : <Copy size={13} />} {copiado === 'link' ? 'Link copiado' : 'Copiar só o link'}
          </button>
        </div>
        <p className="text-[10px] text-slate-500">
          &quot;Abrir no Gmail&quot; usa a conta do Google logada no navegador. Se nada abrir no &quot;Programa de e-mail&quot;, é porque o Windows não tem um programa de e-mail padrão configurado: use o Gmail ou copie a mensagem.
        </p>
      </div>
    </div>
  );
}
