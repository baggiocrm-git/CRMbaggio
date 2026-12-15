'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useTCPOSearch } from '@/hooks/useTCPOSearch';
import { CompositionItem, Project, RelatorioServico, RelatorioServicoItem, TCPOItem } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';
import {
  STATUS_LABEL,
  STATUS_STYLE,
  TcpoReference,
  applyComposition,
  compareWithTcpo,
  describeDiff,
  fetchTcpoReferences,
  isEditableStatus,
  itemFromTcpo,
  itemTotal,
  reportTotals,
  unitCost,
  unitPriceWithBdi,
  updateTcpoFromItem,
} from '@/lib/relatorios-servicos';

const inputCls =
  'w-full bg-[#0a0a0a] border border-slate-800/50 rounded-lg px-2 py-1 text-xs text-white outline-none focus:ring-1 focus:ring-[#d4ff3f]/30 disabled:opacity-60';

const errorMessage = (err: unknown, fallback: string) =>
  err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : fallback;

const num = (value: string) => {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
};

export default function RelatorioServicoEditorPage() {
  const { id, relatorioId } = useParams();
  const router = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [relatorio, setRelatorio] = useState<RelatorioServico | null>(null);
  const [items, setItems] = useState<RelatorioServicoItem[]>([]);
  const [tcpoRefs, setTcpoRefs] = useState<Map<string, TcpoReference>>(new Map());
  const [pagadores, setPagadores] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [decision, setDecision] = useState<{ decisao: 'aprovado' | 'recusado'; nome: string; observacao: string }>({
    decisao: 'aprovado',
    nome: '',
    observacao: '',
  });
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { query, setQuery, suggestions, loading: searchLoading, clearSuggestions } = useTCPOSearch({ limit: 8 });

  const editable = relatorio ? isEditableStatus(relatorio.status) : false;
  const totals = useMemo(() => reportTotals(items), [items]);
  const comparisons = useMemo(
    () => items.map((item) => compareWithTcpo(item, item.tcpo_id ? tcpoRefs.get(item.tcpo_id) : undefined)),
    [items, tcpoRefs]
  );
  const divergentes = comparisons.filter((c) => c.status === 'diferente').length;

  const notify = (type: 'ok' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), type === 'ok' ? 3500 : 7000);
  };

  const refreshTcpo = useCallback(async (list: RelatorioServicoItem[]) => {
    const ids = list.map((i) => i.tcpo_id).filter(Boolean) as string[];
    try {
      setTcpoRefs(await fetchTcpoReferences(ids));
    } catch (err) {
      console.error('Error loading TCPO references:', err);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, relRes, itemsRes, payersRes] = await Promise.all([
        supabase.from('projetos').select('*').eq('id', id).single(),
        supabase.from('relatorios_servicos').select('*').eq('id', relatorioId).single(),
        supabase.from('relatorio_servico_itens').select('*').eq('relatorio_id', relatorioId).order('ordem'),
        supabase.from('contas_receber_pagadores').select('nome').order('nome'),
      ]);
      if (projRes.error) throw projRes.error;
      if (relRes.error) throw relRes.error;
      if (itemsRes.error) throw itemsRes.error;

      const loadedItems: RelatorioServicoItem[] = (itemsRes.data || []).map((i: RelatorioServicoItem) => ({
        ...i,
        quantidade: Number(i.quantidade) || 0,
        custo_unit_mo: Number(i.custo_unit_mo) || 0,
        custo_unit_mat: Number(i.custo_unit_mat) || 0,
        custo_unit_eq: Number(i.custo_unit_eq) || 0,
        bdi: Number(i.bdi) || 0,
        composicao: Array.isArray(i.composicao) ? i.composicao : [],
      }));

      setProject(projRes.data);
      setRelatorio(relRes.data);
      setItems(loadedItems);
      setPagadores(((payersRes.data as { nome: string }[] | null) || []).map((p) => p.nome));
      setDirty(false);
      await refreshTcpo(loadedItems);
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao carregar o relatório.'));
    } finally {
      setLoading(false);
    }
  }, [id, relatorioId, refreshTcpo]);

  useEffect(() => {
    if (id && relatorioId) load();
  }, [id, relatorioId, load]);

  // ------------------------------------------------------------------ edição
  const updateHeader = (patch: Partial<RelatorioServico>) => {
    setRelatorio((current) => (current ? { ...current, ...patch } : current));
    setDirty(true);
  };

  const updateItem = (index: number, patch: Partial<RelatorioServicoItem>) => {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    setDirty(true);
  };

  const updateComposition = (index: number, compIndex: number, patch: Partial<CompositionItem>) => {
    setItems((current) =>
      current.map((item, i) => {
        if (i !== index) return item;
        const composicao = item.composicao.map((c, ci) => (ci === compIndex ? { ...c, ...patch } : c));
        return applyComposition(item, composicao);
      })
    );
    setDirty(true);
  };

  const removeComposition = (index: number, compIndex: number) => {
    setItems((current) =>
      current.map((item, i) => (i === index ? applyComposition(item, item.composicao.filter((_, ci) => ci !== compIndex)) : item))
    );
    setDirty(true);
  };

  const restoreTcpoInsumo = (index: number, comp: CompositionItem) => {
    setItems((current) =>
      current.map((item, i) => (i === index ? applyComposition(item, [...item.composicao, { ...comp }]) : item))
    );
    setDirty(true);
  };

  const addTcpoItem = async (tcpo: TCPOItem) => {
    try {
      const refs = await fetchTcpoReferences([tcpo.id]);
      const ref = refs.get(tcpo.id);
      if (!ref) return;
      setTcpoRefs((current) => new Map(current).set(tcpo.id, ref));
      setItems((current) => [...current, itemFromTcpo(ref, current.length)]);
      setDirty(true);
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao buscar o item na TCPO.'));
    }
  };

  const addManualItem = () => {
    setItems((current) => [
      ...current,
      {
        tcpo_id: null,
        descricao: '',
        unidade: 'un',
        quantidade: 1,
        custo_unit_mo: 0,
        custo_unit_mat: 0,
        custo_unit_eq: 0,
        bdi: 0,
        composicao: [],
        ordem: current.length,
      },
    ]);
    setExpanded((current) => new Set(current).add(items.length));
    setDirty(true);
  };

  const removeItem = (index: number) => {
    setItems((current) => current.filter((_, i) => i !== index));
    setExpanded(new Set());
    setDirty(true);
  };

  const toggle = (index: number) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const applyTcpoValues = (index: number) => {
    const item = items[index];
    const ref = item.tcpo_id ? tcpoRefs.get(item.tcpo_id) : undefined;
    if (!ref) return;
    setItems((current) =>
      current.map((it, i) =>
        i === index
          ? {
              ...it,
              composicao: ref.composicao.map((c) => ({ ...c })),
              custo_unit_mo: ref.custo_mo,
              custo_unit_mat: ref.custo_mat,
              custo_unit_eq: ref.custo_eq,
            }
          : it
      )
    );
    setDirty(true);
  };

  const pushItemToTcpo = async (index: number) => {
    const item = items[index];
    const comparison = comparisons[index];
    if (!item.tcpo_id || comparison.status !== 'diferente') return;
    const resumo = comparison.diffs.slice(0, 8).map((d) => `• ${describeDiff(d, formatCurrency)}`).join('\n');
    const ok = window.confirm(
      `Atualizar a composição TCPO ${item.tcpo_id} com os valores deste relatório?\n\n${resumo}${
        comparison.diffs.length > 8 ? `\n… e mais ${comparison.diffs.length - 8}` : ''
      }\n\nCusto unitário TCPO: ${formatCurrency(comparison.tcpoUnit)} → ${formatCurrency(unitCost(item))}\n\nIsso vale para todos os orçamentos e relatórios que usarem este código daqui em diante.`
    );
    if (!ok) return;
    setBusy('tcpo');
    try {
      const { insumosAtualizados } = await updateTcpoFromItem(item, comparison);
      await refreshTcpo(items);
      notify('ok', `TCPO ${item.tcpo_id} atualizada${insumosAtualizados ? ` (${insumosAtualizados} preço(s) de insumo)` : ''}.`);
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao atualizar a TCPO. Verifique se seu usuário pode alterar a base TCPO.'));
    } finally {
      setBusy(null);
    }
  };

  // ------------------------------------------------------------ persistência
  const save = async (silent = false) => {
    if (!relatorio) return false;
    if (!editable) return true;
    const semDescricao = items.findIndex((i) => !i.descricao.trim());
    if (semDescricao >= 0) {
      notify('error', `Preencha a descrição do item ${semDescricao + 1}.`);
      return false;
    }
    setBusy('save');
    try {
      const { error: headerError } = await supabase
        .from('relatorios_servicos')
        .update({
          titulo: relatorio.titulo,
          periodo_inicio: relatorio.periodo_inicio || null,
          periodo_fim: relatorio.periodo_fim || null,
          observacoes: relatorio.observacoes || null,
          cliente_nome: relatorio.cliente_nome?.trim() || null,
          prazo_pagamento_dias: Number(relatorio.prazo_pagamento_dias) || 0,
          total_mo: totals.mo,
          total_mat: totals.mat,
          total_eq: totals.eq,
          total_geral: totals.total,
        })
        .eq('id', relatorio.id);
      if (headerError) throw headerError;

      const { error: deleteError } = await supabase.from('relatorio_servico_itens').delete().eq('relatorio_id', relatorio.id);
      if (deleteError) throw deleteError;

      if (items.length > 0) {
        const payload = items.map((item, index) => ({
          relatorio_id: relatorio.id,
          tcpo_id: item.tcpo_id || null,
          descricao: item.descricao.trim(),
          unidade: item.unidade || null,
          quantidade: Number(item.quantidade) || 0,
          custo_unit_mo: Number(item.custo_unit_mo) || 0,
          custo_unit_mat: Number(item.custo_unit_mat) || 0,
          custo_unit_eq: Number(item.custo_unit_eq) || 0,
          bdi: Number(item.bdi) || 0,
          composicao: item.composicao || [],
          observacao: item.observacao || null,
          ordem: index,
        }));
        const { error: insertError } = await supabase.from('relatorio_servico_itens').insert(payload);
        if (insertError) throw insertError;
      }

      setDirty(false);
      if (!silent) notify('ok', 'Relatório salvo.');
      return true;
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao salvar o relatório.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const setStatus = async (status: 'enviado' | 'rascunho') => {
    if (!relatorio) return;
    const { error } = await supabase.from('relatorios_servicos').update({ status }).eq('id', relatorio.id);
    if (error) throw error;
  };

  const sendToClient = async () => {
    if (!relatorio) return;
    if (items.length === 0 || totals.total <= 0) {
      notify('error', 'Inclua pelo menos um serviço com valor antes de enviar.');
      return;
    }
    if (divergentes > 0) {
      const ok = window.confirm(
        `${divergentes} item(ns) estão diferentes da TCPO. Você pode atualizar a TCPO antes (botão "Atualizar TCPO" em cada item) ou enviar assim mesmo.\n\nEnviar ao cliente agora?`
      );
      if (!ok) return;
    }
    if (!(await save(true))) return;
    setBusy('send');
    try {
      await setStatus('enviado');
      notify('ok', project?.cliente_id ? 'Relatório enviado. O cliente já pode aprovar no Portal do Cliente.' : 'Relatório enviado. Esta obra não tem cliente com acesso ao portal: registre a aprovação aqui quando receber.');
      await load();
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao enviar o relatório.'));
    } finally {
      setBusy(null);
    }
  };

  const reopen = async () => {
    if (!relatorio) return;
    const ok = window.confirm(
      relatorio.status === 'enviado'
        ? 'Retirar o relatório da aprovação do cliente e voltar para rascunho?'
        : 'Voltar o relatório para rascunho para corrigir e reenviar?'
    );
    if (!ok) return;
    setBusy('reopen');
    try {
      await setStatus('rascunho');
      await load();
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao reabrir o relatório.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!relatorio || !window.confirm(`Excluir o relatório nº ${relatorio.numero}? Esta ação não pode ser desfeita.`)) return;
    setBusy('delete');
    try {
      const { error } = await supabase.from('relatorios_servicos').delete().eq('id', relatorio.id);
      if (error) throw error;
      router.push(`/projects/${id}/relatorios`);
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao excluir.'));
      setBusy(null);
    }
  };

  const registerDecision = async () => {
    if (!relatorio) return;
    setBusy('decision');
    try {
      const { error } = await supabase.rpc('decidir_relatorio_servico', {
        p_relatorio_id: relatorio.id,
        p_decisao: decision.decisao,
        p_nome: decision.nome,
        p_observacao: decision.observacao || null,
      });
      if (error) throw error;
      setDecisionOpen(false);
      notify('ok', decision.decisao === 'aprovado' ? 'Aprovação registrada e cobrança gerada no Contas a Receber.' : 'Recusa registrada.');
      await load();
    } catch (err) {
      notify('error', errorMessage(err, 'Erro ao registrar a decisão.'));
    } finally {
      setBusy(null);
    }
  };

  // -------------------------------------------------------------------- UI
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="animate-spin text-[#d4ff3f]" size={32} />
      </div>
    );
  }

  if (!relatorio) {
    return (
      <div className="p-8 text-center">
        <AlertCircle className="mx-auto mb-4 text-rose-500" size={48} />
        <h2 className="text-xl font-black text-white">Relatório não encontrado</h2>
        <Link href={`/projects/${id}/relatorios`} className="mt-4 inline-block text-[#d4ff3f] hover:underline">
          Voltar
        </Link>
        {toast && <p className="mt-4 text-xs text-rose-400">{toast.text}</p>}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-32 text-white">
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
        {/* Cabeçalho */}
        <div className="mb-6 flex flex-wrap items-center gap-4">
          <button
            onClick={() => {
              if (dirty && !window.confirm('Há alterações não salvas. Sair mesmo assim?')) return;
              router.push(`/projects/${id}/relatorios`);
            }}
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-[#1a1a1a] hover:text-white"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-black italic tracking-tight">
              Relatório de Serviços <span className="text-[#d4ff3f]">nº {relatorio.numero}</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{project?.nome}</p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-widest ${STATUS_STYLE[relatorio.status]}`}>
            {STATUS_LABEL[relatorio.status]}
          </span>
          {!editable && (
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Lock size={12} /> Edição bloqueada
            </span>
          )}
        </div>

        {relatorio.status === 'recusado' && (
          <div className="mb-6 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-rose-400">
              Recusado por {relatorio.decidido_por_nome} em {relatorio.decidido_em ? new Date(relatorio.decidido_em).toLocaleString('pt-BR') : '—'}
            </p>
            <p className="mt-1 text-sm font-bold text-rose-200">{relatorio.decisao_observacao}</p>
            <p className="mt-2 text-[10px] font-bold text-slate-400">Corrija os itens e envie novamente.</p>
          </div>
        )}

        {relatorio.status === 'aprovado' && (
          <div className="mb-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <p className="flex items-center gap-2 text-sm font-black text-emerald-300">
              <CheckCircle2 size={16} /> Aprovado por {relatorio.decidido_por_nome} em{' '}
              {relatorio.decidido_em ? new Date(relatorio.decidido_em).toLocaleString('pt-BR') : '—'}
            </p>
            <p className="mt-1 text-xs font-bold text-slate-300">
              Este relatório vale como orçamento aprovado. Cobrança gerada no Contas a Receber:{' '}
              <Link href="/finances/receivables" className="text-[#d4ff3f] hover:underline">
                {relatorio.conta_receber_id}
              </Link>
            </p>
            {relatorio.decisao_observacao && <p className="mt-1 text-xs text-slate-400">Obs.: {relatorio.decisao_observacao}</p>}
          </div>
        )}

        {/* Dados gerais */}
        <section className="mb-6 grid grid-cols-1 gap-4 rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-5 md:grid-cols-6">
          <div className="md:col-span-2">
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Título</label>
            <input disabled={!editable} value={relatorio.titulo || ''} onChange={(e) => updateHeader({ titulo: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Período de</label>
            <input disabled={!editable} type="date" value={relatorio.periodo_inicio || ''} onChange={(e) => updateHeader({ periodo_inicio: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Até</label>
            <input disabled={!editable} type="date" value={relatorio.periodo_fim || ''} onChange={(e) => updateHeader({ periodo_fim: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Pagador (Contas a Receber)</label>
            <input
              disabled={!editable}
              list="pagadores-relatorio"
              placeholder={project?.nome}
              value={relatorio.cliente_nome || ''}
              onChange={(e) => updateHeader({ cliente_nome: e.target.value })}
              className={inputCls}
            />
            <datalist id="pagadores-relatorio">
              {pagadores.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Prazo de pagamento (dias)</label>
            <input
              disabled={!editable}
              type="number"
              min={0}
              value={relatorio.prazo_pagamento_dias ?? 30}
              onChange={(e) => updateHeader({ prazo_pagamento_dias: Number(e.target.value) })}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-6">
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Observações para o cliente</label>
            <textarea
              disabled={!editable}
              rows={2}
              value={relatorio.observacoes || ''}
              onChange={(e) => updateHeader({ observacoes: e.target.value })}
              className={`${inputCls} resize-none`}
            />
          </div>
        </section>

        {/* Busca TCPO */}
        {editable && (
          <div className="relative mb-4 flex flex-col gap-3 md:flex-row">
            <div className="flex flex-1 items-center gap-3 rounded-2xl border border-slate-800/50 bg-[#1a1a1a] p-3">
              <Search className="text-slate-500" size={18} />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar serviço na TCPO (código ou descrição) para usar como base…"
                className="flex-1 border-none bg-transparent text-sm font-bold text-white outline-none placeholder:text-slate-700"
              />
              {searchLoading && <Loader2 size={16} className="animate-spin text-[#d4ff3f]" />}
            </div>
            <button
              onClick={addManualItem}
              className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800/50 bg-[#1a1a1a] px-5 py-3 text-[10px] font-black uppercase tracking-widest text-slate-300 hover:text-[#d4ff3f]"
            >
              <Plus size={14} /> Serviço sem TCPO
            </button>
            {suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-slate-800 bg-[#1a1a1a] shadow-2xl">
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    onClick={async () => {
                      await addTcpoItem(s);
                      setQuery('');
                      clearSuggestions();
                      searchInputRef.current?.focus();
                    }}
                    className="flex w-full items-center justify-between border-b border-slate-800/50 p-3 text-left last:border-none hover:bg-[#2a2a2a]"
                  >
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]">
                        {s.id} · {s.categoria}
                      </p>
                      <p className="mt-0.5 text-sm font-bold">{s.descricao}</p>
                    </div>
                    <span className="text-[10px] font-black uppercase text-slate-500">{s.unidade}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {divergentes > 0 && (
          <div className="mb-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-300">
            {divergentes} item(ns) com composição ou preço diferente da TCPO. Abra o item para confrontar e escolher entre usar a TCPO ou atualizar a TCPO com os valores de vocês.
          </div>
        )}

        {/* Itens */}
        <div className="overflow-x-auto rounded-3xl border border-slate-800/50 bg-[#1a1a1a]">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-800/50 bg-[#0a0a0a] text-[9px] font-black uppercase tracking-widest text-slate-500">
                <th className="w-8 px-3 py-2"></th>
                <th className="w-24 px-2 py-2">Código</th>
                <th className="px-2 py-2">Serviço executado</th>
                <th className="w-16 px-2 py-2 text-center">Unid.</th>
                <th className="w-24 px-2 py-2 text-center">Quant.</th>
                <th className="w-20 px-2 py-2 text-center">BDI %</th>
                <th className="w-28 px-2 py-2 text-right">Preço unit.</th>
                <th className="w-28 px-2 py-2 text-right">Total</th>
                <th className="w-32 px-2 py-2 text-center">TCPO</th>
                <th className="w-10 px-2 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {items.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-6 py-16 text-center text-sm font-bold text-slate-500">
                    Nenhum serviço lançado. Busque na TCPO ou inclua um serviço sem TCPO.
                  </td>
                </tr>
              )}
              {items.map((item, index) => {
                const cmp = comparisons[index];
                const ref = item.tcpo_id ? tcpoRefs.get(item.tcpo_id) : undefined;
                const isOpen = expanded.has(index);
                return (
                  <React.Fragment key={index}>
                    <tr className={`${isOpen ? 'bg-[#0a0a0a]' : ''} hover:bg-[#0a0a0a]`}>
                      <td className="px-3 py-1.5">
                        <button onClick={() => toggle(index)} className="text-slate-500 hover:text-[#d4ff3f]">
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </td>
                      <td className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]">{item.tcpo_id || '—'}</td>
                      <td className="min-w-[220px] px-2 py-1.5">
                        <input
                          disabled={!editable}
                          value={item.descricao}
                          placeholder="Descrição do serviço"
                          onChange={(e) => updateItem(index, { descricao: e.target.value })}
                          className="w-full border-none bg-transparent p-0 text-sm font-bold text-white outline-none disabled:opacity-80"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input disabled={!editable} value={item.unidade || ''} onChange={(e) => updateItem(index, { unidade: e.target.value })} className={`${inputCls} text-center`} />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          disabled={!editable}
                          type="number"
                          step="0.01"
                          value={item.quantidade}
                          onChange={(e) => updateItem(index, { quantidade: num(e.target.value) })}
                          className={`${inputCls} text-center`}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          disabled={!editable}
                          type="number"
                          step="0.01"
                          value={item.bdi}
                          onChange={(e) => updateItem(index, { bdi: num(e.target.value) })}
                          className={`${inputCls} text-center`}
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right text-xs font-bold">{formatCurrency(unitPriceWithBdi(item))}</td>
                      <td className="px-2 py-1.5 text-right text-sm font-black text-[#d4ff3f]">{formatCurrency(itemTotal(item))}</td>
                      <td className="px-2 py-1.5 text-center">
                        {cmp.status === 'sem_tcpo' && <span className="text-[9px] font-black uppercase text-slate-500">Sem TCPO</span>}
                        {cmp.status === 'nao_encontrado' && <span className="text-[9px] font-black uppercase text-rose-400">Código não achado</span>}
                        {cmp.status === 'igual' && <span className="text-[9px] font-black uppercase text-emerald-400">Igual à TCPO</span>}
                        {cmp.status === 'diferente' && (
                          <button onClick={() => toggle(index)} className="text-[9px] font-black uppercase text-amber-400 hover:underline">
                            Diferente ({cmp.deltaUnit > 0 ? '+' : ''}
                            {formatCurrency(cmp.deltaUnit)})
                          </button>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        {editable && (
                          <button onClick={() => removeItem(index)} className="p-1 text-slate-500 hover:text-rose-500" title="Remover">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>

                    {isOpen && (
                      <tr className="bg-[#0d0d0d]">
                        <td colSpan={10} className="px-6 py-4">
                          <div className="space-y-4 pl-6">
                            {/* Custos unitários diretos (itens sem composição) */}
                            {item.composicao.length === 0 && (
                              <div className="grid max-w-xl grid-cols-3 gap-3">
                                {(
                                  [
                                    ['custo_unit_mo', 'Mão de obra (unit.)'],
                                    ['custo_unit_mat', 'Material (unit.)'],
                                    ['custo_unit_eq', 'Equipamento (unit.)'],
                                  ] as const
                                ).map(([field, label]) => (
                                  <div key={field}>
                                    <label className="mb-1 block text-[8px] font-black uppercase tracking-widest text-slate-500">{label}</label>
                                    <input
                                      disabled={!editable}
                                      type="number"
                                      step="0.01"
                                      value={item[field]}
                                      onChange={(e) => updateItem(index, { [field]: num(e.target.value) } as Partial<RelatorioServicoItem>)}
                                      className={inputCls}
                                    />
                                    {ref && ref.composicao.length === 0 && (
                                      <p className="mt-0.5 text-[9px] text-slate-500">
                                        TCPO: {formatCurrency(field === 'custo_unit_mo' ? ref.custo_mo : field === 'custo_unit_mat' ? ref.custo_mat : ref.custo_eq)}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Composição lado a lado com a TCPO */}
                            {item.composicao.length > 0 && (
                              <table className="w-full border-collapse text-left">
                                <thead>
                                  <tr className="bg-[#1a1a1a] text-[8px] font-black uppercase tracking-widest text-slate-500">
                                    <th className="border border-slate-800 px-2 py-1">Insumo</th>
                                    <th className="w-10 border border-slate-800 px-2 py-1 text-center">Un</th>
                                    <th className="w-24 border border-slate-800 px-2 py-1 text-center">Consumo</th>
                                    <th className="w-24 border border-slate-800 px-2 py-1 text-center">P. unit</th>
                                    <th className="w-24 border border-slate-800 px-2 py-1 text-right">P. total</th>
                                    <th className="w-40 border border-slate-800 px-2 py-1 text-center">TCPO (consumo · preço)</th>
                                    <th className="w-8 border border-slate-800"></th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {item.composicao.map((comp, ci) => {
                                    const tcpoComp = ref?.composicao.find((t) =>
                                      comp.codigo ? t.codigo === comp.codigo : t.insumo === comp.insumo && t.tipo === comp.tipo
                                    );
                                    const coefDiff = tcpoComp && Math.abs((Number(comp.coef) || 0) - (Number(tcpoComp.coef) || 0)) > 0.00005;
                                    const priceDiff = tcpoComp && Math.abs((Number(comp.p_unit) || 0) - (Number(tcpoComp.p_unit) || 0)) > 0.005;
                                    return (
                                      <tr key={ci} className="text-[10px]">
                                        <td className="border border-slate-800/50 px-2 py-0.5 font-bold text-slate-300">
                                          {comp.codigo && <span className="mr-1 text-[8px] text-slate-500">{comp.codigo}</span>}
                                          {comp.insumo} <span className="ml-1 text-[7px] uppercase text-slate-600">{comp.tipo}</span>
                                        </td>
                                        <td className="border border-slate-800/50 px-2 py-0.5 text-center text-slate-500">{comp.un}</td>
                                        <td className="border border-slate-800/50 px-1 py-0.5">
                                          <input
                                            disabled={!editable}
                                            type="number"
                                            step="0.0001"
                                            value={comp.coef}
                                            onChange={(e) => updateComposition(index, ci, { coef: num(e.target.value) })}
                                            className={`w-full bg-transparent text-center font-bold outline-none ${coefDiff ? 'text-amber-400' : 'text-white'}`}
                                          />
                                        </td>
                                        <td className="border border-slate-800/50 px-1 py-0.5">
                                          <input
                                            disabled={!editable}
                                            type="number"
                                            step="0.01"
                                            value={comp.p_unit}
                                            onChange={(e) => updateComposition(index, ci, { p_unit: num(e.target.value) })}
                                            className={`w-full bg-transparent text-center font-bold outline-none ${priceDiff ? 'text-amber-400' : 'text-white'}`}
                                          />
                                        </td>
                                        <td className="border border-slate-800/50 px-2 py-0.5 text-right font-black text-[#d4ff3f]">{formatCurrency(comp.p_total)}</td>
                                        <td className="border border-slate-800/50 px-2 py-0.5 text-center text-slate-500">
                                          {tcpoComp ? `${tcpoComp.coef} · ${formatCurrency(Number(tcpoComp.p_unit) || 0)}` : item.tcpo_id ? <span className="text-amber-400">não consta</span> : '—'}
                                        </td>
                                        <td className="border border-slate-800/50 px-1 text-center">
                                          {editable && (
                                            <button onClick={() => removeComposition(index, ci)} className="text-slate-600 hover:text-rose-500" title="Retirar insumo">
                                              <Trash2 size={11} />
                                            </button>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            )}

                            {/* Confronto com a TCPO */}
                            {cmp.status === 'diferente' && (
                              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
                                <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                                  Confronto com a TCPO · custo unitário TCPO {formatCurrency(cmp.tcpoUnit)} × relatório {formatCurrency(unitCost(item))}
                                </p>
                                <ul className="mt-2 space-y-0.5 text-[11px] text-slate-300">
                                  {cmp.diffs.map((d, di) => (
                                    <li key={di} className="flex items-center gap-2">
                                      • {describeDiff(d, formatCurrency)}
                                      {d.kind === 'removido' && editable && d.tcpo && (
                                        <button onClick={() => restoreTcpoInsumo(index, d.tcpo!)} className="text-[9px] font-black uppercase text-[#d4ff3f] hover:underline">
                                          incluir de volta
                                        </button>
                                      )}
                                    </li>
                                  ))}
                                  {cmp.diffs.length === 0 && <li>• Custos unitários diferentes dos cadastrados na TCPO.</li>}
                                </ul>
                                <div className="mt-3 flex flex-wrap gap-2">
                                  {editable && (
                                    <button
                                      onClick={() => applyTcpoValues(index)}
                                      className="flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-slate-300 hover:text-white"
                                    >
                                      <RotateCcw size={12} /> Usar valores da TCPO
                                    </button>
                                  )}
                                  <button
                                    onClick={() => pushItemToTcpo(index)}
                                    disabled={busy === 'tcpo'}
                                    className="flex items-center gap-1 rounded-xl bg-amber-500/20 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
                                  >
                                    {busy === 'tcpo' ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />} Atualizar TCPO com este item
                                  </button>
                                </div>
                              </div>
                            )}
                            {cmp.status === 'sem_tcpo' && (
                              <p className="text-[10px] font-bold text-slate-500">
                                Serviço sem referência TCPO: o preço é o digitado acima. Se ele virar rotina, cadastre a composição na base TCPO para os próximos relatórios saírem iguais.
                              </p>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {editable && items.some((i) => i.tcpo_id) && (
          <button
            onClick={() => refreshTcpo(items)}
            className="mt-3 flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-slate-500 hover:text-[#d4ff3f]"
          >
            <RefreshCw size={11} /> Recarregar referência TCPO
          </button>
        )}
      </div>

      {/* Rodapé fixo */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-800/50 bg-[#111]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-6 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex gap-6 text-[9px] font-black uppercase tracking-widest text-slate-500">
            <div>
              MO <p className="text-sm text-blue-400">{formatCurrency(totals.mo)}</p>
            </div>
            <div>
              MAT <p className="text-sm text-orange-400">{formatCurrency(totals.mat)}</p>
            </div>
            <div>
              EQ <p className="text-sm text-purple-400">{formatCurrency(totals.eq)}</p>
            </div>
            <div>
              Total c/ BDI <p className="text-lg text-[#d4ff3f]">{formatCurrency(totals.total)}</p>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {editable && (
              <>
                <button onClick={remove} disabled={!!busy} className="rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-rose-500">
                  Excluir
                </button>
                <button
                  onClick={() => save()}
                  disabled={!!busy}
                  className="flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-white hover:border-[#d4ff3f]/50 disabled:opacity-50"
                >
                  {busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Salvar{dirty ? ' *' : ''}
                </button>
                <button
                  onClick={sendToClient}
                  disabled={!!busy}
                  className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] hover:bg-[#c4ef2f] disabled:opacity-50"
                >
                  {busy === 'send' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar para aprovação do cliente
                </button>
              </>
            )}
            {relatorio.status === 'enviado' && (
              <>
                <button onClick={reopen} disabled={!!busy} className="rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-white">
                  Retirar e editar
                </button>
                <button
                  onClick={() => {
                    setDecision({ decisao: 'aprovado', nome: '', observacao: '' });
                    setDecisionOpen(true);
                  }}
                  disabled={!!busy}
                  className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] hover:bg-[#c4ef2f]"
                >
                  <CheckCircle2 size={14} /> Registrar decisão do cliente
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Modal decisão (aprovação recebida fora do portal: e-mail, papel assinado…) */}
      {decisionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6">
            <h3 className="text-lg font-black">Registrar decisão do cliente</h3>
            <p className="text-xs text-slate-400">
              Use quando o cliente aprovou ou recusou fora do Portal do Cliente (e-mail, WhatsApp, documento assinado).
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['aprovado', 'recusado'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDecision((c) => ({ ...c, decisao: d }))}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-[10px] font-black uppercase tracking-widest ${
                    decision.decisao === d
                      ? d === 'aprovado'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300'
                        : 'border-rose-500 bg-rose-500/10 text-rose-300'
                      : 'border-slate-800 text-slate-400'
                  }`}
                >
                  {d === 'aprovado' ? <CheckCircle2 size={14} /> : <XCircle size={14} />} {d === 'aprovado' ? 'Aprovou' : 'Recusou'}
                </button>
              ))}
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Nome de quem decidiu (cliente)</label>
              <input value={decision.nome} onChange={(e) => setDecision((c) => ({ ...c, nome: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">
                {decision.decisao === 'recusado' ? 'Motivo da recusa (obrigatório)' : 'Observação / como foi aprovado'}
              </label>
              <textarea rows={3} value={decision.observacao} onChange={(e) => setDecision((c) => ({ ...c, observacao: e.target.value }))} className={`${inputCls} resize-none`} />
            </div>
            {decision.decisao === 'aprovado' && (
              <p className="text-[11px] font-bold text-emerald-300">
                Ao aprovar, será lançado {formatCurrency(Number(relatorio.total_geral || 0))} no Contas a Receber com vencimento em{' '}
                {relatorio.prazo_pagamento_dias} dias.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setDecisionOpen(false)} className="rounded-xl px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                Cancelar
              </button>
              <button
                onClick={registerDecision}
                disabled={busy === 'decision' || !decision.nome.trim() || (decision.decisao === 'recusado' && !decision.observacao.trim())}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {busy === 'decision' && <Loader2 size={14} className="animate-spin" />} Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl p-4 text-white shadow-2xl ${
            toast.type === 'ok' ? 'bg-emerald-600' : 'bg-rose-500'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <p className="text-xs font-bold">{toast.text}</p>
        </div>
      )}
    </div>
  );
}
