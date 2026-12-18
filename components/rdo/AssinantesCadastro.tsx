'use client';

import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, ShieldCheck, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  Assinante,
  carregarAssinantes,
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
          {todos.map((a) => (
            <option key={a.usuario_id} value={a.usuario_id}>
              {a.nome} — {a.cargo}
            </option>
          ))}
        </select>
        <p className="mt-1 text-[10px] text-slate-500">
          {admin ? 'Aparecem aqui as pessoas que já têm cadastro de assinante (o engenheiro cadastra o dele com o próprio login).' : 'Só administradores podem trocar o engenheiro responsável.'}
        </p>
      </div>

      {msg && <p className={`text-[10px] font-bold ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{msg.t}</p>}
    </div>
  );
}
