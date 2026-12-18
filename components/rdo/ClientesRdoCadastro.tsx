'use client';

import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ClienteRdo, carregarClientesRdo, erroClienteDuplicado, maiusc, renomearClienteRdo } from '@/lib/rdo';

const inp = 'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none';

const errMsg = (e: unknown, fb: string) =>
  erroClienteDuplicado(e) || (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : fb);

/** Cadastro de Clientes do RDO (lista própria, separada da agenda de Contatos). */
export default function ClientesRdoCadastro() {
  const [clientes, setClientes] = useState<ClienteRdo[] | null>(null);
  const [qtdSolic, setQtdSolic] = useState<Record<string, number>>({});
  const [novo, setNovo] = useState('');
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [busca, setBusca] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const load = async () => {
    try {
      const [c, { data }] = await Promise.all([
        carregarClientesRdo(),
        supabase.from('contatos').select('rdo_cliente_id').not('rdo_cliente_id', 'is', null),
      ]);
      setClientes(c);
      const q: Record<string, number> = {};
      ((data as { rdo_cliente_id: string }[]) || []).forEach((r) => (q[r.rdo_cliente_id] = (q[r.rdo_cliente_id] || 0) + 1));
      setQtdSolic(q);
    } catch (e) {
      setClientes([]);
      setMsg({ ok: false, t: `${errMsg(e, 'Erro ao carregar.')} A migração 20261218120000_rdo_cadastro_clientes.sql foi aplicada?` });
    }
  };
  useEffect(() => {
    load();
  }, []);

  const executar = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, t: ok });
      await load();
    } catch (e) {
      setMsg({ ok: false, t: errMsg(e, 'Erro ao salvar.') });
    } finally {
      setBusy(false);
    }
  };

  const adicionar = () => {
    const nome = maiusc(novo).trim();
    if (!nome) return;
    executar(async () => {
      const { error } = await supabase.from('rdo_clientes').insert({ nome });
      if (error) throw error;
      setNovo('');
    }, 'Cliente cadastrado.');
  };

  const renomear = () => {
    if (!editando?.nome.trim()) return;
    const { id, nome } = editando;
    executar(async () => {
      await renomearClienteRdo(id, nome);
      setEditando(null);
    }, 'Cliente renomeado. RDOs já emitidos mantêm o nome antigo.');
  };

  const alternar = (c: ClienteRdo) =>
    executar(async () => {
      const { error } = await supabase.from('rdo_clientes').update({ ativo: !c.ativo, updated_at: new Date().toISOString() }).eq('id', c.id);
      if (error) throw error;
    }, c.ativo ? 'Cliente desativado: não aparece mais para novos RDOs.' : 'Cliente reativado.');

  const excluir = (c: ClienteRdo) => {
    if (!window.confirm(`Excluir o cliente "${c.nome}" do cadastro do RDO?\n\nOs RDOs já feitos continuam com o nome gravado. Os solicitantes dele continuam em Contatos, mas deixam de aparecer no filtro "Clientes do RDO".`)) return;
    executar(async () => {
      const { error } = await supabase.from('rdo_clientes').delete().eq('id', c.id);
      if (error) throw error;
    }, 'Cliente excluído.');
  };

  const lista = (clientes || []).filter((c) => !busca || c.nome.toLowerCase().includes(busca.toLowerCase()));

  return (
    <div className="space-y-3 rounded-2xl border border-slate-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Clientes do RDO</p>
          <p className="text-[10px] text-slate-500">Lista própria, separada da agenda de Contatos. Os solicitantes de cada cliente aparecem em Contatos no filtro &quot;Clientes do RDO&quot;.</p>
        </div>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} className={`${inp} max-w-[180px]`} placeholder="Buscar…" />
      </div>

      <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
        {clientes === null ? (
          <Loader2 size={16} className="mx-auto animate-spin text-slate-500" />
        ) : lista.length === 0 ? (
          <p className="py-3 text-center text-[10px] text-slate-500">Nenhum cliente cadastrado.</p>
        ) : (
          lista.map((c) => (
            <div key={c.id} className={`flex items-center gap-2 rounded-lg bg-[#0f0f0f] px-3 py-1.5 ${c.ativo ? '' : 'opacity-50'}`}>
              {editando?.id === c.id ? (
                <>
                  <input
                    value={editando.nome}
                    onChange={(e) => setEditando({ ...editando, nome: maiusc(e.target.value) })}
                    onKeyDown={(e) => e.key === 'Enter' && renomear()}
                    className={inp}
                    autoFocus
                  />
                  <button onClick={renomear} disabled={busy} className="text-emerald-400" title="Salvar">
                    <Check size={14} />
                  </button>
                  <button onClick={() => setEditando(null)} className="text-slate-500" title="Cancelar">
                    <X size={14} />
                  </button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-xs font-bold">{c.nome}</span>
                  <span className="text-[9px] text-slate-500">{qtdSolic[c.id] || 0} solicitante(s)</span>
                  <button onClick={() => alternar(c)} disabled={busy} className="text-[9px] font-black uppercase tracking-widest text-slate-400 hover:text-white">
                    {c.ativo ? 'Ativo' : 'Inativo'}
                  </button>
                  <button onClick={() => setEditando({ id: c.id, nome: c.nome })} className="text-slate-500 hover:text-[#d4ff3f]" title="Renomear">
                    <Pencil size={13} />
                  </button>
                  <button onClick={() => excluir(c)} disabled={busy} className="text-slate-500 hover:text-rose-400" title="Excluir">
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          ))
        )}
      </div>

      <div className="flex gap-2">
        <input value={novo} onChange={(e) => setNovo(maiusc(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && adicionar()} className={inp} placeholder="Novo cliente do RDO" />
        <button onClick={adicionar} disabled={busy || !novo.trim()} className="flex items-center gap-1 rounded-lg bg-[#d4ff3f] px-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50">
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Incluir
        </button>
      </div>
      {msg && <p className={`text-[10px] font-bold ${msg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{msg.t}</p>}
    </div>
  );
}
