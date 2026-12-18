'use client';

import React, { useEffect, useState } from 'react';
import { BadgeCheck, Clock, Loader2, Pencil, ShieldCheck, X } from 'lucide-react';
import { Assinante, carregarAssinantes, carregarMeuAssinante, criarAssinante, formatDataHora, maiusc, nomeAssinatura, salvarMeuAssinante } from '@/lib/rdo';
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
  previa,
}: {
  etapa: string;
  nome?: string | null;
  cargo?: string | null;
  em?: string | null;
  codigo?: string | null;
  extra?: string | null;
  pendente?: string;
  previa?: boolean;
}) {
  const assinado = Boolean(em && nome);
  return (
    <div className={`rounded-2xl border p-3 ${assinado ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-dashed border-slate-700'}`}>
      <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">{etapa}</p>
      {assinado ? (
        <>
          <p className={`mt-1 flex items-center gap-1 text-[10px] font-black uppercase tracking-widest ${previa ? 'text-slate-400' : 'text-emerald-400'}`}>
            <BadgeCheck size={13} /> {previa ? 'Prévia da assinatura' : 'Assinado digitalmente'}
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
 * Assinatura da construtora com selo padrão (sem desenho).
 * 1ª etapa: escolhe na lista quem está assinando (ou cadastra a pessoa ali mesmo).
 * 2ª etapa: o engenheiro assina com o cadastro ligado ao login dele.
 * Em ambas é preciso marcar a confirmação antes de clicar em "Confirmar assinatura".
 */
export function AssinarConstrutoraModal({
  etapa,
  numero,
  onConfirmar,
  onFechar,
}: {
  etapa: 'elab' | 'resp';
  numero: string;
  onConfirmar: (assinanteId: string | null) => Promise<boolean>;
  onFechar: () => void;
}) {
  const [carregando, setCarregando] = useState(true);
  const [lista, setLista] = useState<Assinante[]>([]);
  const [escolhido, setEscolhido] = useState<string>('');
  const [form, setForm] = useState<{ nome: string; cargo: string; proprio: boolean } | null>(null);
  const [certeza, setCerteza] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = async (selecionar?: string) => {
    const [todos, meu] = await Promise.all([carregarAssinantes(), carregarMeuAssinante()]);
    const ativos = todos.filter((a) => a.ativo);
    setLista(etapa === 'resp' ? (meu ? [meu] : []) : ativos);
    const alvo = selecionar || (etapa === 'resp' ? meu?.id : '') || '';
    setEscolhido(alvo);
    return { ativos, meu };
  };

  useEffect(() => {
    (async () => {
      const { ativos, meu } = await carregar();
      if (etapa === 'resp' && !meu) {
        const { data } = await supabase.auth.getUser();
        const meta = data.user?.user_metadata || {};
        setForm({ nome: maiusc(String(meta.full_name || meta.name || '')), cargo: 'Engenheiro Civil Responsável', proprio: true });
      } else if (etapa === 'elab' && ativos.length === 0) {
        setForm({ nome: '', cargo: '', proprio: false });
      }
      setCarregando(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa]);

  const selecionado = lista.find((a) => a.id === escolhido) || null;

  const salvarForm = async () => {
    if (!form?.nome.trim() || !form.cargo.trim()) return;
    setBusy(true);
    setErro(null);
    try {
      const a = form.proprio ? await salvarMeuAssinante(form.nome, form.cargo) : await criarAssinante(form.nome, form.cargo);
      await carregar(a.id);
      setForm(null);
      setCerteza(false);
    } catch (e) {
      setErro(e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : 'Erro ao salvar o cadastro.');
    } finally {
      setBusy(false);
    }
  };

  const assinar = async () => {
    if (!selecionado || !certeza) return;
    setBusy(true);
    setErro(null);
    const ok = await onConfirmar(etapa === 'elab' ? selecionado.id : null);
    setBusy(false);
    if (ok) onFechar();
  };

  const titulo = etapa === 'elab' ? 'Assinatura de quem elaborou o RDO' : 'Assinatura do engenheiro responsável';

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
        ) : form ? (
          <>
            <p className="text-xs text-slate-400">
              {form.proprio
                ? 'Cadastre como seu nome e cargo devem aparecer no selo. Fica salvo para as próximas assinaturas.'
                : 'Cadastre a pessoa que assina. Ela fica na lista para as próximas vezes.'}
            </p>
            <div>
              <label className={lbl}>Nome completo</label>
              <input value={form.nome} onChange={(e) => setForm({ ...form, nome: maiusc(e.target.value) })} className={inp} placeholder="Ex.: JOÃO PEREIRA DA SILVA" autoFocus />
            </div>
            <div>
              <label className={lbl}>Cargo na construtora</label>
              <input value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} list="cargos-assinante" className={inp} placeholder="Ex.: Técnico de Segurança do Trabalho" />
              <datalist id="cargos-assinante">
                {CARGOS_SUGERIDOS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            {erro && <p className="text-xs font-bold text-rose-400">{erro}</p>}
            <div className="flex justify-end gap-2">
              {lista.length > 0 && (
                <button onClick={() => setForm(null)} className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Voltar
                </button>
              )}
              <button
                onClick={salvarForm}
                disabled={busy || !form.nome.trim() || !form.cargo.trim()}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {busy && <Loader2 size={14} className="animate-spin" />} Salvar
              </button>
            </div>
          </>
        ) : (
          <>
            {etapa === 'elab' ? (
              <div>
                <label className={lbl}>Quem está assinando?</label>
                <select
                  value={escolhido}
                  onChange={(e) => {
                    if (e.target.value === '__novo') {
                      setForm({ nome: '', cargo: '', proprio: false });
                      return;
                    }
                    setEscolhido(e.target.value);
                    setCerteza(false);
                  }}
                  className={inp}
                >
                  <option value="">Escolha o nome…</option>
                  {lista.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome} — {a.cargo}
                    </option>
                  ))}
                  <option value="__novo">+ Cadastrar outra pessoa</option>
                </select>
              </div>
            ) : (
              selecionado && (
                <button
                  onClick={() => setForm({ nome: selecionado.nome, cargo: selecionado.cargo, proprio: true })}
                  className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-[#d4ff3f]"
                >
                  <Pencil size={11} /> Alterar meu nome ou cargo
                </button>
              )
            )}

            {selecionado && (
              <>
                <SeloTela
                  etapa={etapa === 'elab' ? 'Elaborado por' : 'Engenheiro responsável'}
                  nome={selecionado.nome}
                  cargo={selecionado.cargo}
                  em={new Date().toISOString()}
                  previa
                />
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-800 bg-[#0f0f0f] p-3 text-xs text-slate-200">
                  <input type="checkbox" checked={certeza} onChange={(e) => setCerteza(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#d4ff3f]" />
                  <span>
                    Confirmo que <b>{selecionado.nome}</b> ({selecionado.cargo}) está assinando o RDO <b>{numero}</b> e que as informações conferem.
                    {etapa === 'elab' ? ' Depois da assinatura o RDO fica travado e vai para o engenheiro responsável.' : ' Depois da assinatura o RDO vai para o cliente.'}
                  </span>
                </label>
              </>
            )}

            {erro && <p className="text-xs font-bold text-rose-400">{erro}</p>}
            <div className="flex justify-end gap-2">
              <button onClick={onFechar} className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                Cancelar
              </button>
              <button
                onClick={assinar}
                disabled={busy || !selecionado || !certeza}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-40"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <BadgeCheck size={14} />} Confirmar assinatura
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
