'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarCheck, ClipboardList, FileText, Loader2, Plus, Settings2, Table2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/utils';
import { RDO_STATUS_LABEL, RDO_STATUS_STYLE, Rdo, RdoStatus, diaDaSemana, formatData, normalizarRdo, podeAssinarComoResponsavel } from '@/lib/rdo';
import RdoCadastros from '@/components/rdo/RdoCadastros';
import { getRoleFromUser, isRdoOnlyRole } from '@/lib/navigation';

const mesAtual = () => new Date().toISOString().slice(0, 7);

export default function RdoListPage() {
  const router = useRouter();
  const [rdos, setRdos] = useState<Rdo[]>([]);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(mesAtual());
  const [cliente, setCliente] = useState('');
  const [status, setStatus] = useState<'' | RdoStatus>('');
  const [cadastros, setCadastros] = useState(false);
  // Técnico de campo (perfil Engenharia RDO): só o RDO diário
  const [tecnico, setTecnico] = useState(true);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }: { data: { user: Parameters<typeof getRoleFromUser>[0] } }) =>
      setTecnico(isRdoOnlyRole(getRoleFromUser(data.user)))
    );
  }, []);
  const [erro, setErro] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [y, m] = mes.split('-').map(Number);
    const inicio = `${mes}-01`;
    const fim = `${mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    let q = supabase.from('rdo_relatorios').select('*').order('data', { ascending: false }).order('numero', { ascending: false });
    if (mes) q = q.gte('data', inicio).lte('data', fim);
    const { data, error } = await q;
    if (error) setErro(`${error.message}. A migração do RDO (20261215180000_rdo_clientes.sql) foi aplicada no Supabase?`);
    setRdos((data || []).map(normalizarRdo));
    setLoading(false);
  }, [mes]);

  useEffect(() => {
    load();
  }, [load]);

  const clientes = useMemo(() => Array.from(new Set(rdos.map((r) => r.cliente_nome))).sort(), [rdos]);
  const filtrados = rdos.filter((r) => (!cliente || r.cliente_nome === cliente) && (!status || r.status === status));
  const total = filtrados.reduce((acc, r) => acc + r.total_geral, 0);
  const pendentes = filtrados.filter((r) => r.status === 'enviado').length;
  const [souEngenheiro, setSouEngenheiro] = useState(false);
  useEffect(() => {
    podeAssinarComoResponsavel().then(setSouEngenheiro);
  }, []);
  const paraEngenheiro = rdos.filter((r) => r.status === 'aguardando_responsavel');

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20 text-white">
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-2xl font-black italic tracking-tight">
              RDO <span className="text-[#d4ff3f]">Diário</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Relatórios diários por cliente, homem-hora e assinatura online</p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {!tecnico && (
              <>
                <button onClick={() => setCadastros(true)} className="flex items-center gap-2 rounded-2xl border border-slate-800 px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-300 hover:text-white">
                  <Settings2 size={14} /> Cadastros
                </button>
                <Link href="/rdo/valores" className="flex items-center gap-2 rounded-2xl border border-slate-800 px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-300 hover:text-white">
                  <Table2 size={14} /> Tabela de valores
                </Link>
                <Link href="/rdo/fechamentos" className="flex items-center gap-2 rounded-2xl border border-slate-800 px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-300 hover:text-white">
                  <CalendarCheck size={14} /> Fechamento mensal
                </Link>
              </>
            )}
            <Link href="/rdo/novo" className="flex items-center gap-2 rounded-2xl bg-[#d4ff3f] px-5 py-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] hover:bg-[#c4ef2f]">
              <Plus size={14} /> Novo RDO
            </Link>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-3 rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-4 sm:grid-cols-5">
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Mês</label>
            <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Cliente</label>
            <select value={cliente} onChange={(e) => setCliente(e.target.value)} className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs">
              <option value="">Todos</option>
              {clientes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Situação</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as '' | RdoStatus)} className="w-full rounded-lg border border-slate-800 bg-[#0a0a0a] px-2 py-1.5 text-xs">
              <option value="">Todas</option>
              {Object.entries(RDO_STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="rounded-2xl bg-[#0a0a0a] px-3 py-2">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Aguardando cliente</p>
            <p className="text-lg font-black text-amber-400">{pendentes}</p>
          </div>
          <div className="rounded-2xl bg-[#0a0a0a] px-3 py-2">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Total no filtro</p>
            <p className="text-lg font-black text-[#d4ff3f]">{formatCurrency(total)}</p>
          </div>
        </div>

        {souEngenheiro && paraEngenheiro.length > 0 && (
          <button
            onClick={() => setStatus('aguardando_responsavel')}
            className="mb-4 w-full rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3 text-left text-xs font-bold text-sky-300"
          >
            {paraEngenheiro.length} RDO(s) aguardando a sua assinatura como engenheiro responsável. Clique para ver.
          </button>
        )}
        {erro && <p className="mb-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-300">{erro}</p>}

        {loading ? (
          <div className="py-20 text-center">
            <Loader2 className="mx-auto animate-spin text-[#d4ff3f]" size={28} />
          </div>
        ) : filtrados.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-800 bg-[#1a1a1a] p-12 text-center">
            <ClipboardList className="mx-auto mb-4 text-slate-700" size={48} />
            <p className="font-bold text-slate-500">Nenhum RDO neste filtro.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-3xl border border-slate-800/50 bg-[#1a1a1a]">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-800/50 bg-[#0a0a0a] text-[10px] font-black uppercase tracking-widest text-slate-500">
                  <th className="px-4 py-3">Nº</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Cliente / solicitante</th>
                  <th className="px-4 py-3">Atividades</th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {filtrados.map((r) => (
                  <tr key={r.id} onClick={() => router.push(`/rdo/${r.id}`)} className="cursor-pointer hover:bg-[#0a0a0a]">
                    <td className="px-4 py-3 text-sm font-black text-[#d4ff3f]">{r.numero}</td>
                    <td className="px-4 py-3 text-xs font-bold text-slate-300">
                      {formatData(r.data)}
                      <span className="block text-[10px] text-slate-500">{diaDaSemana(r.data)}</span>
                    </td>
                    <td className="px-4 py-3 text-sm font-bold">
                      {r.cliente_nome}
                      <span className="block text-[10px] font-normal text-slate-500">{r.solicitante_nome}</span>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-400">{r.atividades.join('; ')}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-widest ${RDO_STATUS_STYLE[r.status]}`}>
                        {RDO_STATUS_LABEL[r.status]}
                      </span>
                      {r.fechamento_id && <span className="ml-2 text-[9px] font-black uppercase text-slate-500">fechado</span>}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-black">{formatCurrency(r.total_geral)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/imprimir/rdo/${r.id}`}
                        target="_blank"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-slate-400 hover:text-[#d4ff3f]"
                      >
                        <FileText size={12} /> PDF
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {cadastros && <RdoCadastros onClose={() => setCadastros(false)} />}
    </div>
  );
}
