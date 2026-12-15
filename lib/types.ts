export type ProjectStatus = 'Planejamento' | 'Em Andamento' | 'Atrasado' | 'Concluído';

/**
 * orcamento_previo: o serviço só começa com orçamento aprovado (fluxo antigo).
 * por_relatorio: o relatório de serviços executados funciona como orçamento aprovado.
 */
export type ModalidadeContratacao = 'orcamento_previo' | 'por_relatorio';

export interface TCPOItem {
  id: string;
  categoria: string;
  descricao: string;
  unidade: string;
  custo_mo: number;
  custo_mat: number;
  custo_eq: number;
  custo_sabado?: number;
  custo_domingo_feriado?: number;
  bdi_padrao: number;
  composicao?: {
    codigo?: string;
    insumo: string;
    un: string;
    coef: number;
    p_unit: number;
    p_total: number;
    tipo: 'mo' | 'mat' | 'eq';
  }[];
}

export interface Budget {
  id: string;
  projeto_id: string;
  nome: string;
  descricao?: string;
  total_mo: number;
  total_mat: number;
  total_eq: number;
  total_geral: number;
  variacao_anual?: number;
  created_at: string;
}

export interface Insumo {
  id: string;
  descricao: string;
  unidade: string;
  preco_unitario: number;
  preco_sabado?: number;
  preco_domingo_feriado?: number;
  tipo: 'mo' | 'mat' | 'eq';
}

export interface CompositionItem {
  codigo?: string;
  insumo: string;
  un: string;
  coef: number;
  p_unit: number;
  p_total: number;
  tipo: 'mo' | 'mat' | 'eq';
}

export interface BudgetItem {
  id: string;
  orcamento_id: string;
  tcpo_id: string;
  descricao_personalizada?: string;
  quantidade: number;
  unidade?: string;
  custo_unit_mo: number;
  custo_unit_mat: number;
  custo_unit_eq: number;
  bdi: number;
  observacao?: string;
  ordem: number;
  composicao?: CompositionItem[];
}

export interface RDO {
  id: string;
  projeto_id: string;
  data: string;
  clima_manha: string;
  clima_tarde: string;
  mao_de_obra: { funcao: string; quantidade: number }[];
  equipamentos: { nome: string; quantidade: number; status: string }[];
  atividades: string;
  ocorrencias: string;
  fotos: string[];
  assinatura_responsavel: string;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  nome: string;
  id_contrato?: string;
  status: ProjectStatus;
  orcamento: number;
  gasto: number;
  saldo?: number;
  liquidez: number;
  localizacao?: string;
  fase?: string;
  cliente_id?: string;
  modalidade_contratacao?: ModalidadeContratacao;
  has_rdo?: boolean;
  created_at: string;
  updated_at: string;
}

export type RelatorioServicoStatus = 'rascunho' | 'enviado' | 'aprovado' | 'recusado';

export interface RelatorioServico {
  id: string;
  projeto_id: string;
  numero: number;
  titulo: string;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  observacoes: string | null;
  cliente_nome: string | null;
  prazo_pagamento_dias: number;
  status: RelatorioServicoStatus;
  total_mo: number;
  total_mat: number;
  total_eq: number;
  total_geral: number;
  enviado_em: string | null;
  decidido_em: string | null;
  decidido_por_nome: string | null;
  decisao_observacao: string | null;
  conta_receber_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RelatorioServicoItem {
  id?: string;
  relatorio_id?: string;
  tcpo_id: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number;
  custo_unit_mo: number;
  custo_unit_mat: number;
  custo_unit_eq: number;
  bdi: number;
  composicao: CompositionItem[];
  observacao?: string | null;
  ordem: number;
}
