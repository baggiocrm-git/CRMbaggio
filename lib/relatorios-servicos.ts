import { supabase } from '@/lib/supabase';
import {
  CompositionItem,
  RelatorioServicoItem,
  RelatorioServicoStatus,
  TCPOItem,
} from '@/lib/types';

export const STATUS_LABEL: Record<RelatorioServicoStatus, string> = {
  rascunho: 'Rascunho',
  enviado: 'Aguardando cliente',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
};

export const STATUS_STYLE: Record<RelatorioServicoStatus, string> = {
  rascunho: 'bg-slate-800 text-slate-300 border-slate-700',
  enviado: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  aprovado: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  recusado: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
};

export const isEditableStatus = (status: RelatorioServicoStatus) =>
  status === 'rascunho' || status === 'recusado';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function compositionTotals(composition: CompositionItem[]) {
  return composition.reduce(
    (acc, comp) => {
      const total = Number(comp.p_total) || 0;
      if (comp.tipo === 'mo') acc.mo += total;
      else if (comp.tipo === 'mat') acc.mat += total;
      else if (comp.tipo === 'eq') acc.eq += total;
      return acc;
    },
    { mo: 0, mat: 0, eq: 0 }
  );
}

export const unitCost = (item: Pick<RelatorioServicoItem, 'custo_unit_mo' | 'custo_unit_mat' | 'custo_unit_eq'>) =>
  (Number(item.custo_unit_mo) || 0) + (Number(item.custo_unit_mat) || 0) + (Number(item.custo_unit_eq) || 0);

export const unitPriceWithBdi = (item: RelatorioServicoItem) =>
  unitCost(item) * (1 + (Number(item.bdi) || 0) / 100);

export const itemTotal = (item: RelatorioServicoItem) =>
  unitPriceWithBdi(item) * (Number(item.quantidade) || 0);

/** Mesmo cálculo da função relatorio_servico_total no banco. */
export function reportTotals(items: RelatorioServicoItem[]) {
  const t = items.reduce(
    (acc, item) => {
      const q = Number(item.quantidade) || 0;
      acc.mo += (Number(item.custo_unit_mo) || 0) * q;
      acc.mat += (Number(item.custo_unit_mat) || 0) * q;
      acc.eq += (Number(item.custo_unit_eq) || 0) * q;
      acc.total += itemTotal(item);
      return acc;
    },
    { mo: 0, mat: 0, eq: 0, total: 0 }
  );
  return { mo: round2(t.mo), mat: round2(t.mat), eq: round2(t.eq), total: round2(t.total) };
}

/** Recalcula p_total e os custos unitários do item a partir da composição. */
export function applyComposition(item: RelatorioServicoItem, composition: CompositionItem[]): RelatorioServicoItem {
  const normalized = composition.map((comp) => ({
    ...comp,
    p_total: (Number(comp.coef) || 0) * (Number(comp.p_unit) || 0),
  }));
  const totals = compositionTotals(normalized);
  return {
    ...item,
    composicao: normalized,
    custo_unit_mo: totals.mo,
    custo_unit_mat: totals.mat,
    custo_unit_eq: totals.eq,
  };
}

// ---------------------------------------------------------------------------
// Referência TCPO (com preços atuais de tcpo_insumos)
// ---------------------------------------------------------------------------

export interface TcpoReference {
  item: TCPOItem;
  composicao: CompositionItem[];
  custo_mo: number;
  custo_mat: number;
  custo_eq: number;
}

/** Busca os itens TCPO e aplica os preços atuais dos insumos, igual ao orçamento. */
export async function fetchTcpoReferences(ids: string[]): Promise<Map<string, TcpoReference>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map = new Map<string, TcpoReference>();
  if (unique.length === 0) return map;

  const { data: tcpoItems, error } = await supabase.from('tcpo_itens').select('*').in('id', unique);
  if (error) throw error;

  const codes = Array.from(
    new Set(
      (tcpoItems || []).flatMap((t: TCPOItem) => (t.composicao || []).map((c) => c.codigo).filter(Boolean) as string[])
    )
  );

  const priceMap = new Map<string, number>();
  if (codes.length > 0) {
    const { data: insumos } = await supabase.from('tcpo_insumos').select('id, preco_unitario').in('id', codes);
    (insumos || []).forEach((i: { id: string; preco_unitario: number }) => priceMap.set(i.id, Number(i.preco_unitario)));
  }

  (tcpoItems || []).forEach((t: TCPOItem) => {
    const composicao = (t.composicao || []).map((c) => {
      const live = c.codigo ? priceMap.get(c.codigo) : undefined;
      const p_unit = typeof live === 'number' && !Number.isNaN(live) ? live : Number(c.p_unit) || 0;
      return { ...c, p_unit, p_total: (Number(c.coef) || 0) * p_unit };
    });
    const totals = compositionTotals(composicao);
    map.set(t.id, {
      item: t,
      composicao,
      custo_mo: composicao.length ? totals.mo : Number(t.custo_mo) || 0,
      custo_mat: composicao.length ? totals.mat : Number(t.custo_mat) || 0,
      custo_eq: composicao.length ? totals.eq : Number(t.custo_eq) || 0,
    });
  });

  return map;
}

export function itemFromTcpo(ref: TcpoReference, ordem: number): RelatorioServicoItem {
  return {
    tcpo_id: ref.item.id,
    descricao: ref.item.descricao,
    unidade: ref.item.unidade,
    quantidade: 1,
    custo_unit_mo: ref.custo_mo,
    custo_unit_mat: ref.custo_mat,
    custo_unit_eq: ref.custo_eq,
    bdi: 0,
    composicao: ref.composicao.map((c) => ({ ...c })),
    ordem,
  };
}

// ---------------------------------------------------------------------------
// Confronto: item digitado x TCPO
// ---------------------------------------------------------------------------

export type CompositionDiffKind = 'coef' | 'preco' | 'adicionado' | 'removido';

export interface CompositionDiff {
  kind: CompositionDiffKind;
  insumo: string;
  codigo?: string;
  manual?: CompositionItem;
  tcpo?: CompositionItem;
}

export interface TcpoComparison {
  status: 'sem_tcpo' | 'nao_encontrado' | 'igual' | 'diferente';
  diffs: CompositionDiff[];
  /** Diferença do custo unitário (sem BDI): manual - TCPO */
  deltaUnit: number;
  tcpoUnit: number;
}

const EPS = 0.005;
const keyOf = (c: CompositionItem) => (c.codigo ? `c:${c.codigo}` : `n:${c.insumo.trim().toLowerCase()}|${c.tipo}`);

export function compareWithTcpo(item: RelatorioServicoItem, ref: TcpoReference | undefined): TcpoComparison {
  if (!item.tcpo_id) return { status: 'sem_tcpo', diffs: [], deltaUnit: 0, tcpoUnit: 0 };
  if (!ref) return { status: 'nao_encontrado', diffs: [], deltaUnit: 0, tcpoUnit: 0 };

  const tcpoUnit = ref.custo_mo + ref.custo_mat + ref.custo_eq;
  const deltaUnit = unitCost(item) - tcpoUnit;
  const diffs: CompositionDiff[] = [];

  const tcpoByKey = new Map(ref.composicao.map((c) => [keyOf(c), c]));
  const manualKeys = new Set<string>();

  (item.composicao || []).forEach((m) => {
    const key = keyOf(m);
    manualKeys.add(key);
    const t = tcpoByKey.get(key);
    if (!t) {
      diffs.push({ kind: 'adicionado', insumo: m.insumo, codigo: m.codigo, manual: m });
      return;
    }
    if (Math.abs((Number(m.coef) || 0) - (Number(t.coef) || 0)) > 0.00005) {
      diffs.push({ kind: 'coef', insumo: m.insumo, codigo: m.codigo, manual: m, tcpo: t });
    }
    if (Math.abs((Number(m.p_unit) || 0) - (Number(t.p_unit) || 0)) > EPS) {
      diffs.push({ kind: 'preco', insumo: m.insumo, codigo: m.codigo, manual: m, tcpo: t });
    }
  });

  ref.composicao.forEach((t) => {
    if (!manualKeys.has(keyOf(t))) diffs.push({ kind: 'removido', insumo: t.insumo, codigo: t.codigo, tcpo: t });
  });

  // Item sem composição: compara só os custos unitários
  const differs = diffs.length > 0 || Math.abs(deltaUnit) > EPS;
  return { status: differs ? 'diferente' : 'igual', diffs, deltaUnit, tcpoUnit };
}

/**
 * Grava a composição do item como nova referência na TCPO:
 * atualiza tcpo_itens (composição e custos) e os preços dos insumos alterados.
 * Afeta todos os orçamentos e relatórios futuros que usarem este código.
 */
export async function updateTcpoFromItem(item: RelatorioServicoItem, comparison: TcpoComparison) {
  if (!item.tcpo_id) throw new Error('Item sem código TCPO.');

  const totals = item.composicao.length
    ? compositionTotals(item.composicao)
    : { mo: item.custo_unit_mo, mat: item.custo_unit_mat, eq: item.custo_unit_eq };

  const tcpoPayload: Record<string, unknown> = {
    custo_mo: round2(totals.mo),
    custo_mat: round2(totals.mat),
    custo_eq: round2(totals.eq),
  };
  if (item.composicao.length) tcpoPayload.composicao = item.composicao;

  const { error } = await supabase.from('tcpo_itens').update(tcpoPayload).eq('id', item.tcpo_id);
  if (error) throw error;

  const priceUpdates = comparison.diffs.filter((d) => d.kind === 'preco' && d.codigo && d.manual);
  for (const diff of priceUpdates) {
    const { error: insumoError } = await supabase
      .from('tcpo_insumos')
      .update({ preco_unitario: diff.manual!.p_unit })
      .eq('id', diff.codigo!);
    if (insumoError) throw insumoError;
  }

  return { insumosAtualizados: priceUpdates.length };
}

export const describeDiff = (d: CompositionDiff, fmt: (v: number) => string) => {
  switch (d.kind) {
    case 'coef':
      return `${d.insumo}: consumo ${d.tcpo?.coef} → ${d.manual?.coef}`;
    case 'preco':
      return `${d.insumo}: preço ${fmt(Number(d.tcpo?.p_unit) || 0)} → ${fmt(Number(d.manual?.p_unit) || 0)}`;
    case 'adicionado':
      return `${d.insumo}: incluído (não está na TCPO)`;
    case 'removido':
      return `${d.insumo}: retirado (está na TCPO)`;
  }
};
