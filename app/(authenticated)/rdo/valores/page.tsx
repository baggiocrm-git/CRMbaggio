'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, CheckCircle2, FileSpreadsheet, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatCurrency } from '@/lib/utils';
import {
  FUNCOES_TABELA_HH,
  RdoConfig,
  ValorHH,
  ValorInsumo,
  ValorLocacao,
  carregarConfig,
  carregarValoresHH,
  chaveNome,
  maiusc,
  garantirClientesRdo,
} from '@/lib/rdo';
import { ImportacaoValores, lerPlanilhaValores } from '@/lib/rdo-valores-import';
import { NumInputBR } from '@/components/rdo/BrInputs';

const inp =
  'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-lg px-2 py-1.5 text-xs text-white outline-none focus:ring-1 focus:ring-[#d4ff3f]/40 disabled:opacity-60';
const errMsg = (err: unknown, fb: string) => (err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : fb);

type Aba = 'hh' | 'locacao' | 'insumos';

export default function TabelaValoresPage() {
  const [aba, setAba] = useState<Aba>('hh');
  const [hh, setHh] = useState<ValorHH[]>([]);
  const [locacao, setLocacao] = useState<ValorLocacao[]>([]);
  const [insumos, setInsumos] = useState<ValorInsumo[]>([]);
  const [config, setConfig] = useState<RdoConfig | null>(null);
  const [clientesContatos, setClientesContatos] = useState<string[]>([]);
  const [clientesNovos, setClientesNovos] = useState<string[]>([]);
  const [novoCliente, setNovoCliente] = useState('');
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [toast, setToast] = useState<{ t: 'ok' | 'err'; m: string } | null>(null);
  const [previa, setPrevia] = useState<ImportacaoValores | null>(null);
  const [importando, setImportando] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const notify = (t: 'ok' | 'err', m: string) => {
    setToast({ t, m });
    setTimeout(() => setToast(null), t === 'ok' ? 3500 : 8000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [h, l, i, cfg, cts] = await Promise.all([
        carregarValoresHH(),
        supabase.from('rdo_valores_locacao').select('*').order('categoria').order('nome'),
        supabase.from('rdo_valores_insumos').select('*').order('nome'),
        carregarConfig(),
        supabase.from('rdo_clientes').select('nome, ativo').order('nome'),
      ]);
      if (l.error) throw l.error;
      setHh(h);
      setLocacao(((l.data as ValorLocacao[]) || []).map((x) => ({ ...x, valor_dia: Number(x.valor_dia), valor_quinzena: x.valor_quinzena === null ? null : Number(x.valor_quinzena), valor_mes: x.valor_mes === null ? null : Number(x.valor_mes) })));
      setInsumos(((i.data as ValorInsumo[]) || []).map((x) => ({ ...x, valor: Number(x.valor) })));
      setConfig(cfg);
      setClientesContatos(((cts.data as { nome: string; ativo: boolean }[]) || []).filter((c) => c.ativo).map((c) => c.nome));
    } catch (err) {
      notify('err', `${errMsg(err, 'Erro ao carregar.')} A migração 20261217150000_rdo_tabela_valores.sql foi aplicada no Supabase?`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ------------------------------------------------------------------ HH
  const clientes = useMemo(() => {
    const m = new Map<string, string>();
    hh.forEach((v) => m.set(v.cliente_chave, v.cliente_nome));
    clientesNovos.forEach((c) => m.set(chaveNome(c), c));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [hh, clientesNovos]);

  const valorDe = (chave: string, funcao: string) => hh.find((v) => v.cliente_chave === chave && v.funcao === funcao);

  const salvarHH = async (clienteNome: string, funcao: string, valor: number) => {
    const k = `${chaveNome(clienteNome)}|${funcao}`;
    setSalvando(k);
    try {
      const existente = valorDe(chaveNome(clienteNome), funcao);
      if (!valor) {
        if (existente) {
          const { error } = await supabase.from('rdo_valores_hh').delete().eq('id', existente.id);
          if (error) throw error;
        }
      } else if (existente) {
        const { error } = await supabase.from('rdo_valores_hh').update({ valor_hora: valor, updated_at: new Date().toISOString() }).eq('id', existente.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('rdo_valores_hh').insert({ cliente_nome: clienteNome, funcao, valor_hora: valor });
        if (error) throw error;
      }
      setHh(await carregarValoresHH());
    } catch (err) {
      notify('err', errMsg(err, 'Erro ao salvar o valor.'));
    } finally {
      setSalvando(null);
    }
  };

  const removerCliente = async (chave: string, nome: string) => {
    if (!window.confirm(`Remover todos os valores de ${nome} da tabela? Os RDOs já feitos não mudam.`)) return;
    const ids = hh.filter((v) => v.cliente_chave === chave).map((v) => v.id);
    if (ids.length) {
      const { error } = await supabase.from('rdo_valores_hh').delete().in('id', ids);
      if (error) return notify('err', errMsg(error, 'Erro ao remover.'));
    }
    setClientesNovos((c) => c.filter((x) => chaveNome(x) !== chave));
    setHh(await carregarValoresHH());
  };

  // ------------------------------------------------------------ Locação / insumos
  const salvarLocacao = async (item: Partial<ValorLocacao> & { id?: string }) => {
    const payload = {
      nome: maiusc(item.nome || '').trim(),
      categoria: item.categoria || 'ferramenta',
      valor_dia: Number(item.valor_dia) || 0,
      valor_quinzena: item.valor_quinzena || null,
      valor_mes: item.valor_mes || null,
      ativo: item.ativo ?? true,
      updated_at: new Date().toISOString(),
    };
    if (!payload.nome) return;
    const res = item.id
      ? await supabase.from('rdo_valores_locacao').update(payload).eq('id', item.id)
      : await supabase.from('rdo_valores_locacao').insert(payload);
    if (res.error) notify('err', errMsg(res.error, 'Erro ao salvar.'));
    load();
  };

  const salvarInsumo = async (item: Partial<ValorInsumo> & { id?: string }) => {
    const payload = {
      nome: maiusc(item.nome || '').trim(),
      unidade: maiusc(item.unidade || 'UN').trim() || 'UN',
      valor: Number(item.valor) || 0,
      ativo: item.ativo ?? true,
      updated_at: new Date().toISOString(),
    };
    if (!payload.nome) return;
    const res = item.id ? await supabase.from('rdo_valores_insumos').update(payload).eq('id', item.id) : await supabase.from('rdo_valores_insumos').insert(payload);
    if (res.error) notify('err', errMsg(res.error, 'Erro ao salvar.'));
    load();
  };

  const excluir = async (tabela: 'rdo_valores_locacao' | 'rdo_valores_insumos', id: string, nome: string) => {
    if (!window.confirm(`Excluir "${nome}"? Os RDOs já feitos não mudam.`)) return;
    const { error } = await supabase.from(tabela).delete().eq('id', id);
    if (error) notify('err', errMsg(error, 'Erro ao excluir.'));
    load();
  };

  // ------------------------------------------------------------ Importação
  const lerArquivo = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = lerPlanilhaValores(await file.arrayBuffer());
      if (!r.hh.length && !r.locacao.length && !r.insumos.length) throw new Error('Não encontrei valores na planilha. Ela precisa das abas HH, FERRAMENTAS, INSUMOS e/ou ANDAIMES.');
      setPrevia(r);
    } catch (err) {
      notify('err', errMsg(err, 'Não foi possível ler a planilha.'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmarImportacao = async () => {
    if (!previa) return;
    setImportando(true);
    try {
      const agora = new Date().toISOString();
      if (previa.hh.length) {
        await garantirClientesRdo(previa.hh.map((h) => h.cliente_nome));
        const { error } = await supabase
          .from('rdo_valores_hh')
          .upsert(previa.hh.map((h) => ({ ...h, updated_at: agora })), { onConflict: 'cliente_chave,funcao' });
        if (error) throw error;
      }
      if (previa.locacao.length) {
        const { error } = await supabase.from('rdo_valores_locacao').upsert(previa.locacao.map((l) => ({ ...l, updated_at: agora })), { onConflict: 'nome' });
        if (error) throw error;
      }
      if (previa.insumos.length) {
        const { error } = await supabase.from('rdo_valores_insumos').upsert(previa.insumos.map((l) => ({ ...l, updated_at: agora })), { onConflict: 'nome' });
        if (error) throw error;
      }
      notify('ok', 'Tabela importada. RDOs já feitos mantêm os valores da época; os novos usam a tabela atualizada.');
      setPrevia(null);
      load();
    } catch (err) {
      notify('err', errMsg(err, 'Erro ao importar.'));
    } finally {
      setImportando(false);
    }
  };

  const fds = 1 + (config?.adicional_fim_semana ?? 100) / 100;
  const extra = 1 + (config?.adicional_hora_extra ?? 50) / 100;

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20 text-white">
      <div className="mx-auto max-w-[1400px] space-y-5 px-4 pt-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/rdo" className="rounded-xl p-2 text-slate-400 hover:bg-[#1a1a1a] hover:text-white">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-black italic tracking-tight">
              Tabela de <span className="text-[#d4ff3f]">Valores</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
              Valor da hora por cliente, locação de equipamentos e insumos usados no RDO
            </p>
          </div>
          <div className="ml-auto flex gap-2">
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => lerArquivo(e.target.files?.[0])} />
            <button
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-2 rounded-2xl bg-[#d4ff3f] px-5 py-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]"
            >
              <Upload size={14} /> Importar planilha (.xlsx)
            </button>
          </div>
        </div>

        {config && (
          <p className="rounded-2xl border border-slate-800/50 bg-[#1a1a1a] px-4 py-3 text-[11px] text-slate-400">
            Regras: dia útil até {config.jornada_normal_horas} h = hora normal; acima disso, hora extra +{config.adicional_hora_extra}%. Sábado, domingo e feriado: +
            {config.adicional_fim_semana}%. Período noturno: +{config.adicional_noturno}%. Periculosidade: +{config.adicional_periculosidade}% sobre a mão de obra do
            mês, no fechamento. Equipamentos: cobrados por dia. Para mudar os percentuais: RDO › Cadastros.
          </p>
        )}

        <div className="flex gap-2">
          {(
            [
              ['hh', 'Valor da hora (HH) por cliente'],
              ['locacao', 'Locação (ferramentas e andaimes)'],
              ['insumos', 'Insumos'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              onClick={() => setAba(k)}
              className={`rounded-2xl px-4 py-2 text-[10px] font-black uppercase tracking-widest ${aba === k ? 'bg-[#d4ff3f] text-[#0a0a0a]' : 'border border-slate-800 text-slate-400'}`}
            >
              {l}
            </button>
          ))}
        </div>

        {loading ? (
          <Loader2 className="mx-auto animate-spin text-[#d4ff3f]" />
        ) : aba === 'hh' ? (
          <section className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                    <th className="min-w-[160px] py-2 pr-2">Cliente</th>
                    {FUNCOES_TABELA_HH.map((f) => (
                      <th key={f} className="min-w-[110px] px-1 py-2 text-center">
                        {f}
                      </th>
                    ))}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {clientes.map(([chave, nome]) => (
                    <tr key={chave}>
                      <td className="py-1.5 pr-2 text-sm font-black">{nome}</td>
                      {FUNCOES_TABELA_HH.map((f) => {
                        const v = valorDe(chave, f);
                        return (
                          <td key={f} className="px-1 py-1.5">
                            <CelulaValor
                              valor={v?.valor_hora ?? null}
                              ocupado={salvando === `${chave}|${f}`}
                              onSalvar={(novo) => salvarHH(nome, f, novo)}
                            />
                            {v && (
                              <p className="mt-0.5 text-right text-[8px] text-slate-600" title="Hora extra / sábado, domingo e feriado">
                                {formatCurrency(v.valor_hora * extra)} · {formatCurrency(v.valor_hora * fds)}
                              </p>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-1 text-right">
                        <button onClick={() => removerCliente(chave, nome)} className="text-slate-600 hover:text-rose-500" title="Remover cliente da tabela">
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <div className="min-w-[260px]">
                <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Incluir cliente na tabela</label>
                <input list="clientes-contatos" value={novoCliente} onChange={(e) => setNovoCliente(maiusc(e.target.value))} className={inp} placeholder="Nome do cliente do RDO" />
                <datalist id="clientes-contatos">
                  {clientesContatos.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <button
                onClick={async () => {
                  const n = novoCliente.trim();
                  if (!n) return;
                  try {
                    await garantirClientesRdo([n]);
                  } catch (err) {
                    notify('err', errMsg(err, 'Erro ao cadastrar o cliente.'));
                    return;
                  }
                  setClientesNovos((c) => [...c, n]);
                  setNovoCliente('');
                }}
                className="flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-[10px] font-black uppercase tracking-widest"
              >
                <Plus size={12} /> Incluir
              </button>
              <p className="text-[10px] text-slate-500">
                A lista vem do cadastro de Clientes do RDO; um nome novo é cadastrado lá automaticamente. Abaixo de cada valor: hora extra · fim de semana/feriado.
              </p>
            </div>
          </section>
        ) : aba === 'locacao' ? (
          <ListaEditavel
            colunas={[
              { k: 'nome', l: 'Equipamento / ferramenta', tipo: 'texto' },
              { k: 'categoria', l: 'Tipo', tipo: 'categoria' },
              { k: 'valor_dia', l: 'R$/dia (cobrado no RDO)', tipo: 'numero' },
              { k: 'valor_quinzena', l: 'R$/quinzena', tipo: 'numero' },
              { k: 'valor_mes', l: 'R$/mês', tipo: 'numero' },
            ]}
            itens={locacao as unknown as Record<string, unknown>[]}
            onSalvar={(i) => salvarLocacao(i as unknown as ValorLocacao)}
            onExcluir={(i) => excluir('rdo_valores_locacao', String(i.id), String(i.nome))}
            novo={{ nome: '', categoria: 'ferramenta', valor_dia: 0, valor_quinzena: null, valor_mes: null, ativo: true }}
          />
        ) : (
          <ListaEditavel
            colunas={[
              { k: 'nome', l: 'Insumo', tipo: 'texto' },
              { k: 'unidade', l: 'Unidade', tipo: 'texto' },
              { k: 'valor', l: 'Valor', tipo: 'numero' },
            ]}
            itens={insumos as unknown as Record<string, unknown>[]}
            onSalvar={(i) => salvarInsumo(i as unknown as ValorInsumo)}
            onExcluir={(i) => excluir('rdo_valores_insumos', String(i.id), String(i.nome))}
            novo={{ nome: '', unidade: 'UN', valor: 0, ativo: true }}
          />
        )}
      </div>

      {previa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6">
            <h3 className="flex items-center gap-2 text-lg font-black">
              <FileSpreadsheet size={18} /> Importar planilha de valores
            </h3>
            <ul className="space-y-1 text-sm">
              <li>
                <b>{previa.hh.length}</b> valores de hora de <b>{new Set(previa.hh.map((h) => chaveNome(h.cliente_nome))).size}</b> clientes:{' '}
                <span className="text-slate-400">{Array.from(new Set(previa.hh.map((h) => h.cliente_nome))).join(', ')}</span>
              </li>
              <li>
                <b>{previa.locacao.length}</b> itens de locação
              </li>
              <li>
                <b>{previa.insumos.length}</b> insumos
              </li>
            </ul>
            {previa.avisos.map((a) => (
              <p key={a} className="text-xs font-bold text-amber-300">
                {a}
              </p>
            ))}
            <p className="text-[11px] text-slate-400">
              Valores que já existem são atualizados; os novos são incluídos; nada é apagado. RDOs já feitos mantêm os valores da época.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPrevia(null)} className="px-4 py-2 text-[10px] font-black uppercase text-slate-400">
                Cancelar
              </button>
              <button
                onClick={confirmarImportacao}
                disabled={importando}
                className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-50"
              >
                {importando && <Loader2 size={14} className="animate-spin" />} Importar
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`fixed bottom-8 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-center gap-3 rounded-2xl p-4 text-white shadow-2xl ${toast.t === 'ok' ? 'bg-emerald-600' : 'bg-rose-500'}`}>
          {toast.t === 'ok' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <p className="text-xs font-bold">{toast.m}</p>
        </div>
      )}
    </div>
  );
}

/** Célula de valor da hora: salva ao sair do campo (vazio ou zero remove). */
function CelulaValor({ valor, ocupado, onSalvar }: { valor: number | null; ocupado: boolean; onSalvar: (v: number) => void }) {
  const [atual, setAtual] = useState<number | null>(valor);
  useEffect(() => setAtual(valor), [valor]);
  return (
    <div
      onBlur={() => {
        if ((atual || 0) !== (valor || 0)) onSalvar(atual || 0);
      }}
    >
      <NumInputBR value={atual} placeholder="—" onChange={setAtual} className={`${inp} text-right ${ocupado ? 'opacity-50' : ''}`} />
    </div>
  );
}

/** Lista simples com edição na linha (salva ao sair do campo). */
function ListaEditavel({
  colunas,
  itens,
  onSalvar,
  onExcluir,
  novo,
}: {
  colunas: { k: string; l: string; tipo: 'texto' | 'numero' | 'categoria' }[];
  itens: Record<string, unknown>[];
  onSalvar: (item: Record<string, unknown>) => void;
  onExcluir: (item: Record<string, unknown>) => void;
  novo: Record<string, unknown>;
}) {
  const [linhas, setLinhas] = useState<Record<string, unknown>[]>(itens);
  const [rascunho, setRascunho] = useState<Record<string, unknown>>(novo);
  useEffect(() => setLinhas(itens), [itens]);

  const campo = (item: Record<string, unknown>, c: (typeof colunas)[number], mudar: (v: unknown) => void, salvar?: () => void) => {
    if (c.tipo === 'numero')
      return (
        <NumInputBR
          value={(item[c.k] as number | null) ?? null}
          placeholder="—"
          onChange={(v) => mudar(v)}
          className={`${inp} text-right`}
        />
      );
    if (c.tipo === 'categoria')
      return (
        <select value={String(item[c.k] || 'ferramenta')} onChange={(e) => mudar(e.target.value)} onBlur={salvar} className={inp}>
          <option value="ferramenta">Ferramenta</option>
          <option value="equipamento">Equipamento</option>
          <option value="andaime">Andaime</option>
        </select>
      );
    return <input value={String(item[c.k] || '')} onChange={(e) => mudar(maiusc(e.target.value))} onBlur={salvar} className={inp} />;
  };

  return (
    <section className="rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-4">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="text-[9px] font-black uppercase tracking-widest text-slate-500">
            {colunas.map((c) => (
              <th key={c.k} className="px-1 py-2">
                {c.l}
              </th>
            ))}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/50">
          {linhas.map((item, idx) => (
            <tr
              key={String(item.id)}
              onBlur={(e) => {
                // salva quando o foco sai da linha
                if (!e.currentTarget.contains(e.relatedTarget as Node)) onSalvar(linhas[idx]);
              }}
            >
              {colunas.map((c) => (
                <td key={c.k} className="px-1 py-1">
                  {campo(item, c, (v) => setLinhas((ls) => ls.map((l, i) => (i === idx ? { ...l, [c.k]: v } : l))))}
                </td>
              ))}
              <td className="px-1 text-right">
                <button onClick={() => onExcluir(item)} className="text-slate-600 hover:text-rose-500">
                  <Trash2 size={13} />
                </button>
              </td>
            </tr>
          ))}
          <tr className="bg-[#0f0f0f]">
            {colunas.map((c) => (
              <td key={c.k} className="px-1 py-2">
                {campo(rascunho, c, (v) => setRascunho((r) => ({ ...r, [c.k]: v })))}
              </td>
            ))}
            <td className="px-1 text-right">
              <button
                onClick={() => {
                  if (!String(rascunho.nome || '').trim()) return;
                  onSalvar(rascunho);
                  setRascunho(novo);
                }}
                className="text-[#d4ff3f]"
                title="Incluir"
              >
                <Plus size={16} />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-[10px] text-slate-500">As alterações são salvas quando você sai da linha.</p>
    </section>
  );
}
