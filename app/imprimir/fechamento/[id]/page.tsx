'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { OpcaoClima, Rdo, RdoConfig, RdoFechamento, carregarConfig, carregarOpcoesClima, normalizarRdo } from '@/lib/rdo';
import FechamentoSheet from '@/components/rdo/FechamentoSheet';
import RdoSheet from '@/components/rdo/RdoSheet';
import PrintShell from '@/components/rdo/PrintShell';

function ImprimirFechamentoPageInner() {
  const { id } = useParams();
  const search = useSearchParams();
  const [fech, setFech] = useState<RdoFechamento | null>(null);
  const [rdos, setRdos] = useState<Rdo[]>([]);
  const [clima, setClima] = useState<OpcaoClima[]>([]);
  const [config, setConfig] = useState<RdoConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const comRdos = search.get('rdos') === '1';

  useEffect(() => {
    const load = async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      const [{ data, error: err }, { data: rdoRows }, opcoes, cfg] = await Promise.all([
        supabase.from('rdo_fechamentos').select('*').eq('id', id).single(),
        supabase.from('rdo_relatorios').select('*').eq('fechamento_id', id).order('data'),
        carregarOpcoesClima(),
        carregarConfig(),
      ]);
      if (err || !data) {
        setError('Fechamento não encontrado ou sem permissão.');
        return;
      }
      setFech(data as RdoFechamento);
      setRdos((rdoRows || []).map(normalizarRdo));
      setClima(opcoes);
      setConfig(cfg);
    };
    if (id) load();
  }, [id]);

  if (error) return <p className="p-10 text-center text-sm font-bold text-rose-400">{error}</p>;
  if (!fech)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="animate-spin text-[#d4ff3f]" size={32} />
      </div>
    );

  return (
    <PrintShell title={`Fechamento ${fech.numero} - ${fech.cliente_nome}`} ready autoPrint={search.get('auto') === '1'}>
      <FechamentoSheet
        fechamento={fech}
        rdos={rdos}
        clima={clima}
        empresa={{ nome: config?.responsavel_nome, cargo: config?.responsavel_cargo }}
      />
      {comRdos && rdos.map((r) => <RdoSheet key={r.id} rdo={r} clima={clima} responsavelCargo={config?.responsavel_cargo} />)}
    </PrintShell>
  );
}

export default function ImprimirFechamentoPage() {
  return (
    <Suspense fallback={null}>
      <ImprimirFechamentoPageInner />
    </Suspense>
  );
}
