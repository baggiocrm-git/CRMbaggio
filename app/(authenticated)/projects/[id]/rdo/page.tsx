'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  FileText,
  LayoutGrid,
  List,
  Loader2,
  Plus,
} from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { RDO, Project } from '@/lib/types';
import { motion } from 'motion/react';

export default function ProjectRDOPage() {
  const { id } = useParams();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [rdos, setRdos] = useState<RDO[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');
  const [sortField, setSortField] = useState<'date' | 'climate'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const { data: projectData, error: projectError } = await supabase
          .from('projetos')
          .select('*')
          .eq('id', id)
          .single();

        if (projectError) throw projectError;
        setProject(projectData);

        const { data: rdosData, error: rdosError } = await supabase
          .from('rdos')
          .select('*')
          .eq('projeto_id', id)
          .order('data', { ascending: false });

        if (rdosError) throw rdosError;
        setRdos(rdosData || []);
      } catch (error) {
        console.error('Error fetching RDOs:', error);
      } finally {
        setLoading(false);
      }
    };

    if (id) fetchData();
  }, [id]);

  const sortedRdos = useMemo(() => {
    const items = [...rdos];
    const multiplier = sortDirection === 'asc' ? 1 : -1;

    if (sortField === 'climate') {
      return items.sort((a, b) => {
        const climateA = `${a.clima_manha || ''} ${a.clima_tarde || ''}`.trim();
        const climateB = `${b.clima_manha || ''} ${b.clima_tarde || ''}`.trim();
        return climateA.localeCompare(climateB, 'pt-BR', { sensitivity: 'base' }) * multiplier;
      });
    }

    return items.sort((a, b) => (new Date(a.data).getTime() - new Date(b.data).getTime()) * multiplier);
  }, [rdos, sortDirection, sortField]);

  const handleSort = (field: 'date' | 'climate') => {
    if (sortField === field) {
      setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
      return;
    }

    setSortField(field);
    setSortDirection(field === 'date' ? 'desc' : 'asc');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="animate-spin text-[#d4ff3f]" size={32} />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="p-8 text-center">
        <AlertCircle className="mx-auto mb-4 text-rose-500" size={48} />
        <h2 className="text-xl font-black text-white">Projeto não encontrado</h2>
        <Link href="/projects" className="mt-4 inline-block text-[#d4ff3f] hover:underline">
          Voltar para Projetos
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20">
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center gap-4">
          <button
            onClick={() => router.back()}
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-[#1a1a1a] hover:text-white"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-black italic tracking-tight text-white">
              Relatório Diário de <span className="text-[#d4ff3f]">Obra</span>
            </h1>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
              Projeto: {project.nome}
            </p>
          </div>
          <Link
            href="/rdo/novo"
            className="ml-auto flex items-center gap-2 rounded-2xl bg-[#d4ff3f] px-6 py-3 text-[10px] font-black uppercase tracking-widest text-[#0a0a0a] shadow-lg shadow-[#d4ff3f]/10 transition-all hover:bg-[#c4ef2f] active:scale-[0.98]"
          >
            <Plus size={16} /> Novo RDO (por cliente)
          </Link>
        </div>
        <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs font-bold text-amber-300">
          Estes são os RDOs antigos desta obra, mantidos para consulta. Os novos RDOs são feitos por cliente, em{' '}
          <Link href="/rdo" className="underline">
            RDO Diário
          </Link>
          , com homem-hora, valores e assinatura online do cliente.
        </div>

        {rdos.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-800 bg-[#1a1a1a] p-12 text-center">
            <FileText className="mx-auto mb-4 text-slate-700" size={48} />
            <p className="font-bold text-slate-500">Nenhum relatório diário encontrado para este projeto.</p>
            <p className="mt-1 text-xs text-slate-600">Comece criando o primeiro relatório do dia.</p>
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-col gap-3 rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-[10px] font-black uppercase tracking-widest transition-all ${
                    viewMode === 'cards'
                      ? 'bg-[#d4ff3f] text-[#0a0a0a]'
                      : 'border border-slate-800/50 bg-[#0a0a0a] text-slate-300 hover:text-white'
                  }`}
                >
                  <LayoutGrid size={14} />
                  Cards
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-[10px] font-black uppercase tracking-widest transition-all ${
                    viewMode === 'list'
                      ? 'bg-[#d4ff3f] text-[#0a0a0a]'
                      : 'border border-slate-800/50 bg-[#0a0a0a] text-slate-300 hover:text-white'
                  }`}
                >
                  <List size={14} />
                  Lista
                </button>
              </div>
            </div>

            {viewMode === 'cards' ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {sortedRdos.map((rdo, index) => (
                  <motion.div
                    key={rdo.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                  >
                    <Link
                      href={`/projects/${id}/rdo/${rdo.id}`}
                      className="group block rounded-3xl border border-slate-800/50 bg-[#1a1a1a] p-6 shadow-sm transition-all hover:border-[#d4ff3f]/50 hover:shadow-xl hover:shadow-[#d4ff3f]/5"
                    >
                      <div className="mb-4 flex items-center justify-between">
                        <div className="rounded-2xl bg-[#0a0a0a] p-3 text-[#d4ff3f] transition-colors group-hover:bg-[#d4ff3f] group-hover:text-[#0a0a0a]">
                          <Calendar size={20} />
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Data</p>
                          <p className="text-sm font-black text-white">
                            {new Date(rdo.data).toLocaleDateString('pt-BR')}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-slate-400">
                          <Clock size={14} />
                          <span className="text-[10px] font-bold uppercase tracking-tight">
                            Clima: {rdo.clima_manha || '-'} / {rdo.clima_tarde || '-'}
                          </span>
                        </div>

                        <div className="border-t border-slate-800/50 pt-3">
                          <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-slate-500">
                            Atividades
                          </p>
                          <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                            {rdo.atividades || 'Nenhuma atividade registrada.'}
                          </p>
                        </div>
                      </div>

                      <div className="mt-6 flex items-center justify-between">
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]">
                          Ver Detalhes <ChevronRight size={12} />
                        </span>
                        <span className="text-[9px] font-bold text-slate-600">
                          {new Date(rdo.created_at).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </Link>
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="overflow-hidden rounded-3xl border border-slate-800/50 bg-[#1a1a1a]">
                <div className="hidden grid-cols-[140px_180px_minmax(0,1fr)_120px] gap-4 border-b border-slate-800/50 bg-[#0f0f0f] px-5 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 md:grid">
                  <button
                    type="button"
                    onClick={() => handleSort('date')}
                    className="inline-flex items-center gap-1 text-left transition-colors hover:text-white"
                  >
                    <span>Data</span>
                    {sortField === 'date' ? (
                      sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />
                    ) : (
                      <ChevronDown size={13} className="opacity-40" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSort('climate')}
                    className="inline-flex items-center gap-1 text-left transition-colors hover:text-white"
                  >
                    <span>Clima</span>
                    {sortField === 'climate' ? (
                      sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />
                    ) : (
                      <ChevronDown size={13} className="opacity-40" />
                    )}
                  </button>
                  <span>Atividades</span>
                  <span className="text-right">Ação</span>
                </div>
                <div className="divide-y divide-slate-800/50">
                  {sortedRdos.map((rdo) => (
                    <Link
                      key={rdo.id}
                      href={`/projects/${id}/rdo/${rdo.id}`}
                      className="grid grid-cols-1 gap-3 px-5 py-4 transition-all hover:bg-[#111111] md:grid-cols-[140px_180px_minmax(0,1fr)_120px] md:items-center md:gap-4"
                    >
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 md:hidden">
                          Data
                        </p>
                        <p className="text-sm font-black text-white">
                          {new Date(rdo.data).toLocaleDateString('pt-BR')}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 md:hidden">
                          Clima
                        </p>
                        <p className="text-xs font-bold uppercase tracking-tight text-slate-300">
                          {rdo.clima_manha || '-'} / {rdo.clima_tarde || '-'}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 md:hidden">
                          Atividades
                        </p>
                        <p className="truncate text-sm text-slate-300">
                          {rdo.atividades || 'Nenhuma atividade registrada.'}
                        </p>
                      </div>
                      <div className="flex justify-start md:justify-end">
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#d4ff3f]">
                          Abrir <ChevronRight size={12} />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
