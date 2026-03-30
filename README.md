# ACHERO V3

App web mobile-first para trazabilidad de costuras de piping.

## Desarrollo

1. `.env` ya fue creado con la configuracion actual del proyecto.
2. Si cambias de proyecto Supabase, actualiza [`.env`](C:/Users/Usuario/OneDrive/Desktop/achero_v3/.env).
3. Ejecuta `npm run dev`.

## Supabase

Ejecuta [schema.sql](C:/Users/Usuario/OneDrive/Desktop/achero_v3/supabase/schema.sql) en el SQL Editor de Supabase para crear:

- tablas `factors`, `isometrics`, `spools`, `costuras` y `audit_log`
- indices principales
- RLS habilitado
- policies para usuarios autenticados
- insercion permitida en `audit_log`

La app cliente ya escribe auditoria automaticamente desde [supabase.js](C:/Users/Usuario/OneDrive/Desktop/achero_v3/src/lib/supabase.js).

Si ya tenias tablas creadas antes de este esquema y aparecen errores de tipos como `invalid input syntax for type integer: "CS-001"`, ejecuta tambien [fix_existing_schema.sql](C:/Users/Usuario/OneDrive/Desktop/achero_v3/supabase/fix_existing_schema.sql). Esa migracion convierte columnas viejas a `text` para alinearlas con el modelo actual.

## Importacion Excel/CSV

La importacion se hace desde la pestaña `Spools` con el boton `Importar Excel/CSV`.

Formato recomendado:

- usa [import_template.csv](C:/Users/Usuario/OneDrive/Desktop/achero_v3/templates/import_template.csv)
- columnas minimas requeridas: `linea`, `spool`, `numero_costura`, `diametro`, `sch`, `tipo`
- columnas soportadas: `area`, `linea`, `spool`, `cuadernillo`, `revision`, `hoja`, `piping_class`, `numero_costura`, `diametro`, `sch`, `tipo`, `clase`, `factor`, `qr_spool`, `qr_costura`
- si `factor` viene vacio, la app intenta resolverlo desde la tabla `factors`
- se importa la primera hoja del archivo `.xlsx` o `.xls`
- tambien acepta `.csv`

## QR y camara

El escaneo QR necesita:

- navegador con permisos de camara
- contexto seguro (`https://` o `http://localhost`)
- deploy real para uso desde celular

En GitHub Pages va a funcionar sobre `https`, pero en archivos abiertos directo desde disco la camara no va a iniciar.

## Legacy

Los archivos viejos fueron movidos a [legacy](C:/Users/Usuario/OneDrive/Desktop/achero_v3/legacy) y ya no forman parte de la app activa.

## Deploy

El workflow de GitHub Pages esta en `.github/workflows/deploy.yml`.

Configura estos secrets en GitHub:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Luego publica la rama `main` y habilita GitHub Pages con GitHub Actions.
