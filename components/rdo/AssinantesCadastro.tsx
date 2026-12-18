'use client';

import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, Plus, ShieldCheck, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  Assinante,
  atualizarAssinante,
  carregarAssinantes,
  criarAssinante,
  carregarEngenheiroResponsavel,
  carregarMeuAssinante,
  maiusc,
  salvarEngenheiroResponsavel,
  salvarMeuAssinante,
} from '@/lib/rdo';
import { CARGOS_SUGERIDOS } from '@/components/rdo/AssinaturaRdo';

const inp = 'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none';
const MASTER = 'lucabaggio28@gmail.com';

/** Assinantes da construtora (nome e cargo do selo) e engenheiro responsável. */
export default function AssinantesCadastro() {
  const [eu, setEu] = useState<Assinante | null>(null);
  const [todos, setTodos] = useState<Assinante[]>([]);
  const [engenheiro, setEngenheiro] = useState<string>('');
  const [admin, setAdmin] = useState(false);
  const [edit, setEdit] = useState<{ nome: string; cargo: string } | null>(null);
  const [editOutro, setEditOutro] = useState<{ id: string | null; nome: string; cargo: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const load = async () => {
    const [m, t, e, { data }] = await Promise.all([carregarMeuAssinante(), carregarAssinantes(), carregarEngenheiroResponsavel(), supabase.auth.getUser()]);
    setEu(m);
    setTodos(t);
    setEngenheiro(e || '');
    const u = data.user;
    setAdmin((u?.email || '').toLowerCase() === MASTER || u?.user_metadata?.role === 'Administrador');
  };
  useEffect(() => {
    load().catch(() => setMsg({ ok: false, t: 'A migração 20261218150000_rdo_assinaturas_fluxo.sql foi aplicada no Supabase?' }));
  }, []);

  const salvarEu = async () => {
    if (!edit?.nome.trim() || !edit.cargo.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      await salvarMeuAssinante(edit.nome, edit.cargo);
      setEdit(null);
      setMsg({ ok: true, t: 'Seu cadastro de assinante foi salvo.' });
      await load();
    } catch (e) {
      setMsg({ ok: false, t: e instanceof Error ? e.message : 'Erro ao salvar.' });
    } finally {
      setBusy(false);
    }
  };

  const salvarOutro = async () => {
    if (!editOutro?.nome.trim() || !editOutro.cargo.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      if (editOutro.id) await atualizarAssinante(editOutro.id, { nome: editOutro.nome, cargo: editOutro.cargo });
      else await criarAssinante(editOutro.nome, editOutro.cargo);
      setEditOutro(null);
      setMsg({ ok: true, t: 'Assinante salvo.' });
      await load();
    } catch (e) {
      setMsg({ ok: false, t: e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : 'Erro ao salvar.' });
    } finally {
      setBusy(false);
    }
  };

  const alternarAtivo = async (a: Assinante) => {
    setBusy(true);
    setMsg(null);
    try {
      await atualizarAssinante(a.id, { ativo: !a.ativo });
      await load();
    } catch (e) {
      setMsg({ ok: false, t: e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : 'Erro ao salvar.' });
    } finally {
      setBusy(false);
    }
  };

  const trocarEngenheiro = async (id: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await salvarEngenheiroResponsavel(id || null);
      setEngenheiro(id);
      setMsg({ ok: true, t: id ? 'Engenheiro responsável definido.' : 'Sem engenheiro definido: administradores assinam essa etapa.' });
    } catch (e) {
      setMsg({ ok: false, t: e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : 'Erro ao salvar.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-slate-800 p-4">
      <div>
        <p className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-400">
          <ShieldCheck size={12} /> Assinaturas da construtora
        </p>
        <p className="text-[10px] text-slate-500">
          Ordem: quem elaborou o RDO → engenheiro responsável → cliente. O selo leva nome, cargo, data e um código de verificação, em todas as páginas.
        </p>
      </div>

      <div className="rounded-lg bg-[#0f0f0f] p-3">
        <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-slate-500">Meu cadastro de assinante</p>
        {edit ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: maiusc(e.target.value) })} className={inp} placeholder="Nome completo" autoFocus />
            <input value={edit.cargo} onChange={(e) => setEdit({ ...edit, cargo: e.target.value })} list="cargos-assin-cad" className={inp} placeholder="Cargo" />
            <datalist id="cargos-assin-cad">
              {CARGOS_SUGERIDOS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <div className="flex items-center gap-2">
              <button onClick={salvarEu} disabled={busy} className="text-emerald-400" title="Salvar">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              </button>
              <button onClick={() => setEdit(null)} className="text-slate-500" title="Cancelar">
                <X size={14} />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span>{eu ? `${eu.nome} — ${eu.cargo}` : 'Ainda não cadastrado (é pedido na sua primeira assinatura).'}</span>
            <button onClick={() => setEdit({ nome: eu?.nome || '', cargo: eu?.cargo || '' })} className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-[#d4ff3f]">
              <Pencil size={11} /> {eu ? 'Alterar' : 'Cadastrar'}
            </button>
          </div>
        )}
      </div>

      <div>
        <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Engenheiro responsável (2ª assinatura)</label>
        <select value={engenheiro} onChange={(e) => trocarEngenheiro(e.target.value)} disabled={!admin || busy} className={`${inp} disabled:opacity-60`}>
          <option value="">— Não definido (administradores assinam) —</option>
          {todos.filter((a) => a.usuario_id && a.ativo).map((a) => (
            <option key={a.id} value={a.usuario_id || ''}>
              {a.nome} — {a.cargo}
            </option>
          ))}
        </select>
        <p className="mt-1 text-[10px] text-slate-500">
          {admin ? 'Aparecem aqui as pessoas que já têm cadastro de assinante (o engenheiro cadastra o dele com o próprio login).' : 'Só administradores podem trocar o engenheiro responsável.'}
        </p>
      </div>

      <div>
        <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-slate-500">Pessoas que assinam o RDO (escolhidas na hora da assinatura)</p>
        <div className="space-y-1">
          {todos.map((a) =>
            editOutro?.id === a.id ? null : (
              <div key={a.id} className={`flex items-center gap-2 rounded-lg bg-[#0f0f0f] px-3 py-1.5 text-xs ${a.ativo ? '' : 'opacity-50'}`}>
                <span className="flex-1">
                  <b>{a.nome}</b> <span className="text-slate-400">— {a.cargo}</span>
                  {!a.usuario_id && <span className="ml-2 text-[9px] uppercase tracking-widest text-slate-500">sem login</span>}
                </span>
                <button onClick={() => alternarAtivo(a)} disabled={busy} className="text-[9px] font-black uppercase tracking-widest text-slate-400 hover:text-white">
                  {a.ativo ? 'Ativo' : 'Inativo'}
                </button>
                <button onClick={() => setEditOutro({ id: a.id, nome: a.nome, cargo: a.cargo })} className="text-slate-500 hover:text-[#d4ff3f]" title="Editar">
                  <Pencil size={12} />
                </button>
              </div>
            )
          )}
          {editOutro ? (
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800 p-2 sm:grid-cols-[1fr_1fr_auto]">
              <input value={editOutro.nome} onChange={(e) => setEditOutro({ ...editOutro, nome: maiusc(e.target.value) })} className={inp} placeholder="Nome completo" autoFocus />
              <input value={editOutro.cargo} onChange={(e) => setEditOutro({ ...editOutro, cargo: e.target.value })} list="cargos-assin-outro" className={inp} placeholder="Cargo" />
              <datalist id="cargos-assin-outro">
                {CARGOS_SUGERIDOS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <div className="flex items-center gap-2">
                <button onClick={salvarOutro} disabled={busy} className="text-emerald-400" title="Salvar">
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                </button>
                <button onClick={() => setEditOutro(null)} className="text-slate-500" title="Cancelar">
                  <X size={14} />
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setEditOutro({ id: null, nome: '', cargo: '' })} className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-[#d4ff3f]">
              <Plus size={12} /> Incluir pessoa que assina
            </button>
          )}
        </div>
      </div>

      {msg && <p className={`text-[10px] font-bold ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{msg.t}</p>}
    </div>
  );
}
