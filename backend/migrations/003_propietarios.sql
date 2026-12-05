-- El migrador registra esta versión en la misma transacción.
LOCK TABLE public.usuarios, public.operaciones_procesadas, public.clientes
  IN ACCESS EXCLUSIVE MODE NOWAIT;

DO $precondiciones$
BEGIN
  IF (SELECT count(*) FROM public.migraciones_adasalon
      WHERE version IN ('001_clientes.sql', '002_usuarios.sql')) <> 2 THEN
    RAISE EXCEPTION 'Faltan las migraciones de base de AdaSalon.';
  END IF;

  -- Una instalación nueva todavía no tiene clientes, operaciones ni titular.
  IF NOT EXISTS (SELECT 1 FROM public.clientes)
     AND NOT EXISTS (SELECT 1 FROM public.operaciones_procesadas) THEN
    RETURN;
  END IF;

  IF (SELECT count(*) FROM public.usuarios) <> 1 OR NOT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE correo = 'admin@adasalon.test' AND activo AND acceso_local
  ) THEN
    RAISE EXCEPTION 'Cambió el conjunto de usuarios o el administrador perdió su permiso.';
  END IF;

  IF (SELECT count(*) FROM public.clientes) <> 6 OR
     (SELECT count(*) FROM public.operaciones_procesadas) <> 5 THEN
    RAISE EXCEPTION 'Cambiaron los recuentos históricos. Repite la auditoría.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.operaciones_procesadas o
    LEFT JOIN public.clientes c ON c.id = o.cliente_id
    WHERE c.id IS NULL OR o.tipo <> 'create' OR o.huella !~ '^[0-9a-f]{64}$'
  ) OR (SELECT count(DISTINCT cliente_id) FROM public.operaciones_procesadas) <> 5 THEN
    RAISE EXCEPTION 'Cambió el perfil de referencias o huellas históricas. Repite la auditoría.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid IN ('public.clientes'::regclass, 'public.operaciones_procesadas'::regclass)
      AND NOT tgisinternal AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Hay disparadores activos que podrían cambiar los datos durante la asignación.';
  END IF;
END;
$precondiciones$;

ALTER TABLE public.clientes
  ADD COLUMN usuario_id uuid,
  ADD CONSTRAINT clientes_usuario_fk
    FOREIGN KEY (usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT;

ALTER TABLE public.operaciones_procesadas
  ADD COLUMN usuario_id uuid,
  ADD CONSTRAINT operaciones_procesadas_usuario_fk
    FOREIGN KEY (usuario_id) REFERENCES public.usuarios (id) ON DELETE RESTRICT;

DO $asignacion$
DECLARE
  propietario uuid;
  filas integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.clientes) THEN
    RETURN;
  END IF;

  SELECT id INTO STRICT propietario
  FROM public.usuarios
  WHERE correo = 'admin@adasalon.test' AND activo AND acceso_local;

  UPDATE public.clientes
  SET usuario_id = propietario
  WHERE usuario_id IS NULL;
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 6 THEN
    RAISE EXCEPTION 'Se esperaba asignar exactamente seis clientes.';
  END IF;

  UPDATE public.operaciones_procesadas o
  SET usuario_id = c.usuario_id
  FROM public.clientes c
  WHERE c.id = o.cliente_id AND c.usuario_id = propietario AND o.usuario_id IS NULL;
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 5 THEN
    RAISE EXCEPTION 'Se esperaba asignar exactamente cinco operaciones con cliente comprobado.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.clientes WHERE usuario_id IS DISTINCT FROM propietario) OR
     EXISTS (SELECT 1 FROM public.operaciones_procesadas WHERE usuario_id IS DISTINCT FROM propietario) THEN
    RAISE EXCEPTION 'La verificación final detectó un propietario inesperado.';
  END IF;
END;
$asignacion$;

CREATE INDEX clientes_usuario_id_idx ON public.clientes (usuario_id, id);
CREATE INDEX operaciones_procesadas_usuario_id_idx ON public.operaciones_procesadas (usuario_id, id);
