CREATE TABLE clientes (
  id text PRIMARY KEY,
  nombre varchar(100) NOT NULL CHECK (btrim(nombre) <> ''),
  telefono varchar(40) NOT NULL,
  ultimo_servicio_id varchar(150),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operaciones_procesadas (
  id text PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('create', 'update', 'delete')),
  cliente_id text NOT NULL,
  huella char(64) NOT NULL,
  procesada_en timestamptz NOT NULL DEFAULT now()
);
