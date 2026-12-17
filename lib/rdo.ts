import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type RdoStatus = 'rascunho' | 'enviado' | 'assinado' | 'contestado';
export type FechamentoStatus = 'rascunho' | 'enviado' | 'aprovado' | 'recusado';

export interface RdoEquipeItem {
  insumo_id: string | null;
  funcao: string;
  /** true quando veio de "+ Outra função": só essa linha permite trocar a função na lista */
  outra?: boolean;
  quantidade: number;
  horas: number;
  valor_unit: number;
}

export interface RdoMaterialItem {
  insumo_id: string | null;
  tipo: 'eq' | 'mat';
  descricao: string;
  quantidade: number;
  unidade: string;
  valor_unit: number;
  nota_fiscal?: string | null;
}

export interface Rdo {
  id: string;
  numero: string;
  cliente_nome: string;
  solicitante_id: string | null;
  solicitante_nome: string | null;
  setor: string | null;
  local: string | null;
  data: string;
  feriado: boolean;
  hora_entrada: string | null;
  hora_saida: string | null;
  intervalo_inicio: string | null;
  intervalo_fim: string | null;
  noturno_inicio: string | null;
  noturno_fim: string | null;
  clima_manha_tempo: string | null;
  clima_manha_condicao: string | null;
  clima_tarde_tempo: string | null;
  clima_tarde_condicao: string | null;
  equipe: RdoEquipeItem[];
  atividades: string[];
  comentarios: string | null;
  materiais: RdoMaterialItem[];
  taxa_adm_percent: number;
  fotos: string[];
  total_mao_obra: number;
  total_materiais: number;
  total_geral: number;
  status: RdoStatus;
  assinatura_empresa_nome: string | null;
  assinatura_empresa_img: string | null;
  assinatura_empresa_em: string | null;
  enviado_em: string | null;
  assinatura_cliente_nome: string | null;
  assinatura_cliente_img: string | null;
  assinatura_cliente_em: string | null;
  contestacao: string | null;
  fechamento_id: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RdoFechamento {
  id: string;
  numero: string;
  cliente_nome: string;
  solicitante_id: string | null;
  solicitante_nome: string | null;
  setor: string | null;
  competencia: string;
  status: FechamentoStatus;
  total_mao_obra: number;
  total_materiais: number;
  total_geral: number;
  prazo_pagamento_dias: number;
  observacoes: string | null;
  enviado_em: string | null;
  decidido_em: string | null;
  decidido_por_nome: string | null;
  assinatura_img: string | null;
  decisao_observacao: string | null;
  conta_receber_id: string | null;
  created_at?: string;
}

export interface OpcaoClima {
  id: string;
  tipo: 'tempo' | 'condicao';
  nome: string;
  icone: string | null;
  ordem: number;
  ativo: boolean;
}

export interface RdoConfig {
  taxa_adm_percent: number;
  responsavel_nome: string;
  responsavel_cargo: string;
}

export interface ContatoCliente {
  id: string;
  nome: string;
  empresa: string;
  categoria: string | null;
  email: string | null;
  telefone: string | null;
  celular: string | null;
  setor: string | null;
  usuario_id: string | null;
}

export interface InsumoRdo {
  id: string;
  descricao: string;
  unidade: string;
  preco_unitario: number;
  preco_sabado?: number | null;
  preco_domingo_feriado?: number | null;
  tipo: 'mo' | 'mat' | 'eq';
}

// ---------------------------------------------------------------------------
// Rótulos
// ---------------------------------------------------------------------------

export const RDO_STATUS_LABEL: Record<RdoStatus, string> = {
  rascunho: 'Rascunho',
  enviado: 'Aguardando assinatura',
  assinado: 'Assinado pelo cliente',
  contestado: 'Contestado',
};

export const RDO_STATUS_STYLE: Record<RdoStatus, string> = {
  rascunho: 'bg-slate-800 text-slate-300 border-slate-700',
  enviado: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  assinado: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  contestado: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
};

export const FECH_STATUS_LABEL: Record<FechamentoStatus, string> = {
  rascunho: 'Rascunho',
  enviado: 'Aguardando aprovação',
  aprovado: 'Aprovado · cobrança gerada',
  recusado: 'Recusado',
};

export const FECH_STATUS_STYLE: Record<FechamentoStatus, string> = {
  rascunho: 'bg-slate-800 text-slate-300 border-slate-700',
  enviado: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  aprovado: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  recusado: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
};

export const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Funções mais usadas, na ordem do modelo. */
export const FUNCOES_PADRAO = ['Encarregado', 'Oficial', 'Ajudante', 'Serralheiro', 'Técnico Seg.', 'Telhadista'];

/** Palavras usadas para achar cada função no cadastro de insumos de mão de obra. */
const FUNCAO_PALAVRAS: Record<string, string[]> = {
  'Encarregado': ['encarregado'],
  'Oficial': ['oficial'],
  'Ajudante': ['ajudante', 'servente'],
  'Serralheiro': ['serralheiro'],
  'Técnico Seg.': ['tecnico de seguranca', 'tecnico seguranca', 'tecnico seg', 'tec. seg', 'tec seg', 'seguranca do trabalho', 'tst'],
  'Telhadista': ['telhadista'],
};

export const semAcento = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Nome da coluna padrão (Encarregado, Oficial…) de uma função gravada no RDO, ou null. */
export function funcaoPadraoDe(funcao: string) {
  if (!funcao) return null;
  return FUNCOES_PADRAO.find((f) => f === funcao || acharInsumoFuncao(f, [{ descricao: funcao }])) || null;
}

/** Encontra o insumo de mão de obra de uma função padrão (sem depender de acento ou abreviação). */
export function acharInsumoFuncao<T extends { descricao: string }>(funcao: string, insumos: T[]): T | undefined {
  const palavras = FUNCAO_PALAVRAS[funcao] || [semAcento(funcao)];
  const desc = (i: T) => semAcento(i.descricao);
  // 1º: descrição começa com a palavra; 2º: contém a palavra
  for (const p of palavras) {
    const achou = insumos.find((i) => desc(i).startsWith(p));
    if (achou) return achou;
  }
  for (const p of palavras) {
    const achou = insumos.find((i) => (p.length <= 3 ? desc(i).split(/[^a-z]+/).includes(p) : desc(i).includes(p)));
    if (achou) return achou;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Datas e horas
// ---------------------------------------------------------------------------

const toDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);

export const diaDaSemana = (iso: string | null | undefined) => (iso ? DIAS_SEMANA[toDate(iso).getDay()] : '');

export const formatData = (iso: string | null | undefined) => (iso ? toDate(iso).toLocaleDateString('pt-BR') : '');

export const mesAno = (iso: string) => {
  const d = toDate(iso);
  return `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
};

export const hhmm = (value: string | null | undefined) => (value ? value.slice(0, 5) : '');

const toMinutes = (value: string | null | undefined) => {
  if (!value) return null;
  const [h, m] = value.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

const duracao = (inicio: string | null | undefined, fim: string | null | undefined) => {
  const a = toMinutes(inicio);
  const b = toMinutes(fim);
  if (a === null || b === null) return 0;
  let d = b - a;
  if (d < 0) d += 24 * 60; // virada de dia (ex.: noturno 22:00 às 05:00)
  return d;
};

/**
 * Horas trabalhadas = diurno (entrada → saída) − intervalo + noturno.
 * Intervalo e noturno em branco não contam.
 */
export function minutosTrabalhados(
  rdo: Pick<Rdo, 'hora_entrada' | 'hora_saida' | 'intervalo_inicio' | 'intervalo_fim'> & Partial<Pick<Rdo, 'noturno_inicio' | 'noturno_fim'>>
) {
  const diurno = duracao(rdo.hora_entrada, rdo.hora_saida);
  const ii = toMinutes(rdo.intervalo_inicio);
  const fi = toMinutes(rdo.intervalo_fim);
  const intervalo = ii !== null && fi !== null && fi > ii ? fi - ii : 0;
  const noturno = duracao(rdo.noturno_inicio, rdo.noturno_fim);
  return Math.max(diurno - intervalo, 0) + noturno;
}

/** Máscara de telefone brasileiro: (42) 98433-0194 ou (42) 3333-4444. */
export function mascaraTelefone(v: string) {
  const d = (v || '').replace(/\D/g, '').slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const formatMinutos = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;

// ---------------------------------------------------------------------------
// Valores (mesma regra do banco: rdo_total_mao_obra / rdo_total_materiais)
// ---------------------------------------------------------------------------

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export const equipeTotalHoras = (e: RdoEquipeItem) => (Number(e.quantidade) || 0) * (Number(e.horas) || 0);
export const equipeValor = (e: RdoEquipeItem) => round2(equipeTotalHoras(e) * (Number(e.valor_unit) || 0));

export const materialParcial = (m: RdoMaterialItem) => round2((Number(m.quantidade) || 0) * (Number(m.valor_unit) || 0));
export const materialTaxa = (m: RdoMaterialItem, taxa: number) => round2(materialParcial(m) * (Number(taxa) || 0) / 100);
export const materialTotal = (m: RdoMaterialItem, taxa: number) => round2(materialParcial(m) + materialTaxa(m, taxa));

export function rdoTotais(rdo: Pick<Rdo, 'equipe' | 'materiais' | 'taxa_adm_percent'>) {
  const maoObra = round2((rdo.equipe || []).reduce((acc, e) => acc + equipeValor(e), 0));
  const materiais = round2((rdo.materiais || []).reduce((acc, m) => acc + materialTotal(m, rdo.taxa_adm_percent), 0));
  return { maoObra, materiais, geral: round2(maoObra + materiais) };
}

/**
 * Valor do homem-hora conforme o dia: dia útil = preço normal;
 * sábado = preço de sábado; domingo ou feriado = preço de domingo/feriado.
 */
export function precoPorDia(insumo: InsumoRdo, dataIso: string, feriado: boolean) {
  const dia = dataIso ? toDate(dataIso).getDay() : 1;
  if ((feriado || dia === 0) && insumo.preco_domingo_feriado) return Number(insumo.preco_domingo_feriado);
  if (dia === 6 && insumo.preco_sabado) return Number(insumo.preco_sabado);
  return Number(insumo.preco_unitario) || 0;
}

export const tipoDiaLabel = (dataIso: string, feriado: boolean) => {
  const dia = dataIso ? toDate(dataIso).getDay() : 1;
  if (feriado || dia === 0) return 'domingo/feriado';
  if (dia === 6) return 'sábado';
  return 'dia útil';
};

// ---------------------------------------------------------------------------
// Clima
// ---------------------------------------------------------------------------

export const CLIMA_ICONES: Record<string, string> = {
  sol: '☀️',
  nuvem: '☁️',
  chuva: '🌧️',
  tempestade: '⛈️',
  vento: '💨',
  ok: '✔️',
  alerta: '⚠️',
};

export const iconeClima = (opcoes: OpcaoClima[], tipo: 'tempo' | 'condicao', nome: string | null | undefined) => {
  if (!nome) return '';
  const op = opcoes.find((o) => o.tipo === tipo && o.nome.toLowerCase() === nome.toLowerCase());
  return op?.icone ? CLIMA_ICONES[op.icone] || '' : '';
};

// ---------------------------------------------------------------------------
// Dados auxiliares
// ---------------------------------------------------------------------------

export async function carregarConfig(): Promise<RdoConfig> {
  const { data } = await supabase.from('rdo_config').select('*').maybeSingle();
  return {
    taxa_adm_percent: Number(data?.taxa_adm_percent ?? 56),
    responsavel_nome: data?.responsavel_nome || '',
    responsavel_cargo: data?.responsavel_cargo || '',
  };
}

export async function carregarOpcoesClima(): Promise<OpcaoClima[]> {
  const { data } = await supabase.from('rdo_opcoes_clima').select('*').order('tipo').order('ordem').order('nome');
  return (data as OpcaoClima[]) || [];
}

export async function proximoNumero(dataIso: string) {
  const { data, error } = await supabase.rpc('rdo_proximo_numero', { p_data: dataIso });
  if (error) return '';
  return (data as string) || '';
}

export const normalizarRdo = (row: Record<string, unknown>): Rdo => {
  const r = row as unknown as Rdo;
  return {
    ...r,
    equipe: Array.isArray(r.equipe) ? r.equipe : [],
    materiais: Array.isArray(r.materiais) ? r.materiais : [],
    atividades: Array.isArray(r.atividades) ? r.atividades : [],
    fotos: Array.isArray(r.fotos) ? r.fotos : [],
    taxa_adm_percent: Number(r.taxa_adm_percent ?? 56),
    total_mao_obra: Number(r.total_mao_obra || 0),
    total_materiais: Number(r.total_materiais || 0),
    total_geral: Number(r.total_geral || 0),
  };
};

// ---------------------------------------------------------------------------
// E-mail pronto (mailto) com o link do portal
// ---------------------------------------------------------------------------

export function linkPortal(path: string) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}${path}`;
}

export interface EmailParams {
  para: string;
  solicitante: string;
  numero: string;
  data: string;
  link: string;
  assunto?: string;
  tipo?: 'rdo' | 'fechamento';
  valor?: string;
}

/** Assunto e texto do e-mail que leva o cliente ao portal. */
export function mensagemEmail(params: EmailParams) {
  const primeiroNome = params.solicitante.split(' ')[0] || '';
  const isFech = params.tipo === 'fechamento';
  const assunto =
    params.assunto ||
    (isFech
      ? `Fechamento mensal de RDOs ${params.numero} - aprovação`
      : `RDO ${params.numero} de ${params.data} - assinatura do cliente`);
  const corpo = [
    `Olá${primeiroNome ? `, ${primeiroNome}` : ''}.`,
    '',
    isFech
      ? `Segue o fechamento mensal ${params.numero} (${params.data})${params.valor ? `, no valor de ${params.valor}` : ''}, para sua conferência e aprovação.`
      : `Segue o Relatório Diário de Obra ${params.numero}, de ${params.data}, para sua conferência e assinatura.`,
    '',
    'Acesse pelo link abaixo com o seu login e senha:',
    params.link,
    '',
    'Qualquer dúvida, estamos à disposição.',
    '',
    'Construtora Baggio Silveira',
  ].join('\n');
  return { para: params.para, assunto, corpo, link: params.link };
}

export function mailtoRdo(params: EmailParams) {
  const m = mensagemEmail(params);
  return `mailto:${encodeURIComponent(m.para || '')}?subject=${encodeURIComponent(m.assunto)}&body=${encodeURIComponent(m.corpo)}`;
}
