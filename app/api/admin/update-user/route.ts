import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import {
  ADMIN_ROLES,
  authorizeRequest,
  isAdminAccount,
  isMasterUser,
  respostaMasterProtegido,
  respostaMfaNecessario,
} from '@/lib/server-auth';

export async function POST(req: Request) {
  try {
    const authorization = await authorizeRequest(req, { adminOnly: true });
    if (!authorization.ok || !authorization.context) {
      return authorization.response;
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    const { id, name, role, email } = await req.json();

    if (!id) {
      return NextResponse.json({ error: 'Missing user ID' }, { status: 400 });
    }

    const { data: alvo, error: alvoError } = await supabaseAdmin.auth.admin.getUserById(id);
    if (alvoError || !alvo?.user) {
      return NextResponse.json({ error: alvoError?.message || 'Usuário não encontrado.' }, { status: 404 });
    }

    // 1) Só o próprio Administrador Master pode alterar a conta dele
    if (isMasterUser(alvo.user) && !isMasterUser(authorization.context.user)) {
      return respostaMasterProtegido();
    }

    // 2) Mexer em perfil de administrador (rebaixar um admin ou promover alguém a admin) exige 2FA
    const roleAtual = typeof alvo.user.user_metadata?.role === 'string' ? alvo.user.user_metadata.role : '';
    const mudouPerfil = Boolean(role) && role !== roleAtual;
    const envolveAdmin = isAdminAccount(alvo.user) || ADMIN_ROLES.includes(String(role || ''));
    if (mudouPerfil && envolveAdmin && authorization.context.aal !== 'aal2') {
      return respostaMfaNecessario('alterar o perfil de um administrador');
    }

    // 3) Troca de e-mail (login)
    const emailNovo = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const mudouEmail = Boolean(emailNovo) && emailNovo !== (alvo.user.email || '').toLowerCase();
    if (mudouEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNovo)) {
        return NextResponse.json({ error: 'E-mail inválido.' }, { status: 400 });
      }
      if (isMasterUser(alvo.user)) {
        return NextResponse.json({ error: 'O e-mail do Administrador Master não pode ser alterado.', code: 'MASTER_PROTEGIDO' }, { status: 403 });
      }
      if (isAdminAccount(alvo.user) && authorization.context.aal !== 'aal2') {
        return respostaMfaNecessario('trocar o e-mail de um administrador');
      }
    }

    const metadata: Record<string, unknown> = { ...(alvo.user.user_metadata || {}) };
    if (name !== undefined) metadata.full_name = name;
    if (role !== undefined) metadata.role = role;

    const { data, error } = await supabaseAdmin.auth.admin.updateUserById(id, {
      user_metadata: metadata,
      ...(mudouEmail ? { email: emailNovo, email_confirm: true } : {}),
    });

    if (error) {
      const msg = /already|registered|exists/i.test(error.message) ? 'Já existe outro usuário com este e-mail.' : error.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    // Mantém o e-mail do solicitante (Contatos) igual ao do login
    if (mudouEmail) {
      await supabaseAdmin.from('contatos').update({ email: emailNovo }).eq('usuario_id', id);
    }

    return NextResponse.json({ user: data.user });
  } catch (err) {
    console.error('Error in update-user API:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
