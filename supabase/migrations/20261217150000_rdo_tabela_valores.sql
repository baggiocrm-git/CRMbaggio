-- =====================================================================
-- RDO: tabela de valores (VALORES 2027)
--  - HH por cliente e função (hora normal; extra +50% em dia útil;
--    sábado, domingo e feriado +100%; noturno +20%)
--  - Locação de ferramentas/andaimes (cobrada por dia no RDO)
--  - Insumos com valor de venda
--  - Periculosidade: 1 dia no mês => +30% sobre a mão de obra do mês (fechamento)
-- =====================================================================

-- 1. Parâmetros de cobrança -------------------------------------------------
alter table public.rdo_config
  add column if not exists jornada_normal_horas numeric(5,2) not null default 8,
  add column if not exists adicional_hora_extra numeric(6,2) not null default 50,
  add column if not exists adicional_fim_semana numeric(6,2) not null default 100,
  add column if not exists adicional_noturno numeric(6,2) not null default 20,
  add column if not exists adicional_periculosidade numeric(6,2) not null default 30;

-- 2. Chave de comparação de nomes (sem acento, maiúsculas, espaços simples) --
create or replace function public.rdo_chave(p text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(trim(translate(coalesce(p, ''),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
    'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g'));
$$;

-- 3. Valor da hora por cliente e função --------------------------------------
create table if not exists public.rdo_valores_hh (
  id uuid primary key default gen_random_uuid(),
  cliente_nome text not null,
  cliente_chave text generated always as (public.rdo_chave(cliente_nome)) stored,
  funcao text not null,
  valor_hora numeric(12,2) not null check (valor_hora >= 0),
  updated_at timestamptz not null default now(),
  unique (cliente_chave, funcao)
);

-- 4. Locação (ferramentas, equipamentos, andaimes) ---------------------------
create table if not exists public.rdo_valores_locacao (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  categoria text not null default 'ferramenta' check (categoria in ('ferramenta', 'andaime', 'equipamento')),
  valor_dia numeric(12,2) not null default 0,
  valor_quinzena numeric(12,2),
  valor_mes numeric(12,2),
  ativo boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 5. Insumos com valor de venda ------------------------------------------------
create table if not exists public.rdo_valores_insumos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  unidade text not null default 'UN',
  valor numeric(12,2) not null default 0,
  ativo boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.rdo_valores_hh enable row level security;
alter table public.rdo_valores_locacao enable row level security;
alter table public.rdo_valores_insumos enable row level security;

drop policy if exists rdo_valores_hh_internal on public.rdo_valores_hh;
create policy rdo_valores_hh_internal on public.rdo_valores_hh for all to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());
drop policy if exists rdo_valores_locacao_internal on public.rdo_valores_locacao;
create policy rdo_valores_locacao_internal on public.rdo_valores_locacao for all to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());
drop policy if exists rdo_valores_insumos_internal on public.rdo_valores_insumos;
create policy rdo_valores_insumos_internal on public.rdo_valores_insumos for all to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());

-- 6. Periculosidade ------------------------------------------------------------
alter table public.rdo_relatorios
  add column if not exists periculosidade boolean not null default false;

alter table public.rdo_fechamentos
  add column if not exists total_periculosidade numeric(14,2) not null default 0,
  add column if not exists adicional_periculosidade numeric(6,2) not null default 30;

-- 7. Mão de obra com horas normais, extras e noturnas ----------------------------
-- Cada linha da equipe: quantidade x (horas x v + horas_extra x v x fator_extra
--                                     + horas_noturnas x v x fator_noturno)
-- (v = valor da hora do dia, já com +100% em sábado/domingo/feriado)
create or replace function public.rdo_total_mao_obra(p_equipe jsonb)
returns numeric
language sql
immutable
as $$
  select coalesce(sum(
           round(q * coalesce((e->>'horas')::numeric, 0) * v, 2)
         + round(q * coalesce((e->>'horas_extra')::numeric, 0) * v * coalesce((e->>'fator_extra')::numeric, 1), 2)
         + round(q * coalesce((e->>'horas_noturnas')::numeric, 0) * v * coalesce((e->>'fator_noturno')::numeric, 1), 2)
         ), 0)
  from jsonb_array_elements(coalesce(p_equipe, '[]'::jsonb)) e,
       lateral (select coalesce((e->>'quantidade')::numeric, 0) as q,
                       coalesce((e->>'valor_unit')::numeric, 0) as v) x;
$$;

-- Recalcula os RDOs que ainda podem mudar (rascunho/contestado); os demais mantêm o valor gravado
update public.rdo_relatorios set updated_at = now() where status in ('rascunho', 'contestado');

-- 8. Totais do fechamento com periculosidade ---------------------------------------
drop function if exists public.rdo_fechamento_totais(uuid) cascade;
create function public.rdo_fechamento_totais(p_id uuid)
returns table (total_mao_obra numeric, total_materiais numeric, total_periculosidade numeric, total_geral numeric, qtd integer, pendentes integer)
language sql
stable
as $$
  with r as (
    select r.* from public.rdo_relatorios r where r.fechamento_id = p_id
  ), base as (
    select coalesce(sum(total_mao_obra), 0) as mo,
           coalesce(sum(total_materiais), 0) as mat,
           bool_or(periculosidade) as peric,
           count(*)::int as qtd,
           count(*) filter (where status <> 'assinado')::int as pendentes
    from r
  ), taxa as (
    select coalesce((select adicional_periculosidade from public.rdo_fechamentos where id = p_id), 30) as pct
  )
  select b.mo,
         b.mat,
         case when coalesce(b.peric, false) then round(b.mo * t.pct / 100, 2) else 0 end,
         b.mo + b.mat + case when coalesce(b.peric, false) then round(b.mo * t.pct / 100, 2) else 0 end,
         b.qtd,
         b.pendentes
  from base b, taxa t;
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
    new.total_periculosidade := t.total_periculosidade;
    new.total_geral := t.total_geral;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- 9. Carga da planilha VALORES 2027 ---------------------------------------------------
insert into public.rdo_valores_hh (cliente_nome, funcao, valor_hora) values
  ('ALLNEX', 'Encarregado', 142),
  ('ALLNEX', 'Oficial', 77),
  ('ALLNEX', 'Ajudante', 57),
  ('ALLNEX', 'Serralheiro / Telhadista', 89),
  ('ALLNEX', 'Téc. Segurança', 93.1),
  ('ALLNEX', 'Alpinista N1', 105),
  ('ALLNEX', 'Alpinista N2', 125),
  ('CONTINENTAL', 'Encarregado', 134),
  ('CONTINENTAL', 'Oficial', 70),
  ('CONTINENTAL', 'Ajudante', 52),
  ('CONTINENTAL', 'Serralheiro / Telhadista', 89),
  ('CONTINENTAL', 'Téc. Segurança', 93.1),
  ('CONTINENTAL', 'Alpinista N1', 105),
  ('CONTINENTAL', 'Alpinista N2', 125),
  ('ESMAGADORA', 'Téc. Segurança', 93.1),
  ('ESMAGADORA', 'Alpinista N1', 105),
  ('ESMAGADORA', 'Alpinista N2', 125),
  ('FRÍSIA', 'Encarregado', 142),
  ('FRÍSIA', 'Oficial', 77),
  ('FRÍSIA', 'Ajudante', 57),
  ('FRÍSIA', 'Serralheiro / Telhadista', 89),
  ('FRÍSIA', 'Téc. Segurança', 93.1),
  ('FRÍSIA', 'Alpinista N1', 105),
  ('FRÍSIA', 'Alpinista N2', 125),
  ('MARS', 'Encarregado', 142),
  ('MARS', 'Oficial', 77),
  ('MARS', 'Ajudante', 57),
  ('MARS', 'Serralheiro / Telhadista', 89),
  ('MARS', 'Téc. Segurança', 93.1),
  ('MARS', 'Alpinista N1', 105),
  ('MARS', 'Alpinista N2', 125),
  ('SODEXO', 'Encarregado', 142),
  ('SODEXO', 'Oficial', 77),
  ('SODEXO', 'Ajudante', 57),
  ('SODEXO', 'Serralheiro / Telhadista', 89),
  ('SODEXO', 'Téc. Segurança', 93.1),
  ('SODEXO', 'Alpinista N1', 105),
  ('SODEXO', 'Alpinista N2', 125),
  ('TETRA PAK', 'Encarregado', 134.9),
  ('TETRA PAK', 'Oficial', 73.15),
  ('TETRA PAK', 'Ajudante', 54.15),
  ('TETRA PAK', 'Serralheiro / Telhadista', 89),
  ('TETRA PAK', 'Téc. Segurança', 93.1),
  ('TETRA PAK', 'Alpinista N1', 105),
  ('TETRA PAK', 'Alpinista N2', 125),
  ('TIROL', 'Encarregado', 142),
  ('TIROL', 'Oficial', 77),
  ('TIROL', 'Ajudante', 57),
  ('TIROL', 'Serralheiro / Telhadista', 89),
  ('TIROL', 'Téc. Segurança', 93.1),
  ('TIROL', 'Alpinista N1', 105),
  ('TIROL', 'Alpinista N2', 125),
  ('YARA', 'Encarregado', 119.5),
  ('YARA', 'Oficial', 78.5),
  ('YARA', 'Ajudante', 57),
  ('YARA', 'Serralheiro / Telhadista', 78.5),
  ('YARA', 'Téc. Segurança', 88.5),
  ('YARA', 'Alpinista N1', 101.5),
  ('YARA', 'Alpinista N2', 121.5)
on conflict (cliente_chave, funcao) do update set valor_hora = excluded.valor_hora, cliente_nome = excluded.cliente_nome, updated_at = now();

insert into public.rdo_valores_locacao (nome, categoria, valor_dia, valor_quinzena, valor_mes) values
  ('ROMPEDOR ELÉTRICO 30KG', 'ferramenta', 130, 910, 1430),
  ('PARAFUSADEIRA', 'ferramenta', 80, 560, 880),
  ('SERRA MÁRMORE', 'ferramenta', 60, 420, 660),
  ('BETONEIRA CONCRETO', 'ferramenta', 80, 560, 880),
  ('SERRA CIRCULAR', 'ferramenta', 60, 420, 660),
  ('ESMERILHADEIRA', 'ferramenta', 50, 350, 550),
  ('FURADEIRA', 'ferramenta', 50, 350, 550),
  ('COMPRESSOR', 'ferramenta', 80, 560, 880),
  ('ANDAIME MULTIDIRECIONAL 1,5 X 1,5 X 6 M', 'andaime', 250.0, 1750.0, 2750.01)
on conflict (nome) do update set categoria = excluded.categoria, valor_dia = excluded.valor_dia, valor_quinzena = excluded.valor_quinzena, valor_mes = excluded.valor_mes, updated_at = now();

insert into public.rdo_valores_insumos (nome, unidade, valor) values
  ('CARRINHO DE CONCRETO OU ARFGAMASSA', 'UN', 50),
  ('BETONEIRA DE CONCRETO OU ARGAMASSA', 'UN', 260)
on conflict (nome) do update set unidade = excluded.unidade, valor = excluded.valor, updated_at = now();
