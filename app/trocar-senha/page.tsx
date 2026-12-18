'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, Loader2, Lock } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { getDefaultPathForRole, getRoleFromUser } from '@/lib/navigation';
import SenhaInput from '@/components/security/SenhaInput';

type Modo = 'provisoria' | 'recuperar' | 'voluntaria';

const inp =
  'w-full bg-[#0a0a0a] border border-slate-800/50 rounded-2xl py-3.5 pl-12 pr-4 text-white font-bold focus:ring-2 focus:ring-[#d4ff3f]/30 focus:border-[#d4ff3f]/50 transition-all outline-none placeholder:text-slate-700';
const lbl = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1 mb-1.5';
const icone = <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600" size={18} />;

const traduzir = (m: string) => {
  if (/different from the old/i.test(m)) return 'A nova senha precisa ser diferente da senha atual.';
  if (/weak|at least|characters/i.test(m)) return 'Senha fraca: use pelo menos 8 caracteres, com letras e números.';
  if (/invalid login|invalid credentials/i.test(m)) return 'A senha atual está incorreta.';
  if (/reauth/i.test(m)) return 'Por segurança, saia e entre de novo antes de trocar a senha.';
  return m;
};

function destinoDoUsuario(user: User) {
  const role = getRoleFromUser(user);
  return role === 'Cliente' ? '/client/rdos' : getDefaultPathForRole(role);
}

function TrocarSenha() {
  const router = useRouter();
  const params = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [modo, setModo] = useState<Modo>('voluntaria');
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    let ativo = true;
    const recuperacao = params.get('modo') === 'recuperar';

    const aplicar = (u: User | null, evento?: string) => {
      if (!ativo || !u) return;
      setUser(u);
      if (recuperacao || evento === 'PASSWORD_RECOVERY') setModo('recuperar');
      else if (u.user_metadata?.must_change_password) setModo('provisoria');
      else setModo('voluntaria');
      setCarregando(false);
    };

    const { data: sub } = supabase.auth.onAuthStateChange((evento: string, sessao: { user: User } | null) => {
      if (sessao?.user) aplicar(sessao.user, evento);
    });

    supabase.auth.getSession().then(({ data }: { data: { session: { user: User } | null } }) => {
      if (data.session?.user) aplicar(data.session.user);
      else
        // o link de recuperação pode levar um instante para virar sessão
        setTimeout(() => {
          if (ativo) setCarregando(false);
        }, recuperacao ? 3000 : 600);
    });

    return () => {
      ativo = false;
      sub?.subscription?.unsubscribe();
    };
  }, [params]);

  const requisitos = [
    { ok: nova.length >= 8, t: 'Pelo menos 8 caracteres' },
    { ok: /[a-zA-Z]/.test(nova) && /\d/.test(nova), t: 'Letras e números' },
    { ok: nova.length > 0 && nova === confirma, t: 'As duas senhas iguais' },
  ];
  const valida = requisitos.every((r) => r.ok) && (modo !== 'voluntaria' || atual.length > 0);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !valida) return;
    setBusy(true);
    setErro(null);
    try {
      if (modo === 'voluntaria') {
        const { error } = await supabase.auth.signInWithPassword({ email: user.email || '', password: atual });
        if (error) throw error;
      }
      const { data, error } = await supabase.auth.updateUser({ password: nova, data: { must_change_password: false } });
      if (error) throw error;
      setOk(true);
      const destino = destinoDoUsuario((data?.user as User) || user);
      setTimeout(() => router.replace(destino), 1500);
    } catch (err) {
      setErro(traduzir(err instanceof Error ? err.message : String((err as { message?: string })?.message || 'Erro ao trocar a senha.')));
    } finally {
      setBusy(false);
    }
  };

  const sair = async () => {
    await supabase.auth.signOut().catch(() => {});
    router.replace('/login');
  };

  const titulo =
    modo === 'provisoria' ? 'Crie sua nova senha' : modo === 'recuperar' ? 'Recuperar senha' : 'Alterar minha senha';
  const subtitulo =
    modo === 'provisoria'
      ? 'Você entrou com uma senha provisória. Para continuar, crie uma senha só sua.'
      : modo === 'recuperar'
        ? 'Crie uma nova senha para a sua conta.'
        : 'Confirme a senha atual e escolha a nova.';

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] p-4 text-white">
      <div className="w-full max-w-md space-y-6 rounded-[32px] border border-slate-800/60 bg-[#141414] p-8 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-[#d4ff3f]/10 p-3 text-[#d4ff3f]">
            <KeyRound size={22} />
          </div>
          <div>
            <h1 className="text-xl font-black">{titulo}</h1>
            {user?.email && <p className="text-xs text-slate-500">{user.email}</p>}
          </div>
        </div>

        {carregando ? (
          <Loader2 className="mx-auto animate-spin text-slate-500" />
        ) : !user ? (
          <div className="space-y-4">
            <p className="flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              {params.get('modo') === 'recuperar'
                ? 'O link de recuperação é inválido ou já expirou. Peça um novo em "Esqueci minha senha", na tela de login.'
                : 'Sua sessão expirou. Entre de novo para trocar a senha.'}
            </p>
            <button onClick={() => router.replace('/login')} className="w-full rounded-2xl bg-[#d4ff3f] py-3.5 text-xs font-black uppercase tracking-widest text-[#0a0a0a]">
              Ir para o login
            </button>
          </div>
        ) : ok ? (
          <p className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-bold text-emerald-300">
            <CheckCircle2 size={18} /> Senha alterada. Entrando no sistema…
          </p>
        ) : (
          <form onSubmit={salvar} className="space-y-4">
            <p className="text-sm text-slate-400">{subtitulo}</p>
            {modo === 'voluntaria' && (
              <div>
                <label className={lbl}>Senha atual</label>
                <SenhaInput value={atual} onChange={setAtual} className={inp} icon={icone} autoComplete="current-password" autoFocus />
              </div>
            )}
            <div>
              <label className={lbl}>Nova senha</label>
              <SenhaInput value={nova} onChange={setNova} className={inp} icon={icone} autoComplete="new-password" autoFocus={modo !== 'voluntaria'} />
            </div>
            <div>
              <label className={lbl}>Repita a nova senha</label>
              <SenhaInput value={confirma} onChange={setConfirma} className={inp} icon={icone} autoComplete="new-password" />
            </div>
            <ul className="space-y-1 text-[11px]">
              {requisitos.map((r) => (
                <li key={r.t} className={r.ok ? 'text-emerald-400' : 'text-slate-500'}>
                  {r.ok ? '✔' : '•'} {r.t}
                </li>
              ))}
            </ul>
            {erro && (
              <p className="flex items-start gap-2 text-xs font-bold text-rose-400">
                <AlertCircle size={14} className="mt-0.5 shrink-0" /> {erro}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !valida}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#d4ff3f] py-3.5 text-xs font-black uppercase tracking-widest text-[#0a0a0a] disabled:opacity-40"
            >
              {busy && <Loader2 size={16} className="animate-spin" />} Salvar nova senha
            </button>
            <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
              {modo === 'voluntaria' ? (
                <button type="button" onClick={() => router.back()} className="flex items-center gap-1 text-slate-500 hover:text-white">
                  <ArrowLeft size={12} /> Voltar
                </button>
              ) : (
                <span />
              )}
              <button type="button" onClick={sair} className="text-slate-500 hover:text-rose-400">
                Sair
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function TrocarSenhaPage() {
  return (
    <Suspense fallback={null}>
      <TrocarSenha />
    </Suspense>
  );
}
