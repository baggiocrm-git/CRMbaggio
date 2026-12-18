import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { authorizeRequest, isAdminAccount, isMasterUser, respostaMasterProtegido, respostaMfaNecessario } from '@/lib/server-auth';

/**
 * Define uma senha provisória para um usuário. No próximo login ele é obrigado a criar uma senha nova.
 * Regras: a conta Master só pode ter a senha definida por ela mesma; para administradores, exige 2FA.
 */
export async function POST(req: Request) {
  try {
    const authorization = await authorizeRequest(req, { adminOnly: true });
    if (!authorization.ok || !authorization.context) {
      return authorization.response;
    }

    const { id, password } = await req.json();
    const senha = typeof password === 'string' ? password : '';
    if (!id) {
      return NextResponse.json({ error: 'Usuário não informado.' }, { status: 400 });
    }
    if (senha.length < 8) {
      return NextResponse.json({ error: 'A senha provisória precisa ter pelo menos 8 caracteres.' }, { status: 400 });
    }

    const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: alvo, error: alvoError } = await supabaseAdmin.auth.admin.getUserById(id);
    if (alvoError || !alvo?.user) {
      return NextResponse.json({ error: alvoError?.message || 'Usuário não encontrado.' }, { status: 404 });
    }

    if (isMasterUser(alvo.user) && !isMasterUser(authorization.context.user)) {
      return respostaMasterProtegido();
    }
    if (isAdminAccount(alvo.user) && authorization.context.aal !== 'aal2') {
      return respostaMfaNecessario('definir a senha de um administrador');
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(id, {
      password: senha,
      user_metadata: { ...(alvo.user.user_metadata || {}), must_change_password: true },
    });
    if (error) {
      const msg = /weak|short|characters/i.test(error.message) ? 'Senha fraca: use letras e números, com pelo menos 8 caracteres.' : error.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Error in set-temp-password API:', err);
    return NextResponse.json({ error: 'Erro interno ao definir a senha.' }, { status: 500 });
  }
}
