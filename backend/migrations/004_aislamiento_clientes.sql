-- Requiere 003 y detener todos los escritores de la API anterior.
-- El migrador debe envolver este archivo en una sola transacción.
LOCK TABLE public.operaciones_procesadas, public.clientes IN ACCESS EXCLUSIVE MODE NOWAIT;

DO $requisitos$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.migraciones_adasalon WHERE version = '003_propietarios.sql'
  ) THEN
    RAISE EXCEPTION 'La versión 003 debe estar registrada.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.clientes WHERE usuario_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.operaciones_procesadas WHERE usuario_id IS NULL) THEN
    RAISE EXCEPTION 'Hay filas sin propietario. Requieren una revisión explícita.';
  END IF;
END;
$requisitos$;

ALTER TABLE public.clientes
  ALTER COLUMN usuario_id SET NOT NULL,
  DROP CONSTRAINT clientes_pkey,
  ADD CONSTRAINT clientes_pkey PRIMARY KEY (usuario_id, id);

ALTER TABLE public.operaciones_procesadas
  ALTER COLUMN usuario_id SET NOT NULL,
  DROP CONSTRAINT operaciones_procesadas_pkey,
  ADD CONSTRAINT operaciones_procesadas_pkey PRIMARY KEY (usuario_id, id);
