'use client';

import React, { useEffect, useState } from 'react';
import { BadgeCheck, Clock, Loader2, Pencil, ShieldCheck, X } from 'lucide-react';
import { Assinante, carregarMeuAssinante, formatDataHora, maiusc, nomeAssinatura, salvarMeuAssinante } from '@/lib/rdo';
import { supabase } from '@/lib/supabase';

const inp = 'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-xl px-3 py-2 text-sm text-white outline-none focus:ring-1 focus:ring-[#d4ff3f]/40';
const lbl = 'mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500';

export const CARGOS_SUGERIDOS = ['Técnico de Segurança do Trabalho', 'Engenheiro Civil Responsável', 'Encarregado de Obras', 'Auxiliar Administrativo'];

/** Selo de assinatura (tela, tema escuro). */
export function SeloTela({
  etapa,
  nome,
  cargo,
  em,
  codigo,
  extra,
  pendente,
}: {
  etapa: string;
  nome?: string | null;
  cargo?: string | null;
  em?: string | null;
  codigo?: string | null;
  extra?: string | null;
  pendente?: string;
}) {
  const assinado = Boolean(em && nome);
  return (
    <div className={`rounded-2xl border p-3 ${assinado ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-dashed border-slate-700'}`}>
      <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">{etapa}</p>
      {assinado ? (
        <>
          <p className="mt-1 flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-emerald-400">
            <BadgeCheck size={13} /> Assinado digitalmente
          </p>
          <p className="mt-1 font-serif text-lg italic text-white">{nomeAssinatura(nome)}</p>
          <p className="text-[11px] font-bold text-slate-300">
            {nome}
            {cargo ? ` · ${cargo}` : ''}
          </p>
          {extra && <p className="text-[11px] text-slate-400">{extra}</p>}
          <p className="text-[10px] text-slate-500">
            {formatDataHora(em)}
            {codigo ? ` · cód. ${codigo}` : ''}
          </p>
        </>
      ) : (
        <p className="mt-2 flex items-center gap-1 text-xs text-slate-500">
          <Clock size={13} /> {pendente || 'Aguardando assinatura'}
        </p>
      )}
    </div>
  );
}

/**
 * Assinatura da construtora com selo padrão. Na primeira vez pede nome e cargo do assinante
 * (fica cadastrado); depois mostra a prévia do selo e pede confirmação.
 */
export function AssinarConstrutoraModal({
  etapa,
  numero,
  onConfirmar,
  onFechar,
}: {
  etapa: 'elab' | 'resp';
  numero: string;
  onConfirmar: () => Promise<boolean>;
  onFechar: () => void;
}) {
  const [carregando, setCarregando] = useState(true);
  const [assinante, setAssinante] = useState<Assinante | null>(null);
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState('');
  const [cargo, setCargo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const a = await carregarMeuAssinante();
      setAssinante(a);
      if (a) {
        setNome(a.nome);
        setCargo(a.cargo);
      } else {
        const { data } = await supabase.auth.getUser();
        const meta = data.user?.user_metadata || {};
        setNome(maiusc(String(meta.full_name || meta.name || '')));
        setCargo(etapa === 'resp' ? 'Engenheiro Civil Responsável' : '');
        setEditando(true);
      }
      setCarregando(false);
    })();
  }, [etapa]);

  const salvarCadastro = async () => {
    if (!nome.trim() || !cargo.trim()) return;
    setBusy(true);
    setErro(null);
    try {
      const a = await salvarMeuAssinante(nome, cargo);
      setAssinante(a);
      setEditando(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar o cadastro.');
    } finally {
      setBusy(false);
    }
  };

  const assinar = async () => {
    setBusy(true);
    setErro(null);
    const ok = await onConfirmar();
    setBusy(false);
    if (ok) onFechar();
  };

  const titulo = etapa === 'elab' ? 'Assinar como quem elaborou o RDO' : 'Assinar como engenheiro responsável';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6 text-white">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-black">
            <ShieldCheck size={18} className="text-[#d4ff3f]" /> {titulo}
          </h3>
          <button onClick={onFechar} className="text-slate-500 hover:text-white">
            <X size={18} />
          </button>
        </div>

        {carregando ? (
          <Loader2 className="mx-auto animate-spin text-slate-500" />
        ) : editando ? (
          <>
            <p className="text-xs text-slate-400">
              {assinante ? 'Altere seus dados de assinante.' : 'Primeira assinatura: cadastre como seu nome e cargo devem aparecer no selo. Fica salvo para as próximas.'}
            </p>
            <div>
              <label className={lbl}>Nome completo</label>
              <input value={nome} onChange={(e) => setNome(maiusc(e.target.value))} className={inp} placeholder="Ex.: CARLOS EDUARDO SILVEIRA" autoFocus />
            </div>
            <div>
              <label className={lbl}>Cargo na construtora</label>
              <input value={cargo} onChange={(e) => setCargo(e.target.value)} list="cargos-assinante" className={inp} placeholder="Ex.: Técnico de Segurança do Trabalho" />
              <datalist id="cargos-assinante">
                {CARGOS_SUGERIDOS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            {erro && <p className="text-xs font-bold text-rose-400">{erro}</p>}
            <div className="flex justify-end gap-2">
              {assinante && (
                <button onClick={() => setEditando(false)} className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Voltar
                </button>
              )}
              <button
                onClick={salvarCadastro}
                disabled={busy || !nome.trim() || !cargo.trim()}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {busy && <Loader2 size={14} className="animate-spin" />} Salvar e continuar
              </button>
            </div>
          </>
        ) : (
          assinante && (
            <>
              <p className="text-xs text-slate-400">Prévia do selo que vai em todas as páginas do RDO {numero}:</p>
              <SeloTela
                etapa={etapa === 'elab' ? 'Elaborado por' : 'Engenheiro responsável'}
                nome={assinante.nome}
                cargo={assinante.cargo}
                em={new Date().toISOString()}
              />
              <button onClick={() => setEditando(true)} className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-[#d4ff3f]">
                <Pencil size={11} /> Alterar meu nome ou cargo
              </button>
              <p className="text-xs font-bold text-slate-200">
                {etapa === 'elab'
                  ? `Confirma a assinatura do RDO ${numero}? Depois dela o RDO fica travado e segue para o engenheiro responsável.`
                  : `Confirma a assinatura do RDO ${numero}? Depois dela o RDO segue para a assinatura do cliente.`}
              </p>
              {erro && <p className="text-xs font-bold text-rose-400">{erro}</p>}
              <div className="flex justify-end gap-2">
                <button onClick={onFechar} className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Cancelar
                </button>
                <button
                  onClick={assinar}
                  disabled={busy}
                  className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <BadgeCheck size={14} />} Confirmar assinatura
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
}
