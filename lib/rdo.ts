import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type RdoStatus = 'rascunho' | 'aguardando_responsavel' | 'enviado' | 'assinado' | 'contestado';
export type FechamentoStatus = 'rascunho' | 'enviado' | 'aprovado' | 'recusado';

export interface RdoEquipeItem {
  insumo_id: string | null;
  funcao: string;
  /** true quando veio de "+ Outra função": só essa linha permite trocar a função na lista */
  outra?: boolean;
  /** horas além da jornada normal em dia útil (cobradas com fator_extra, ex.: 1,5) */
  horas_extra?: number;
  /** horas no período noturno (cobradas com fator_noturno, ex.: 1,2) */
  horas_noturnas?: number;
  fator_extra?: number;
  fator_noturno?: number;
  /** de onde veio o valor da hora: tabela do cliente ou cadastro de insumos */
  origem_valor?: 'cliente' | 'insumo' | 'manual';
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
  /** origem do preço: locação (tabela de valores), insumo da tabela de valores ou cadastro TCPO */
  origem?: 'locacao' | 'valores' | 'tcpo' | null;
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
  periculosidade?: boolean;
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
  assinatura_cliente_cpf?: string | null;
  assinatura_cliente_codigo?: string | null;
  /** 1ª assinatura: quem elaborou o RDO */
  assinatura_elab_nome?: string | null;
  assinatura_elab_cargo?: string | null;
  assinatura_elab_em?: string | null;
  assinatura_elab_codigo?: string | null;
  /** 2ª assinatura: engenheiro responsável */
  assinatura_resp_nome?: string | null;
  assinatura_resp_cargo?: string | null;
  assinatura_resp_em?: string | null;
  assinatura_resp_codigo?: string | null;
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
  total_periculosidade?: number;
  adicional_periculosidade?: number;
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
  /** horas normais por dia útil; o que passar disso é hora extra */
  jornada_normal_horas: number;
  adicional_hora_extra: number;
  adicional_fim_semana: number;
  adicional_noturno: number;
  adicional_periculosidade: number;
}

export interface ValorHH {
  id: string;
  cliente_nome: string;
  cliente_chave: string;
  funcao: string;
  valor_hora: number;
}

export interface ValorLocacao {
  id: string;
  nome: string;
  categoria: 'ferramenta' | 'andaime' | 'equipamento';
  valor_dia: number;
  valor_quinzena: number | null;
  valor_mes: number | null;
  ativo: boolean;
}

export interface ValorInsumo {
  id: string;
  nome: string;
  unidade: string;
  valor: number;
  ativo: boolean;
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
  rdo_cliente_id: string | null;
}

/** Cliente do RDO (cadastro próprio, separado da base de Contatos). */
export interface ClienteRdo {
  id: string;
  nome: string;
  cnpj: string | null;
  telefone: string | null;
  endereco: string | null;
  observacoes: string | null;
  ativo: boolean;
}

export const CONTATO_RDO_COLS = 'id, nome, empresa, categoria, email, telefone, celular, setor, usuario_id, rdo_cliente_id';

export async function carregarClientesRdo(): Promise<ClienteRdo[]> {
  const { data, error } = await supabase.from('rdo_clientes').select('*').order('nome');
  if (error) throw error;
  return (data as ClienteRdo[]) || [];
}

/** Garante que os clientes existam no cadastro do RDO (ignora os que já existem). */
export async function garantirClientesRdo(nomes: string[]) {
  const unicos = Array.from(new Map(nomes.map((n) => maiusc(n).trim()).filter(Boolean).map((n) => [n.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), n])).values());
  if (!unicos.length) return;
  const { error } = await supabase.from('rdo_clientes').upsert(unicos.map((nome) => ({ nome })), { onConflict: 'chave', ignoreDuplicates: true });
  if (error) throw error;
}

/** Renomeia o cliente e acompanha o nome da empresa nos solicitantes ligados a ele. */
export async function renomearClienteRdo(id: string, nome: string) {
  const novo = maiusc(nome).trim();
  const { error } = await supabase.from('rdo_clientes').update({ nome: novo, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
  const { error: e2 } = await supabase.from('contatos').update({ empresa: novo }).eq('rdo_cliente_id', id);
  if (e2) throw e2;
  return novo;
}

/** Exclui o solicitante (o contato). RDOs já feitos mantêm o nome gravado. */
export async function excluirSolicitanteRdo(id: string) {
  const { error } = await supabase.from('contatos').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Exclui o cliente do cadastro do RDO. Com `comSolicitantes`, exclui também os contatos
 * ligados a ele; sem, eles ficam só na agenda de Contatos.
 */
export async function excluirClienteRdo(id: string, comSolicitantes: boolean) {
  if (comSolicitantes) {
    const { error } = await supabase.from('contatos').delete().eq('rdo_cliente_id', id);
    if (error) throw error;
  }
  const { error } = await supabase.from('rdo_clientes').delete().eq('id', id);
  if (error) throw error;
}

/** Pergunta (com confirm) como excluir um cliente. Devolve null se cancelar. */
export function confirmarExclusaoCliente(nome: string, qtdSolicitantes: number): null | { comSolicitantes: boolean } {
  if (!window.confirm(`Excluir o cliente "${nome}" do cadastro do RDO?\n\nOs RDOs já feitos continuam com o nome gravado.`)) return null;
  if (!qtdSolicitantes) return { comSolicitantes: false };
  const tudo = window.confirm(
    `Este cliente tem ${qtdSolicitantes} solicitante(s).\n\nOK = excluir também os solicitantes\nCancelar = manter os solicitantes na agenda de Contatos`
  );
  return { comSolicitantes: tudo };
}

/** Texto de confirmação para excluir um solicitante. */
export const textoExcluirSolicitante = (nome: string, temAcesso: boolean) =>
  `Excluir o solicitante "${nome}"?\n\nEle sai do RDO e da agenda de Contatos. Os RDOs já feitos continuam com o nome gravado.` +
  (temAcesso ? '\n\nAtenção: ele tem acesso ao portal do cliente e deixará de ver e assinar os RDOs.' : '');

/**
 * Atualiza o e-mail de login (portal do cliente) para ficar igual ao do solicitante.
 * Devolve um aviso quando não foi possível (ex.: usuário sem permissão de administrador).
 */
export async function sincronizarEmailLogin(usuarioId: string, email: string): Promise<string | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return 'Sessão expirada: o e-mail de login não foi alterado.';
    const res = await fetch('/api/admin/update-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ id: usuarioId, email: email.trim() }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body?.error) {
      return `O cadastro foi salvo, mas o e-mail de login do portal não mudou: ${body?.error || 'só administradores podem alterar logins'}. Ajuste em Configurações › Usuários.`;
    }
    return null;
  } catch {
    return 'O cadastro foi salvo, mas não foi possível atualizar o e-mail de login do portal.';
  }
}

/** Salva nome, e-mail e celular do solicitante e, se ele tem acesso ao portal, o e-mail de login. */
export async function salvarSolicitanteRdo(
  c: { id: string; usuario_id: string | null; email: string | null },
  dados: { nome: string; email: string; celular: string }
): Promise<string | null> {
  const { error } = await supabase
    .from('contatos')
    .update({ nome: maiusc(dados.nome).trim(), email: dados.email.trim(), celular: dados.celular.trim() })
    .eq('id', c.id);
  if (error) throw error;
  const mudou = dados.email.trim().toLowerCase() !== (c.email || '').trim().toLowerCase();
  if (c.usuario_id && mudou && dados.email.trim()) return sincronizarEmailLogin(c.usuario_id, dados.email);
  return null;
}

export const erroClienteDuplicado = (err: unknown) =>
  /rdo_clientes_chave_uk|duplicate key/i.test(err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : '')
    ? 'Já existe um cliente do RDO com esse nome.'
    : null;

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
  aguardando_responsavel: 'Aguardando engenheiro',
  enviado: 'Aguardando cliente',
  assinado: 'Assinado pelo cliente',
  contestado: 'Contestado',
};

export const RDO_STATUS_STYLE: Record<RdoStatus, string> = {
  rascunho: 'bg-slate-800 text-slate-300 border-slate-700',
  aguardando_responsavel: 'bg-sky-500/10 text-sky-400 border-sky-500/30',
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
export const FUNCOES_PADRAO = ['Encarregado', 'Oficial', 'Ajudante', 'Serralheiro', 'Telhadista', 'Técnico Seg.', 'Alpinista N1', 'Alpinista N2'];

/** Funções da tabela de valores HH (colunas da planilha VALORES). */
export const FUNCOES_TABELA_HH = ['Encarregado', 'Oficial', 'Ajudante', 'Serralheiro / Telhadista', 'Téc. Segurança', 'Alpinista N1', 'Alpinista N2'];

/** Função do RDO → coluna da tabela de valores HH. */
export function funcaoTabelaHH(funcao: string) {
  const f = funcaoPadraoDe(funcao) || funcao;
  if (f === 'Serralheiro' || f === 'Telhadista') return 'Serralheiro / Telhadista';
  if (f === 'Técnico Seg.') return 'Téc. Segurança';
  return f;
}

/** Palavras usadas para achar cada função no cadastro de insumos de mão de obra. */
const FUNCAO_PALAVRAS: Record<string, string[]> = {
  'Encarregado': ['encarregado'],
  'Oficial': ['oficial'],
  'Ajudante': ['ajudante', 'servente'],
  'Serralheiro': ['serralheiro'],
  'Técnico Seg.': ['tecnico de seguranca', 'tecnico seguranca', 'tecnico seg', 'tec. seg', 'tec seg', 'seguranca do trabalho', 'tst'],
  'Telhadista': ['telhadista'],
  'Alpinista N1': ['alpinista n1', 'alpinista nivel 1', 'alpinista 1'],
  'Alpinista N2': ['alpinista n2', 'alpinista nivel 2', 'alpinista 2'],
};

/** Mesma regra da função rdo_chave do banco: maiúsculas, sem acento, espaços simples. */
export const chaveNome = (v: string | null | undefined) =>
  (v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

/** Texto em maiúsculas (padrão do RDO). */
export const maiusc = (v: string) => (v || '').toLocaleUpperCase('pt-BR');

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

/** Minutos do diurno (já sem o intervalo) e do noturno, separados. */
export function minutosPorPeriodo(
  rdo: Pick<Rdo, 'hora_entrada' | 'hora_saida' | 'intervalo_inicio' | 'intervalo_fim'> & Partial<Pick<Rdo, 'noturno_inicio' | 'noturno_fim'>>
) {
  const total = minutosTrabalhados(rdo);
  const noturno = duracao(rdo.noturno_inicio, rdo.noturno_fim);
  return { diurno: Math.max(total - noturno, 0), noturno };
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

const n = (v: unknown) => Number(v) || 0;

/** Total de horas da linha (normais + extras + noturnas) × quantidade de pessoas. */
export const equipeTotalHoras = (e: RdoEquipeItem) => n(e.quantidade) * (n(e.horas) + n(e.horas_extra) + n(e.horas_noturnas));

/** Partes cobradas de uma linha de mão de obra (mesma regra de rdo_total_mao_obra no banco). */
export function equipePartes(e: RdoEquipeItem) {
  const q = n(e.quantidade);
  const v = n(e.valor_unit);
  const fe = e.fator_extra ?? 1;
  const fn = e.fator_noturno ?? 1;
  const partes: { tipo: 'normal' | 'extra' | 'noturno'; horas: number; valor_unit: number; total: number }[] = [];
  if (n(e.horas) > 0 || (n(e.horas_extra) === 0 && n(e.horas_noturnas) === 0))
    partes.push({ tipo: 'normal', horas: n(e.horas), valor_unit: v, total: round2(q * n(e.horas) * v) });
  if (n(e.horas_extra) > 0) partes.push({ tipo: 'extra', horas: n(e.horas_extra), valor_unit: round2(v * fe), total: round2(q * n(e.horas_extra) * v * fe) });
  if (n(e.horas_noturnas) > 0)
    partes.push({ tipo: 'noturno', horas: n(e.horas_noturnas), valor_unit: round2(v * fn), total: round2(q * n(e.horas_noturnas) * v * fn) });
  return partes;
}

export const equipeValor = (e: RdoEquipeItem) => round2(equipePartes(e).reduce((acc, p) => acc + p.total, 0));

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
const diaDaSemanaNum = (dataIso: string) => (dataIso ? toDate(dataIso).getDay() : 1);

/** Sábado, domingo ou feriado. */
export const isFimDeSemana = (dataIso: string, feriado: boolean) => {
  const d = diaDaSemanaNum(dataIso);
  return feriado || d === 0 || d === 6;
};

/**
 * Valor do homem-hora pelo cadastro de insumos (quando o cliente não tem tabela própria):
 * dia útil = preço normal; sábado = preço de sábado; domingo ou feriado = preço de domingo/feriado.
 */
export function precoPorDia(insumo: InsumoRdo, dataIso: string, feriado: boolean) {
  const dia = diaDaSemanaNum(dataIso);
  if ((feriado || dia === 0) && insumo.preco_domingo_feriado) return Number(insumo.preco_domingo_feriado);
  if (dia === 6 && insumo.preco_sabado) return Number(insumo.preco_sabado);
  return Number(insumo.preco_unitario) || 0;
}

/** Valor da hora pela tabela do cliente: sábado, domingo e feriado com o adicional de fim de semana (+100%). */
export function valorHoraCliente(valorBase: number, dataIso: string, feriado: boolean, cfg: Pick<RdoConfig, 'adicional_fim_semana'>) {
  return round2(valorBase * (isFimDeSemana(dataIso, feriado) ? 1 + cfg.adicional_fim_semana / 100 : 1));
}

/** Procura o valor da hora do cliente para a função. */
export function acharValorHH(tabela: ValorHH[], cliente: string, funcao: string) {
  const chave = chaveNome(cliente);
  const coluna = funcaoTabelaHH(funcao);
  return tabela.find((v) => v.cliente_chave === chave && v.funcao === coluna) || null;
}

/**
 * Divide as horas do dia: em dia útil, o que passa da jornada normal é hora extra;
 * no fim de semana/feriado não há hora extra (tudo já vale +100%).
 */
export function dividirHoras(minDiurno: number, minNoturno: number, dataIso: string, feriado: boolean, jornadaNormalHoras: number) {
  const diurno = Math.round((minDiurno / 60) * 100) / 100;
  const noturno = Math.round((minNoturno / 60) * 100) / 100;
  if (isFimDeSemana(dataIso, feriado)) return { horas: diurno, horas_extra: 0, horas_noturnas: noturno };
  const normais = Math.min(diurno, jornadaNormalHoras);
  return { horas: normais, horas_extra: Math.round((diurno - normais) * 100) / 100, horas_noturnas: noturno };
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
    jornada_normal_horas: Number(data?.jornada_normal_horas ?? 8),
    adicional_hora_extra: Number(data?.adicional_hora_extra ?? 50),
    adicional_fim_semana: Number(data?.adicional_fim_semana ?? 100),
    adicional_noturno: Number(data?.adicional_noturno ?? 20),
    adicional_periculosidade: Number(data?.adicional_periculosidade ?? 30),
  };
}

// ---------------------------------------------------------------------------
// Assinaturas (selo padrão, sem desenho)
// ---------------------------------------------------------------------------

/** Assinante da construtora: nome e cargo que aparecem no selo. Pode não ter login (usuario_id nulo). */
export interface Assinante {
  id: string;
  usuario_id: string | null;
  nome: string;
  cargo: string;
  ativo: boolean;
}

const ASSINANTE_COLS = 'id, usuario_id, nome, cargo, ativo';

export async function carregarAssinantes(): Promise<Assinante[]> {
  const { data } = await supabase.from('rdo_assinantes').select(ASSINANTE_COLS).order('nome');
  return (data as Assinante[]) || [];
}

/** Cadastro de assinante ligado ao login atual (null se ainda não tiver). */
export async function carregarMeuAssinante(): Promise<Assinante | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase.from('rdo_assinantes').select(ASSINANTE_COLS).eq('usuario_id', auth.user.id).maybeSingle();
  return (data as Assinante) || null;
}

/** Cria ou atualiza o cadastro de assinante ligado ao login atual. */
export async function salvarMeuAssinante(nome: string, cargo: string): Promise<Assinante> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sessão expirada. Entre novamente.');
  const dados = { nome: maiusc(nome).trim(), cargo: cargo.trim(), ativo: true, updated_at: new Date().toISOString() };
  const atual = await carregarMeuAssinante();
  const q = atual
    ? supabase.from('rdo_assinantes').update(dados).eq('id', atual.id)
    : supabase.from('rdo_assinantes').insert({ ...dados, usuario_id: auth.user.id });
  const { data, error } = await q.select(ASSINANTE_COLS).single();
  if (error) throw error;
  return data as Assinante;
}

/** Cadastra um assinante sem login (ex.: técnico que só assina o RDO). */
export async function criarAssinante(nome: string, cargo: string): Promise<Assinante> {
  const { data, error } = await supabase
    .from('rdo_assinantes')
    .insert({ nome: maiusc(nome).trim(), cargo: cargo.trim() })
    .select(ASSINANTE_COLS)
    .single();
  if (error) throw error;
  return data as Assinante;
}

export async function atualizarAssinante(id: string, dados: Partial<Pick<Assinante, 'nome' | 'cargo' | 'ativo'>>) {
  const { error } = await supabase
    .from('rdo_assinantes')
    .update({ ...dados, ...(dados.nome ? { nome: maiusc(dados.nome).trim() } : {}), updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function carregarEngenheiroResponsavel(): Promise<string | null> {
  const { data } = await supabase.from('rdo_config').select('engenheiro_usuario_id').maybeSingle();
  return (data as { engenheiro_usuario_id: string | null } | null)?.engenheiro_usuario_id || null;
}

export async function salvarEngenheiroResponsavel(usuarioId: string | null) {
  const { error } = await supabase.from('rdo_config').update({ engenheiro_usuario_id: usuarioId }).eq('id', true);
  if (error) throw error;
}

export async function podeAssinarComoResponsavel(): Promise<boolean> {
  const { data, error } = await supabase.rpc('rdo_pode_assinar_responsavel');
  return !error && Boolean(data);
}

export const soDigitos = (v: string | null | undefined) => (v || '').replace(/\D/g, '');

export const mascaraCpf = (v: string) => {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
};

/** CPF parcialmente oculto para o documento: ***.982.247-** */
export const cpfOculto = (v: string | null | undefined) => {
  const d = soDigitos(v);
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : '';
};

export function cpfValido(v: string) {
  const d = soDigitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** "CARLOS EDUARDO DA SILVA" → "Carlos Eduardo da Silva" (linha da assinatura) */
export const nomeAssinatura = (nome: string | null | undefined) =>
  (nome || '')
    .toLocaleLowerCase('pt-BR')
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (i > 0 && ['da', 'de', 'do', 'das', 'dos', 'e'].includes(w) ? w : w.charAt(0).toLocaleUpperCase('pt-BR') + w.slice(1)))
    .join(' ');

export const formatDataHora = (v?: string | null) =>
  v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';

export async function carregarValoresHH(): Promise<ValorHH[]> {
  const { data } = await supabase.from('rdo_valores_hh').select('*').order('cliente_nome').order('funcao');
  return ((data as ValorHH[]) || []).map((v) => ({ ...v, valor_hora: Number(v.valor_hora) }));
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
