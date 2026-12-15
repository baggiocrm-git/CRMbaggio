'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ClipboardList, Loader2, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Project, RelatorioServico } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';
import { STATUS_LABEL, STATUS_STYLE } from '@/lib/relatorios-servicos';

const formatDate = (value: string | null) =>
  value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—';

export default function RelatoriosServicosPage() {
  const { id } = useParams();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [relatorios, setRelatorios] = useState<RelatorioServico[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: projectData, error: projectError }, { data: relData, error: relError }] = await Promise.all([
        supabase.from('projetos').select('*').eq('id', id).single(),
        supabase.from('relatorios_servicos').select('*').eq('projeto_id', id).order('numero', { ascending: false }),
      ]);
      if (projectError) throw projectError;
      if (relError) throw relError;
      setProject(projectData);
      setRelatorios(relData || []);
    } catch (err) {
      console.error('Error loading service reports:', err);
      setError(err instanceof Error ? err.message : 'Erro ao carregar relatórios. A migração do banco foi aplicada?');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const numero = (relatorios.reduce((max, r) => Math.max(max, r.numero), 0) || 0) + 1;
      const hoje = new Date().toISOString().slice(0, 10);
      const { data, error: insertError } = await supabase
        .from('relatorios_servicos')
        .insert({
          projeto_id: id,
          numero,
          titulo: `Relatório nº ${numero}`,
          periodo_fim: hoje,
          cliente_nome: relatorios[0]?.cliente_nome || null,
          prazo_pagamento_dias: relatorios[0]?.prazo_pagamento_dias ?? 30,
        })
        .select()
        .single();
      if (insertError) throw insertError;
      router.push(`/projects/${id}/relatorios/${data.id}`);
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Erro ao criar relatório.';
      setError(message);
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="animate-spin text-[#d4ff3f]" size={32} />
      </div>
    );
  }

  const aprovado = relatorios.filter((r) => r.status === 'aprovado').reduce((acc, r) => acc + Number(r.total_geral || 0), 0);
  const pendente = relatorios.filter((r) => r.status === 'enviado').reduce((acc, r) => acc + Number(r.total_geral || 0), 0);

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20">
      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-center gap-4">
          <button
            onClick={() => router.push('/projects')}
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-[#1a1a1a] hover:text-white"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-black italic tracking-tight text-white">
              Relatórios de <span className="text-[#d4ff3f]">Serviços</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
              {project?.nome} · o relatório aprovado pelo cliente vale como orçamento e gera a cobrança
            </p>
          </div>
          <button
            onClick={handleCreate}
            disabled={creating}
            className="ml-auto flex items-center gap-2 rounded-2xl bg-[#d4ff3f] px-6 py-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] shadow-lg shadow-[#d4ff3f]/10 transition-all hover:bg-[#c4ef2f] disabled:opacity-50"
          >
            {creating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Novo relatório
          </button>
        </div>

        {project && project.modalidade_contratacao !== 'por_relatorio' && (
          <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs font-bold text-amber-300">
            Esta obra está na modalidade &quot;Orçamento prévio&quot;. Para trabalhar por relatório, edite a obra e mude a modalidade para &quot;Por relatório&quot;.
          </div>
        )}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-5">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Aprovado pelo cliente</p>
            <p className="mt-1 text-xl font-black text-emerald-400">{formatCurrency(aprovado)}</p>
          </div>
          <div className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-5">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Aguardando aprovação</p>
            <p className="mt-1 text-xl font-black text-amber-400">{formatCurrency(pendente)}</p>
          </div>
          <div className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-5">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Relatórios</p>
            <p className="mt-1 text-xl font-black text-white">{relatorios.length}</p>
          </div>
        </div>

        {relatorios.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-800 bg-[#1a1a1a] p-12 text-center">
            <ClipboardList className="mx-auto mb-4 text-slate-700" size={48} />
            <p className="font-bold text-slate-500">Nenhum relatório de serviços ainda.</p>
            <p className="mt-1 text-xs text-slate-600">Crie o primeiro relatório com os serviços executados no período.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-slate-800/50 bg-[#1a1a1a]">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-800/50 bg-[#0a0a0a] text-[10px] font-black uppercase tracking-widest text-slate-500">
                  <th className="px-5 py-3">Nº</th>
                  <th className="px-5 py-3">Título</th>
                  <th className="px-5 py-3">Período</th>
                  <th className="px-5 py-3">Situação</th>
                  <th className="px-5 py-3 text-right">Valor</th>
                  <th className="px-5 py-3">Cobrança</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {relatorios.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => router.push(`/projects/${id}/relatorios/${r.id}`)}
                    className="cursor-pointer transition-colors hover:bg-[#0a0a0a]"
                  >
                    <td className="px-5 py-3 text-sm font-black text-[#d4ff3f]">{r.numero}</td>
                    <td className="px-5 py-3 text-sm font-bold text-white">{r.titulo || '—'}</td>
                    <td className="px-5 py-3 text-xs font-bold text-slate-400">
                      {formatDate(r.periodo_inicio)} a {formatDate(r.periodo_fim)}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-widest ${STATUS_STYLE[r.status]}`}>
                        {STATUS_LABEL[r.status]}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right text-sm font-black text-white">{formatCurrency(Number(r.total_geral || 0))}</td>
                    <td className="px-5 py-3 text-xs font-bold text-slate-400">
                      {r.conta_receber_id ? (
                        <Link
                          href="/finances/receivables"
                          onClick={(e) => e.stopPropagation()}
                          className="text-[#d4ff3f] hover:underline"
                        >
                          {r.conta_receber_id}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {error && (
          <div className="fixed bottom-8 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-rose-500 p-4 text-white shadow-2xl">
            <AlertCircle size={20} />
            <p className="text-xs font-bold">{error}</p>
            <button onClick={() => setError(null)} className="rounded-lg p-1 text-xs font-black hover:bg-white/20">
              OK
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
