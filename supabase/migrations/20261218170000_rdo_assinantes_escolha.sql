-- =====================================================================
-- RDO: escolher na assinatura o nome de quem assina (1ª etapa)
--  * rdo_assinantes passa a ter id próprio; usuario_id fica opcional
--    (dá para cadastrar um técnico que não tem login no sistema)
--  * rdo_assinar_elaborador recebe o assinante escolhido
-- Rodar depois de 20261218150000_rdo_assinaturas_fluxo.sql.
-- Pode ser executado mais de uma vez.
-- =====================================================================

alter table public.rdo_assinantes add column if not exists id uuid not null default gen_random_uuid();
alter table public.rdo_assinantes add column if not exists ativo boolean not null default true;
alter table public.rdo_assinantes drop constraint if exists rdo_assinantes_pkey;
alter table public.rdo_assinantes add constraint rdo_assinantes_pkey primary key (id);
alter table public.rdo_assinantes alter column usuario_id drop not null;
create unique index if not exists rdo_assinantes_usuario_uk on public.rdo_assinantes (usuario_id) where usuario_id is not null;

-- Qualquer usuário interno cadastra assinantes; altera os sem login ou o próprio; admin altera todos
drop policy if exists rdo_assinantes_insert on public.rdo_assinantes;
create policy rdo_assinantes_insert on public.rdo_assinantes for insert to authenticated
  with check (public.is_internal_user() and (usuario_id is null or usuario_id = auth.uid() or public.is_admin_user()));
drop policy if exists rdo_assinantes_update on public.rdo_assinantes;
create policy rdo_assinantes_update on public.rdo_assinantes for update to authenticated
  using (public.is_internal_user() and (usuario_id is null or usuario_id = auth.uid() or public.is_admin_user()))
  with check (public.is_internal_user() and (usuario_id is null or usuario_id = auth.uid() or public.is_admin_user()));

alter table public.rdo_relatorios add column if not exists assinatura_elab_assinante uuid;

-- 1ª assinatura com o assinante escolhido
drop function if exists public.rdo_assinar_elaborador(uuid);
create or replace function public.rdo_assinar_elaborador(p_rdo_id uuid, p_assinante_id uuid default null)
returns public.rdo_relatorios
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rdo_relatorios;
  a public.rdo_assinantes;
  agora timestamptz := now();
begin
  if auth.uid() is null or not coalesce(public.is_internal_user(), false) then
    raise exception 'Só usuários da construtora podem assinar como elaborador.';
  end if;
  if p_assinante_id is not null then
    select * into a from public.rdo_assinantes where id = p_assinante_id and ativo;
  else
    select * into a from public.rdo_assinantes where usuario_id = auth.uid() and ativo;
  end if;
  if not found then
    raise exception 'Escolha quem está assinando o RDO.';
  end if;
  select * into r from public.rdo_relatorios where id = p_rdo_id for update;
  if not found then
    raise exception 'RDO não encontrado.';
  end if;
  if r.status not in ('rascunho', 'contestado') then
    raise exception 'Este RDO não está em edição (situação: %).', r.status;
  end if;
  if coalesce(r.total_geral, 0) <= 0 then
    raise exception 'O RDO está sem valores. Inclua mão de obra ou materiais antes de assinar.';
  end if;

  perform set_config('app.rdo_rpc', 'on', true);
  update public.rdo_relatorios
     set status = 'aguardando_responsavel',
         assinatura_elab_nome = a.nome,
         assinatura_elab_cargo = a.cargo,
         assinatura_elab_em = agora,
         assinatura_elab_user = auth.uid(),
         assinatura_elab_assinante = a.id,
         assinatura_elab_codigo = public.rdo_codigo_assinatura(r.id, a.id, agora),
         assinatura_resp_nome = null, assinatura_resp_cargo = null, assinatura_resp_em = null,
         assinatura_resp_user = null, assinatura_resp_codigo = null,
         assinatura_cliente_nome = null, assinatura_cliente_img = null, assinatura_cliente_em = null,
         assinatura_cliente_user = null, assinatura_cliente_cpf = null, assinatura_cliente_codigo = null,
         contestacao = null
   where id = r.id
   returning * into r;
  perform set_config('app.rdo_rpc', 'off', true);
  return r;
end;
$$;
revoke all on function public.rdo_assinar_elaborador(uuid, uuid) from public;
grant execute on function public.rdo_assinar_elaborador(uuid, uuid) to authenticated;

-- 2ª assinatura: o engenheiro usa o cadastro ligado ao login dele (ativo)
create or replace function public.rdo_assinar_responsavel(p_rdo_id uuid)
returns public.rdo_relatorios
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rdo_relatorios;
  a public.rdo_assinantes;
  agora timestamptz := now();
begin
  if not public.rdo_pode_assinar_responsavel() then
    raise exception 'Só o engenheiro responsável cadastrado no RDO pode fazer esta assinatura.';
  end if;
  select * into a from public.rdo_assinantes where usuario_id = auth.uid() and ativo;
  if not found then
    raise exception 'Cadastre seu nome e cargo de assinante antes de assinar.';
  end if;
  select * into r from public.rdo_relatorios where id = p_rdo_id for update;
  if not found then
    raise exception 'RDO não encontrado.';
  end if;
  if r.status <> 'aguardando_responsavel' then
    raise exception 'Este RDO não está aguardando o engenheiro responsável (situação: %).', r.status;
  end if;

  perform set_config('app.rdo_rpc', 'on', true);
  update public.rdo_relatorios
     set status = 'enviado',
         enviado_em = agora,
         assinatura_resp_nome = a.nome,
         assinatura_resp_cargo = a.cargo,
         assinatura_resp_em = agora,
         assinatura_resp_user = auth.uid(),
         assinatura_resp_codigo = public.rdo_codigo_assinatura(r.id, auth.uid(), agora)
   where id = r.id
   returning * into r;
  perform set_config('app.rdo_rpc', 'off', true);
  return r;
end;
$$;
revoke all on function public.rdo_assinar_responsavel(uuid) from public;
grant execute on function public.rdo_assinar_responsavel(uuid) to authenticated;
