-- =====================================================================
-- RDO: fluxo de assinatura em 3 etapas, com selo padrão (sem desenho)
--   1) quem elaborou o RDO (funcionário / técnico de segurança)
--   2) engenheiro responsável da construtora
--   3) solicitante do cliente (nome do cadastro + CPF + confirmação)
-- Cada assinante da construtora tem um cadastro (nome e cargo), feito
-- na primeira assinatura. Pode ser executado mais de uma vez.
-- =====================================================================

-- 1. Cadastro de assinantes da construtora ---------------------------------
create table if not exists public.rdo_assinantes (
  usuario_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null check (btrim(nome) <> ''),
  cargo text not null check (btrim(cargo) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.rdo_assinantes enable row level security;
drop policy if exists rdo_assinantes_select on public.rdo_assinantes;
create policy rdo_assinantes_select on public.rdo_assinantes for select to authenticated
  using (public.is_internal_user());
drop policy if exists rdo_assinantes_insert on public.rdo_assinantes;
create policy rdo_assinantes_insert on public.rdo_assinantes for insert to authenticated
  with check (public.is_internal_user() and (usuario_id = auth.uid() or public.is_admin_user()));
drop policy if exists rdo_assinantes_update on public.rdo_assinantes;
create policy rdo_assinantes_update on public.rdo_assinantes for update to authenticated
  using (public.is_internal_user() and (usuario_id = auth.uid() or public.is_admin_user()))
  with check (public.is_internal_user() and (usuario_id = auth.uid() or public.is_admin_user()));
drop policy if exists rdo_assinantes_delete on public.rdo_assinantes;
create policy rdo_assinantes_delete on public.rdo_assinantes for delete to authenticated
  using (public.is_admin_user());

-- 2. Engenheiro responsável (configuração) ---------------------------------
alter table public.rdo_config add column if not exists engenheiro_usuario_id uuid
  references auth.users(id) on delete set null;

-- Só administrador troca o engenheiro responsável
create or replace function public.rdo_config_guard_engenheiro()
returns trigger
language plpgsql
as $$
begin
  if new.engenheiro_usuario_id is distinct from old.engenheiro_usuario_id
     and auth.uid() is not null and not coalesce(public.is_admin_user(), false) then
    raise exception 'Só administradores podem definir o engenheiro responsável.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_rdo_config_engenheiro on public.rdo_config;
create trigger trg_rdo_config_engenheiro before update on public.rdo_config
for each row execute function public.rdo_config_guard_engenheiro();

-- 3. Colunas de assinatura no RDO -------------------------------------------
alter table public.rdo_relatorios
  add column if not exists assinatura_elab_nome text,
  add column if not exists assinatura_elab_cargo text,
  add column if not exists assinatura_elab_em timestamptz,
  add column if not exists assinatura_elab_user uuid,
  add column if not exists assinatura_elab_codigo text,
  add column if not exists assinatura_resp_nome text,
  add column if not exists assinatura_resp_cargo text,
  add column if not exists assinatura_resp_em timestamptz,
  add column if not exists assinatura_resp_user uuid,
  add column if not exists assinatura_resp_codigo text,
  add column if not exists assinatura_cliente_cpf text,
  add column if not exists assinatura_cliente_codigo text;

alter table public.rdo_relatorios drop constraint if exists rdo_relatorios_status_check;
alter table public.rdo_relatorios add constraint rdo_relatorios_status_check
  check (status in ('rascunho', 'aguardando_responsavel', 'enviado', 'assinado', 'contestado'));

-- 4. Auxiliares ----------------------------------------------------------------
create or replace function public.rdo_cpf_valido(p text)
returns boolean
language plpgsql
immutable
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  s int;
  r int;
  i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then
    return false;
  end if;
  s := 0;
  for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  if r <> substr(d, 10, 1)::int then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  return r = substr(d, 11, 1)::int;
end;
$$;

-- Código curto de verificação impresso no selo
create or replace function public.rdo_codigo_assinatura(p_rdo uuid, p_user uuid, p_em timestamptz)
returns text
language sql
immutable
as $$
  select upper(substr(md5(p_rdo::text || ':' || coalesce(p_user::text, '') || ':' || p_em::text), 1, 10));
$$;

-- Pode assinar como engenheiro responsável?
create or replace function public.rdo_pode_assinar_responsavel()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with cfg as (select (select engenheiro_usuario_id from public.rdo_config limit 1) as eng)
  select coalesce(
    auth.uid() is not null and (
      (cfg.eng is not null and auth.uid() = cfg.eng)
      or (cfg.eng is null and coalesce(public.is_admin_user(), false))
    ), false)
  from cfg;
$$;
revoke all on function public.rdo_pode_assinar_responsavel() from public;
grant execute on function public.rdo_pode_assinar_responsavel() to authenticated;

-- 5. Trava do RDO (substitui a anterior) --------------------------------------
create or replace function public.rdo_relatorios_guard()
returns trigger
language plpgsql
as $$
declare
  via_rpc boolean := coalesce(current_setting('app.rdo_rpc', true), '') = 'on';
  v_fech_status text;
  ignore_keys text[] := array['status', 'fechamento_id', 'updated_at', 'enviado_em'];
  sig_keys text[] := array[
    'assinatura_elab_nome', 'assinatura_elab_cargo', 'assinatura_elab_em', 'assinatura_elab_user', 'assinatura_elab_codigo',
    'assinatura_resp_nome', 'assinatura_resp_cargo', 'assinatura_resp_em', 'assinatura_resp_user', 'assinatura_resp_codigo',
    'assinatura_cliente_nome', 'assinatura_cliente_img', 'assinatura_cliente_em', 'assinatura_cliente_user',
    'assinatura_cliente_cpf', 'assinatura_cliente_codigo', 'contestacao'];
begin
  if tg_op = 'DELETE' then
    if old.status not in ('rascunho', 'contestado') then
      raise exception 'Só é possível excluir RDO em rascunho ou contestado.';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and not via_rpc then
    if old.status = 'assinado' and new.status <> 'assinado' then
      raise exception 'RDO assinado pelo cliente não pode voltar para edição.';
    end if;
    if old.status in ('aguardando_responsavel', 'enviado', 'assinado')
       and (to_jsonb(new) - ignore_keys) is distinct from (to_jsonb(old) - ignore_keys) then
      raise exception 'RDO % está em assinatura e não pode ser editado. Retire da assinatura antes de alterar.', old.numero;
    end if;
    if new.status is distinct from old.status and new.status <> 'rascunho' then
      raise exception 'As assinaturas do RDO seguem o fluxo: quem elaborou, engenheiro responsável e cliente.';
    end if;
    if (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(sig_keys) k)
       is distinct from (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(sig_keys) k) then
      raise exception 'Assinaturas só podem ser feitas pelo fluxo de assinatura.';
    end if;
    -- Voltar para edição desfaz as assinaturas da construtora
    if new.status = 'rascunho' and old.status in ('aguardando_responsavel', 'enviado') then
      new.assinatura_elab_nome := null; new.assinatura_elab_cargo := null; new.assinatura_elab_em := null;
      new.assinatura_elab_user := null; new.assinatura_elab_codigo := null;
      new.assinatura_resp_nome := null; new.assinatura_resp_cargo := null; new.assinatura_resp_em := null;
      new.assinatura_resp_user := null; new.assinatura_resp_codigo := null;
    end if;
    if new.fechamento_id is distinct from old.fechamento_id and old.fechamento_id is not null then
      select status into v_fech_status from public.rdo_fechamentos where id = old.fechamento_id;
      if v_fech_status in ('enviado', 'aprovado') then
        raise exception 'RDO % está em um fechamento % e não pode ser retirado.', old.numero, v_fech_status;
      end if;
    end if;
  end if;

  if tg_op = 'INSERT' and not via_rpc then
    new.status := 'rascunho';
    new.assinatura_elab_nome := null; new.assinatura_elab_cargo := null; new.assinatura_elab_em := null;
    new.assinatura_elab_user := null; new.assinatura_elab_codigo := null;
    new.assinatura_resp_nome := null; new.assinatura_resp_cargo := null; new.assinatura_resp_em := null;
    new.assinatura_resp_user := null; new.assinatura_resp_codigo := null;
    new.assinatura_cliente_nome := null; new.assinatura_cliente_img := null; new.assinatura_cliente_em := null;
    new.assinatura_cliente_user := null; new.assinatura_cliente_cpf := null; new.assinatura_cliente_codigo := null;
    new.contestacao := null;
  end if;

  new.updated_at := now();
  new.total_mao_obra := public.rdo_total_mao_obra(new.equipe);
  new.total_materiais := public.rdo_total_materiais(new.materiais, new.taxa_adm_percent);
  new.total_geral := new.total_mao_obra + new.total_materiais;
  return new;
end;
$$;

-- 6. Etapa 1: quem elaborou -------------------------------------------------------
create or replace function public.rdo_assinar_elaborador(p_rdo_id uuid)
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
  select * into a from public.rdo_assinantes where usuario_id = auth.uid();
  if not found then
    raise exception 'Cadastre seu nome e cargo de assinante antes de assinar.';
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
         assinatura_elab_codigo = public.rdo_codigo_assinatura(r.id, auth.uid(), agora),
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
revoke all on function public.rdo_assinar_elaborador(uuid) from public;
grant execute on function public.rdo_assinar_elaborador(uuid) to authenticated;

-- 7. Etapa 2: engenheiro responsável ------------------------------------------------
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
  select * into a from public.rdo_assinantes where usuario_id = auth.uid();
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

-- 8. Etapa 3: solicitante do cliente (nome do cadastro + CPF) --------------------
drop function if exists public.assinar_rdo(uuid, text, text, text, text);

create or replace function public.assinar_rdo(
  p_rdo_id uuid,
  p_decisao text,              -- 'assinado' | 'contestado'
  p_cpf text default null,
  p_comentario text default null
)
returns public.rdo_relatorios
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rdo_relatorios;
  v_nome text;
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  agora timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if p_decisao not in ('assinado', 'contestado') then
    raise exception 'Decisão inválida: %', p_decisao;
  end if;

  select * into r from public.rdo_relatorios where id = p_rdo_id for update;
  if not found then
    raise exception 'RDO não encontrado.';
  end if;

  -- Quem assina é o contato do cliente ligado a este login (de preferência o solicitante do RDO)
  select c.nome into v_nome
    from public.contatos c
   where c.usuario_id = auth.uid()
     and lower(trim(c.empresa)) = lower(trim(r.cliente_nome))
   order by (c.id = r.solicitante_id) desc
   limit 1;
  if v_nome is null then
    raise exception 'Seu login não está ligado a um solicitante deste cliente.';
  end if;

  if r.status <> 'enviado' then
    raise exception 'Este RDO não está aguardando a sua assinatura (situação: %).', r.status;
  end if;
  if p_decisao = 'assinado' and not public.rdo_cpf_valido(v_cpf) then
    raise exception 'CPF inválido. Confira os números.';
  end if;
  if p_decisao = 'contestado' and coalesce(trim(p_comentario), '') = '' then
    raise exception 'Informe o que precisa ser corrigido.';
  end if;

  perform set_config('app.rdo_rpc', 'on', true);
  if p_decisao = 'assinado' then
    update public.rdo_relatorios
       set status = 'assinado',
           assinatura_cliente_nome = v_nome,
           assinatura_cliente_cpf = v_cpf,
           assinatura_cliente_img = null,
           assinatura_cliente_em = agora,
           assinatura_cliente_user = auth.uid(),
           assinatura_cliente_codigo = public.rdo_codigo_assinatura(r.id, auth.uid(), agora),
           contestacao = null
     where id = r.id
     returning * into r;
  else
    update public.rdo_relatorios
       set status = 'contestado',
           assinatura_cliente_nome = v_nome,
           assinatura_cliente_em = agora,
           assinatura_cliente_user = auth.uid(),
           contestacao = trim(p_comentario)
     where id = r.id
     returning * into r;
  end if;
  perform set_config('app.rdo_rpc', 'off', true);
  return r;
end;
$$;
revoke all on function public.assinar_rdo(uuid, text, text, text) from public;
grant execute on function public.assinar_rdo(uuid, text, text, text) to authenticated;

-- Nome do assinante do cliente (para mostrar no portal antes de assinar)
create or replace function public.rdo_meu_nome_cliente(p_rdo_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select c.nome
    from public.rdo_relatorios r
    join public.contatos c
      on c.usuario_id = auth.uid()
     and lower(trim(c.empresa)) = lower(trim(r.cliente_nome))
   where r.id = p_rdo_id
   order by (c.id = r.solicitante_id) desc
   limit 1;
$$;
revoke all on function public.rdo_meu_nome_cliente(uuid) from public;
grant execute on function public.rdo_meu_nome_cliente(uuid) to authenticated;

-- 9. O cliente só vê o RDO depois das assinaturas da construtora -----------------
drop policy if exists rdo_relatorios_cliente_select on public.rdo_relatorios;
create policy rdo_relatorios_cliente_select on public.rdo_relatorios for select to authenticated
  using (status in ('enviado', 'assinado', 'contestado')
         and lower(trim(cliente_nome)) in (select public.rdo_cliente_empresas()));
