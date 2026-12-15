'use client';

import React, { useState } from 'react';
import { CheckCircle2, Copy, KeyRound, Loader2, Mail, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/auth-fetch';
import { ContatoCliente, linkPortal } from '@/lib/rdo';

const gerarSenha = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
};

/** Cria (ou vincula) o login do solicitante no Portal do Cliente. */
export default function ClientAccess({ contato, onLinked }: { contato: ContatoCliente; onLinked: (usuarioId: string) => void }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(contato.email || '');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (contato.usuario_id && !open) {
    return (
      <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-emerald-400">
        <CheckCircle2 size={12} /> Tem acesso ao portal
      </span>
    );
  }

  const textoAcesso = `Acesso ao Portal do Cliente - Construtora Baggio Silveira\nEndereço: ${linkPortal('/login')}\nLogin: ${email}\nSenha: ${senha}`;
  const assuntoAcesso = 'Seu acesso ao Portal do Cliente - Construtora Baggio Silveira';
  const corpoAcesso = `Olá, ${contato.nome.split(' ')[0]}.\n\n${textoAcesso}\n\nPor ele você confere e assina os Relatórios Diários de Obra (RDO).\n\nConstrutora Baggio Silveira`;

  const criar = async () => {
    setBusy(true);
    setError(null);
    try {
      let userId: string | null = null;
      const res = await authFetch('/api/admin/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: contato.nome, email: email.trim(), password: senha, role: 'Cliente' }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        userId = body?.user?.id || null;
      } else if (String(body?.error || '').toLowerCase().includes('already')) {
        // Já existe: vincula o usuário existente pelo e-mail
        const list = await authFetch('/api/admin/list-users');
        const listBody = await list.json().catch(() => ({}));
        const found = (listBody?.users || []).find(
          (u: { id: string; email?: string }) => (u.email || '').toLowerCase() === email.trim().toLowerCase()
        );
        if (!found) throw new Error('Este e-mail já tem cadastro, mas não foi possível localizá-lo.');
        userId = found.id;
      } else {
        throw new Error(body?.error || 'Não foi possível criar o acesso. Só administradores podem criar logins.');
      }
      if (!userId) throw new Error('Usuário não retornado.');

      const { error: linkError } = await supabase
        .from('contatos')
        .update({ usuario_id: userId, email: email.trim() })
        .eq('id', contato.id);
      if (linkError) throw linkError;
      onLinked(userId);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar acesso.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSenha(gerarSenha());
          setDone(false);
          setError(null);
          setOpen(true);
        }}
        className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-400 hover:underline"
      >
        <KeyRound size={12} /> Criar acesso ao portal
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6 text-white">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black">Acesso de {contato.nome}</h3>
              <button onClick={() => setOpen(false)} className="text-slate-500 hover:text-white">
                <X size={18} />
              </button>
            </div>
            {!done ? (
              <>
                <p className="text-xs text-slate-400">
                  Cria o login do solicitante ({contato.empresa}) para ver e assinar os RDOs no Portal do Cliente.
                </p>
                <div>
                  <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">E-mail (login)</label>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-slate-800 bg-[#0a0a0a] px-3 py-2 text-sm outline-none" />
                </div>
                <div>
                  <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Senha inicial</label>
                  <div className="flex gap-2">
                    <input value={senha} onChange={(e) => setSenha(e.target.value)} className="flex-1 rounded-xl border border-slate-800 bg-[#0a0a0a] px-3 py-2 font-mono text-sm outline-none" />
                    <button type="button" onClick={() => setSenha(gerarSenha())} className="rounded-xl border border-slate-800 px-3 text-[10px] font-black uppercase text-slate-400">
                      Gerar
                    </button>
                  </div>
                </div>
                {error && <p className="text-xs font-bold text-rose-400">{error}</p>}
                <div className="flex justify-end">
                  <button
                    onClick={criar}
                    disabled={busy || !email.includes('@') || senha.length < 8}
                    className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
                  >
                    {busy && <Loader2 size={14} className="animate-spin" />} Criar acesso
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <CheckCircle2 size={16} /> Acesso criado e vinculado.
                </p>
                <pre className="whitespace-pre-wrap rounded-xl bg-[#0a0a0a] p-3 text-xs text-slate-200">{textoAcesso}</pre>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    onClick={() => navigator.clipboard.writeText(textoAcesso)}
                    className="flex items-center gap-1 rounded-xl border border-slate-700 px-4 py-2 text-[10px] font-black uppercase tracking-widest"
                  >
                    <Copy size={12} /> Copiar
                  </button>
                  <a
                    href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(assuntoAcesso)}&body=${encodeURIComponent(corpoAcesso)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 rounded-xl bg-[#d4ff3f] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
                  >
                    <Mail size={12} /> Abrir no Gmail
                  </a>
                  <a
                    href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assuntoAcesso)}&body=${encodeURIComponent(corpoAcesso)}`}
                    className="flex items-center gap-1 rounded-xl border border-slate-700 px-4 py-2 text-[10px] font-black uppercase tracking-widest"
                  >
                    <Mail size={12} /> Outlook
                  </a>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
