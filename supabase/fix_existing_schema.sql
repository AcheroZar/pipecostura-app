alter table public.spools
  alter column area type text using area::text,
  alter column linea type text using linea::text,
  alter column spool type text using spool::text,
  alter column cuadernillo type text using cuadernillo::text,
  alter column revision type text using revision::text,
  alter column hoja type text using hoja::text,
  alter column piping_class type text using piping_class::text,
  alter column qr_code type text using qr_code::text;

alter table public.costuras
  alter column numero_costura type text using numero_costura::text,
  alter column sch type text using sch::text,
  alter column tipo type text using tipo::text,
  alter column clase type text using clase::text,
  alter column estado type text using estado::text,
  alter column qr_code type text using qr_code::text,
  alter column canista type text using canista::text,
  alter column material_1 type text using material_1::text,
  alter column colada_1 type text using colada_1::text,
  alter column material_2 type text using material_2::text,
  alter column colada_2 type text using colada_2::text,
  alter column notas_armado type text using notas_armado::text,
  alter column soldador_1 type text using soldador_1::text,
  alter column soldador_2 type text using soldador_2::text;

alter table public.audit_log
  alter column tabla type text using tabla::text,
  alter column campo_modificado type text using campo_modificado::text,
  alter column valor_anterior type text using valor_anterior::text,
  alter column valor_nuevo type text using valor_nuevo::text,
  alter column accion type text using accion::text;

alter table public.costuras
  drop constraint if exists costuras_estado_check;

alter table public.costuras
  add constraint costuras_estado_check
  check (estado in ('PENDIENTE', 'ARMADA', 'SOLDADA', 'EN_INSPECCION', 'RECHAZADA', 'REPARADA'));

alter table public.audit_log
  drop constraint if exists audit_log_accion_check;

alter table public.audit_log
  add constraint audit_log_accion_check
  check (accion in ('INSERT', 'UPDATE', 'DELETE'));
