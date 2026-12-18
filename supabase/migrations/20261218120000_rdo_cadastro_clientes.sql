-- =====================================================================
-- RDO: cadastro próprio de Clientes (separado da base de Contatos)
--  * rdo_clientes: lista de clientes do RDO (não vem mais de Contatos)
--  * contatos.rdo_cliente_id: solicitantes ligados a um cliente do RDO
--    (continuam aparecendo em Contatos, com filtro "Clientes do RDO")
-- Pode ser executado mais de uma vez.
-- =====================================================================

create table if not exists public.rdo_clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (btrim(nome) <> ''),
  chave text generated always as (public.rdo_chave(nome)) stored,
  cnpj text,
  telefone text,
  endereco text,
  observacoes text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists rdo_clientes_chave_uk on public.rdo_clientes (chave);

alter table public.rdo_clientes enable row level security;
drop policy if exists rdo_clientes_internal on public.rdo_clientes;
create policy rdo_clientes_internal on public.rdo_clientes for all to authenticated
  using (public.is_internal_user()) with check (public.is_internal_user());

alter table public.contatos add column if not exists rdo_cliente_id uuid
  references public.rdo_clientes(id) on delete set null;
create index if not exists contatos_rdo_cliente_idx on public.contatos (rdo_cliente_id);

-- ------------------------------------------------------------------
-- Carga inicial: só os clientes que já foram usados no RDO ou que têm
-- tabela de valores (NÃO importa a base de contatos telefônicos).
-- ------------------------------------------------------------------
insert into public.rdo_clientes (nome)
select distinct on (public.rdo_chave(n)) upper(btrim(n))
from (
  select cliente_nome as n from public.rdo_relatorios
  union all
  select cliente_nome from public.rdo_valores_hh
) x
where btrim(coalesce(n, '')) <> ''
order by public.rdo_chave(n)
on conflict (chave) do nothing;

-- Solicitantes já usados em RDOs
update public.contatos c
   set rdo_cliente_id = rc.id
  from public.rdo_relatorios r
  join public.rdo_clientes rc on rc.chave = public.rdo_chave(r.cliente_nome)
 where r.solicitante_id = c.id
   and c.rdo_cliente_id is null;

-- Contatos com acesso ao portal do cliente (assinam RDO) da mesma empresa
update public.contatos c
   set rdo_cliente_id = rc.id
  from public.rdo_clientes rc
 where c.rdo_cliente_id is null
   and c.usuario_id is not null
   and rc.chave = public.rdo_chave(c.empresa);
