'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, CalendarCheck, CheckCircle2, ChevronRight, ClipboardList, Download, Loader2, LogOut, X, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/utils';
import {
  FECH_STATUS_LABEL,
  OpcaoClima,
  Rdo,
  RdoFechamento,
  carregarConfig,
  carregarOpcoesClima,
  diaDaSemana,
  formatData,
  mesAno,
  normalizarRdo,
} from '@/lib/rdo';
import RdoSheet from '@/components/rdo/RdoSheet';
import FechamentoSheet from '@/components/rdo/FechamentoSheet';
import ScaledSheet from '@/components/rdo/ScaledSheet';
import SignaturePad from '@/components/rdo/SignaturePad';

type Aberto = { tipo: 'rdo'; item: Rdo } | { tipo: 'fech'; item: RdoFechamento; rdos: Rdo[] };

function PortalRdos() {
  const router = useRouter();
  const search = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [nomeUsuario, setNomeUsuario] = useState('');
  const [rdos, setRdos] = useState<Rdo[]>([]);
  const [fechs, setFechs] = useState<RdoFechamento[]>([]);
  const [clima, setClima] = useState<OpcaoClima[]>([]);
  const [cargo, setCargo] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [projetoAntigo, setProjetoAntigo] = useState<string | null>(null);
  const [aba, setAba] = useState<'pendentes' | 'historico' | 'fechamentos'>('pendentes');
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [modo, setModo] = useState<'assinar' | 'contestar' | null>(null);
  const [nome, setNome] = useState('');
  const [comentario, setComentario] = useState('');
  const [assinatura, setAssinatura] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [{ data: r }, { data: f }] = await Promise.all([
      supabase.from('rdo_relatorios').select('*').neq('status', 'rascunho').order('data', { ascending: false }),
      supabase.from('rdo_fechamentos').select('*').neq('status', 'rascunho').order('competencia', { ascending: false }),
    ]);
    const lista = (r || []).map(normalizarRdo);
    setRdos(lista);
    setFechs((f as RdoFechamento[]) || []);
    return lista;
  }, []);

  useEffect(() => {
    const init = async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const meta = auth.user.user_metadata || {};
      const nomeMeta = (meta.full_name as string) || (meta.name as string) || '';
      setNomeUsuario(nomeMeta);
      setNome(nomeMeta);
      const [lista, opcoes, cfg, proj] = await Promise.all([
        carregar(),
        carregarOpcoesClima(),
        carregarConfig(),
        supabase.from('projetos').select('id').eq('cliente_id', auth.user.id).limit(1),
      ]);
      setClima(opcoes);
      setCargo(cfg.responsavel_cargo);
      setResponsavel(cfg.responsavel_nome);
      setProjetoAntigo(proj.data?.[0]?.id || null);

      const alvo = search.get('rdo');
      if (alvo) {
        const r = lista.find((x) => x.id === alvo);
        if (r) setAberto({ tipo: 'rdo', item: r });
      }
      const alvoFech = search.get('fechamento');
      if (alvoFech) {
        const { data: f } = await supabase.from('rdo_fechamentos').select('*').eq('id', alvoFech).maybeSingle();
        if (f) abrirFechamento(f as RdoFechamento);
      }
      setLoading(false);
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrirFechamento = async (f: RdoFechamento) => {
    const { data } = await supabase.from('rdo_relatorios').select('*').eq('fechamento_id', f.id).order('data');
    setAberto({ tipo: 'fech', item: f, rdos: (data || []).map(normalizarRdo) });
    setAba('fechamentos');
  };

  const fechar = () => {
    setAberto(null);
    setModo(null);
    setAssinatura(null);
    setComentario('');
    setErro(null);
    if (search.get('rdo') || search.get('fechamento')) router.replace('/client/rdos');
  };

  const confirmar = async () => {
    if (!aberto || !modo) return;
    setBusy(true);
    setErro(null);
    const res =
      aberto.tipo === 'rdo'
        ? await supabase.rpc('assinar_rdo', {
            p_rdo_id: aberto.item.id,
            p_decisao: modo === 'assinar' ? 'assinado' : 'contestado',
            p_nome: nome,
            p_assinatura_img: modo === 'assinar' ? assinatura : null,
            p_comentario: comentario || null,
          })
        : await supabase.rpc('decidir_rdo_fechamento', {
            p_fechamento_id: aberto.item.id,
            p_decisao: modo === 'assinar' ? 'aprovado' : 'recusado',
            p_nome: nome,
            p_assinatura_img: modo === 'assinar' ? assinatura : null,
            p_observacao: comentario || null,
          });
    setBusy(false);
    if (res.error) {
      setErro(res.error.message);
      return;
    }
    setOk(
      modo === 'assinar'
        ? aberto.tipo === 'rdo'
          ? `RDO ${aberto.item.numero} assinado. Obrigado!`
          : `Fechamento ${aberto.item.numero} aprovado. Obrigado!`
        : 'Sua observação foi enviada para a construtora.'
    );
    setTimeout(() => setOk(null), 5000);
    await carregar();
    fechar();
  };

  const sair = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  const pendentes = useMemo(() => rdos.filter((r) => r.status === 'enviado'), [rdos]);
  const historico = useMemo(() => rdos.filter((r) => r.status !== 'enviado'), [rdos]);
  const fechPendentes = fechs.filter((f) => f.status === 'enviado').length;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
        <Loader2 className="animate-spin text-[#d4ff3f]" size={32} />
      </div>
    );
  }

  const podeDecidir = aberto && ((aberto.tipo === 'rdo' && aberto.item.status === 'enviado') || (aberto.tipo === 'fech' && aberto.item.status === 'enviado'));

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20 text-white">
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/50 bg-[#1a1a1a]/90 px-5 py-4 backdrop-blur">
        <div>
          <h1 className="text-sm font-black uppercase tracking-tight">
            Portal do <span className="text-[#d4ff3f]">Cliente</span>
          </h1>
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{nomeUsuario}</p>
        </div>
        <button onClick={sair} className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-white">
          <LogOut size={16} /> Sair
        </button>
      </div>

      <div className="mx-auto max-w-3xl px-4 pt-6">
        {ok && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-600 p-3 text-xs font-bold">
            <CheckCircle2 size={16} /> {ok}
          </div>
        )}

        <div className="mb-5 grid grid-cols-3 gap-2">
          {(
            [
              ['pendentes', `Para assinar (${pendentes.length})`],
              ['historico', 'Histórico'],
              ['fechamentos', `Fechamentos${fechPendentes ? ` (${fechPendentes})` : ''}`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setAba(k)}
              className={`rounded-2xl px-3 py-2 text-[10px] font-black uppercase tracking-widest ${aba === k ? 'bg-[#d4ff3f] text-[#0a0a0a]' : 'border border-slate-800 text-slate-400'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {aba !== 'fechamentos' && (
          <div className="space-y-3">
            {(aba === 'pendentes' ? pendentes : historico).length === 0 && (
              <div className="rounded-3xl border border-dashed border-slate-800 bg-[#1a1a1a] p-10 text-center">
                <ClipboardList className="mx-auto mb-3 text-slate-700" size={40} />
                <p className="text-sm font-bold text-slate-500">{aba === 'pendentes' ? 'Nenhum relatório aguardando sua assinatura.' : 'Nenhum relatório ainda.'}</p>
              </div>
            )}
            {(aba === 'pendentes' ? pendentes : historico).map((r) => (
              <button
                key={r.id}
                onClick={() => setAberto({ tipo: 'rdo', item: r })}
                className={`flex w-full items-center justify-between gap-3 rounded-3xl border bg-[#1a1a1a] p-4 text-left ${r.status === 'enviado' ? 'border-amber-500/40' : 'border-slate-800/50'}`}
              >
                <div>
                  <p className="text-sm font-black">
                    {r.numero} · {formatData(r.data)} <span className="text-[10px] font-bold text-slate-500">({diaDaSemana(r.data)})</span>
                  </p>
                  <p className="text-[11px] text-slate-400">{r.atividades.join('; ') || r.local}</p>
                  <p className="mt-1 text-[9px] font-black uppercase tracking-widest">
                    {r.status === 'enviado' && <span className="text-amber-400">Aguardando sua assinatura</span>}
                    {r.status === 'assinado' && <span className="text-emerald-400">Assinado por {r.assinatura_cliente_nome}</span>}
                    {r.status === 'contestado' && <span className="text-rose-400">Contestado · em correção</span>}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-[#d4ff3f]">{formatCurrency(r.total_geral)}</span>
                  <ChevronRight size={18} className="text-slate-600" />
                </div>
              </button>
            ))}
          </div>
        )}

        {aba === 'fechamentos' && (
          <div className="space-y-3">
            {fechs.length === 0 && (
              <div className="rounded-3xl border border-dashed border-slate-800 bg-[#1a1a1a] p-10 text-center">
                <CalendarCheck className="mx-auto mb-3 text-slate-700" size={40} />
                <p className="text-sm font-bold text-slate-500">Nenhum fechamento mensal ainda.</p>
              </div>
            )}
            {fechs.map((f) => (
              <button
                key={f.id}
                onClick={() => abrirFechamento(f)}
                className={`flex w-full items-center justify-between rounded-3xl border bg-[#1a1a1a] p-4 text-left ${f.status === 'enviado' ? 'border-amber-500/40' : 'border-slate-800/50'}`}
              >
                <div>
                  <p className="text-sm font-black">
                    {f.numero} · {mesAno(f.competencia)}
                  </p>
                  <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">{FECH_STATUS_LABEL[f.status]}</p>
                </div>
                <span className="text-sm font-black text-[#d4ff3f]">{formatCurrency(Number(f.total_geral || 0))}</span>
              </button>
            ))}
          </div>
        )}

        {projetoAntigo && (
          <Link href={`/client/rdo/${projetoAntigo}`} className="mt-8 block text-center text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-[#d4ff3f]">
            Ver relatórios antigos da obra
          </Link>
        )}
      </div>

      {aberto && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/90">
          <div className="mx-auto max-w-[840px] px-3 py-4">
            <div className="mb-3 flex items-center justify-between">
              <button onClick={fechar} className="flex items-center gap-1 text-xs font-bold text-slate-300">
                <X size={16} /> Fechar
              </button>
              <Link
                href={aberto.tipo === 'rdo' ? `/imprimir/rdo/${aberto.item.id}` : `/imprimir/fechamento/${aberto.item.id}?rdos=1`}
                target="_blank"
                className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-300"
              >
                <Download size={14} /> PDF
              </Link>
            </div>

            <ScaledSheet>
              {aberto.tipo === 'rdo' ? (
                <RdoSheet rdo={aberto.item} clima={clima} responsavelCargo={cargo} />
              ) : (
                <FechamentoSheet fechamento={aberto.item} rdos={aberto.rdos} clima={clima} empresa={{ nome: responsavel, cargo }} />
              )}
            </ScaledSheet>

            {podeDecidir && (
              <div className="sticky bottom-0 mt-3 space-y-3 rounded-3xl border border-slate-800 bg-[#1a1a1a] p-4">
                {!modo ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setModo('assinar')}
                      className="flex items-center justify-center gap-2 rounded-2xl bg-[#d4ff3f] px-4 py-3 text-[11px] font-black uppercase tracking-widest text-[#0a0a0a]"
                    >
                      <CheckCircle2 size={16} /> {aberto.tipo === 'rdo' ? 'Dar aceite e assinar' : 'Aprovar fechamento'}
                    </button>
                    <button
                      onClick={() => setModo('contestar')}
                      className="flex items-center justify-center gap-2 rounded-2xl border border-rose-500/50 px-4 py-3 text-[11px] font-black uppercase tracking-widest text-rose-300"
                    >
                      <XCircle size={16} /> {aberto.tipo === 'rdo' ? 'Pedir correção' : 'Recusar'}
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="text-xs font-bold text-slate-300">
                      {modo === 'assinar'
                        ? aberto.tipo === 'rdo'
                          ? `Ao assinar, você confirma o aceite dos serviços do RDO ${aberto.item.numero} (${formatCurrency(aberto.item.total_geral)}).`
                          : `Ao aprovar, você confirma o fechamento ${aberto.item.numero} no valor de ${formatCurrency(Number(aberto.item.total_geral || 0))}.`
                        : 'Descreva o que precisa ser corrigido. A construtora vai ajustar e reenviar.'}
                    </p>
                    <input
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Seu nome completo"
                      className="w-full rounded-xl border border-slate-800 bg-[#0a0a0a] px-3 py-2 text-sm outline-none"
                    />
                    {modo === 'assinar' ? (
                      <SignaturePad onChange={setAssinatura} />
                    ) : (
                      <textarea
                        rows={3}
                        value={comentario}
                        onChange={(e) => setComentario(e.target.value)}
                        placeholder="O que precisa ser corrigido?"
                        className="w-full resize-none rounded-xl border border-slate-800 bg-[#0a0a0a] px-3 py-2 text-sm outline-none"
                      />
                    )}
                    {erro && (
                      <p className="flex items-center gap-1 text-xs font-bold text-rose-400">
                        <AlertCircle size={14} /> {erro}
                      </p>
                    )}
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setModo(null)} className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                        Voltar
                      </button>
                      <button
                        onClick={confirmar}
                        disabled={busy || !nome.trim() || (modo === 'assinar' ? !assinatura : !comentario.trim())}
                        className={`flex items-center gap-2 rounded-xl px-5 py-2 text-[10px] font-black uppercase tracking-widest disabled:opacity-50 ${
                          modo === 'assinar' ? 'bg-[#d4ff3f] text-[#0a0a0a]' : 'bg-rose-500 text-white'
                        }`}
                      >
                        {busy && <Loader2 size={14} className="animate-spin" />}
                        {modo === 'assinar' ? 'Confirmar assinatura' : 'Enviar'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PortalRdosPage() {
  return (
    <Suspense fallback={null}>
      <PortalRdos />
    </Suspense>
  );
}
