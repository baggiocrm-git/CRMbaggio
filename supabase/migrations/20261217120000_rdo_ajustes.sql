-- =====================================================================
-- RDO: ajustes de 17/12/2026
--  - Jornada noturna (além de diurno e intervalo)
--  - Numeração no formato R-0002-26 (aceita também o formato antigo R2140-26)
-- =====================================================================

alter table public.rdo_relatorios
  add column if not exists noturno_inicio time,
  add column if not exists noturno_fim time;

create or replace function public.rdo_proximo_numero(p_data date default current_date)
returns text
language sql
stable
as $$
  select 'R-'
         || lpad((coalesce(max(substring(numero from '^R-?0*(\d+)-')::int), 0) + 1)::text, 4, '0')
         || '-' || to_char(p_data, 'YY')
  from public.rdo_relatorios
  where numero ~ ('^R-?\d+-' || to_char(p_data, 'YY') || '$');
$$;
