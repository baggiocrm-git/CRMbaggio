-- =====================================================================
-- Proteção da conta do Administrador Master (lucabaggio28@gmail.com)
-- Impede, direto no banco, excluir a conta, trocar o e-mail ou bloqueá-la
-- (vale para a API, chamadas diretas e o painel do Supabase).
-- Para desfazer em caso de necessidade:
--   drop trigger if exists trg_protege_admin_master on auth.users;
-- =====================================================================

create or replace function public.protege_admin_master()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  master constant text := 'lucabaggio28@gmail.com';
begin
  if tg_op = 'DELETE' then
    if lower(old.email) = master then
      raise exception 'A conta do Administrador Master não pode ser excluída.';
    end if;
    return old;
  end if;

  if lower(old.email) = master then
    if lower(coalesce(new.email, '')) <> master then
      raise exception 'O e-mail da conta do Administrador Master não pode ser alterado.';
    end if;
    if new.banned_until is not null and new.banned_until > now() then
      raise exception 'A conta do Administrador Master não pode ser bloqueada.';
    end if;
    if new.deleted_at is not null and old.deleted_at is null then
      raise exception 'A conta do Administrador Master não pode ser excluída.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protege_admin_master on auth.users;
create trigger trg_protege_admin_master
before update or delete on auth.users
for each row execute function public.protege_admin_master();
