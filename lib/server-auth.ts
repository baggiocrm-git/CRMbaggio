import { createClient, type User } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const MASTER_ADMIN_EMAIL = 'lucabaggio28@gmail.com';

export type AppRole =
  | 'Administrador'
  | 'Usuário'
  | 'Cliente'
  | 'Auxiliar Administrativo Nível 1'
  | 'Auxiliar Administrativo Nível 2'
  | 'Administrativo Financeiro 1'
  | 'Administrativo Financeiro 2'
  | 'Engenharia RDO'
  | 'Administrador Master'
  | 'Administrador Financeiro';

export type AuthorizedUser = {
  user: User;
  email: string;
  role: string | null;
  isAdmin: boolean;
  isInternalUser: boolean;
  /** 'aal2' quando a sessão foi confirmada com o código do app autenticador (2FA) */
  aal: 'aal1' | 'aal2' | null;
};

/** Perfis que contam como administrador para as proteções de 2FA. */
export const ADMIN_ROLES = ['Administrador', 'Administrador Master', 'Administrador Financeiro'];

export function isMasterUser(user: { email?: string | null } | null | undefined) {
  return (user?.email || '').toLowerCase().trim() === MASTER_ADMIN_EMAIL;
}

/** Conta de administrador (Master ou qualquer perfil de administrador). */
export function isAdminAccount(user: { email?: string | null; user_metadata?: Record<string, unknown> | null } | null | undefined) {
  if (!user) return false;
  const role = typeof user.user_metadata?.role === 'string' ? user.user_metadata.role : '';
  return isMasterUser(user) || ADMIN_ROLES.includes(role);
}

/** Lê o nível de garantia (aal) do token JWT do Supabase. */
export function tokenAal(token: string | null): 'aal1' | 'aal2' | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    const json = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return json.aal === 'aal2' ? 'aal2' : json.aal === 'aal1' ? 'aal1' : null;
  } catch {
    return null;
  }
}

/** Respostas padrão das proteções (o front usa o "code" para pedir o código do autenticador). */
export const respostaMasterProtegido = () =>
  NextResponse.json(
    { error: 'A conta do Administrador Master é protegida e não pode ser excluída nem alterada por outros usuários.', code: 'MASTER_PROTEGIDO' },
    { status: 403 }
  );

export const respostaMfaNecessario = (acao: string) =>
  NextResponse.json(
    { error: `Para ${acao}, confirme com o código de 6 dígitos do seu app autenticador.`, code: 'MFA_REQUIRED' },
    { status: 403 }
  );

function getSupabaseAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Supabase admin credentials are missing on the server.');
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

function extractBearerToken(request: NextRequest | Request) {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  return authHeader.slice('Bearer '.length).trim();
}

export function isAdminUser(user: { email?: string | null; user_metadata?: Record<string, unknown> | null }) {
  const email = user.email?.toLowerCase().trim() || '';
  const role = typeof user.user_metadata?.role === 'string' ? user.user_metadata.role : null;
  return email === MASTER_ADMIN_EMAIL || role === 'Administrador';
}

export function isInternalUser(user: { user_metadata?: Record<string, unknown> | null }) {
  const role = typeof user.user_metadata?.role === 'string' ? user.user_metadata.role : null;
  return role !== 'Cliente';
}

export async function authorizeRequest(
  request: NextRequest | Request,
  options?: { adminOnly?: boolean; allowClient?: boolean }
): Promise<{ ok: boolean; context?: AuthorizedUser; response?: NextResponse }> {
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = getSupabaseAdminClient();
  } catch (error) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: error instanceof Error ? error.message : 'Supabase admin unavailable.' },
        { status: 500 }
      ),
    };
  }

  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const email = user.email?.toLowerCase().trim() || '';
  const role = typeof user.user_metadata?.role === 'string' ? user.user_metadata.role : null;
  const authorizedUser: AuthorizedUser = {
    user,
    email,
    role,
    isAdmin: isAdminUser(user),
    isInternalUser: isInternalUser(user),
    aal: tokenAal(token),
  };

  if (options?.adminOnly && !authorizedUser.isAdmin) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  if (!options?.allowClient && !authorizedUser.isInternalUser) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return { ok: true, context: authorizedUser };
}
