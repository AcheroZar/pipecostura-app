create extension if not exists pgcrypto;

create table if not exists public.factors (
  id uuid primary key default gen_random_uuid(),
  diametro numeric not null,
  sch text not null,
  factor numeric not null,
  created_at timestamptz not null default now(),
  unique (diametro, sch)
);

create table if not exists public.isometrics (
  id uuid primary key default gen_random_uuid(),
  archivo_url text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.spools (
  id uuid primary key default gen_random_uuid(),
  isometric_id uuid references public.isometrics(id) on delete set null,
  area text,
  linea text not null,
  spool text not null,
  cuadernillo text,
  revision text,
  hoja text,
  piping_class text,
  qr_code text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.costuras (
  id uuid primary key default gen_random_uuid(),
  spool_id uuid not null references public.spools(id) on delete cascade,
  numero_costura text not null,
  diametro numeric not null,
  sch text not null,
  tipo text not null,
  clase text,
  factor numeric not null,
  pulgadas numeric not null,
  estado text not null default 'PENDIENTE',
  qr_code text unique,
  fecha_armado date,
  canista text,
  material_1 text,
  colada_1 text,
  material_2 text,
  colada_2 text,
  notas_armado text,
  fecha_soldadura date,
  soldador_1 text,
  soldador_2 text,
  pulgadas_soldador_1 numeric,
  pulgadas_soldador_2 numeric,
  created_at timestamptz not null default now(),
  constraint costuras_estado_check check (
    estado in ('PENDIENTE', 'ARMADA', 'SOLDADA', 'EN_INSPECCION', 'RECHAZADA', 'REPARADA')
  )
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  tabla text not null,
  registro_id uuid not null,
  campo_modificado text not null,
  valor_anterior text,
  valor_nuevo text,
  accion text not null,
  created_at timestamptz not null default now(),
  constraint audit_log_accion_check check (accion in ('INSERT', 'UPDATE', 'DELETE'))
);

create index if not exists idx_spools_linea_spool on public.spools(linea, spool);
create index if not exists idx_costuras_spool_id on public.costuras(spool_id);
create index if not exists idx_costuras_estado_fecha on public.costuras(estado, fecha_soldadura);
create index if not exists idx_costuras_qr_code on public.costuras(qr_code);
create index if not exists idx_spools_qr_code on public.spools(qr_code);
create index if not exists idx_audit_log_registro on public.audit_log(tabla, registro_id, created_at desc);

alter table public.factors enable row level security;
alter table public.isometrics enable row level security;
alter table public.spools enable row level security;
alter table public.costuras enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists "authenticated can read factors" on public.factors;
create policy "authenticated can read factors"
on public.factors
for select
to authenticated
using (true);

drop policy if exists "authenticated can manage factors" on public.factors;
create policy "authenticated can manage factors"
on public.factors
for all
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated can read isometrics" on public.isometrics;
create policy "authenticated can read isometrics"
on public.isometrics
for select
to authenticated
using (true);

drop policy if exists "authenticated can manage isometrics" on public.isometrics;
create policy "authenticated can manage isometrics"
on public.isometrics
for all
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated can read spools" on public.spools;
create policy "authenticated can read spools"
on public.spools
for select
to authenticated
using (true);

drop policy if exists "authenticated can manage spools" on public.spools;
create policy "authenticated can manage spools"
on public.spools
for all
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated can read costuras" on public.costuras;
create policy "authenticated can read costuras"
on public.costuras
for select
to authenticated
using (true);

drop policy if exists "authenticated can manage costuras" on public.costuras;
create policy "authenticated can manage costuras"
on public.costuras
for all
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated can read audit_log" on public.audit_log;
create policy "authenticated can read audit_log"
on public.audit_log
for select
to authenticated
using (true);

drop policy if exists "authenticated can insert audit_log" on public.audit_log;
create policy "authenticated can insert audit_log"
on public.audit_log
for insert
to authenticated
with check (true);
