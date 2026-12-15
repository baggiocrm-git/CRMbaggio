-- =====================================================================
-- Relatórios de Serviços Executados (modalidade "por relatório")
-- ---------------------------------------------------------------------
-- Na modalidade "por_relatorio" a obra não depende de orçamento prévio:
-- o relatório de serviços executados funciona como orçamento aprovado.
-- Fluxo: rascunho -> enviado -> aprovado (gera Contas a Receber) | recusado
-- =====================================================================

create extension if not exists pgcrypto;

-- 1. Modalidade da obra -------------------------------------------------
alter table public.projetos
  add column if not exists modalidade_contratacao text not null default 'orcamento_previo';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'projetos_modalidade_contratacao_check'
  ) then
    alter table public.projetos
      add constraint projetos_modalidade_contratacao_check
      check (modalidade_contratacao in ('orcamento_previo', 'por_relatorio'));
  end if;
end $$;

-- 2. Relatórios -----------------------------------------------------------
create table if not exists public.relatorios_servicos (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  numero integer not null,
  titulo text not null default '',
  periodo_inicio date,
  periodo_fim date,
  observacoes text,
  cliente_nome text,                       -- pagador usado no Contas a Receber
  prazo_pagamento_dias integer not null default 30,
  status text not null default 'rascunho',
  total_mo numeric(14,2) not null default 0,
  total_mat numeric(14,2) not null default 0,
  total_eq numeric(14,2) not null default 0,
  total_geral numeric(14,2) not null default 0,
  enviado_em timestamptz,
  decidido_em timestamptz,
  decidido_por uuid,
  decidido_por_nome text,
  decisao_observacao text,
  conta_receber_id text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint relatorios_servicos_status_check
    check (status in ('rascunho', 'enviado', 'aprovado', 'recusado')),
  constraint relatorios_servicos_numero_unique unique (projeto_id, numero)
);

create index if not exists idx_relatorios_servicos_projeto on public.relatorios_servicos(projeto_id, numero desc);

-- 3. Itens ------------------------------------------------------------------
create table if not exists public.relatorio_servico_itens (
  id uuid primary key default gen_random_uuid(),
  relatorio_id uuid not null references public.relatorios_servicos(id) on delete cascade,
  tcpo_id text,                            -- referência TCPO (opcional)
  descricao text not null default '',
  unidade text,
  quantidade numeric(14,4) not null default 0,
  custo_unit_mo numeric(14,4) not null default 0,
  custo_unit_mat numeric(14,4) not null default 0,
  custo_unit_eq numeric(14,4) not null default 0,
  bdi numeric(8,4) not null default 0,
  composicao jsonb not null default '[]'::jsonb,
  observacao text,
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_relatorio_servico_itens_relatorio on public.relatorio_servico_itens(relatorio_id, ordem);

-- 4. Vínculo no Contas a Receber -------------------------------------------
alter table public.contas_receber
  add column if not exists relatorio_servico_id uuid references public.relatorios_servicos(id) on delete set null;

-- 5. Total de um relatório (fonte de verdade no banco) ---------------------
create or replace function public.relatorio_servico_total(p_relatorio_id uuid)
returns table (total_mo numeric, total_mat numeric, total_eq numeric, total_geral numeric)
language sql
stable
as $$
  select
    coalesce(round(sum(i.custo_unit_mo  * i.quantidade), 2), 0),
    coalesce(round(sum(i.custo_unit_mat * i.quantidade), 2), 0),
    coalesce(round(sum(i.custo_unit_eq  * i.quantidade), 2), 0),
    coalesce(round(sum((i.custo_unit_mo + i.custo_unit_mat + i.custo_unit_eq) * i.quantidade * (1 + i.bdi / 100)), 2), 0)
  from public.relatorio_servico_itens i
  where i.relatorio_id = p_relatorio_id;
$$;

-- 6. Travas: relatório enviado/aprovado não pode ser editado ---------------
create or replace function public.relatorios_servicos_guard()
returns trigger
language plpgsql
as $$
declare
  via_rpc boolean := coalesce(current_setting('app.relatorio_rpc', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if old.status not in ('rascunho', 'recusado') then
      raise exception 'Só é possível excluir relatórios em rascunho ou recusados.';
    end if;
    return old;
  end if;

  new.updated_at := now();

  if tg_op = 'UPDATE' and not via_rpc then
    if old.status = 'aprovado' then
      raise exception 'Relatório já aprovado pelo cliente não pode ser alterado.';
    end if;
    if new.status = 'aprovado' and old.status <> 'aprovado' then
      raise exception 'A aprovação precisa ser registrada pelo fluxo de aprovação.';
    end if;
    if new.status = 'recusado' and old.status <> 'recusado' then
      raise exception 'A recusa precisa ser registrada pelo fluxo de aprovação.';
    end if;
    if new.status = 'enviado' and old.status <> 'enviado' then
      new.enviado_em := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_relatorios_servicos_guard on public.relatorios_servicos;
create trigger trg_relatorios_servicos_guard
before update or delete on public.relatorios_servicos
for each row execute function public.relatorios_servicos_guard();

create or replace function public.relatorio_servico_itens_guard()
returns trigger
language plpgsql
as $$
declare
  v_status text;
begin
  select status into v_status
  from public.relatorios_servicos
  where id = coalesce(new.relatorio_id, old.relatorio_id);

  if v_status is not null and v_status not in ('rascunho', 'recusado') then
    raise exception 'Itens só podem ser alterados com o relatório em rascunho ou recusado (status atual: %).', v_status;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_relatorio_servico_itens_guard on public.relatorio_servico_itens;
create trigger trg_relatorio_servico_itens_guard
before insert or update or delete on public.relatorio_servico_itens
for each row execute function public.relatorio_servico_itens_guard();

-- 7. Decisão do cliente (aprovar / recusar) --------------------------------
-- Pode ser chamada pelo cliente dono da obra (Portal do Cliente) ou por um
-- usuário interno que registra uma aprovação recebida fora do sistema.
create or replace function public.decidir_relatorio_servico(
  p_relatorio_id uuid,
  p_decisao text,            -- 'aprovado' | 'recusado'
  p_nome text,
  p_observacao text default null
)
returns public.relatorios_servicos
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.relatorios_servicos;
  p public.projetos;
  t record;
  v_prefix text;
  v_last text;
  v_next int;
  v_conta_id text;
  v_pagador text;
begin
  if auth.uid() is null then
    raise exception 'Sessão expirada. Entre novamente.';
  end if;

  if p_decisao not in ('aprovado', 'recusado') then
    raise exception 'Decisão inválida: %', p_decisao;
  end if;

  if coalesce(trim(p_nome), '') = '' then
    raise exception 'Informe o nome de quem está aprovando ou recusando.';
  end if;

  select * into r from public.relatorios_servicos where id = p_relatorio_id for update;
  if not found then
    raise exception 'Relatório não encontrado.';
  end if;

  select * into p from public.projetos where id = r.projeto_id;

  if not (coalesce(p.cliente_id = auth.uid(), false) or coalesce(public.is_internal_user(), false)) then
    raise exception 'Você não tem permissão para decidir sobre este relatório.';
  end if;

  if r.status <> 'enviado' then
    raise exception 'Só é possível decidir sobre relatórios enviados (status atual: %).', r.status;
  end if;

  if p_decisao = 'recusado' and coalesce(trim(p_observacao), '') = '' then
    raise exception 'Informe o motivo da recusa.';
  end if;

  perform set_config('app.relatorio_rpc', 'on', true);

  select * into t from public.relatorio_servico_total(r.id);

  if p_decisao = 'aprovado' then
    if coalesce(t.total_geral, 0) <= 0 then
      raise exception 'Relatório sem valor não pode ser aprovado.';
    end if;

    -- Próximo ID do Contas a Receber no padrão AAAAMM-NNNN
    perform pg_advisory_xact_lock(hashtext('contas_receber_id'));
    v_prefix := to_char(now() at time zone 'America/Sao_Paulo', 'YYYYMM');
    select id into v_last
      from public.contas_receber
     where id like v_prefix || '-%'
     order by id desc
     limit 1;
    v_next := coalesce(nullif(split_part(v_last, '-', 2), '')::int, 0) + 1;
    v_conta_id := v_prefix || '-' || lpad(v_next::text, 4, '0');

    v_pagador := coalesce(nullif(trim(r.cliente_nome), ''), p.nome);

    insert into public.contas_receber (
      id, cliente, descricao, data_vencimento, data_recebimento,
      valor, valor_recebido, situacao, relatorio_servico_id
    ) values (
      v_conta_id,
      v_pagador,
      format('Relatório de serviços nº %s - %s%s', r.numero, p.nome,
             case when coalesce(r.titulo, '') <> '' then ' - ' || r.titulo else '' end),
      ((now() at time zone 'America/Sao_Paulo')::date + coalesce(r.prazo_pagamento_dias, 30)),
      null,
      t.total_geral,
      0,
      'Aberto',
      r.id
    );

    if to_regclass('public.contas_receber_pagadores') is not null then
      execute 'insert into public.contas_receber_pagadores (nome) values ($1) on conflict (nome) do nothing'
        using v_pagador;
    end if;

    update public.relatorios_servicos
       set status = 'aprovado',
           total_mo = t.total_mo,
           total_mat = t.total_mat,
           total_eq = t.total_eq,
           total_geral = t.total_geral,
           decidido_em = now(),
           decidido_por = auth.uid(),
           decidido_por_nome = trim(p_nome),
           decisao_observacao = nullif(trim(p_observacao), ''),
           conta_receber_id = v_conta_id
     where id = r.id
     returning * into r;

    -- Na modalidade por relatório, o "orçamento" da obra é a soma dos relatórios aprovados
    update public.projetos
       set orcamento = (
         select coalesce(sum(total_geral), 0)
           from public.relatorios_servicos
          where projeto_id = p.id and status = 'aprovado'
       )
     where id = p.id
       and modalidade_contratacao = 'por_relatorio';
  else
    update public.relatorios_servicos
       set status = 'recusado',
           decidido_em = now(),
           decidido_por = auth.uid(),
           decidido_por_nome = trim(p_nome),
           decisao_observacao = trim(p_observacao)
     where id = r.id
     returning * into r;
  end if;

  perform set_config('app.relatorio_rpc', 'off', true);
  return r;
end;
$$;

revoke all on function public.decidir_relatorio_servico(uuid, text, text, text) from public;
grant execute on function public.decidir_relatorio_servico(uuid, text, text, text) to authenticated;

-- 8. Segurança (RLS) --------------------------------------------------------
alter table public.relatorios_servicos enable row level security;
alter table public.relatorio_servico_itens enable row level security;

drop policy if exists relatorios_servicos_internal_all on public.relatorios_servicos;
create policy relatorios_servicos_internal_all
  on public.relatorios_servicos
  for all to authenticated
  using (public.is_internal_user())
  with check (public.is_internal_user());

-- Cliente vê só os relatórios enviados/decididos das obras dele
drop policy if exists relatorios_servicos_cliente_select on public.relatorios_servicos;
create policy relatorios_servicos_cliente_select
  on public.relatorios_servicos
  for select to authenticated
  using (
    status <> 'rascunho'
    and exists (
      select 1 from public.projetos p
      where p.id = relatorios_servicos.projeto_id
        and p.cliente_id = auth.uid()
    )
  );

drop policy if exists relatorio_servico_itens_internal_all on public.relatorio_servico_itens;
create policy relatorio_servico_itens_internal_all
  on public.relatorio_servico_itens
  for all to authenticated
  using (public.is_internal_user())
  with check (public.is_internal_user());

drop policy if exists relatorio_servico_itens_cliente_select on public.relatorio_servico_itens;
create policy relatorio_servico_itens_cliente_select
  on public.relatorio_servico_itens
  for select to authenticated
  using (
    exists (
      select 1
        from public.relatorios_servicos r
        join public.projetos p on p.id = r.projeto_id
       where r.id = relatorio_servico_itens.relatorio_id
         and r.status <> 'rascunho'
         and p.cliente_id = auth.uid()
    )
  );
