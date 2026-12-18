'use client';

import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  ClienteRdo,
  carregarClientesRdo,
  confirmarExclusaoCliente,
  erroClienteDuplicado,
  excluirClienteRdo,
  excluirSolicitanteRdo,
  maiusc,
  renomearClienteRdo,
  salvarSolicitanteRdo,
  textoExcluirSolicitante,
} from '@/lib/rdo';

type Solic = { id: string; nome: string; email: string | null; celular: string | null; usuario_id: string | null; rdo_cliente_id: string };

const mascaraTel = (v: string) => {
  const d = (v || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

const inp = 'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none';

const errMsg = (e: unknown, fb: string) =>
  erroClienteDuplicado(e) || (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : fb);

/** Cadastro de Clientes do RDO (lista própria, separada da agenda de Contatos). */
export default function ClientesRdoCadastro() {
  const [clientes, setClientes] = useState<ClienteRdo[] | null>(null);
  const [solics, setSolics] = useState<Solic[]>([]);
  const [aberto, setAberto] = useState<string | null>(null);
  const [editSolic, setEditSolic] = useState<{ s: Solic; nome: string; email: string; celular: string } | null>(null);
  const [novo, setNovo] = useState('');
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [busca, setBusca] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const load = async () => {
    try {
      const [c, { data }] = await Promise.all([
        carregarClientesRdo(),
        supabase.from('contatos').select('id, nome, email, celular, usuario_id, rdo_cliente_id').not('rdo_cliente_id', 'is', null).order('nome'),
      ]);
      setClientes(c);
      setSolics((data as Solic[]) || []);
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

  const doCliente = (id: string) => solics.filter((x) => x.rdo_cliente_id === id);

  const excluir = (c: ClienteRdo) => {
    const escolha = confirmarExclusaoCliente(c.nome, doCliente(c.id).length);
    if (!escolha) return;
    executar(
      () => excluirClienteRdo(c.id, escolha.comSolicitantes),
      escolha.comSolicitantes ? 'Cliente e solicitantes excluídos.' : 'Cliente excluído. Os solicitantes ficaram na agenda de Contatos.'
    );
  };

  const salvarSolic = async () => {
    if (!editSolic || !editSolic.nome.trim()) return;
    const { s: x, nome, email, celular } = editSolic;
    setBusy(true);
    setMsg(null);
    try {
      const aviso = await salvarSolicitanteRdo(x, { nome, email, celular });
      setEditSolic(null);
      setMsg(aviso ? { ok: false, t: aviso } : { ok: true, t: x.usuario_id ? 'Solicitante atualizado (e o login do portal).' : 'Solicitante atualizado.' });
      await load();
    } catch (e) {
      setMsg({ ok: false, t: errMsg(e, 'Erro ao salvar o solicitante.') });
    } finally {
      setBusy(false);
    }
  };

  const excluirSolic = (x: Solic) => {
    if (!window.confirm(textoExcluirSolicitante(x.nome, Boolean(x.usuario_id)))) return;
    executar(() => excluirSolicitanteRdo(x.id), 'Solicitante excluído.');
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
            <div key={c.id} className="rounded-lg bg-[#0f0f0f]">
            <div className={`flex items-center gap-2 px-3 py-1.5 ${c.ativo ? '' : 'opacity-50'}`}>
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
                  <button onClick={() => setAberto(aberto === c.id ? null : c.id)} className="flex flex-1 items-center gap-1 text-left text-xs font-bold">
                    {aberto === c.id ? <ChevronDown size={12} /> : <ChevronRight size={12} />} {c.nome}
                  </button>
                  <span className="text-[9px] text-slate-500">{doCliente(c.id).length} solicitante(s)</span>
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
            {aberto === c.id && (
              <div className="space-y-1 border-t border-slate-800/60 px-3 py-2 pl-8">
                {doCliente(c.id).length === 0 ? (
                  <p className="text-[10px] text-slate-500">Nenhum solicitante. Cadastre pelo próprio RDO.</p>
                ) : (
                  doCliente(c.id).map((x) =>
                    editSolic?.s.id === x.id ? (
                      <div key={x.id} className="grid grid-cols-1 gap-1.5 rounded-lg border border-slate-800 p-2 sm:grid-cols-[1fr_1fr_130px_auto]">
                        <input value={editSolic.nome} onChange={(e) => setEditSolic({ ...editSolic, nome: maiusc(e.target.value) })} className={inp} placeholder="Nome" autoFocus />
                        <input type="email" value={editSolic.email} onChange={(e) => setEditSolic({ ...editSolic, email: e.target.value })} className={inp} placeholder="E-mail" />
                        <input inputMode="tel" value={editSolic.celular} onChange={(e) => setEditSolic({ ...editSolic, celular: mascaraTel(e.target.value) })} className={inp} placeholder="(42) 98433-0194" />
                        <div className="flex items-center gap-2">
                          <button onClick={salvarSolic} disabled={busy || !editSolic.nome.trim()} className="text-emerald-400" title="Salvar">
                            {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                          </button>
                          <button onClick={() => setEditSolic(null)} className="text-slate-500" title="Cancelar">
                            <X size={14} />
                          </button>
                        </div>
                        {x.usuario_id && (
                          <p className="text-[9px] text-amber-400 sm:col-span-4">Tem acesso ao portal: trocar o e-mail aqui também troca o e-mail de login dele.</p>
                        )}
                      </div>
                    ) : (
                    <div key={x.id} className="flex items-center gap-2 text-[11px]">
                      <span className="flex-1">
                        {x.nome}
                        <span className="ml-2 text-[10px] text-slate-500">{x.email || 'sem e-mail'}</span>
                        {x.usuario_id && <span className="ml-2 text-[9px] font-black uppercase tracking-widest text-amber-400">portal</span>}
                      </span>
                      <button
                        onClick={() => setEditSolic({ s: x, nome: x.nome, email: x.email || '', celular: mascaraTel(x.celular || '') })}
                        className="text-slate-500 hover:text-[#d4ff3f]"
                        title="Editar nome, e-mail e celular"
                      >
                        <Pencil size={12} />
                      </button>
                      <button onClick={() => excluirSolic(x)} disabled={busy} className="text-slate-500 hover:text-rose-400" title="Excluir solicitante">
                        <Trash2 size={12} />
                      </button>
                    </div>
                    )
                  )
                )}
              </div>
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
