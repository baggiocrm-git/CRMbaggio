'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Plus, Trash2, X } from 'lucide-react';
import { NumInputBR } from '@/components/rdo/BrInputs';
import ClientesRdoCadastro from '@/components/rdo/ClientesRdoCadastro';
import AssinantesCadastro from '@/components/rdo/AssinantesCadastro';
import { supabase } from '@/lib/supabase';
import { CLIMA_ICONES, OpcaoClima, RdoConfig, carregarConfig, carregarOpcoesClima, maiusc } from '@/lib/rdo';

const inp = 'w-full bg-[#0a0a0a] border border-slate-800/60 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none';

/** Cadastros do RDO: clientes, opções de clima, taxa administrativa e responsável da construtora. */
export default function RdoCadastros({ onClose }: { onClose: () => void }) {
  const [opcoes, setOpcoes] = useState<OpcaoClima[]>([]);
  const [config, setConfig] = useState<RdoConfig | null>(null);
  const [novo, setNovo] = useState<{ tipo: 'tempo' | 'condicao'; nome: string; icone: string }>({ tipo: 'tempo', nome: '', icone: 'sol' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [o, c] = await Promise.all([carregarOpcoesClima(), carregarConfig()]);
    setOpcoes(o);
    setConfig(c);
  };
  useEffect(() => {
    load();
  }, []);

  const salvarConfig = async () => {
    if (!config) return;
    setBusy(true);
    const { error } = await supabase
      .from('rdo_config')
      .update({ ...config, updated_at: new Date().toISOString() })
      .eq('id', true);
    setBusy(false);
    setMsg(error ? error.message : 'Configuração salva. Vale para os próximos RDOs.');
  };

  const adicionar = async () => {
    if (!novo.nome.trim()) return;
    const { error } = await supabase
      .from('rdo_opcoes_clima')
      .insert({ tipo: novo.tipo, nome: novo.nome.trim().toLowerCase(), icone: novo.icone || null, ordem: opcoes.filter((o) => o.tipo === novo.tipo).length + 1 });
    if (error) setMsg(error.message);
    setNovo({ ...novo, nome: '' });
    load();
  };

  const alternar = async (o: OpcaoClima) => {
    await supabase.from('rdo_opcoes_clima').update({ ativo: !o.ativo }).eq('id', o.id);
    load();
  };

  const excluir = async (o: OpcaoClima) => {
    if (!window.confirm(`Excluir a opção "${o.nome}"? Os RDOs antigos continuam com o texto gravado.`)) return;
    await supabase.from('rdo_opcoes_clima').delete().eq('id', o.id);
    load();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-3xl border border-slate-800 bg-[#1a1a1a] p-6 text-white">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black">Cadastros do RDO</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <ClientesRdoCadastro />

        <AssinantesCadastro />

        {config && (
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-800 p-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Taxa adm. (%)</label>
              <NumInputBR value={config.taxa_adm_percent} onChange={(v) => setConfig({ ...config, taxa_adm_percent: v })} className={inp} />
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Responsável no fechamento mensal</label>
              <input value={config.responsavel_nome} onChange={(e) => setConfig({ ...config, responsavel_nome: maiusc(e.target.value) })} className={inp} placeholder="Ex.: Carlos Eduardo" />
            </div>
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Cargo</label>
              <input value={config.responsavel_cargo} onChange={(e) => setConfig({ ...config, responsavel_cargo: maiusc(e.target.value) })} className={inp} placeholder="Ex.: Engenheiro responsável" />
            </div>
            {(
              [
                ['jornada_normal_horas', 'Jornada normal (h/dia útil)'],
                ['adicional_hora_extra', 'Hora extra dia útil (%)'],
                ['adicional_fim_semana', 'Sáb., dom. e feriado (%)'],
                ['adicional_noturno', 'Adicional noturno (%)'],
                ['adicional_periculosidade', 'Periculosidade no mês (%)'],
              ] as const
            ).map(([k, l]) => (
              <div key={k}>
                <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">{l}</label>
                <NumInputBR value={config[k]} onChange={(v) => setConfig({ ...config, [k]: v })} className={inp} />
              </div>
            ))}
            <Link href="/rdo/valores" className="flex items-end text-[10px] font-black uppercase tracking-widest text-[#d4ff3f] hover:underline">
              Tabela de valores por cliente →
            </Link>
            <div className="flex items-center justify-between sm:col-span-3">
              <p className="text-[10px] text-slate-500">{msg}</p>
              <button onClick={salvarConfig} disabled={busy} className="flex items-center gap-2 rounded-xl bg-[#d4ff3f] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]">
                {busy && <Loader2 size={12} className="animate-spin" />} Salvar
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(['tempo', 'condicao'] as const).map((tipo) => (
            <div key={tipo} className="rounded-2xl border border-slate-800 p-4">
              <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]">{tipo === 'tempo' ? 'Tempo' : 'Condição'}</p>
              <ul className="space-y-1">
                {opcoes
                  .filter((o) => o.tipo === tipo)
                  .map((o) => (
                    <li key={o.id} className={`flex items-center justify-between rounded-lg px-2 py-1 text-xs ${o.ativo ? '' : 'opacity-40'}`}>
                      <span>
                        {o.icone ? CLIMA_ICONES[o.icone] : ''} {o.nome}
                      </span>
                      <span className="flex gap-2">
                        <button onClick={() => alternar(o)} className="text-[9px] font-black uppercase text-slate-400 hover:text-white">
                          {o.ativo ? 'Desativar' : 'Ativar'}
                        </button>
                        <button onClick={() => excluir(o)} className="text-slate-500 hover:text-rose-500">
                          <Trash2 size={12} />
                        </button>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-800 p-4">
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Tipo</label>
            <select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as 'tempo' | 'condicao' })} className={inp}>
              <option value="tempo">Tempo</option>
              <option value="condicao">Condição</option>
            </select>
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Nova opção</label>
            <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} className={inp} placeholder="Ex.: garoa" />
          </div>
          <div>
            <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Ícone</label>
            <select value={novo.icone} onChange={(e) => setNovo({ ...novo, icone: e.target.value })} className={inp}>
              {Object.entries(CLIMA_ICONES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v} {k}
                </option>
              ))}
            </select>
          </div>
          <button onClick={adicionar} className="flex items-center gap-1 rounded-xl bg-[#d4ff3f] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a]">
            <Plus size={12} /> Adicionar
          </button>
        </div>
      </div>
    </div>
  );
}
