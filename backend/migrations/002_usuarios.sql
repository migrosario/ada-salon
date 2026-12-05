CREATE TABLE usuarios (
  id uuid PRIMARY KEY,
  correo varchar(254) NOT NULL UNIQUE CHECK (correo = lower(btrim(correo))),
  contrasena_hash text NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  acceso_local boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX usuarios_un_acceso_local ON usuarios (acceso_local) WHERE acceso_local;
