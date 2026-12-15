'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CalendarCheck, Loader2, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/utils';
import {
  FECH_STATUS_LABEL,
  FECH_STATUS_STYLE,
  RDO_STATUS_LABEL,
  Rdo,
  RdoFechamento,
  formatData,
  mesAno,
  normalizarRdo,
} from '@/lib/rdo';

const mesAnterior = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const ultimoDia = (mes: string) => {
  const [y, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
};
const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 12);

export default function FechamentosPage() {
  const router = useRouter();
  const [fechs, setFechs] = useState<RdoFechamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(mesAnterior());
  const [rdosMes, setRdosMes] = useState<Rdo[]>([]);
  const [cliente, setCliente] = useState('');
  const [solicitante, setSolicitante] = useState('');
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [numero, setNumero] = useState('');
  const [prazo, setPrazo] = useState(30);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const loadFechs = useCallback(async () => {
    const { data, error } = await supabase.from('rdo_fechamentos').select('*').order('competencia', { ascending: false }).order('created_at', { ascending: false });
    if (error) setErro(error.message);
    setFechs((data as RdoFechamento[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadFechs();
  }, [loadFechs]);

  useEffect(() => {
    supabase
      .from('rdo_relatorios')
      .select('*')
      .gte('data', `${mes}-01`)
      .lte('data', ultimoDia(mes))
      .order('data')
      .then(({ data }) => setRdosMes((data || []).map(normalizarRdo)));
  }, [mes]);

  const clientes = useMemo(() => Array.from(new Set(rdosMes.map((r) => r.cliente_nome))).sort(), [rdosMes]);
  const doCliente = rdosMes.filter((r) => r.cliente_nome === cliente);
  const solicitantes = Array.from(new Map(doCliente.map((r) => [r.solicitante_id || r.solicitante_nome || '', r.solicitante_nome || ''])).entries());
  const candidatos = doCliente.filter((r) => !solicitante || (r.solicitante_id || r.solicitante_nome) === solicitante);
  const disponiveis = candidatos.filter((r) => r.status === 'assinado' && !r.fechamento_id);
  const naoAssinados = candidatos.filter((r) => r.status !== 'assinado');
  const totalSel = disponiveis.filter((r) => selecionados.has(r.id)).reduce((a, r) => a + r.total_geral, 0);

  useEffect(() => {
    setSelecionados(new Set(disponiveis.map((r) => r.id)));
    const [y, m] = mes.split('-');
    const solNome = solicitantes.find(([k]) => k === solicitante)?.[1] || '';
    setNumero(cliente ? `F${y.slice(2)}${m}-${slug(cliente)}${solNome ? `-${slug(solNome).slice(0, 6)}` : ''}` : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente, solicitante, mes, rdosMes]);

  const criar = async () => {
    if (!cliente || selecionados.size === 0 || !numero.trim()) return;
    setBusy(true);
    setErro(null);
    try {
      const primeiro = disponiveis.find((r) => selecionados.has(r.id));
      const solNome = solicitante ? solicitantes.find(([k]) => k === solicitante)?.[1] || null : null;
      const { data, error } = await supabase
        .from('rdo_fechamentos')
        .insert({
          numero: numero.trim().toUpperCase(),
          cliente_nome: cliente,
          solicitante_id: solicitante && primeiro?.solicitante_id === solicitante ? solicitante : null,
          solicitante_nome: solNome,
          setor: solicitante ? primeiro?.setor || null : null,
          competencia: `${mes}-01`,
          prazo_pagamento_dias: prazo,
        })
        .select('id')
        .single();
      if (error) throw error;
      const ids = Array.from(selecionados);
      const { error: linkErr } = await supabase.from('rdo_relatorios').update({ fechamento_id: data.id }).in('id', ids);
      if (linkErr) throw linkErr;
      // recalcula os totais do fechamento
      await supabase.from('rdo_fechamentos').update({ observacoes: null }).eq('id', data.id);
      router.push(`/rdo/fechamentos/${data.id}`);
    } catch (err) {
      const m = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Erro ao criar fechamento.';
      setErro(m.includes('duplicate') ? 'Já existe um fechamento com este número.' : m);
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20 text-white">
      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-8 sm:px-6">
        <div className="flex items-center gap-4">
          <Link href="/rdo" className="rounded-xl p-2 text-slate-400 hover:bg-[#1a1a1a] hover:text-white">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-black italic tracking-tight">
              Fechamento <span className="text-[#d4ff3f]">Mensal</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Resumo dos RDOs assinados · aprovado pelo cliente, gera a cobrança</p>
          </div>
        </div>

        {/* Novo fechamento */}
        <section className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-5">
          <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]">Novo fechamento</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Mês</label>
              <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Cliente</label>
              <select
                value={cliente}
                onChange={(e) => {
                  setCliente(e.target.value);
                  setSolicitante('');
                }}
                className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs"
              >
                <option value="">{clientes.length ? 'Selecione…' : 'Sem RDOs no mês'}</option>
                {clientes.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Solicitante</label>
              <select value={solicitante} onChange={(e) => setSolicitante(e.target.value)} disabled={!cliente} className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs">
                <option value="">Todos do cliente</option>
                {solicitantes.map(([k, nome]) => (
                  <option key={k} value={k}>
                    {nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Nº do fechamento</label>
              <input value={numero} onChange={(e) => setNumero(e.target.value)} className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs font-black" />
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Prazo pagamento (dias)</label>
              <input type="number" min={0} value={prazo} onChange={(e) => setPrazo(Number(e.target.value))} className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs" />
            </div>
          </div>

          {cliente && (
            <div className="mt-4 space-y-2">
              {disponiveis.length === 0 && <p className="text-xs text-slate-500">Nenhum RDO assinado e ainda não fechado neste mês.</p>}
              {disponiveis.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-[#0a0a0a] px-3 py-2 text-xs">
                  <input
                    type="checkbox"
                    checked={selecionados.has(r.id)}
                    onChange={(e) => {
                      const s = new Set(selecionados);
                      if (e.target.checked) s.add(r.id);
                      else s.delete(r.id);
                      setSelecionados(s);
                    }}
                  />
                  <span className="w-20 font-black text-[#d4ff3f]">{r.numero}</span>
                  <span className="w-20 text-slate-400">{formatData(r.data)}</span>
                  <span className="flex-1 truncate">{r.atividades.join('; ')}</span>
                  <span className="font-black">{formatCurrency(r.total_geral)}</span>
                </label>
              ))}
              {naoAssinados.length > 0 && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-300">
                  {naoAssinados.length} RDO(s) do período ainda sem assinatura do cliente ficam de fora:{' '}
                  {naoAssinados.map((r) => `${r.numero} (${RDO_STATUS_LABEL[r.status].toLowerCase()})`).join(', ')}.
                </p>
              )}
              <div className="flex items-center justify-between pt-2">
                <span className="text-sm font-black">
                  {selecionados.size} RDO(s) · <span className="text-[#d4ff3f]">{formatCurrency(totalSel)}</span>
                </span>
                <button
                  onClick={criar}
                  disabled={busy || selecionados.size === 0 || !numero.trim()}
                  className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Criar fechamento
                </button>
              </div>
            </div>
          )}
          {erro && <p className="mt-3 text-xs font-bold text-rose-400">{erro}</p>}
        </section>

        {/* Lista */}
        {loading ? (
          <Loader2 className="mx-auto animate-spin text-[#d4ff3f]" />
        ) : fechs.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-800 bg-[#1a1a1a] p-10 text-center">
            <CalendarCheck className="mx-auto mb-3 text-slate-700" size={40} />
            <p className="text-sm font-bold text-slate-500">Nenhum fechamento ainda.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-3xl border border-slate-800/50 bg-[#1a1a1a]">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-800/50 bg-[#0a0a0a] text-[10px] font-black uppercase tracking-widest text-slate-500">
                  <th className="px-4 py-3">Nº</th>
                  <th className="px-4 py-3">Mês</th>
                  <th className="px-4 py-3">Cliente / solicitante</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Cobrança</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {fechs.map((f) => (
                  <tr key={f.id} onClick={() => router.push(`/rdo/fechamentos/${f.id}`)} className="cursor-pointer hover:bg-[#0a0a0a]">
                    <td className="px-4 py-3 text-sm font-black text-[#d4ff3f]">{f.numero}</td>
                    <td className="px-4 py-3 text-xs font-bold">{mesAno(f.competencia)}</td>
                    <td className="px-4 py-3 text-sm font-bold">
                      {f.cliente_nome}
                      <span className="block text-[10px] font-normal text-slate-500">{f.solicitante_nome || 'todos os solicitantes'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-widest ${FECH_STATUS_STYLE[f.status]}`}>{FECH_STATUS_LABEL[f.status]}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-black">{formatCurrency(Number(f.total_geral || 0))}</td>
                    <td className="px-4 py-3 text-xs font-bold text-slate-400">{f.conta_receber_id || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
