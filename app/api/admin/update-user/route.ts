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

    const { id, name, role } = await req.json();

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

    const { data, error } = await supabaseAdmin.auth.admin.updateUserById(id, {
      user_metadata: {
        ...(alvo.user.user_metadata || {}),
        full_name: name,
        role: role
      }
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ user: data.user });
  } catch (err) {
    console.error('Error in update-user API:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
