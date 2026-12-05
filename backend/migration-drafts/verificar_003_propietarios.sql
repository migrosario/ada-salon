-- Verificación posterior al commit, con las escrituras todavía suspendidas.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;

SELECT current_database() AS base,
       current_setting('neon.branch_id', true) AS rama,
       (SELECT count(*) FROM public.migraciones_adasalon
        WHERE version = '003_propietarios.sql') AS versiones_003;

WITH administrador AS (
  SELECT id
  FROM public.usuarios
  WHERE correo = 'admin@adasalon.test' AND activo AND acceso_local
)
SELECT (SELECT count(*) FROM administrador) AS administradores_validos,
       (SELECT count(*) FROM public.clientes) AS clientes,
       (SELECT count(*) FROM public.clientes
        WHERE usuario_id = (SELECT id FROM administrador)) AS clientes_del_admin,
       (SELECT count(*) FROM public.clientes WHERE usuario_id IS NULL) AS clientes_sin_propietario,
       (SELECT count(*) FROM public.operaciones_procesadas) AS operaciones,
       (SELECT count(*) FROM public.operaciones_procesadas
        WHERE usuario_id = (SELECT id FROM administrador)) AS operaciones_del_admin,
       (SELECT count(*) FROM public.operaciones_procesadas WHERE usuario_id IS NULL) AS operaciones_sin_propietario,
       (SELECT count(*) FROM public.operaciones_procesadas o
        JOIN public.clientes c ON c.id = o.cliente_id AND c.usuario_id = o.usuario_id) AS operaciones_con_cliente_del_mismo_propietario;

SELECT table_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'usuario_id'
  AND table_name IN ('clientes', 'operaciones_procesadas')
ORDER BY table_name;

SELECT c.conname AS restriccion, c.convalidated AS validada,
       pg_get_constraintdef(c.oid) AS definicion
FROM pg_constraint c
WHERE c.contype = 'f' AND c.confrelid = 'public.usuarios'::regclass
  AND ((c.conrelid = 'public.clientes'::regclass AND c.conname = 'clientes_usuario_fk')
    OR (c.conrelid = 'public.operaciones_procesadas'::regclass AND c.conname = 'operaciones_procesadas_usuario_fk'))
ORDER BY c.conname;

SELECT c.relname AS indice, i.indisvalid AS valido, pg_get_indexdef(i.indexrelid) AS definicion
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
WHERE (i.indrelid = 'public.clientes'::regclass AND c.relname = 'clientes_usuario_id_idx')
   OR (i.indrelid = 'public.operaciones_procesadas'::regclass AND c.relname = 'operaciones_procesadas_usuario_id_idx')
ORDER BY c.relname;

ROLLBACK;
