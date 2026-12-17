'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck, ShieldOff, Smartphone, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

/*
 * Verificação em duas etapas com app autenticador (Google Authenticator,
 * Microsoft Authenticator, Authy…) usando o MFA nativo do Supabase (TOTP).
 */

const inp =
  'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-xl px-3 py-2 text-center text-lg font-black tracking-[0.5em] text-white outline-none focus:ring-1 focus:ring-[#d4ff3f]/40';

const soDigitos = (v: string) => v.replace(/\D/g, '').slice(0, 6);
const msg = (e: unknown, fb: string) => {
  const m = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : fb;
  if (/invalid|expired/i.test(m)) return 'Código inválido ou vencido. Confira o código atual no app e tente de novo.';
  return m;
};

async function fatorVerificado() {
  const { data } = await supabase.auth.mfa.listFactors();
  return data?.totp?.find((f) => f.status === 'verified') || null;
}

/** Cartão para ativar/desativar o app autenticador da própria conta. */
export function CartaoAutenticador() {
  const [carregando, setCarregando] = useState(true);
  const [ativo, setAtivo] = useState<{ id: string; nome: string | null } | null>(null);
  const [cadastro, setCadastro] = useState<{ id: string; qr: string; segredo: string } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const atualizar = useCallback(async () => {
    setCarregando(true);
    const f = await fatorVerificado();
    setAtivo(f ? { id: f.id, nome: f.friendly_name || null } : null);
    setCarregando(false);
  }, []);

  useEffect(() => {
    atualizar();
  }, [atualizar]);

  const iniciar = async () => {
    setErro(null);
    setOcupado(true);
    try {
      // remove cadastros antigos não concluídos
      const { data } = await supabase.auth.mfa.listFactors();
      for (const f of data?.all || []) {
        if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data: novo, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `ERP CBSL ${new Date().toLocaleDateString('pt-BR')}`,
      });
      if (error) throw error;
      setCadastro({ id: novo.id, qr: novo.totp.qr_code, segredo: novo.totp.secret });
      setCodigo('');
    } catch (e) {
      setErro(msg(e, 'Não foi possível iniciar. Confirme se o MFA (TOTP) está ativo no Supabase.'));
    } finally {
      setOcupado(false);
    }
  };

  const concluir = async () => {
    if (!cadastro || codigo.length !== 6) return;
    setOcupado(true);
    setErro(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: cadastro.id, code: codigo });
      if (error) throw error;
      setCadastro(null);
      setOk('App autenticador ativado. A partir de agora ele será pedido para mexer em administradores.');
      await atualizar();
    } catch (e) {
      setErro(msg(e, 'Código inválido.'));
    } finally {
      setOcupado(false);
    }
  };

  const desativar = async () => {
    if (!ativo) return;
    const codigoAtual = window.prompt('Para desativar, digite o código de 6 dígitos que aparece agora no app autenticador:');
    if (!codigoAtual) return;
    setOcupado(true);
    setErro(null);
    try {
      const { error: e1 } = await supabase.auth.mfa.challengeAndVerify({ factorId: ativo.id, code: soDigitos(codigoAtual) });
      if (e1) throw e1;
      const { error } = await supabase.auth.mfa.unenroll({ factorId: ativo.id });
      if (error) throw error;
      setOk('App autenticador desativado.');
      await atualizar();
    } catch (e) {
      setErro(msg(e, 'Não foi possível desativar.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`rounded-2xl p-3 ${ativo ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
            {ativo ? <ShieldCheck size={20} /> : <Smartphone size={20} />}
          </div>
          <div>
            <p className="text-sm font-black">Verificação em duas etapas (app autenticador)</p>
            <p className="text-[11px] text-slate-400">
              {carregando
                ? 'Verificando…'
                : ativo
                  ? 'Ativa na sua conta. O código do celular é pedido para excluir, promover ou rebaixar administradores.'
                  : 'Desativada. Ative para poder excluir, promover ou rebaixar administradores.'}
            </p>
          </div>
        </div>
        {!carregando &&
          (ativo ? (
            <button
              onClick={desativar}
              disabled={ocupado}
              className="flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-300 hover:text-rose-300"
            >
              <ShieldOff size={14} /> Desativar
            </button>
          ) : (
            !cadastro && (
              <button
                onClick={iniciar}
                disabled={ocupado}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {ocupado ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />} Ativar no celular
              </button>
            )
          ))}
      </div>

      {cadastro && (
        <div className="mt-4 grid grid-cols-1 gap-5 rounded-2xl border border-slate-800 bg-[#0f0f0f] p-4 md:grid-cols-[200px_1fr]">
          <div className="rounded-xl bg-white p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cadastro.qr} alt="QR Code do app autenticador" className="h-auto w-full" />
          </div>
          <div className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-300">
              <li>Instale no celular o Google Authenticator ou o Microsoft Authenticator (gratuitos).</li>
              <li>No app, toque em &quot;+&quot; e escaneie este QR Code.</li>
              <li>Digite abaixo o código de 6 dígitos que aparecer no app.</li>
            </ol>
            <p className="text-[10px] text-slate-500">
              Sem câmera? Digite esta chave no app: <span className="select-all font-mono text-slate-300">{cadastro.segredo}</span>
            </p>
            <div className="flex gap-2">
              <input value={codigo} onChange={(e) => setCodigo(soDigitos(e.target.value))} inputMode="numeric" placeholder="000000" className={inp} autoFocus />
              <button
                onClick={concluir}
                disabled={ocupado || codigo.length !== 6}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-4 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {ocupado && <Loader2 size={14} className="animate-spin" />} Confirmar
              </button>
            </div>
            <button onClick={() => setCadastro(null)} className="text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-white">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {erro && <p className="mt-3 text-xs font-bold text-rose-400">{erro}</p>}
      {ok && (
        <p className="mt-3 flex items-center gap-1 text-xs font-bold text-emerald-400">
          <CheckCircle2 size={14} /> {ok}
        </p>
      )}
    </div>
  );
}

/**
 * Pede o código do app autenticador e eleva a sessão para "aal2".
 * Uso: const { pedirCodigo, janela } = useConfirmacao2FA(); if (await pedirCodigo('excluir…')) …
 */
export function useConfirmacao2FA() {
  const [aberto, setAberto] = useState<{ acao: string; semFator: boolean } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const fatorId = useRef<string | null>(null);

  const pedirCodigo = useCallback(async (acao: string) => {
    const f = await fatorVerificado();
    fatorId.current = f?.id || null;
    setCodigo('');
    setErro(null);
    setAberto({ acao, semFator: !f });
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const fechar = (ok: boolean) => {
    setAberto(null);
    resolver.current?.(ok);
    resolver.current = null;
  };

  const confirmar = async () => {
    if (!fatorId.current || codigo.length !== 6) return;
    setOcupado(true);
    setErro(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fatorId.current, code: codigo });
    setOcupado(false);
    if (error) {
      setErro(msg(error, 'Código inválido.'));
      return;
    }
    fechar(true);
  };

  const janela = aberto ? (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6 text-white">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-black">
            <ShieldCheck size={18} className="text-[#d4ff3f]" /> Confirmação em duas etapas
          </h3>
          <button onClick={() => fechar(false)} className="text-slate-500 hover:text-white">
            <X size={18} />
          </button>
        </div>
        {aberto.semFator ? (
          <>
            <p className="text-sm text-slate-300">
              Para {aberto.acao}, sua conta precisa ter o app autenticador ativado.
            </p>
            <p className="text-xs text-slate-400">Ative em &quot;Verificação em duas etapas&quot;, no topo desta tela, e tente de novo.</p>
            <div className="flex justify-end">
              <button onClick={() => fechar(false)} className="rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]">
                Entendi
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-300">Para {aberto.acao}, digite o código de 6 dígitos do seu app autenticador.</p>
            <input
              value={codigo}
              onChange={(e) => setCodigo(soDigitos(e.target.value))}
              onKeyDown={(e) => e.key === 'Enter' && confirmar()}
              inputMode="numeric"
              placeholder="000000"
              className={inp}
              autoFocus
            />
            {erro && <p className="text-xs font-bold text-rose-400">{erro}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={() => fechar(false)} className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                Cancelar
              </button>
              <button
                onClick={confirmar}
                disabled={ocupado || codigo.length !== 6}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {ocupado && <Loader2 size={14} className="animate-spin" />} Confirmar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  ) : null;

  return { pedirCodigo, janela };
}
