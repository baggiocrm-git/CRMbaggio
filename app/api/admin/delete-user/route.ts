import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { authorizeRequest, isAdminAccount, isMasterUser, respostaMasterProtegido, respostaMfaNecessario } from '@/lib/server-auth';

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

    const { id } = await req.json();

    if (!id) {
      return NextResponse.json({ error: 'Missing user ID' }, { status: 400 });
    }

    // Don't allow deleting yourself
    if (id === authorization.context.user.id) {
      return NextResponse.json({ error: 'Cannot delete your own account' }, { status: 400 });
    }

    const { data: alvo, error: alvoError } = await supabaseAdmin.auth.admin.getUserById(id);
    if (alvoError || !alvo?.user) {
      return NextResponse.json({ error: alvoError?.message || 'Usuário não encontrado.' }, { status: 404 });
    }

    // 1) A conta do Administrador Master nunca pode ser excluída
    if (isMasterUser(alvo.user)) {
      return respostaMasterProtegido();
    }

    // 2) Excluir qualquer administrador exige a confirmação em duas etapas (app autenticador)
    if (isAdminAccount(alvo.user) && authorization.context.aal !== 'aal2') {
      return respostaMfaNecessario('excluir um administrador');
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Error in delete-user API:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
