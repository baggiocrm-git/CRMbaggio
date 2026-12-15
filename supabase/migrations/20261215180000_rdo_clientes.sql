-- =====================================================================
-- RDO por cliente (modelo "RDO HH" R2140-26)
-- ---------------------------------------------------------------------
-- RDO diário: cliente/solicitante (Contatos), jornada, clima, mão de obra
-- (homem-hora a partir dos insumos de mão de obra), materiais/equipamentos
-- com taxa administrativa, fotos e assinatura online do cliente.
-- Fechamento mensal: resumo dos RDOs assinados; aprovado pelo cliente,
-- gera a conta a receber.
-- =====================================================================

create extension if not exists pgcrypto;

-- 1. Contatos: setor do solicitante e login do portal ----------------------
alter table public.contatos
  add column if not exists setor text,
  add column if not exists usuario_id uuid;

create index if not exists idx_contatos_usuario_id on public.contatos(usuario_id);

-- 2. Configuração do RDO (linha única) ---------------------------------------
create table if not exists public.rdo_config (
  id boolean primary key default true check (id),
  taxa_adm_percent numeric(6,2) not null default 56,
  responsavel_nome text not null default '',
  responsavel_cargo text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.rdo_config (id) values (true) on conflict (id) do nothing;

-- 3. Opções de clima (cadastráveis) -------------------------------------------
create table if not exists public.rdo_opcoes_clima (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('tempo', 'condicao')),
  nome text not null,
  icone text,                       -- sol | nuvem | chuva | tempestade | vento | ok | alerta
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tipo, nome)
);

insert into public.rdo_opcoes_clima (tipo, nome, icone, ordem) values
  ('tempo', 'bom', 'sol', 1),
  ('tempo', 'nublado', 'nuvem', 2),
  ('tempo', 'chuvoso', 'chuva', 3),
  ('tempo', 'ruim', 'tempestade', 4),
  ('condicao', 'estável', 'ok', 1),
  ('condicao', 'instável', 'alerta', 2),
  ('condicao', 'impraticável', 'alerta', 3)
on conflict (tipo, nome) do nothing;

-- 4. Fechamentos mensais -------------------------------------------------------
create table if not exists public.rdo_fechamentos (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  cliente_nome text not null,
  solicitante_id uuid,
  solicitante_nome text,
  setor text,
  competencia date not null,                 -- 1º dia do mês
  status text not null default 'rascunho'
    check (status in ('rascunho', 'enviado', 'aprovado', 'recusado')),
  total_mao_obra numeric(14,2) not null default 0,
  total_materiais numeric(14,2) not null default 0,
  total_geral numeric(14,2) not null default 0,
  prazo_pagamento_dias integer not null default 30,
  observacoes text,
  enviado_em timestamptz,
  decidido_em timestamptz,
  decidido_por uuid,
  decidido_por_nome text,
  assinatura_img text,
  decisao_observacao text,
  conta_receber_id text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rdo_fechamentos_cliente on public.rdo_fechamentos(lower(cliente_nome), competencia desc);

-- 5. RDOs diários -------------------------------------------------------------
create table if not exists public.rdo_relatorios (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,               -- ex.: R2140-26
  cliente_nome text not null,                -- empresa (Contatos)
  solicitante_id uuid,                       -- contato
  solicitante_nome text,
  setor text,
  local text,
  data date not null,
  feriado boolean not null default false,
  hora_entrada time,
  hora_saida time,
  intervalo_inicio time,
  intervalo_fim time,
  clima_manha_tempo text,
  clima_manha_condicao text,
  clima_tarde_tempo text,
  clima_tarde_condicao text,
  -- [{insumo_id, funcao, quantidade, horas, valor_unit}]
  equipe jsonb not null default '[]'::jsonb,
  -- ["Troca de fechadura de porta", ...]
  atividades jsonb not null default '[]'::jsonb,
  comentarios text,
  -- [{insumo_id, tipo: 'eq'|'mat', descricao, quantidade, unidade, valor_unit, nota_fiscal}]
  materiais jsonb not null default '[]'::jsonb,
  taxa_adm_percent numeric(6,2) not null default 56,
  fotos jsonb not null default '[]'::jsonb,
  total_mao_obra numeric(14,2) not null default 0,
  total_materiais numeric(14,2) not null default 0,
  total_geral numeric(14,2) not null default 0,
  status text not null default 'rascunho'
    check (status in ('rascunho', 'enviado', 'assinado', 'contestado')),
  assinatura_empresa_nome text,
  assinatura_empresa_img text,
  assinatura_empresa_em timestamptz,
  enviado_em timestamptz,
  assinatura_cliente_nome text,
  assinatura_cliente_img text,
  assinatura_cliente_em timestamptz,
  assinatura_cliente_user uuid,
  contestacao text,
  fechamento_id uuid references public.rdo_fechamentos(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rdo_relatorios_cliente_data on public.rdo_relatorios(lower(cliente_nome), data desc);
create index if not exists idx_rdo_relatorios_fechamento on public.rdo_relatorios(fechamento_id);

alter table public.contas_receber
  add column if not exists rdo_fechamento_id uuid references public.rdo_fechamentos(id) on delete set null;

-- 6. Cálculos (mesma regra da planilha) ----------------------------------------
-- Mão de obra: quantidade x horas x valor unitário (por linha, 2 casas)
-- Materiais/equipamentos: parcial = quant x unit; tx adm = parcial x taxa; total = parcial + tx
create or replace function public.rdo_total_mao_obra(p_equipe jsonb)
returns numeric
language sql
immutable
as $$
  select coalesce(sum(round(
           coalesce((e->>'quantidade')::numeric, 0)
         * coalesce((e->>'horas')::numeric, 0)
         * coalesce((e->>'valor_unit')::numeric, 0), 2)), 0)
  from jsonb_array_elements(coalesce(p_equipe, '[]'::jsonb)) e;
$$;

create or replace function public.rdo_total_materiais(p_materiais jsonb, p_taxa numeric)
returns numeric
language sql
immutable
as $$
  select coalesce(sum(
           round(coalesce((m->>'quantidade')::numeric, 0) * coalesce((m->>'valor_unit')::numeric, 0), 2)
         + round(round(coalesce((m->>'quantidade')::numeric, 0) * coalesce((m->>'valor_unit')::numeric, 0), 2)
                 * coalesce(p_taxa, 0) / 100, 2)), 0)
  from jsonb_array_elements(coalesce(p_materiais, '[]'::jsonb)) m;
$$;

-- Próximo nº sugerido: R{seq}-{AA}
create or replace function public.rdo_proximo_numero(p_data date default current_date)
returns text
language sql
stable
as $$
  select 'R' || (coalesce(max(substring(numero from '^R(\d+)-')::int), 0) + 1)::text
         || '-' || to_char(p_data, 'YY')
  from public.rdo_relatorios
  where numero ~ ('^R\d+-' || to_char(p_data, 'YY') || '$');
$$;

-- Próximo ID do Contas a Receber (AAAAMM-NNNN), com trava
create or replace function public.proximo_id_conta_receber()
returns text
language plpgsql
as $$
declare
  v_prefix text;
  v_last text;
begin
  perform pg_advisory_xact_lock(hashtext('contas_receber_id'));
  v_prefix := to_char(now() at time zone 'America/Sao_Paulo', 'YYYYMM');
  select id into v_last
    from public.contas_receber
   where id like v_prefix || '-%'
   order by id desc
   limit 1;
  return v_prefix || '-' || lpad((coalesce(nullif(split_part(v_last, '-', 2), '')::int, 0) + 1)::text, 4, '0');
end;
$$;

-- 7. Travas e totais do RDO ----------------------------------------------------
create or replace function public.rdo_relatorios_guard()
returns trigger
language plpgsql
as $$
declare
  via_rpc boolean := coalesce(current_setting('app.rdo_rpc', true), '') = 'on';
  v_fech_status text;
  ignore_keys text[] := array['status', 'fechamento_id', 'updated_at', 'enviado_em'];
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
    if old.status in ('enviado', 'assinado')
       and (to_jsonb(new) - ignore_keys) is distinct from (to_jsonb(old) - ignore_keys) then
      raise exception 'RDO % está % e não pode ser editado. Retire do envio antes de alterar.', old.numero, old.status;
    end if;
    if new.status in ('assinado', 'contestado') and new.status is distinct from old.status then
      raise exception 'Assinatura ou contestação só pelo fluxo de assinatura do cliente.';
    end if;
    if new.status = 'enviado' and old.status <> 'enviado' then
      new.enviado_em := now();
    end if;
    if new.fechamento_id is distinct from old.fechamento_id and old.fechamento_id is not null then
      select status into v_fech_status from public.rdo_fechamentos where id = old.fechamento_id;
      if v_fech_status in ('enviado', 'aprovado') then
        raise exception 'RDO % está em um fechamento % e não pode ser retirado.', old.numero, v_fech_status;
      end if;
    end if;
  end if;

  if tg_op = 'INSERT' and not via_rpc and new.status not in ('rascunho') then
    new.status := 'rascunho';
  end if;

  new.updated_at := now();
  new.total_mao_obra := public.rdo_total_mao_obra(new.equipe);
  new.total_materiais := public.rdo_total_materiais(new.materiais, new.taxa_adm_percent);
  new.total_geral := new.total_mao_obra + new.total_materiais;
  return new;
end;
$$;

drop trigger if exists trg_rdo_relatorios_guard on public.rdo_relatorios;
create trigger trg_rdo_relatorios_guard
before insert or update or delete on public.rdo_relatorios
for each row execute function public.rdo_relatorios_guard();

-- 8. Travas e totais do fechamento ----------------------------------------------
create or replace function public.rdo_fechamento_totais(p_id uuid)
returns table (total_mao_obra numeric, total_materiais numeric, total_geral numeric, qtd integer, pendentes integer)
language sql
stable
as $$
  select coalesce(sum(r.total_mao_obra), 0),
         coalesce(sum(r.total_materiais), 0),
         coalesce(sum(r.total_geral), 0),
         count(*)::int,
         count(*) filter (where r.status <> 'assinado')::int
  from public.rdo_relatorios r
  where r.fechamento_id = p_id;
$$;

create or replace function public.rdo_fechamentos_guard()
returns trigger
language plpgsql
as $$
declare
  via_rpc boolean := coalesce(current_setting('app.rdo_rpc', true), '') = 'on';
  t record;
begin
  if tg_op = 'DELETE' then
    if old.status not in ('rascunho', 'recusado') then
      raise exception 'Só é possível excluir fechamento em rascunho ou recusado.';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and not via_rpc then
    if old.status = 'aprovado' then
      raise exception 'Fechamento aprovado pelo cliente não pode ser alterado.';
    end if;
    if new.status in ('aprovado', 'recusado') and new.status is distinct from old.status then
      raise exception 'Aprovação ou recusa só pelo fluxo de aprovação do cliente.';
    end if;
    if new.status = 'enviado' and old.status <> 'enviado' then
      select * into t from public.rdo_fechamento_totais(new.id);
      if t.qtd = 0 then
        raise exception 'Inclua pelo menos um RDO no fechamento.';
      end if;
      if t.pendentes > 0 then
        raise exception 'Há % RDO(s) no fechamento ainda sem assinatura do cliente.', t.pendentes;
      end if;
      new.enviado_em := now();
    end if;
  end if;

  if tg_op = 'UPDATE' then
    select * into t from public.rdo_fechamento_totais(new.id);
    new.total_mao_obra := t.total_mao_obra;
    new.total_materiais := t.total_materiais;
    new.total_geral := t.total_geral;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_rdo_fechamentos_guard on public.rdo_fechamentos;
create trigger trg_rdo_fechamentos_guard
before insert or update or delete on public.rdo_fechamentos
for each row execute function public.rdo_fechamentos_guard();

-- 9. Acesso do cliente -----------------------------------------------------------
-- Empresas (Contatos.empresa) às quais o usuário logado está vinculado como solicitante
create or replace function public.rdo_cliente_empresas()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select distinct lower(trim(empresa))
    from public.contatos
   where usuario_id = auth.uid()
     and coalesce(trim(empresa), '') <> '';
$$;

revoke all on function public.rdo_cliente_empresas() from public;
grant execute on function public.rdo_cliente_empresas() to authenticated;

create or replace function public.rdo_pode_decidir(p_cliente_nome text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.is_internal_user(), false)
      or lower(trim(p_cliente_nome)) in (select public.rdo_cliente_empresas());
$$;

-- 10. Assinatura diária do cliente ----------------------------------------------------
create or replace function public.assinar_rdo(
  p_rdo_id uuid,
  p_decisao text,               -- 'assinado' | 'contestado'
  p_nome text,
  p_assinatura_img text default null,
  p_comentario text default null
)
returns public.rdo_relatorios
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rdo_relatorios;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if p_decisao not in ('assinado', 'contestado') then
    raise exception 'Decisão inválida: %', p_decisao;
  end if;
  if coalesce(trim(p_nome), '') = '' then
    raise exception 'Informe o nome de quem está assinando.';
  end if;

  select * into r from public.rdo_relatorios where id = p_rdo_id for update;
  if not found then
    raise exception 'RDO não encontrado.';
  end if;
  if not public.rdo_pode_decidir(r.cliente_nome) then
    raise exception 'Você não tem permissão para assinar este RDO.';
  end if;
  if r.status <> 'enviado' then
    raise exception 'Este RDO não está aguardando assinatura (situação: %).', r.status;
  end if;
  if p_decisao = 'assinado' and coalesce(length(p_assinatura_img), 0) < 100 then
    raise exception 'Faça a assinatura no quadro antes de confirmar.';
  end if;
  if p_decisao = 'contestado' and coalesce(trim(p_comentario), '') = '' then
    raise exception 'Informe o que precisa ser corrigido.';
  end if;

  perform set_config('app.rdo_rpc', 'on', true);

  if p_decisao = 'assinado' then
    update public.rdo_relatorios
       set status = 'assinado',
           assinatura_cliente_nome = trim(p_nome),
           assinatura_cliente_img = p_assinatura_img,
           assinatura_cliente_em = now(),
           assinatura_cliente_user = auth.uid(),
           contestacao = null
     where id = r.id
     returning * into r;
  else
    update public.rdo_relatorios
       set status = 'contestado',
           assinatura_cliente_nome = trim(p_nome),
           assinatura_cliente_em = now(),
           assinatura_cliente_user = auth.uid(),
           contestacao = trim(p_comentario)
     where id = r.id
     returning * into r;
  end if;

  perform set_config('app.rdo_rpc', 'off', true);
  return r;
end;
$$;

revoke all on function public.assinar_rdo(uuid, text, text, text, text) from public;
grant execute on function public.assinar_rdo(uuid, text, text, text, text) to authenticated;

-- 11. Aprovação do fechamento mensal (gera conta a receber) ------------------------------
create or replace function public.decidir_rdo_fechamento(
  p_fechamento_id uuid,
  p_decisao text,               -- 'aprovado' | 'recusado'
  p_nome text,
  p_assinatura_img text default null,
  p_observacao text default null
)
returns public.rdo_fechamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.rdo_fechamentos;
  t record;
  v_conta_id text;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;
  if p_decisao not in ('aprovado', 'recusado') then
    raise exception 'Decisão inválida: %', p_decisao;
  end if;
  if coalesce(trim(p_nome), '') = '' then
    raise exception 'Informe o nome de quem está decidindo.';
  end if;

  select * into f from public.rdo_fechamentos where id = p_fechamento_id for update;
  if not found then
    raise exception 'Fechamento não encontrado.';
  end if;
  if not public.rdo_pode_decidir(f.cliente_nome) then
    raise exception 'Você não tem permissão para decidir sobre este fechamento.';
  end if;
  if f.status <> 'enviado' then
    raise exception 'Este fechamento não está aguardando aprovação (situação: %).', f.status;
  end if;
  if p_decisao = 'recusado' and coalesce(trim(p_observacao), '') = '' then
    raise exception 'Informe o motivo da recusa.';
  end if;
  if p_decisao = 'aprovado' and not public.is_internal_user() and coalesce(length(p_assinatura_img), 0) < 100 then
    raise exception 'Faça a assinatura no quadro antes de confirmar.';
  end if;

  perform set_config('app.rdo_rpc', 'on', true);
  select * into t from public.rdo_fechamento_totais(f.id);

  if p_decisao = 'aprovado' then
    if t.total_geral <= 0 then
      raise exception 'Fechamento sem valor não pode ser aprovado.';
    end if;

    v_conta_id := public.proximo_id_conta_receber();

    insert into public.contas_receber (
      id, cliente, descricao, data_vencimento, data_recebimento,
      valor, valor_recebido, situacao, rdo_fechamento_id
    ) values (
      v_conta_id,
      f.cliente_nome,
      format('Fechamento RDO %s - %s - %s%s', f.numero, to_char(f.competencia, 'MM/YYYY'), f.cliente_nome,
             case when coalesce(f.solicitante_nome, '') <> '' then ' / ' || f.solicitante_nome else '' end),
      ((now() at time zone 'America/Sao_Paulo')::date + coalesce(f.prazo_pagamento_dias, 30)),
      null,
      t.total_geral,
      0,
      'Aberto',
      f.id
    );

    if to_regclass('public.contas_receber_pagadores') is not null then
      execute 'insert into public.contas_receber_pagadores (nome) values ($1) on conflict (nome) do nothing'
        using f.cliente_nome;
    end if;

    update public.rdo_fechamentos
       set status = 'aprovado',
           decidido_em = now(),
           decidido_por = auth.uid(),
           decidido_por_nome = trim(p_nome),
           assinatura_img = p_assinatura_img,
           decisao_observacao = nullif(trim(p_observacao), ''),
           conta_receber_id = v_conta_id
     where id = f.id
     returning * into f;
  else
    update public.rdo_fechamentos
       set status = 'recusado',
           decidido_em = now(),
           decidido_por = auth.uid(),
           decidido_por_nome = trim(p_nome),
           decisao_observacao = trim(p_observacao)
     where id = f.id
     returning * into f;
  end if;

  perform set_config('app.rdo_rpc', 'off', true);
  return f;
end;
$$;

revoke all on function public.decidir_rdo_fechamento(uuid, text, text, text, text) from public;
grant execute on function public.decidir_rdo_fechamento(uuid, text, text, text, text) to authenticated;

-- 12. RLS ------------------------------------------------------------------------------
alter table public.rdo_config enable row level security;
alter table public.rdo_opcoes_clima enable row level security;
alter table public.rdo_relatorios enable row level security;
alter table public.rdo_fechamentos enable row level security;

drop policy if exists rdo_config_select on public.rdo_config;
create policy rdo_config_select on public.rdo_config for select to authenticated using (true);
drop policy if exists rdo_config_internal_write on public.rdo_config;
create policy rdo_config_internal_write on public.rdo_config for update to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());

drop policy if exists rdo_opcoes_clima_select on public.rdo_opcoes_clima;
create policy rdo_opcoes_clima_select on public.rdo_opcoes_clima for select to authenticated using (true);
drop policy if exists rdo_opcoes_clima_internal_write on public.rdo_opcoes_clima;
create policy rdo_opcoes_clima_internal_write on public.rdo_opcoes_clima for all to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());

drop policy if exists rdo_relatorios_internal_all on public.rdo_relatorios;
create policy rdo_relatorios_internal_all on public.rdo_relatorios for all to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());

drop policy if exists rdo_relatorios_cliente_select on public.rdo_relatorios;
create policy rdo_relatorios_cliente_select on public.rdo_relatorios for select to authenticated
  using (status <> 'rascunho' and lower(trim(cliente_nome)) in (select public.rdo_cliente_empresas()));

drop policy if exists rdo_fechamentos_internal_all on public.rdo_fechamentos;
create policy rdo_fechamentos_internal_all on public.rdo_fechamentos for all to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());

drop policy if exists rdo_fechamentos_cliente_select on public.rdo_fechamentos;
create policy rdo_fechamentos_cliente_select on public.rdo_fechamentos for select to authenticated
  using (status <> 'rascunho' and lower(trim(cliente_nome)) in (select public.rdo_cliente_empresas()));
