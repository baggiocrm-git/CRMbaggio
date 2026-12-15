'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, Loader2, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { RelatorioServico, RelatorioServicoItem } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';
import { STATUS_LABEL, STATUS_STYLE, itemTotal, unitPriceWithBdi } from '@/lib/relatorios-servicos';

const formatDate = (value: string | null) =>
  value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—';

interface Props {
  projectId: string;
  defaultSignerName?: string;
}

/** Relatórios de serviços no Portal do Cliente: o cliente aprova ou recusa. */
export default function ClientServiceReports({ projectId, defaultSignerName = '' }: Props) {
  const [relatorios, setRelatorios] = useState<RelatorioServico[]>([]);
  const [itemsByReport, setItemsByReport] = useState<Record<string, RelatorioServicoItem[]>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'aprovado' | 'recusado' | null>(null);
  const [nome, setNome] = useState(defaultSignerName);
  const [observacao, setObservacao] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from('relatorios_servicos')
      .select('*')
      .eq('projeto_id', projectId)
      .neq('status', 'rascunho')
      .order('numero', { ascending: false });
    if (loadError) {
      // Tabela ainda não criada ou sem permissão: o portal continua funcionando só com os RDOs
      console.warn('Service reports unavailable:', loadError.message);
      setRelatorios([]);
    } else {
      setRelatorios(data || []);
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setNome((current) => current || defaultSignerName);
  }, [defaultSignerName]);

  const open = async (rel: RelatorioServico) => {
    setMode(null);
    setObservacao('');
    setError(null);
    if (openId === rel.id) {
      setOpenId(null);
      return;
    }
    setOpenId(rel.id);
    if (!itemsByReport[rel.id]) {
      const { data } = await supabase.from('relatorio_servico_itens').select('*').eq('relatorio_id', rel.id).order('ordem');
      setItemsByReport((current) => ({ ...current, [rel.id]: (data as RelatorioServicoItem[]) || [] }));
    }
  };

  const decide = async (rel: RelatorioServico) => {
    if (!mode) return;
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('decidir_relatorio_servico', {
      p_relatorio_id: rel.id,
      p_decisao: mode,
      p_nome: nome,
      p_observacao: observacao || null,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setMode(null);
    await load();
  };

  if (loading) {
    return (
      <div className="py-6 text-center">
        <Loader2 className="mx-auto animate-spin text-[#d4ff3f]" size={20} />
      </div>
    );
  }

  if (relatorios.length === 0) return null;

  const pendentes = relatorios.filter((r) => r.status === 'enviado').length;

  return (
    <div className="mb-10">
      <div className="mb-4">
        <h2 className="text-2xl font-black italic tracking-tight text-white">
          Relatórios de <span className="text-[#d4ff3f]">Serviços</span>
        </h2>
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
          {pendentes > 0 ? `${pendentes} aguardando sua aprovação` : 'Serviços executados e aprovados'}
        </p>
      </div>

      <div className="space-y-3">
        {relatorios.map((rel) => {
          const items = itemsByReport[rel.id] || [];
          const isOpen = openId === rel.id;
          return (
            <div key={rel.id} className={`rounded-3xl border bg-[#1a1a1a] ${rel.status === 'enviado' ? 'border-amber-500/40' : 'border-slate-800/50'}`}>
              <button onClick={() => open(rel)} className="flex w-full items-center justify-between gap-4 p-5 text-left">
                <div className="flex items-center gap-4">
                  <div className="rounded-2xl bg-[#0a0a0a] p-3 text-[#d4ff3f]">
                    <ClipboardList size={20} />
                  </div>
                  <div>
                    <p className="text-sm font-black text-white">
                      Nº {rel.numero} · {rel.titulo}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-tight text-slate-500">
                      {formatDate(rel.periodo_inicio)} a {formatDate(rel.periodo_fim)}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-black text-white">{formatCurrency(Number(rel.total_geral || 0))}</p>
                  <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[8px] font-black uppercase tracking-widest ${STATUS_STYLE[rel.status]}`}>
                    {rel.status === 'enviado' ? 'Aguardando você' : STATUS_LABEL[rel.status]}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="space-y-4 border-t border-slate-800/50 p-5">
                  {rel.observacoes && <p className="text-xs text-slate-300">{rel.observacoes}</p>}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                          <th className="py-1 pr-2">Serviço</th>
                          <th className="px-2 py-1 text-center">Un</th>
                          <th className="px-2 py-1 text-right">Quant.</th>
                          <th className="px-2 py-1 text-right">Preço unit.</th>
                          <th className="py-1 pl-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50">
                        {items.map((item, i) => (
                          <tr key={item.id || i}>
                            <td className="py-1.5 pr-2 font-bold text-white">{item.descricao}</td>
                            <td className="px-2 py-1.5 text-center text-slate-400">{item.unidade}</td>
                            <td className="px-2 py-1.5 text-right text-slate-300">{Number(item.quantidade).toLocaleString('pt-BR')}</td>
                            <td className="px-2 py-1.5 text-right text-slate-300">{formatCurrency(unitPriceWithBdi(item))}</td>
                            <td className="py-1.5 pl-2 text-right font-black text-[#d4ff3f]">{formatCurrency(itemTotal(item))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between rounded-2xl bg-[#0a0a0a] px-4 py-3">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Total do relatório</span>
                    <span className="text-lg font-black text-[#d4ff3f]">{formatCurrency(Number(rel.total_geral || 0))}</span>
                  </div>

                  {rel.status === 'aprovado' && (
                    <p className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                      <CheckCircle2 size={14} /> Aprovado por {rel.decidido_por_nome} em{' '}
                      {rel.decidido_em ? new Date(rel.decidido_em).toLocaleString('pt-BR') : '—'}
                    </p>
                  )}
                  {rel.status === 'recusado' && (
                    <p className="text-xs font-bold text-rose-300">
                      Recusado por {rel.decidido_por_nome}: {rel.decisao_observacao}
                    </p>
                  )}

                  {rel.status === 'enviado' && (
                    <div className="space-y-3">
                      {!mode ? (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => setMode('aprovado')}
                            className="flex items-center justify-center gap-2 rounded-2xl bg-[#d4ff3f] px-4 py-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
                          >
                            <CheckCircle2 size={16} /> Aprovar
                          </button>
                          <button
                            onClick={() => setMode('recusado')}
                            className="flex items-center justify-center gap-2 rounded-2xl border border-rose-500/50 px-4 py-3 text-[10px] font-black uppercase tracking-widest text-rose-300"
                          >
                            <XCircle size={16} /> Recusar
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0a0a0a] p-4">
                          <p className="text-xs font-bold text-slate-300">
                            {mode === 'aprovado'
                              ? `Ao aprovar, você confirma os serviços acima no valor de ${formatCurrency(Number(rel.total_geral || 0))}.`
                              : 'Conte o que precisa ser corrigido. A equipe vai ajustar e reenviar.'}
                          </p>
                          <input
                            value={nome}
                            onChange={(e) => setNome(e.target.value)}
                            placeholder="Seu nome completo"
                            className="w-full rounded-xl border border-slate-800 bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none"
                          />
                          <textarea
                            rows={3}
                            value={observacao}
                            onChange={(e) => setObservacao(e.target.value)}
                            placeholder={mode === 'aprovado' ? 'Observação (opcional)' : 'Motivo da recusa'}
                            className="w-full resize-none rounded-xl border border-slate-800 bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none"
                          />
                          {error && <p className="text-xs font-bold text-rose-400">{error}</p>}
                          <div className="flex justify-end gap-2">
                            <button onClick={() => setMode(null)} className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                              Voltar
                            </button>
                            <button
                              onClick={() => decide(rel)}
                              disabled={busy || !nome.trim() || (mode === 'recusado' && !observacao.trim())}
                              className={`flex items-center gap-2 rounded-xl px-5 py-2 text-[10px] font-black uppercase tracking-widest disabled:opacity-50 ${
                                mode === 'aprovado' ? 'bg-[#d4ff3f] text-[#0a0a0a]' : 'bg-rose-500 text-white'
                              }`}
                            >
                              {busy && <Loader2 size={14} className="animate-spin" />}
                              {mode === 'aprovado' ? 'Confirmar aprovação' : 'Confirmar recusa'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
