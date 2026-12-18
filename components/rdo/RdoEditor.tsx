'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Mail,
  PenLine,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/utils';
import {
  CONTATO_RDO_COLS,
  cpfOculto,
  podeAssinarComoResponsavel,
  salvarSolicitanteRdo,
  confirmarExclusaoCliente,
  excluirClienteRdo,
  excluirSolicitanteRdo,
  textoExcluirSolicitante,
  ClienteRdo,
  carregarClientesRdo,
  erroClienteDuplicado,
  renomearClienteRdo,
  ContatoCliente,
  FUNCOES_PADRAO,
  acharInsumoFuncao,
  acharValorHH,
  carregarValoresHH,
  dividirHoras,
  isFimDeSemana,
  maiusc,
  mascaraTelefone,
  minutosPorPeriodo,
  semAcento,
  valorHoraCliente,
  ValorHH,
  InsumoRdo,
  OpcaoClima,
  Rdo,
  RdoConfig,
  RdoEquipeItem,
  RdoMaterialItem,
  RDO_STATUS_LABEL,
  RDO_STATUS_STYLE,
  carregarConfig,
  carregarOpcoesClima,
  diaDaSemana,
  equipeTotalHoras,
  equipeValor,
  formatData,
  formatMinutos,
  linkPortal,
  mensagemEmail,
  materialParcial,
  materialTaxa,
  materialTotal,
  minutosTrabalhados,
  normalizarRdo,
  precoPorDia,
  proximoNumero,
  rdoTotais,
  tipoDiaLabel,
} from '@/lib/rdo';
import { AssinarConstrutoraModal, SeloTela } from '@/components/rdo/AssinaturaRdo';
import ClientAccess from '@/components/rdo/ClientAccess';
import SearchSelect from '@/components/rdo/SearchSelect';
import FloatingPanel from '@/components/rdo/FloatingPanel';
import { DateInputBR, NumInputBR, TimeInput24 } from '@/components/rdo/BrInputs';
import EnviarEmailModal, { EmailDraft } from '@/components/rdo/EnviarEmailModal';

// sem as setinhas de aumentar/diminuir nos campos numéricos
const inp =
  'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:ring-1 focus:ring-[#d4ff3f]/40 disabled:opacity-60 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';
const lbl = 'mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500';
const card = 'rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-5';
const secTitle = 'mb-3 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]';

const errMsg = (err: unknown, fallback: string) => {
  const m = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : fallback;
  if (m.includes('rdo_relatorios_numero_key') || m.includes('duplicate key')) return 'Já existe um RDO com este número.';
  return m;
};
const num = (v: string) => {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

type Form = Omit<Rdo, 'id' | 'total_mao_obra' | 'total_materiais' | 'total_geral'> & { id?: string };

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const vazio = (taxa: number): Form => ({
  numero: '',
  cliente_nome: '',
  solicitante_id: null,
  solicitante_nome: '',
  setor: '',
  local: '',
  data: hoje(),
  feriado: false,
  periculosidade: false,
  hora_entrada: '07:30',
  hora_saida: '17:30',
  intervalo_inicio: '',
  intervalo_fim: '',
  noturno_inicio: '',
  noturno_fim: '',
  clima_manha_tempo: 'bom',
  clima_manha_condicao: 'estável',
  clima_tarde_tempo: 'bom',
  clima_tarde_condicao: 'estável',
  equipe: [],
  atividades: [''],
  comentarios: '',
  materiais: [],
  taxa_adm_percent: taxa,
  fotos: [],
  status: 'rascunho',
  assinatura_empresa_nome: null,
  assinatura_empresa_img: null,
  assinatura_empresa_em: null,
  enviado_em: null,
  assinatura_cliente_nome: null,
  assinatura_cliente_img: null,
  assinatura_cliente_em: null,
  contestacao: null,
  fechamento_id: null,
});

export default function RdoEditor({ rdoId }: { rdoId?: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [config, setConfig] = useState<RdoConfig>({
    taxa_adm_percent: 56,
    responsavel_nome: '',
    responsavel_cargo: '',
    jornada_normal_horas: 8,
    adicional_hora_extra: 50,
    adicional_fim_semana: 100,
    adicional_noturno: 20,
    adicional_periculosidade: 30,
  });
  const [valoresHH, setValoresHH] = useState<ValorHH[]>([]);
  const [clima, setClima] = useState<OpcaoClima[]>([]);
  const [contatos, setContatos] = useState<ContatoCliente[]>([]);
  const [clientesRdo, setClientesRdo] = useState<ClienteRdo[]>([]);
  const [maoDeObra, setMaoDeObra] = useState<InsumoRdo[]>([]);
  const [locais, setLocais] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [novoContato, setNovoContato] = useState<null | {
    modo: 'cliente' | 'solicitante' | 'editar_solicitante' | 'editar_cliente';
    id?: string;
    empresaOriginal?: string;
    empresa: string;
    nome: string;
    email: string;
    celular: string;
  }>(null);
  const [assinarEtapa, setAssinarEtapa] = useState<'elab' | 'resp' | null>(null);
  const [podeResp, setPodeResp] = useState(false);
  type ResultadoBusca = { id: string; descricao: string; unidade: string; valor: number; origem: 'locacao' | 'valores' | 'tcpo' };
  const [busca, setBusca] = useState<{ index: number; termo: string; results: ResultadoBusca[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const buscaAnchorRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);

  const editable = form ? form.status === 'rascunho' || form.status === 'contestado' : false;

  const notify = (type: 'ok' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), type === 'ok' ? 4000 : 8000);
  };

  // ------------------------------------------------------------- carga
  /** Clientes do RDO (cadastro próprio) e seus solicitantes (contatos ligados a eles). */
  const carregarContatos = useCallback(async () => {
    const [cli, { data }] = await Promise.all([
      carregarClientesRdo().catch(() => [] as ClienteRdo[]),
      supabase.from('contatos').select(CONTATO_RDO_COLS).not('rdo_cliente_id', 'is', null).order('nome'),
    ]);
    setClientesRdo(cli);
    setContatos((data as ContatoCliente[]) || []);
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [cfg, opcoes, mo, , hh] = await Promise.all([
          carregarConfig(),
          carregarOpcoesClima(),
          supabase.from('tcpo_insumos').select('*').eq('tipo', 'mo').order('descricao').limit(2000),
          carregarContatos(),
          carregarValoresHH(),
        ]);
        setConfig(cfg);
        setValoresHH(hh);
        setClima(opcoes);
        setMaoDeObra((mo.data as InsumoRdo[]) || []);

        if (rdoId) {
          const { data, error } = await supabase.from('rdo_relatorios').select('*').eq('id', rdoId).single();
          if (error) throw error;
          setForm(normalizarRdo(data));
        } else {
          const base = vazio(cfg.taxa_adm_percent);
          base.numero = await proximoNumero(base.data);
          setForm(base);
        }
      } catch (err) {
        notify('error', errMsg(err, 'Erro ao carregar o RDO.'));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [rdoId, carregarContatos]);

  useEffect(() => {
    podeAssinarComoResponsavel().then(setPodeResp);
  }, []);

  // Atualiza os contatos ao voltar para a aba (ex.: e-mail do solicitante alterado em Contatos)
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') carregarContatos();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [carregarContatos]);

  // Locais já usados para este cliente
  useEffect(() => {
    const cliente = form?.cliente_nome;
    if (!cliente) return;
    supabase
      .from('rdo_relatorios')
      .select('local')
      .ilike('cliente_nome', cliente)
      .not('local', 'is', null)
      .limit(200)
      .then(({ data }) => setLocais(Array.from(new Set(((data as { local: string }[]) || []).map((d) => d.local).filter(Boolean)))));
  }, [form?.cliente_nome]);

  // ------------------------------------------------------------- derivados
  /** Só os clientes do cadastro do RDO (não usa a base de contatos telefônicos). */
  const empresas = useMemo(
    () => clientesRdo.filter((c) => c.ativo).map((c) => ({ nome: c.nome, isCliente: true })),
    [clientesRdo]
  );
  const clienteAtual = useMemo(
    () => (form?.cliente_nome ? clientesRdo.find((c) => semAcento(c.nome) === semAcento(form.cliente_nome)) || null : null),
    [clientesRdo, form?.cliente_nome]
  );

  const solicitantes = useMemo(
    () => (clienteAtual ? contatos.filter((c) => c.rdo_cliente_id === clienteAtual.id) : []),
    [contatos, clienteAtual]
  );
  const solicitante = contatos.find((c) => c.id === form?.solicitante_id) || null;

  const minutos = form ? minutosTrabalhados(form) : 0;
  const horasDia = Math.round((minutos / 60) * 100) / 100;
  const periodos = form ? minutosPorPeriodo(form) : { diurno: 0, noturno: 0 };
  const fimDeSemana = form ? isFimDeSemana(form.data, form.feriado) : false;
  const clienteTemTabela = Boolean(form?.cliente_nome) && valoresHH.some((v) => v.cliente_chave === semAcento(form?.cliente_nome || '').toUpperCase());
  const totais = form ? rdoTotais(form) : { maoObra: 0, materiais: 0, geral: 0 };
  const tempos = clima.filter((c) => c.tipo === 'tempo' && c.ativo);
  const condicoes = clima.filter((c) => c.tipo === 'condicao' && c.ativo);

  // ------------------------------------------------------------- edição
  const set = (patch: Partial<Form>) => {
    setForm((f) => (f ? { ...f, ...patch } : f));
    setDirty(true);
  };

  /**
   * Valor da hora da função: 1º tabela de valores do cliente (+100% em sábado, domingo e feriado);
   * se o cliente não tiver valor para a função, usa o cadastro de insumos de mão de obra.
   */
  const valorDaFuncao = (funcao: string, insumoId: string | null, cliente: string, data: string, feriado: boolean) => {
    const tab = acharValorHH(valoresHH, cliente, funcao);
    if (tab) return { valor: valorHoraCliente(tab.valor_hora, data, feriado, config), origem: 'cliente' as const, insumo_id: insumoId };
    const ins = (insumoId && maoDeObra.find((m) => m.id === insumoId)) || acharInsumoFuncao(funcao, maoDeObra);
    if (ins) return { valor: precoPorDia(ins, data, feriado), origem: 'insumo' as const, insumo_id: ins.id };
    return null;
  };

  const fatores = (data: string, feriado: boolean) => ({
    // hora extra só em dia útil; no fim de semana tudo já vale +100%
    fator_extra: isFimDeSemana(data, feriado) ? 1 : 1 + config.adicional_hora_extra / 100,
    fator_noturno: 1 + config.adicional_noturno / 100,
  });

  /** Recalcula valores (e a divisão normal/extra) quando muda cliente, data ou feriado. */
  const reprecificar = (equipe: RdoEquipeItem[], cliente: string, data: string, feriado: boolean) =>
    equipe.map((e) => {
      const fim = isFimDeSemana(data, feriado);
      const diurno = (Number(e.horas) || 0) + (Number(e.horas_extra) || 0);
      const horas = fim ? diurno : Math.min(diurno, config.jornada_normal_horas);
      const base = { ...e, ...fatores(data, feriado), horas, horas_extra: Math.round((diurno - horas) * 100) / 100 };
      if (e.origem_valor === 'manual') return base;
      const v = valorDaFuncao(e.funcao, e.insumo_id, cliente, data, feriado);
      return v ? { ...base, valor_unit: v.valor, origem_valor: v.origem, insumo_id: v.insumo_id } : base;
    });

  /** Horas do dia (jornada) divididas em normais, extras e noturnas. */
  const horasDoDia = (data: string, feriado: boolean) =>
    dividirHoras(periodos.diurno, periodos.noturno, data, feriado, config.jornada_normal_horas);

  const aplicarJornadaNaEquipe = () => {
    if (!form) return;
    const h = horasDoDia(form.data, form.feriado);
    set({ equipe: form.equipe.map((e) => ({ ...e, ...h, ...fatores(form.data, form.feriado) })) });
  };

  const setData = async (data: string) => {
    if (!form) return;
    const patch: Partial<Form> = { data, equipe: reprecificar(form.equipe, form.cliente_nome, data, form.feriado) };
    if (!rdoId && form.numero.slice(-2) !== data.slice(2, 4)) patch.numero = await proximoNumero(data);
    set(patch);
  };

  const setFeriado = (feriado: boolean) =>
    form && set({ feriado, equipe: reprecificar(form.equipe, form.cliente_nome, form.data, feriado) });

  const setCliente = (nome: string) => {
    if (nome === '__novo__') {
      setNovoContato({ modo: 'cliente', empresa: '', nome: '', email: '', celular: '' });
      return;
    }
    set({
      cliente_nome: nome,
      solicitante_id: null,
      solicitante_nome: '',
      setor: '',
      equipe: form ? reprecificar(form.equipe, nome, form.data, form.feriado) : [],
    });
  };

  const setSolicitante = (id: string) => {
    if (id === '__novo__') {
      setNovoContato({ modo: 'solicitante', empresa: form?.cliente_nome || '', nome: '', email: '', celular: '' });
      return;
    }
    const c = contatos.find((x) => x.id === id);
    set({ solicitante_id: c?.id || null, solicitante_nome: c?.nome || '', setor: c?.setor || '' });
  };

  const salvarContato = async () => {
    if (!novoContato) return;
    const empresa = novoContato.empresa.trim();
    const nome = novoContato.nome.trim();
    const exigeNome = novoContato.modo === 'solicitante' || novoContato.modo === 'editar_solicitante';
    if (!empresa || (exigeNome && !nome)) return;
    setBusy('contato');
    try {
      if (novoContato.modo === 'editar_cliente') {
        const atual = clientesRdo.find((c) => semAcento(c.nome) === semAcento(novoContato.empresaOriginal || ''));
        if (atual) {
          const novo = await renomearClienteRdo(atual.id, empresa);
          if (form && semAcento(form.cliente_nome) === semAcento(atual.nome) && editable) set({ cliente_nome: novo });
        } else {
          // RDO antigo com cliente fora do cadastro: cadastra com o nome informado
          const { error } = await supabase.from('rdo_clientes').insert({ nome: empresa });
          if (error) throw error;
          if (form && editable) set({ cliente_nome: empresa });
        }
        await carregarContatos();
        notify('ok', 'Cliente atualizado. RDOs já emitidos mantêm o nome antigo.');
      } else if (novoContato.modo === 'editar_solicitante' && novoContato.id) {
        const atual = contatos.find((c) => c.id === novoContato.id);
        const aviso = await salvarSolicitanteRdo(
          { id: novoContato.id, usuario_id: atual?.usuario_id || null, email: atual?.email || null },
          { nome, email: novoContato.email, celular: novoContato.celular }
        );
        await carregarContatos();
        if (form?.solicitante_id === novoContato.id && editable) set({ solicitante_nome: nome });
        if (aviso) notify('error', aviso);
        else notify('ok', atual?.usuario_id ? 'Solicitante atualizado (e o login do portal).' : 'Solicitante atualizado.');
      } else {
        // Cliente do RDO: usa o existente ou cadastra um novo
        let cliente = clientesRdo.find((c) => semAcento(c.nome) === semAcento(empresa)) || null;
        if (!cliente) {
          const { data, error } = await supabase.from('rdo_clientes').insert({ nome: empresa }).select('*').single();
          if (error) throw error;
          cliente = data as ClienteRdo;
        }
        let solic: ContatoCliente | null = null;
        if (nome) {
          const { data, error } = await supabase
            .from('contatos')
            .insert({
              // Contatos não aceita campos nulos: vão como texto vazio, igual à tela de Contatos
              empresa: cliente.nome,
              nome,
              email: novoContato.email.trim(),
              telefone: '',
              celular: novoContato.celular.trim(),
              notas: '',
              categoria: 'Cliente',
              rdo_cliente_id: cliente.id,
            })
            .select(CONTATO_RDO_COLS)
            .single();
          if (error) throw error;
          solic = data as ContatoCliente;
        }
        await carregarContatos();
        const mudouCliente = !form || semAcento(form.cliente_nome) !== semAcento(cliente.nome);
        set({
          cliente_nome: cliente.nome,
          ...(solic
            ? { solicitante_id: solic.id, solicitante_nome: solic.nome, setor: solic.setor || '' }
            : mudouCliente
              ? { solicitante_id: null, solicitante_nome: '', setor: '' }
              : {}),
          ...(mudouCliente && form ? { equipe: reprecificar(form.equipe, cliente.nome, form.data, form.feriado) } : {}),
        });
      }
      setNovoContato(null);
    } catch (err) {
      notify('error', erroClienteDuplicado(err) || errMsg(err, 'Erro ao salvar o contato.'));
    } finally {
      setBusy(null);
    }
  };

  const excluirSolicitante = async (c: ContatoCliente) => {
    if (!window.confirm(textoExcluirSolicitante(c.nome, Boolean(c.usuario_id)))) return;
    setBusy('contato');
    try {
      await excluirSolicitanteRdo(c.id);
      if (form?.solicitante_id === c.id && editable) set({ solicitante_id: null, solicitante_nome: '', setor: '' });
      await carregarContatos();
      notify('ok', 'Solicitante excluído.');
    } catch (err) {
      notify('error', errMsg(err, 'Erro ao excluir o solicitante.'));
    } finally {
      setBusy(null);
    }
  };

  const excluirCliente = async () => {
    if (!clienteAtual) return;
    const escolha = confirmarExclusaoCliente(clienteAtual.nome, solicitantes.length);
    if (!escolha) return;
    setBusy('contato');
    try {
      await excluirClienteRdo(clienteAtual.id, escolha.comSolicitantes);
      if (editable) set({ cliente_nome: '', solicitante_id: null, solicitante_nome: '', setor: '' });
      await carregarContatos();
      notify('ok', editable ? 'Cliente excluído. Escolha outro cliente para este RDO.' : 'Cliente excluído do cadastro. Este RDO mantém o nome gravado.');
    } catch (err) {
      notify('error', errMsg(err, 'Erro ao excluir o cliente.'));
    } finally {
      setBusy(null);
    }
  };

  // Equipe (mão de obra / homem-hora)
  /** Função padrão (botão) ou "Outra função" (escolhe na lista de insumos de mão de obra). */
  const addFuncao = (funcaoPadrao?: string) => {
    if (!form) return;
    const v = funcaoPadrao ? valorDaFuncao(funcaoPadrao, null, form.cliente_nome, form.data, form.feriado) : null;
    set({
      equipe: [
        ...form.equipe,
        {
          insumo_id: v?.insumo_id || null,
          funcao: funcaoPadrao || '',
          quantidade: 1,
          ...horasDoDia(form.data, form.feriado),
          ...fatores(form.data, form.feriado),
          valor_unit: v?.valor || 0,
          origem_valor: v?.origem || 'manual',
          // sem valor encontrado, libera a lista para escolher
          outra: !funcaoPadrao || !v,
        },
      ],
    });
  };
  const updEquipe = (i: number, patch: Partial<RdoEquipeItem>) =>
    form && set({ equipe: form.equipe.map((e, idx) => (idx === i ? { ...e, ...patch } : e)) });
  const escolherFuncao = (i: number, insumoId: string) => {
    if (!form) return;
    const ins = maoDeObra.find((m) => m.id === insumoId);
    if (!ins) return;
    const atual = form.equipe[i];
    // Linha de função padrão mantém o nome padrão (coluna certa no PDF e na tabela do cliente)
    const nome = atual && FUNCOES_PADRAO.includes(atual.funcao) ? atual.funcao : maiusc(ins.descricao);
    const v = valorDaFuncao(nome, ins.id, form.cliente_nome, form.data, form.feriado);
    updEquipe(i, {
      insumo_id: ins.id,
      funcao: nome,
      valor_unit: v?.valor ?? precoPorDia(ins, form.data, form.feriado),
      origem_valor: v?.origem ?? 'insumo',
    });
  };

  // Materiais / equipamentos
  const addMaterial = (tipo: 'eq' | 'mat') =>
    form &&
    set({
      materiais: [
        ...form.materiais,
        { insumo_id: null, tipo, descricao: '', quantidade: 1, unidade: tipo === 'eq' ? 'DIA' : 'UN', valor_unit: 0, nota_fiscal: null, origem: null },
      ],
    });
  const updMaterial = (i: number, patch: Partial<RdoMaterialItem>) =>
    form && set({ materiais: form.materiais.map((m, idx) => (idx === i ? { ...m, ...patch } : m)) });

  // Busca de equipamento/material: 1º tabela de valores (locação por dia ou insumos), depois cadastro TCPO
  useEffect(() => {
    if (!busca || busca.termo.trim().length < 2 || !form) return;
    const tipo = form.materiais[busca.index]?.tipo || 'eq';
    const termo = busca.termo.replace(/[,()%]/g, ' ').trim();
    const t = setTimeout(async () => {
      const [tabela, tcpo] = await Promise.all([
        tipo === 'eq'
          ? supabase.from('rdo_valores_locacao').select('id, nome, valor_dia').eq('ativo', true).ilike('nome', `%${termo}%`).limit(8)
          : supabase.from('rdo_valores_insumos').select('id, nome, unidade, valor').eq('ativo', true).ilike('nome', `%${termo}%`).limit(8),
        supabase.from('tcpo_insumos').select('*').eq('tipo', tipo).or(`descricao.ilike.%${termo}%,id.ilike.%${termo}%`).limit(6),
      ]);
      const daTabela: ResultadoBusca[] = ((tabela.data as Record<string, unknown>[]) || []).map((r) =>
        tipo === 'eq'
          ? { id: String(r.id), descricao: String(r.nome), unidade: 'DIA', valor: Number(r.valor_dia) || 0, origem: 'locacao' as const }
          : { id: String(r.id), descricao: String(r.nome), unidade: String(r.unidade || 'UN'), valor: Number(r.valor) || 0, origem: 'valores' as const }
      );
      const doTcpo: ResultadoBusca[] = ((tcpo.data as InsumoRdo[]) || []).map((r) => ({
        id: r.id,
        descricao: r.descricao,
        unidade: r.unidade,
        valor: Number(r.preco_unitario) || 0,
        origem: 'tcpo' as const,
      }));
      setBusca((b) => (b && b.termo === busca.termo ? { ...b, results: [...daTabela, ...doTcpo] } : b));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca?.termo, busca?.index]);

  // Fotos
  const enviarFotos = async (files: FileList | null) => {
    if (!files || !form) return;
    setUploading(true);
    try {
      const novas: string[] = [];
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('projeto_id', `rdo-clientes/${(form.cliente_nome || 'sem-cliente').replace(/[^a-zA-Z0-9]/g, '_')}`);
        fd.append('rdo_id', form.numero || 'novo');
        const res = await fetch('/api/rdo/photos/upload', { method: 'POST', body: fd, credentials: 'include' });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.success) throw new Error(body.error || `Falha no envio de ${file.name}`);
        novas.push(body.url);
      }
      set({ fotos: [...form.fotos, ...novas] });
    } catch (err) {
      notify('error', errMsg(err, 'Erro ao enviar fotos.'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // ------------------------------------------------------------- persistência
  const validar = () => {
    if (!form) return 'Formulário vazio.';
    if (!form.numero.trim()) return 'Informe o número do relatório.';
    if (!form.cliente_nome.trim()) return 'Escolha o cliente.';
    if (!form.solicitante_nome?.trim()) return 'Escolha o solicitante.';
    if (!form.data) return 'Informe a data do relatório.';
    if (form.equipe.some((e) => !e.funcao.trim())) return 'Escolha a função de todas as linhas de mão de obra.';
    if (form.materiais.some((m) => !m.descricao.trim())) return 'Preencha a descrição de todos os materiais/equipamentos.';
    return null;
  };

  const salvar = async (silencioso = false): Promise<string | null> => {
    if (!form) return null;
    if (!editable) return form.id || null;
    const erro = validar();
    if (erro) {
      notify('error', erro);
      return null;
    }
    setBusy('save');
    try {
      const payload = {
        numero: form.numero.trim().toUpperCase(),
        cliente_nome: form.cliente_nome.trim(),
        solicitante_id: form.solicitante_id,
        solicitante_nome: form.solicitante_nome?.trim() || null,
        setor: form.setor?.trim() || null,
        local: form.local?.trim() || null,
        data: form.data,
        feriado: form.feriado,
        hora_entrada: form.hora_entrada || null,
        hora_saida: form.hora_saida || null,
        intervalo_inicio: form.intervalo_inicio || null,
        intervalo_fim: form.intervalo_fim || null,
        noturno_inicio: form.noturno_inicio || null,
        noturno_fim: form.noturno_fim || null,
        clima_manha_tempo: form.clima_manha_tempo,
        clima_manha_condicao: form.clima_manha_condicao,
        clima_tarde_tempo: form.clima_tarde_tempo,
        clima_tarde_condicao: form.clima_tarde_condicao,
        equipe: form.equipe,
        atividades: form.atividades.map((a) => a.trim()).filter(Boolean),
        comentarios: form.comentarios?.trim() || null,
        materiais: form.materiais,
        taxa_adm_percent: form.taxa_adm_percent,
        periculosidade: Boolean(form.periculosidade),
        fotos: form.fotos,
      };
      let id = form.id;
      if (id) {
        const { error } = await supabase.from('rdo_relatorios').update(payload).eq('id', id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('rdo_relatorios').insert(payload).select('id').single();
        if (error) throw error;
        id = data.id as string;
        setForm((f) => (f ? { ...f, id } : f));
        window.history.replaceState(null, '', `/rdo/${id}`);
      }
      setDirty(false);
      if (!silencioso) notify('ok', 'RDO salvo.');
      return id || null;
    } catch (err) {
      notify('error', errMsg(err, 'Erro ao salvar o RDO.'));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const recarregar = async (id: string) => {
    const { data } = await supabase.from('rdo_relatorios').select('*').eq('id', id).single();
    if (data) setForm(normalizarRdo(data));
    setDirty(false);
  };

  /** 1ª assinatura: salva o RDO e abre o selo de quem elaborou. */
  const assinarComoElaborador = async () => {
    if (!form) return;
    if (totais.geral <= 0) {
      notify('error', 'O RDO está sem valores. Inclua mão de obra ou materiais antes de assinar.');
      return;
    }
    if (!form.solicitante_id) {
      notify('error', 'Escolha o solicitante do cliente antes de assinar: é ele quem assina por último.');
      return;
    }
    const id = await salvar(true);
    if (id) setAssinarEtapa('elab');
  };

  const confirmarAssinatura = async (assinanteId: string | null): Promise<boolean> => {
    if (!form?.id || !assinarEtapa) return false;
    const id = form.id;
    const { error } =
      assinarEtapa === 'elab'
        ? await supabase.rpc('rdo_assinar_elaborador', { p_rdo_id: id, p_assinante_id: assinanteId })
        : await supabase.rpc('rdo_assinar_responsavel', { p_rdo_id: id });
    if (error) {
      notify('error', errMsg(error, 'Erro ao assinar.'));
      return false;
    }
    await recarregar(id);
    if (assinarEtapa === 'elab') {
      notify('ok', 'RDO assinado. Agora ele aguarda a assinatura do engenheiro responsável.');
    } else {
      await abrirEmail(id);
      notify(
        'ok',
        solicitante?.usuario_id
          ? 'RDO assinado pelo engenheiro e liberado para o cliente. Escolha como mandar o e-mail com o link.'
          : 'RDO liberado para o cliente. Atenção: o solicitante ainda não tem login no portal. Crie o acesso para ele conseguir assinar.'
      );
    }
    return true;
  };

  const abrirEmail = async (id: string) => {
    if (!form) return;
    // Lê o e-mail atual do solicitante direto do cadastro
    let email = solicitante?.email || '';
    if (form.solicitante_id) {
      const { data } = await supabase.from('contatos').select('email').eq('id', form.solicitante_id).maybeSingle();
      if (data?.email) email = data.email;
    }
    setEmailDraft(
      mensagemEmail({
        para: email,
        solicitante: form.solicitante_nome || '',
        numero: form.numero,
        data: formatData(form.data),
        link: linkPortal(`/client/rdos?rdo=${id}`),
      })
    );
  };

  const salvarEmailSolicitante = async (email: string) => {
    if (!form?.solicitante_id) return;
    const { error } = await supabase.from('contatos').update({ email }).eq('id', form.solicitante_id);
    if (error) notify('error', errMsg(error, 'Erro ao salvar o e-mail.'));
    await carregarContatos();
  };

  const retirar = async () => {
    if (!form?.id || !window.confirm('Retirar o RDO da assinatura e voltar para edição? As assinaturas da construtora serão desfeitas e precisarão ser feitas de novo.')) return;
    setBusy('reopen');
    const { error } = await supabase.from('rdo_relatorios').update({ status: 'rascunho' }).eq('id', form.id);
    setBusy(null);
    if (error) notify('error', errMsg(error, 'Erro ao retirar.'));
    else await recarregar(form.id);
  };

  const excluir = async () => {
    if (!form?.id || !window.confirm(`Excluir o RDO ${form.numero}? Esta ação não pode ser desfeita.`)) return;
    const { error } = await supabase.from('rdo_relatorios').delete().eq('id', form.id);
    if (error) notify('error', errMsg(error, 'Erro ao excluir.'));
    else router.push('/rdo');
  };

  // ------------------------------------------------------------- UI
  if (loading || !form) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        {loading ? <Loader2 className="animate-spin text-[#d4ff3f]" size={32} /> : <p className="text-sm text-rose-400">{toast?.text || 'RDO não encontrado.'}</p>}
      </div>
    );
  }

  const opcoesMo = (atual: RdoEquipeItem) => {
    const lista = [...maoDeObra].sort((a, b) => a.descricao.localeCompare(b.descricao));
    if (atual.insumo_id && !lista.some((m) => m.id === atual.insumo_id)) {
      lista.unshift({ id: atual.insumo_id, descricao: atual.funcao, unidade: 'h', preco_unitario: atual.valor_unit, tipo: 'mo' });
    }
    return lista;
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-32 text-white">
      <div className="mx-auto max-w-6xl space-y-5 px-4 pt-8 sm:px-6">
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center gap-4">
          <button
            onClick={() => {
              if (dirty && !window.confirm('Há alterações não salvas. Sair mesmo assim?')) return;
              router.push('/rdo');
            }}
            className="rounded-xl p-2 text-slate-400 hover:bg-[#1a1a1a] hover:text-white"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-black italic tracking-tight">
              Relatório Diário de Obra <span className="text-[#d4ff3f]">{form.numero}</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
              {form.cliente_nome || 'Novo RDO'} {form.data && `· ${formatData(form.data)} · ${diaDaSemana(form.data)}`}
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-widest ${RDO_STATUS_STYLE[form.status]}`}>
            {RDO_STATUS_LABEL[form.status]}
          </span>
          {!editable && (
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-500">
              <Lock size={12} /> Edição bloqueada
            </span>
          )}
          {form.id && (
            <Link
              href={`/imprimir/rdo/${form.id}`}
              target="_blank"
              className="ml-auto flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-[10px] font-black uppercase tracking-widest hover:border-[#d4ff3f]/50"
            >
              <FileText size={14} /> Ver / PDF
            </Link>
          )}
        </div>

        {form.status === 'aguardando_responsavel' && (
          <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm font-bold text-sky-300">
            <Lock size={15} className="mr-2 inline" />
            Assinado por {form.assinatura_elab_nome}. Aguardando a assinatura do engenheiro responsável
            {podeResp ? ' (você).' : '.'}
          </div>
        )}
        {form.status === 'contestado' && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-rose-400">
              Contestado por {form.assinatura_cliente_nome} em {form.assinatura_cliente_em ? new Date(form.assinatura_cliente_em).toLocaleString('pt-BR') : ''}
            </p>
            <p className="mt-1 text-sm font-bold text-rose-200">{form.contestacao}</p>
            <p className="mt-1 text-[10px] text-slate-400">Corrija e assine de novo: o RDO passa outra vez pelo engenheiro antes de voltar ao cliente.</p>
          </div>
        )}
        {form.status === 'assinado' && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-bold text-emerald-300">
            <CheckCircle2 size={16} className="mr-2 inline" />
            Aceite do serviço assinado por {form.assinatura_cliente_nome} em{' '}
            {form.assinatura_cliente_em ? new Date(form.assinatura_cliente_em).toLocaleString('pt-BR') : ''}.
            {form.fechamento_id && <span className="ml-1 text-slate-300">Incluído em fechamento mensal.</span>}
          </div>
        )}

        {/* Identificação */}
        <section className={`${card} grid grid-cols-1 gap-4 md:grid-cols-4`}>
          <div className="md:col-span-2">
            <label className={lbl}>Cliente</label>
            <SearchSelect
              disabled={!editable}
              value={form.cliente_nome}
              onChange={setCliente}
              placeholder="Digite o nome do cliente…"
              className={inp}
              options={[
                ...(form.cliente_nome && !empresas.some((e) => e.nome.toLowerCase() === form.cliente_nome.toLowerCase())
                  ? [{ value: form.cliente_nome, label: form.cliente_nome }]
                  : []),
                ...empresas.map((e) => ({ value: e.nome, label: e.nome })),
              ]}
              createLabel={(t) => (t ? `Cadastrar novo cliente "${t}"` : 'Cadastrar novo cliente')}
              onCreate={(t) => setNovoContato({ modo: 'cliente', empresa: t, nome: '', email: '', celular: '' })}
            />
            {form.cliente_nome && (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setNovoContato({ modo: 'editar_cliente', empresaOriginal: form.cliente_nome, empresa: form.cliente_nome, nome: '', email: '', celular: '' })
                  }
                  className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-[#d4ff3f]"
                >
                  <Pencil size={11} /> Editar cliente
                </button>
                {clienteAtual && (
                  <button
                    type="button"
                    disabled={busy === 'contato'}
                    onClick={excluirCliente}
                    className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 size={11} /> Excluir cliente
                  </button>
                )}
              </div>
            )}
          </div>
          <div>
            <label className={lbl}>Relatório nº</label>
            <input disabled={!editable} value={form.numero} onChange={(e) => set({ numero: maiusc(e.target.value) })} className={`${inp} font-black`} placeholder="R-0001-26" />
          </div>
          <div>
            <label className={lbl}>Data do relatório</label>
            <DateInputBR disabled={!editable} value={form.data} onChange={setData} className={inp} />
          </div>

          <div className="md:col-span-2">
            <label className={lbl}>Solicitante</label>
            <select
              disabled={!editable || !form.cliente_nome}
              value={form.solicitante_id || ''}
              onChange={(e) => setSolicitante(e.target.value)}
              className={inp}
            >
              <option value="">{form.cliente_nome ? 'Selecione o solicitante…' : 'Escolha o cliente primeiro'}</option>
              <option value="__novo__">+ Cadastrar novo solicitante desta empresa</option>
              {form.solicitante_id && !solicitante && <option value={form.solicitante_id}>{form.solicitante_nome}</option>}
              {solicitantes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                  {c.setor ? ` — ${c.setor}` : ''}
                </option>
              ))}
            </select>
            {solicitante && (
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
                <span>{solicitante.email || 'sem e-mail cadastrado'}</span>
                {solicitante.celular && <span>{mascaraTelefone(solicitante.celular)}</span>}
                <button
                  type="button"
                  onClick={() =>
                    setNovoContato({
                      modo: 'editar_solicitante',
                      id: solicitante.id,
                      empresa: solicitante.empresa,
                      nome: solicitante.nome,
                      email: solicitante.email || '',
                      celular: mascaraTelefone(solicitante.celular || ''),
                    })
                  }
                  className="flex items-center gap-1 font-black uppercase tracking-widest hover:text-[#d4ff3f]"
                >
                  <Pencil size={11} /> Editar
                </button>
                <button
                  type="button"
                  disabled={busy === 'contato'}
                  onClick={() => excluirSolicitante(solicitante)}
                  className="flex items-center gap-1 font-black uppercase tracking-widest hover:text-rose-400"
                >
                  <Trash2 size={11} /> Excluir
                </button>
                <ClientAccess contato={solicitante} onLinked={() => carregarContatos()} />
              </div>
            )}
          </div>
          <div>
            <label className={lbl}>Dia da semana</label>
            <div className={`${inp} flex items-center justify-between`}>
              <span className="font-bold capitalize">{diaDaSemana(form.data)}</span>
              <label className="flex items-center gap-1 text-[9px] font-black uppercase text-slate-400">
                <input type="checkbox" disabled={!editable} checked={form.feriado} onChange={(e) => setFeriado(e.target.checked)} /> Feriado
              </label>
            </div>
          </div>
          <div>
            <label className={lbl}>Setor do solicitante</label>
            <input disabled={!editable} value={form.setor || ''} onChange={(e) => set({ setor: maiusc(e.target.value) })} className={inp} />
          </div>
          <div className="md:col-span-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className={lbl}>Local do serviço</label>
              <label
                className={`mb-1 flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${
                  form.periculosidade ? 'bg-amber-500/15 text-amber-300' : 'text-slate-500'
                }`}
                title={`Se houver ao menos 1 RDO no mês com periculosidade, o fechamento mensal soma +${config.adicional_periculosidade}% sobre a mão de obra do mês`}
              >
                <input type="checkbox" disabled={!editable} checked={Boolean(form.periculosidade)} onChange={(e) => set({ periculosidade: e.target.checked })} />
                Área com periculosidade (+{config.adicional_periculosidade}% no fechamento)
              </label>
            </div>
            <input
              disabled={!editable}
              list="rdo-locais"
              value={form.local || ''}
              onChange={(e) => set({ local: maiusc(e.target.value) })}
              className={inp}
              placeholder="Ex.: Área da Logística CS - Armazém Central"
            />
            <datalist id="rdo-locais">
              {locais.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </div>
        </section>

        {/* Jornada e clima */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <section className={card}>
            <p className={secTitle}>Horário de trabalho (24h)</p>
            <div className="grid grid-cols-[1.3fr_1fr_1fr] items-end gap-3">
              <span />
              <span className={lbl}>Início</span>
              <span className={lbl}>Fim</span>
              <span className="text-[10px] font-bold text-slate-400">Diurno (manhã e tarde)</span>
              <TimeInput24 disabled={!editable} value={form.hora_entrada} onChange={(v) => set({ hora_entrada: v })} className={inp} />
              <TimeInput24 disabled={!editable} value={form.hora_saida} onChange={(v) => set({ hora_saida: v })} className={inp} />
              <span className="text-[10px] font-bold text-slate-400">Intervalo</span>
              <TimeInput24 disabled={!editable} value={form.intervalo_inicio} onChange={(v) => set({ intervalo_inicio: v })} className={inp} />
              <TimeInput24 disabled={!editable} value={form.intervalo_fim} onChange={(v) => set({ intervalo_fim: v })} className={inp} />
              <span className="text-[10px] font-bold text-slate-400">Noturno</span>
              <TimeInput24 disabled={!editable} value={form.noturno_inicio} onChange={(v) => set({ noturno_inicio: v })} className={inp} />
              <TimeInput24 disabled={!editable} value={form.noturno_fim} onChange={(v) => set({ noturno_fim: v })} className={inp} />
            </div>
            <p className="mt-2 text-[9px] text-slate-600">Intervalo e noturno ficam em branco quando não houver. Digite só os números: 0730 vira 07:30.</p>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-[#0a0a0a] px-3 py-2">
              <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Horas trabalhadas</span>
              <span className="text-lg font-black text-[#d4ff3f]">{formatMinutos(minutos)}</span>
            </div>
          </section>

          <section className={card}>
            <p className={secTitle}>Condição climática</p>
            {(['manha', 'tarde'] as const).map((p) => (
              <div key={p} className="mb-3 grid grid-cols-[60px_1fr_1fr] items-center gap-3">
                <span className="text-[10px] font-bold text-slate-400">{p === 'manha' ? 'Manhã' : 'Tarde'}</span>
                <select
                  disabled={!editable}
                  value={(p === 'manha' ? form.clima_manha_tempo : form.clima_tarde_tempo) || ''}
                  onChange={(e) => set(p === 'manha' ? { clima_manha_tempo: e.target.value } : { clima_tarde_tempo: e.target.value })}
                  className={inp}
                >
                  <option value="">Tempo…</option>
                  {tempos.map((t) => (
                    <option key={t.id} value={t.nome}>
                      {t.nome}
                    </option>
                  ))}
                </select>
                <select
                  disabled={!editable}
                  value={(p === 'manha' ? form.clima_manha_condicao : form.clima_tarde_condicao) || ''}
                  onChange={(e) => set(p === 'manha' ? { clima_manha_condicao: e.target.value } : { clima_tarde_condicao: e.target.value })}
                  className={inp}
                >
                  <option value="">Condição…</option>
                  {condicoes.map((t) => (
                    <option key={t.id} value={t.nome}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <p className="text-[9px] text-slate-600">As opções de tempo e condição são cadastradas em RDO › Cadastros.</p>
          </section>
        </div>

        {/* Mão de obra + valores homem-hora */}
        <section className={card}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className={`${secTitle} mb-0`}>Mão de obra e 3 - Valores homem-hora</p>
            <span className="text-[9px] font-bold uppercase text-slate-500">
              {clienteTemTabela ? 'Valores da tabela do cliente' : form.cliente_nome ? 'Cliente sem tabela: valores do cadastro de insumos' : 'Escolha o cliente para puxar os valores'} ·{' '}
              {fimDeSemana ? `sábado/domingo/feriado (+${config.adicional_fim_semana}%)` : tipoDiaLabel(form.data, form.feriado)}
            </span>
          </div>
          {form.cliente_nome && !clienteTemTabela && (
            <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] font-bold text-amber-300">
              {form.cliente_nome} não tem valores na Tabela de Valores (RDO › Tabela de valores). Os valores vêm do cadastro de insumos de mão de obra.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                  <th className="py-1 pr-2">Função</th>
                  <th className="w-16 px-1 py-1 text-center">Quant.</th>
                  <th className="w-20 px-1 py-1 text-center">Horas normais</th>
                  <th className="w-20 px-1 py-1 text-center" title={`Horas além da jornada normal (${config.jornada_normal_horas} h) em dia útil`}>
                    Extra +{config.adicional_hora_extra}%
                  </th>
                  <th className="w-20 px-1 py-1 text-center">Noturno +{config.adicional_noturno}%</th>
                  <th className="w-20 px-1 py-1 text-right">Total horas</th>
                  <th className="w-24 px-1 py-1 text-right">Valor hora</th>
                  <th className="w-28 px-1 py-1 text-right">Valor total</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {form.equipe.map((e, i) => (
                  <tr key={i}>
                    <td className="py-1 pr-2">
                      {e.outra ? (
                        <select disabled={!editable} value={e.insumo_id || ''} onChange={(ev) => escolherFuncao(i, ev.target.value)} className={inp}>
                          <option value="">{FUNCOES_PADRAO.includes(e.funcao) ? `${e.funcao}: escolha o insumo…` : 'Escolha a função…'}</option>
                          {opcoesMo(e).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.descricao}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="block px-1 py-1.5 text-xs font-bold uppercase text-white">{e.funcao}</span>
                      )}
                    </td>
                    <td className="px-1 py-1">
                      <NumInputBR disabled={!editable} casas={0} setas={{ passo: 1, min: 0 }} value={e.quantidade} onChange={(v) => updEquipe(i, { quantidade: v })} className={`${inp} text-center`} />
                    </td>
                    <td className="px-1 py-1">
                      <NumInputBR disabled={!editable} value={e.horas} onChange={(v) => updEquipe(i, { horas: v })} className={`${inp} text-center`} />
                    </td>
                    <td className="px-1 py-1">
                      <NumInputBR
                        disabled={!editable || fimDeSemana}
                        value={e.horas_extra || 0}
                        onChange={(v) => updEquipe(i, { horas_extra: v, fator_extra: 1 + config.adicional_hora_extra / 100 })}
                        className={`${inp} text-center`}
                      />
                    </td>
                    <td className="px-1 py-1">
                      <NumInputBR
                        disabled={!editable}
                        value={e.horas_noturnas || 0}
                        onChange={(v) => updEquipe(i, { horas_noturnas: v, fator_noturno: 1 + config.adicional_noturno / 100 })}
                        className={`${inp} text-center`}
                      />
                    </td>
                    <td className="px-1 py-1 text-right font-bold">{equipeTotalHoras(e).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                    <td className="px-1 py-1 text-right">
                      {e.origem_valor === 'manual' || !e.valor_unit ? (
                        <NumInputBR disabled={!editable} setas={{ passo: 1, min: 0 }} value={e.valor_unit} onChange={(v) => updEquipe(i, { valor_unit: v, origem_valor: 'manual' })} className={`${inp} text-right`} />
                      ) : (
                        <span className="text-slate-300">{formatCurrency(e.valor_unit)}</span>
                      )}
                      <span className={`block text-[8px] font-black uppercase ${e.origem_valor === 'cliente' ? 'text-emerald-500' : e.origem_valor === 'insumo' ? 'text-amber-500' : 'text-slate-500'}`}>
                        {e.origem_valor === 'cliente' ? 'tabela cliente' : e.origem_valor === 'insumo' ? 'cadastro insumos' : 'digitado'}
                      </span>
                    </td>
                    <td className="px-1 py-1 text-right font-black text-[#d4ff3f]">{formatCurrency(equipeValor(e))}</td>
                    <td className="px-1 py-1 text-right">
                      {editable && (
                        <button onClick={() => set({ equipe: form.equipe.filter((_, idx) => idx !== i) })} className="text-slate-500 hover:text-rose-500">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            {editable ? (
              <div className="flex flex-wrap gap-2">
                {FUNCOES_PADRAO.map((f) => {
                  const tab = acharValorHH(valoresHH, form.cliente_nome, f);
                  const ins = acharInsumoFuncao(f, maoDeObra);
                  return (
                    <button
                      key={f}
                      onClick={() => addFuncao(f)}
                      className="rounded-lg border border-slate-800 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-300 hover:border-[#d4ff3f]/40 hover:text-[#d4ff3f]"
                      title={
                        tab
                          ? `Tabela ${form.cliente_nome}: ${formatCurrency(valorHoraCliente(tab.valor_hora, form.data, form.feriado, config))}/h`
                          : ins
                            ? `Cadastro de insumos: ${ins.descricao} · ${formatCurrency(precoPorDia(ins, form.data, form.feriado))}/h`
                            : 'Sem valor na tabela do cliente nem nos insumos: escolha o insumo ou digite o valor na linha'
                      }
                    >
                      + {f}
                    </button>
                  );
                })}
                <button onClick={() => addFuncao()} className="rounded-lg border border-slate-800 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-300 hover:text-[#d4ff3f]">
                  + Outra função
                </button>
                {form.equipe.length > 0 && (
                  <button
                    onClick={aplicarJornadaNaEquipe}
                    className="rounded-lg border border-dashed border-slate-700 px-2.5 py-1 text-[10px] font-bold text-slate-400 hover:text-white"
                    title="Copia as horas do horário de trabalho para todas as funções"
                  >
                    ↻ Aplicar horário a todas
                  </button>
                )}
              </div>
            ) : (
              <span />
            )}
            <span className="text-sm font-black">
              Total mão de obra: <span className="text-[#d4ff3f]">{formatCurrency(totais.maoObra)}</span>
            </span>
          </div>
          <p className="mt-2 text-[9px] text-slate-600">
            As horas começam com o horário do dia ({horasDia.toLocaleString('pt-BR')} h): em dia útil, até {config.jornada_normal_horas} h são normais e o resto é
            hora extra (+{config.adicional_hora_extra}%); sábado, domingo e feriado valem +{config.adicional_fim_semana}%; o período noturno vale +
            {config.adicional_noturno}%. Ajuste por função quando alguém trabalhou menos.
          </p>
        </section>

        {/* Atividades e comentários */}
        <section className={card}>
          <p className={secTitle}>1 - Atividades</p>
          <div className="space-y-2">
            {form.atividades.map((a, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-8 text-[10px] font-black text-slate-500">1.{i + 1}</span>
                <input
                  disabled={!editable}
                  value={a}
                  onChange={(e) => set({ atividades: form.atividades.map((x, idx) => (idx === i ? maiusc(e.target.value) : x)) })}
                  className={inp}
                  placeholder="Ex.: Troca de fechadura de porta"
                />
                {editable && form.atividades.length > 1 && (
                  <button onClick={() => set({ atividades: form.atividades.filter((_, idx) => idx !== i) })} className="text-slate-500 hover:text-rose-500">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {editable && (
            <button onClick={() => set({ atividades: [...form.atividades, ''] })} className="mt-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-[#d4ff3f]">
              + Atividade
            </button>
          )}
          <p className={`${secTitle} mt-5`}>2 - Comentários</p>
          <textarea
            disabled={!editable}
            rows={2}
            value={form.comentarios || ''}
            onChange={(e) => set({ comentarios: maiusc(e.target.value) })}
            className={`${inp} resize-none`}
            placeholder="Observações e detalhes do dia"
          />
        </section>

        {/* Materiais / equipamentos */}
        <section className={card}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className={`${secTitle} mb-0`}>4 - Valores materiais / equipamentos</p>
            <span className="text-[9px] font-bold uppercase text-slate-500">Taxa administrativa fixa: {form.taxa_adm_percent.toLocaleString('pt-BR')}%</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                  <th className="w-24 py-1 pr-1">Tipo</th>
                  <th className="py-1 pr-2">Descrição</th>
                  <th className="w-20 px-1 py-1 text-center">Quant.</th>
                  <th className="w-16 px-1 py-1 text-center">Unid.</th>
                  <th className="w-24 px-1 py-1 text-right">Unit.</th>
                  <th className="w-24 px-1 py-1 text-right">Parcial</th>
                  <th className="w-20 px-1 py-1 text-right">Tx adm</th>
                  <th className="w-24 px-1 py-1 text-right">Total</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {form.materiais.map((m, i) => (
                  <tr key={i} className="align-top">
                    <td className="py-1 pr-1">
                      <span className={`rounded-md px-2 py-0.5 text-[9px] font-black uppercase ${m.tipo === 'eq' ? 'bg-purple-500/15 text-purple-300' : 'bg-orange-500/15 text-orange-300'}`}>
                        {m.tipo === 'eq' ? 'Equip. (aluguel)' : 'Material'}
                      </span>
                    </td>
                    <td className="relative py-1 pr-2">
                      <input
                        ref={busca?.index === i ? buscaAnchorRef : undefined}
                        disabled={!editable}
                        value={m.descricao}
                        onChange={(e) => {
                          updMaterial(i, { descricao: maiusc(e.target.value), insumo_id: null, origem: null });
                          setBusca({ index: i, termo: e.target.value, results: [] });
                        }}
                        onBlur={() => setTimeout(() => setBusca((b) => (b?.index === i ? null : b)), 200)}
                        className={inp}
                        placeholder={m.tipo === 'eq' ? 'Buscar equipamento cadastrado…' : 'Material conforme a nota fiscal'}
                      />
                      {m.tipo === 'mat' && (
                        <input
                          disabled={!editable}
                          value={m.nota_fiscal || ''}
                          onChange={(e) => updMaterial(i, { nota_fiscal: maiusc(e.target.value) })}
                          className={`${inp} mt-1`}
                          placeholder="Nº da nota fiscal (para conferência)"
                        />
                      )}
                      {busca?.index === i && busca.results.length > 0 && (
                        <FloatingPanel anchorRef={buscaAnchorRef} minWidth={460} maxHeight={320}>
                          {busca.results.map((r) => (
                            <button
                              key={`${r.origem}-${r.id}`}
                              onMouseDown={(ev) => ev.preventDefault()}
                              onClick={() => {
                                updMaterial(i, {
                                  insumo_id: r.id,
                                  descricao: maiusc(r.descricao),
                                  unidade: maiusc(r.unidade || m.unidade),
                                  valor_unit: r.valor,
                                  origem: r.origem,
                                });
                                setBusca(null);
                              }}
                              className="flex w-full items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-left text-xs last:border-none hover:bg-[#2a2a2a]"
                            >
                              <span className="font-bold">{r.descricao}</span>
                              <span className="flex shrink-0 items-center gap-2 text-slate-400">
                                {formatCurrency(r.valor)}/{r.unidade.toLowerCase()}
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[8px] font-black uppercase ${
                                    r.origem === 'tcpo' ? 'bg-slate-800 text-slate-400' : 'bg-emerald-500/15 text-emerald-400'
                                  }`}
                                >
                                  {r.origem === 'locacao' ? 'locação' : r.origem === 'valores' ? 'tabela' : 'TCPO'}
                                </span>
                              </span>
                            </button>
                          ))}
                        </FloatingPanel>
                      )}
                    </td>
                    <td className="px-1 py-1">
                      <NumInputBR disabled={!editable} setas={{ passo: 1, min: 0 }} value={m.quantidade} onChange={(v) => updMaterial(i, { quantidade: v })} className={`${inp} text-center`} />
                    </td>
                    <td className="px-1 py-1">
                      <input disabled={!editable} value={m.unidade} onChange={(e) => updMaterial(i, { unidade: maiusc(e.target.value) })} className={`${inp} text-center`} />
                    </td>
                    <td className="px-1 py-1">
                      <NumInputBR disabled={!editable} value={m.valor_unit} onChange={(v) => updMaterial(i, { valor_unit: v })} className={`${inp} text-right`} />
                    </td>
                    <td className="px-1 py-1.5 text-right">{formatCurrency(materialParcial(m))}</td>
                    <td className="px-1 py-1.5 text-right text-slate-400">{formatCurrency(materialTaxa(m, form.taxa_adm_percent))}</td>
                    <td className="px-1 py-1.5 text-right font-black text-[#d4ff3f]">{formatCurrency(materialTotal(m, form.taxa_adm_percent))}</td>
                    <td className="px-1 py-1.5 text-right">
                      {editable && (
                        <button onClick={() => set({ materiais: form.materiais.filter((_, idx) => idx !== i) })} className="text-slate-500 hover:text-rose-500">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            {editable ? (
              <div className="flex gap-2">
                <button onClick={() => addMaterial('eq')} className="rounded-lg border border-slate-800 px-2.5 py-1 text-[10px] font-bold text-slate-300 hover:text-[#d4ff3f]">
                  + Equipamento (aluguel)
                </button>
                <button onClick={() => addMaterial('mat')} className="rounded-lg border border-slate-800 px-2.5 py-1 text-[10px] font-bold text-slate-300 hover:text-[#d4ff3f]">
                  + Material (nota fiscal)
                </button>
              </div>
            ) : (
              <span />
            )}
            <span className="text-sm font-black">
              Total materiais / equipamentos: <span className="text-[#d4ff3f]">{formatCurrency(totais.materiais)}</span>
            </span>
          </div>
        </section>

        {/* Fotos */}
        <section className={card}>
          <div className="mb-3 flex items-center justify-between">
            <p className={`${secTitle} mb-0`}>6 - Fotos</p>
            {editable && (
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-2 rounded-lg bg-[#d4ff3f]/10 px-3 py-1.5 text-[10px] font-black uppercase text-[#d4ff3f] hover:bg-[#d4ff3f]/20 disabled:opacity-50"
              >
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />} Adicionar fotos
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => enviarFotos(e.target.files)} />
          {form.fotos.length === 0 ? (
            <p className="text-xs text-slate-600">Nenhuma foto. Adicione quantas forem necessárias.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {form.fotos.map((url, i) => (
                <div key={url} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                  {editable && (
                    <button
                      onClick={() => set({ fotos: form.fotos.filter((_, idx) => idx !== i) })}
                      className="absolute right-1 top-1 rounded-lg bg-rose-500 p-1 text-white opacity-0 group-hover:opacity-100"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Assinaturas: elaborador → engenheiro responsável → cliente */}
        <section className={card}>
          <p className={`${secTitle} mb-3`}>Assinaturas</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <SeloTela
              etapa="1 · Elaborado por"
              nome={form.assinatura_elab_nome}
              cargo={form.assinatura_elab_cargo}
              em={form.assinatura_elab_em}
              codigo={form.assinatura_elab_codigo}
              pendente={editable ? 'Assine quando o RDO estiver pronto' : 'Aguardando'}
            />
            <SeloTela
              etapa="2 · Engenheiro responsável"
              nome={form.assinatura_resp_nome}
              cargo={form.assinatura_resp_cargo}
              em={form.assinatura_resp_em}
              codigo={form.assinatura_resp_codigo}
              pendente={form.status === 'aguardando_responsavel' ? 'Aguardando o engenheiro' : 'Depois da 1ª assinatura'}
            />
            <SeloTela
              etapa="3 · Cliente (solicitante)"
              nome={form.status === 'assinado' ? form.assinatura_cliente_nome : null}
              cargo={form.status === 'assinado' ? form.cliente_nome : null}
              extra={form.status === 'assinado' && form.assinatura_cliente_cpf ? `CPF ${cpfOculto(form.assinatura_cliente_cpf)}` : null}
              em={form.status === 'assinado' ? form.assinatura_cliente_em : null}
              codigo={form.status === 'assinado' ? form.assinatura_cliente_codigo : null}
              pendente={
                form.status === 'enviado'
                  ? `Aguardando ${form.solicitante_nome || 'o solicitante'}`
                  : form.status === 'contestado'
                    ? 'Contestado pelo cliente'
                    : 'Depois do engenheiro'
              }
            />
          </div>
          {!form.assinatura_elab_em && form.assinatura_empresa_img && (
            <p className="mt-2 text-[10px] text-slate-500">RDO antigo: assinado pela construtora no modelo anterior (desenho) por {form.assinatura_empresa_nome}.</p>
          )}
        </section>
      </div>

      {/* Rodapé */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-800/50 bg-[#111]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-5 px-4 py-3 sm:px-6">
          <div className="flex gap-5 text-[9px] font-black uppercase tracking-widest text-slate-500">
            <div>
              Mão de obra <p className="text-sm text-blue-400">{formatCurrency(totais.maoObra)}</p>
            </div>
            <div>
              Mat./Equip. <p className="text-sm text-orange-400">{formatCurrency(totais.materiais)}</p>
            </div>
            <div>
              5 - Total geral <p className="text-lg text-[#d4ff3f]">{formatCurrency(totais.geral)}</p>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {editable && form.id && (
              <button onClick={excluir} disabled={!!busy} className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-rose-500">
                Excluir
              </button>
            )}
            {editable && (
              <>
                <button
                  onClick={() => salvar()}
                  disabled={!!busy}
                  className="flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-[10px] font-black uppercase tracking-widest hover:border-[#d4ff3f]/50 disabled:opacity-50"
                >
                  {busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Salvar{dirty ? ' *' : ''}
                </button>
                <button
                  onClick={assinarComoElaborador}
                  disabled={!!busy}
                  className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
                >
                  {busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <PenLine size={14} />} Assinar e enviar ao engenheiro
                </button>
              </>
            )}
            {form.status === 'aguardando_responsavel' && form.id && (
              <>
                <button onClick={retirar} disabled={!!busy} className="flex items-center gap-1 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-white">
                  <RotateCcw size={12} /> Retirar e editar
                </button>
                {podeResp ? (
                  <button
                    onClick={() => setAssinarEtapa('resp')}
                    className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
                  >
                    <PenLine size={14} /> Assinar como engenheiro
                  </button>
                ) : (
                  <span className="text-[10px] font-black uppercase tracking-widest text-sky-400">Aguardando o engenheiro responsável</span>
                )}
              </>
            )}
            {form.status === 'enviado' && form.id && (
              <>
                <button onClick={retirar} disabled={!!busy} className="flex items-center gap-1 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-white">
                  <RotateCcw size={12} /> Retirar e editar
                </button>
                <button
                  onClick={() => abrirEmail(form.id!)}
                  className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
                >
                  <Mail size={14} /> Reenviar e-mail
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Cliente / solicitante: cadastrar ou editar */}
      {novoContato && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md space-y-3 rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-lg font-black">
                {novoContato.modo.startsWith('editar') ? <Pencil size={18} /> : <UserPlus size={18} />}{' '}
                {novoContato.modo === 'cliente'
                  ? 'Novo cliente'
                  : novoContato.modo === 'solicitante'
                    ? `Novo solicitante · ${novoContato.empresa}`
                    : novoContato.modo === 'editar_cliente'
                      ? 'Editar cliente'
                      : `Editar solicitante · ${novoContato.empresa}`}
              </h3>
              <button onClick={() => setNovoContato(null)} className="text-slate-500 hover:text-white">
                <X size={18} />
              </button>
            </div>
            {(novoContato.modo === 'cliente' || novoContato.modo === 'editar_cliente') && (
              <div>
                <label className={lbl}>Empresa (cliente)</label>
                <input value={novoContato.empresa} onChange={(e) => setNovoContato({ ...novoContato, empresa: maiusc(e.target.value) })} className={inp} placeholder="Ex.: Continental" />
              </div>
            )}
            {novoContato.modo !== 'editar_cliente' && (
              <>
                <div>
                  <label className={lbl}>Nome do solicitante{novoContato.modo === 'cliente' ? ' (opcional)' : ''}</label>
                  <input value={novoContato.nome} onChange={(e) => setNovoContato({ ...novoContato, nome: maiusc(e.target.value) })} className={inp} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={lbl}>E-mail</label>
                    <input type="email" value={novoContato.email} onChange={(e) => setNovoContato({ ...novoContato, email: e.target.value })} className={inp} />
                  </div>
                  <div>
                    <label className={lbl}>Celular</label>
                    <input
                      inputMode="tel"
                      value={novoContato.celular}
                      onChange={(e) => setNovoContato({ ...novoContato, celular: mascaraTelefone(e.target.value) })}
                      className={inp}
                      placeholder="(42) 98433-0194"
                    />
                  </div>
                </div>
              </>
            )}
            <p className="text-[10px] text-slate-500">
              {novoContato.modo === 'editar_cliente'
                ? 'Altera o cadastro de Clientes do RDO e o nome da empresa nos solicitantes dele. RDOs já emitidos mantêm o nome antigo.'
                : novoContato.modo === 'editar_solicitante'
                  ? 'Altera o cadastro em Contatos. O setor é preenchido no próprio RDO.'
                  : novoContato.modo === 'cliente'
                    ? 'O cliente vai para o cadastro de Clientes do RDO (separado da agenda). O solicitante também aparece em Contatos, no filtro "Clientes do RDO".'
                    : 'O solicitante aparece em Contatos, no filtro "Clientes do RDO". O setor é preenchido no próprio RDO.'}
            </p>
            <div className="flex justify-end">
              <button
                onClick={salvarContato}
                disabled={
                  busy === 'contato' ||
                  !novoContato.empresa.trim() ||
                  ((novoContato.modo === 'solicitante' || novoContato.modo === 'editar_solicitante') && !novoContato.nome.trim())
                }
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {busy === 'contato' && <Loader2 size={14} className="animate-spin" />} {novoContato.modo.startsWith('editar') ? 'Salvar' : 'Cadastrar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assinatura da construtora (selo padrão) */}
      {assinarEtapa && (
        <AssinarConstrutoraModal etapa={assinarEtapa} numero={form.numero} onConfirmar={confirmarAssinatura} onFechar={() => setAssinarEtapa(null)} />
      )}

      {emailDraft && (
        <EnviarEmailModal
          draft={emailDraft}
          emailCadastro={solicitante?.email}
          onClose={() => setEmailDraft(null)}
          onSalvarEmail={form.solicitante_id ? salvarEmailSolicitante : undefined}
        />
      )}

      {toast && (
        <div
          className={`fixed bottom-24 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-center gap-3 rounded-2xl p-4 text-white shadow-2xl ${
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
