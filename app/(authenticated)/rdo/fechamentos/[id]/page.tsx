'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, FileText, Loader2, Mail, RotateCcw, Send, Trash2, X, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/utils';
import {
  ContatoCliente,
  FECH_STATUS_LABEL,
  FECH_STATUS_STYLE,
  OpcaoClima,
  Rdo,
  RdoConfig,
  RdoFechamento,
  carregarConfig,
  carregarOpcoesClima,
  formatData,
  linkPortal,
  mensagemEmail,
  mesAno,
  normalizarRdo,
} from '@/lib/rdo';
import FechamentoSheet from '@/components/rdo/FechamentoSheet';
import ScaledSheet from '@/components/rdo/ScaledSheet';
import EnviarEmailModal, { EmailDraft } from '@/components/rdo/EnviarEmailModal';

const errMsg = (err: unknown, fb: string) => (err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : fb);

export default function FechamentoDetalhePage() {
  const { id } = useParams();
  const router = useRouter();
  const [f, setF] = useState<RdoFechamento | null>(null);
  const [rdos, setRdos] = useState<Rdo[]>([]);
  const [disponiveis, setDisponiveis] = useState<Rdo[]>([]);
  const [clima, setClima] = useState<OpcaoClima[]>([]);
  const [config, setConfig] = useState<RdoConfig | null>(null);
  const [contatos, setContatos] = useState<ContatoCliente[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ t: 'ok' | 'err'; m: string } | null>(null);
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);
  const [decisao, setDecisao] = useState<null | { d: 'aprovado' | 'recusado'; nome: string; obs: string }>(null);

  const notify = (t: 'ok' | 'err', m: string) => {
    setToast({ t, m });
    setTimeout(() => setToast(null), t === 'ok' ? 4000 : 8000);
  };

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('rdo_fechamentos').select('*').eq('id', id).single();
    if (error || !data) {
      notify('err', 'Fechamento não encontrado.');
      return;
    }
    const fech = data as RdoFechamento;
    const [y, m] = fech.competencia.split('-').map(Number);
    const fim = `${fech.competencia.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const [{ data: inc }, { data: livres }, { data: cts }] = await Promise.all([
      supabase.from('rdo_relatorios').select('*').eq('fechamento_id', fech.id).order('data'),
      supabase
        .from('rdo_relatorios')
        .select('*')
        .is('fechamento_id', null)
        .eq('status', 'assinado')
        .ilike('cliente_nome', fech.cliente_nome)
        .gte('data', fech.competencia)
        .lte('data', fim)
        .order('data'),
      supabase.from('contatos').select('id, nome, empresa, categoria, email, telefone, celular, setor, usuario_id').ilike('empresa', fech.cliente_nome),
    ]);
    setF(fech);
    setRdos((inc || []).map(normalizarRdo));
    setDisponiveis(
      (livres || []).map(normalizarRdo).filter((r) => !fech.solicitante_nome || r.solicitante_nome === fech.solicitante_nome)
    );
    setContatos((cts as ContatoCliente[]) || []);
  }, [id]);

  useEffect(() => {
    load();
    carregarOpcoesClima().then(setClima);
    carregarConfig().then(setConfig);
  }, [load]);

  if (!f) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        {toast ? <p className="text-sm text-rose-400">{toast.m}</p> : <Loader2 className="animate-spin text-[#d4ff3f]" size={32} />}
      </div>
    );
  }

  const editavel = f.status === 'rascunho' || f.status === 'recusado';
  const destinatarios = contatos.filter((c) => (f.solicitante_id ? c.id === f.solicitante_id : c.usuario_id) && c.email);

  const tocar = async () => {
    await supabase.from('rdo_fechamentos').update({ observacoes: f.observacoes }).eq('id', f.id);
    await load();
  };

  const vincular = async (rdoId: string, incluir: boolean) => {
    setBusy(rdoId);
    const { error } = await supabase.from('rdo_relatorios').update({ fechamento_id: incluir ? f.id : null }).eq('id', rdoId);
    if (error) notify('err', errMsg(error, 'Erro ao alterar.'));
    await tocar();
    setBusy(null);
  };

  const abrirEmail = () => {
    const para = destinatarios.map((c) => c.email).join(',');
    setEmailDraft(mensagemEmail({
      para,
      solicitante: destinatarios[0]?.nome || f.solicitante_nome || '',
      numero: f.numero,
      data: mesAno(f.competencia),
      valor: formatCurrency(Number(f.total_geral || 0)),
      tipo: 'fechamento',
      link: linkPortal(`/client/rdos?fechamento=${f.id}`),
    }));
  };

  const enviar = async () => {
    setBusy('send');
    const { error } = await supabase.from('rdo_fechamentos').update({ status: 'enviado' }).eq('id', f.id);
    setBusy(null);
    if (error) {
      notify('err', errMsg(error, 'Erro ao enviar.'));
      return;
    }
    await load();
    abrirEmail();
    notify('ok', destinatarios.length ? 'Fechamento enviado. Escolha como mandar o e-mail com o link.' : 'Fechamento enviado. Nenhum solicitante deste cliente tem login com e-mail: crie o acesso em um RDO.');
  };

  const setStatus = async (status: 'rascunho') => {
    setBusy('st');
    const { error } = await supabase.from('rdo_fechamentos').update({ status }).eq('id', f.id);
    setBusy(null);
    if (error) notify('err', errMsg(error, 'Erro.'));
    await load();
  };

  const excluir = async () => {
    if (!window.confirm(`Excluir o fechamento ${f.numero}? Os RDOs voltam a ficar disponíveis.`)) return;
    const { error } = await supabase.from('rdo_fechamentos').delete().eq('id', f.id);
    if (error) notify('err', errMsg(error, 'Erro ao excluir.'));
    else router.push('/rdo/fechamentos');
  };

  const registrar = async () => {
    if (!decisao) return;
    setBusy('dec');
    const { error } = await supabase.rpc('decidir_rdo_fechamento', {
      p_fechamento_id: f.id,
      p_decisao: decisao.d,
      p_nome: decisao.nome,
      p_assinatura_img: null,
      p_observacao: decisao.obs || null,
    });
    setBusy(null);
    if (error) {
      notify('err', errMsg(error, 'Erro ao registrar.'));
      return;
    }
    setDecisao(null);
    notify('ok', decisao.d === 'aprovado' ? 'Aprovação registrada e conta a receber gerada.' : 'Recusa registrada.');
    await load();
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-28 text-white">
      <div className="mx-auto max-w-6xl space-y-5 px-4 pt-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/rdo/fechamentos" className="rounded-xl p-2 text-slate-400 hover:bg-[#1a1a1a] hover:text-white">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-black italic tracking-tight">
              Fechamento <span className="text-[#d4ff3f]">{f.numero}</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
              {f.cliente_nome} · {mesAno(f.competencia)} · {f.solicitante_nome || 'todos os solicitantes'}
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-[9px] font-black uppercase tracking-widest ${FECH_STATUS_STYLE[f.status]}`}>{FECH_STATUS_LABEL[f.status]}</span>
          <div className="ml-auto flex gap-2">
            <Link href={`/imprimir/fechamento/${f.id}`} target="_blank" className="flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-[10px] font-black uppercase tracking-widest">
              <FileText size={12} /> PDF resumo
            </Link>
            <Link href={`/imprimir/fechamento/${f.id}?rdos=1`} target="_blank" className="flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-[10px] font-black uppercase tracking-widest">
              <FileText size={12} /> PDF resumo + RDOs
            </Link>
          </div>
        </div>

        {f.status === 'recusado' && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm">
            <b className="text-rose-300">Recusado por {f.decidido_por_nome}:</b> <span className="text-rose-100">{f.decisao_observacao}</span>
          </div>
        )}
        {f.status === 'aprovado' && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-bold text-emerald-300">
            <CheckCircle2 size={16} className="mr-2 inline" /> Aprovado por {f.decidido_por_nome} em {f.decidido_em ? new Date(f.decidido_em).toLocaleString('pt-BR') : ''}. Conta a receber{' '}
            <Link href="/finances/receivables" className="text-[#d4ff3f] underline">
              {f.conta_receber_id}
            </Link>{' '}
            gerada com vencimento em {f.prazo_pagamento_dias} dias.
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px]">
          <ScaledSheet>
            <FechamentoSheet fechamento={f} rdos={rdos} clima={clima} empresa={{ nome: config?.responsavel_nome, cargo: config?.responsavel_cargo }} />
          </ScaledSheet>

          <div className="space-y-4">
            <section className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-4">
              <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]">RDOs no fechamento ({rdos.length})</p>
              <ul className="space-y-1">
                {rdos.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 rounded-lg bg-[#0a0a0a] px-2 py-1.5 text-xs">
                    <Link href={`/rdo/${r.id}`} className="font-black text-[#d4ff3f]">
                      {r.numero}
                    </Link>
                    <span className="text-slate-400">{formatData(r.data)}</span>
                    <span className="ml-auto font-bold">{formatCurrency(r.total_geral)}</span>
                    {editavel && (
                      <button onClick={() => vincular(r.id, false)} disabled={!!busy} className="text-slate-500 hover:text-rose-500" title="Tirar do fechamento">
                        <X size={12} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {editavel && disponiveis.length > 0 && (
                <>
                  <p className="mb-1 mt-3 text-[9px] font-black uppercase tracking-widest text-slate-500">Assinados disponíveis no mês</p>
                  <ul className="space-y-1">
                    {disponiveis.map((r) => (
                      <li key={r.id} className="flex items-center gap-2 rounded-lg border border-dashed border-slate-800 px-2 py-1.5 text-xs">
                        <span className="font-black">{r.numero}</span>
                        <span className="text-slate-400">{formatData(r.data)}</span>
                        <button onClick={() => vincular(r.id, true)} disabled={!!busy} className="ml-auto text-[9px] font-black uppercase text-[#d4ff3f]">
                          incluir
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section className="space-y-2 rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Mão de obra</span>
                <b>{formatCurrency(Number(f.total_mao_obra || 0))}</b>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Materiais / equipamentos</span>
                <b>{formatCurrency(Number(f.total_materiais || 0))}</b>
              </div>
              {Number(f.total_periculosidade || 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-amber-300">Periculosidade (+{Number(f.adicional_periculosidade ?? 30).toLocaleString('pt-BR')}% da mão de obra)</span>
                  <b className="text-amber-300">{formatCurrency(Number(f.total_periculosidade || 0))}</b>
                </div>
              )}
              <div className="flex justify-between text-base">
                <span className="font-black">Total do mês</span>
                <b className="text-[#d4ff3f]">{formatCurrency(Number(f.total_geral || 0))}</b>
              </div>
              <p className="text-[10px] text-slate-500">
                Aprovação envia para: {destinatarios.length ? destinatarios.map((c) => `${c.nome} (${c.email})`).join(', ') : 'nenhum solicitante com login e e-mail'}
              </p>
            </section>

            <section className="flex flex-col gap-2">
              {editavel && (
                <>
                  <button
                    onClick={enviar}
                    disabled={!!busy || rdos.length === 0}
                    className="flex items-center justify-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
                  >
                    {busy === 'send' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar para aprovação do cliente
                  </button>
                  <button onClick={excluir} className="flex items-center justify-center gap-1 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-rose-500">
                    <Trash2 size={12} /> Excluir fechamento
                  </button>
                </>
              )}
              {f.status === 'enviado' && (
                <>
                  <button onClick={abrirEmail} className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-5 py-3 text-[10px] font-black uppercase tracking-widest">
                    <Mail size={14} /> Reenviar e-mail
                  </button>
                  <button
                    onClick={() => setDecisao({ d: 'aprovado', nome: f.solicitante_nome || '', obs: '' })}
                    className="flex items-center justify-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
                  >
                    <CheckCircle2 size={14} /> Registrar decisão do cliente
                  </button>
                  <button onClick={() => setStatus('rascunho')} disabled={!!busy} className="flex items-center justify-center gap-1 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    <RotateCcw size={12} /> Retirar e editar
                  </button>
                </>
              )}
            </section>
          </div>
        </div>
      </div>

      {decisao && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md space-y-3 rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6">
            <h3 className="text-lg font-black">Registrar decisão do cliente</h3>
            <p className="text-xs text-slate-400">Para aprovações recebidas fora do portal (e-mail, documento assinado).</p>
            <div className="grid grid-cols-2 gap-2">
              {(['aprovado', 'recusado'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDecisao({ ...decisao, d })}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-[10px] font-black uppercase ${
                    decisao.d === d ? (d === 'aprovado' ? 'border-emerald-500 text-emerald-300' : 'border-rose-500 text-rose-300') : 'border-slate-800 text-slate-400'
                  }`}
                >
                  {d === 'aprovado' ? <CheckCircle2 size={14} /> : <XCircle size={14} />} {d === 'aprovado' ? 'Aprovou' : 'Recusou'}
                </button>
              ))}
            </div>
            <input value={decisao.nome} onChange={(e) => setDecisao({ ...decisao, nome: e.target.value })} placeholder="Nome de quem decidiu" className="w-full rounded-xl border border-slate-800 bg-[#0a0a0a] px-3 py-2 text-sm" />
            <textarea
              rows={3}
              value={decisao.obs}
              onChange={(e) => setDecisao({ ...decisao, obs: e.target.value })}
              placeholder={decisao.d === 'recusado' ? 'Motivo da recusa (obrigatório)' : 'Observação (opcional)'}
              className="w-full resize-none rounded-xl border border-slate-800 bg-[#0a0a0a] px-3 py-2 text-sm"
            />
            {decisao.d === 'aprovado' && (
              <p className="text-[11px] font-bold text-emerald-300">
                Será lançado {formatCurrency(Number(f.total_geral || 0))} no Contas a Receber, com vencimento em {f.prazo_pagamento_dias} dias.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setDecisao(null)} className="px-4 py-2 text-[10px] font-black uppercase text-slate-400">
                Cancelar
              </button>
              <button
                onClick={registrar}
                disabled={busy === 'dec' || !decisao.nome.trim() || (decisao.d === 'recusado' && !decisao.obs.trim())}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase text-[#0a0a0a] disabled:opacity-50"
              >
                {busy === 'dec' && <Loader2 size={14} className="animate-spin" />} Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {emailDraft && <EnviarEmailModal draft={emailDraft} onClose={() => setEmailDraft(null)} />}

      {toast && (
        <div className={`fixed bottom-8 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-center gap-3 rounded-2xl p-4 text-white shadow-2xl ${toast.t === 'ok' ? 'bg-emerald-600' : 'bg-rose-500'}`}>
          {toast.t === 'ok' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <p className="text-xs font-bold">{toast.m}</p>
        </div>
      )}
    </div>
  );
}
