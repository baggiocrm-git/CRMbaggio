'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { OpcaoClima, Rdo, carregarConfig, carregarOpcoesClima, normalizarRdo } from '@/lib/rdo';
import RdoSheet from '@/components/rdo/RdoSheet';
import PrintShell from '@/components/rdo/PrintShell';

function ImprimirRdoPageInner() {
  const { id } = useParams();
  const search = useSearchParams();
  const [rdo, setRdo] = useState<Rdo | null>(null);
  const [clima, setClima] = useState<OpcaoClima[]>([]);
  const [cargo, setCargo] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      const [{ data, error: err }, opcoes, config] = await Promise.all([
        supabase.from('rdo_relatorios').select('*').eq('id', id).single(),
        carregarOpcoesClima(),
        carregarConfig(),
      ]);
      if (err || !data) {
        setError('RDO não encontrado ou sem permissão.');
        return;
      }
      setRdo(normalizarRdo(data));
      setClima(opcoes);
      setCargo(config.responsavel_cargo);
    };
    if (id) load();
  }, [id]);

  if (error) return <p className="p-10 text-center text-sm font-bold text-rose-400">{error}</p>;
  if (!rdo)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="animate-spin text-[#d4ff3f]" size={32} />
      </div>
    );

  return (
    <PrintShell title={`RDO ${rdo.numero} - ${rdo.cliente_nome}`} ready autoPrint={search.get('auto') === '1'}>
      <RdoSheet rdo={rdo} clima={clima} responsavelCargo={cargo} />
    </PrintShell>
  );
}

export default function ImprimirRdoPage() {
  return (
    <Suspense fallback={null}>
      <ImprimirRdoPageInner />
    </Suspense>
  );
}
