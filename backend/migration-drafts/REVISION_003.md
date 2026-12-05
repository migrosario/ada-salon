# Revisión previa de la migración 003

> Registro histórico de AP4. Para instalar la versión actual, consulta el [README del backend](../README.md).


La revisión de solo lectura de `neondb`, rama `production` (`production` según la identificación confirmada por el equipo), encontró seis clientes, cinco operaciones `create` con cinco referencias distintas y un administrador activo con acceso local. No había disparadores activos en las dos tablas, columnas de propietario ni un registro de la versión 003. El historial visible por el migrador pertenece al esquema `public`. El equipo confirmó la coincidencia del respaldo independiente `backup-pre-migracion-ap4`.

El borrador obtiene el UUID real de `admin@adasalon.test` mediante `SELECT INTO STRICT`. Actualiza únicamente el nuevo `usuario_id` de los seis clientes y deriva el de las cinco operaciones mediante la clave existente `cliente_id → id`. Se conservan las claves primarias, los datos de clientes y las huellas. Las dos claves foráneas validadas apuntan a `usuarios(id)` con `ON DELETE RESTRICT`. Los índices nuevos son no únicos y empiezan por `usuario_id`. La referencia de operación a cliente sigue siendo lógica para conservar el historial después de una baja.

## Condiciones para aprobar una ventana de ejecución

- Suspender temporalmente Express y cualquier otro escritor, incluidos trabajos y acceso SQL manual. Dejar que terminen las solicitudes en curso y mantener las escrituras cerradas después del commit. El bloqueo `NOWAIT` protege las tablas durante la transacción y hace fallar la ejecución si encuentra un bloqueo incompatible. Se libera al final. [Documentación de PostgreSQL sobre LOCK](https://www.postgresql.org/docs/current/sql-lock.html)
- Acordar cómo se reabrirán las escrituras. La API provisional omite `usuario_id` tanto al insertar clientes como al registrar operaciones. Como la columna admite `NULL` y carece de valor por defecto, el backend anterior puede volver a crear filas sin propietario inmediatamente después del commit. Hasta disponer de un escritor que asigne el propietario, mantener esas escrituras deshabilitadas. Un eventual mecanismo de cuarentena requeriría aprobación aparte.
- Confirmar que el administrador es titular de los seis registros y que la rama de respaldo sigue accesible y con retención suficiente. Mantener intacta esa rama y usar otra rama privada para ensayar la migración. Repetir en la ventana la comparación con el respaldo. Los recuentos del borrador detectan cambios de tamaño, pero valores editados o sustituidos pueden mantener el mismo recuento. [Documentación de ramas de Neon](https://neon.com/docs/introduction/branching)

## Ejecución propuesta, solo tras aprobación

1. Ensayar el borrador en una segunda rama privada. En producción, confirmar nuevamente la ventana sin escritores, el propietario, los recuentos, el estado de la versión y la igualdad de datos con el respaldo. Confirmar que la conexión efectiva del migrador apunta a `neondb` y `production`, con `public` como esquema actual. Una variable de entorno previa puede prevalecer al cargar `.env`. Verificar el destino sin imprimir la URL.
2. Desde `backend/`, después de la autorización expresa, promover el archivo revisado y ejecutar el migrador existente:

```powershell
if (Test-Path -LiteralPath 'migrations/003_propietarios.sql') {
    throw 'Revisa la copia existente antes de ejecutar el migrador.'
}
# 003 y 004 ya forman parte de migrations/.
npm.cmd run migrate
if ($LASTEXITCODE -ne 0) { throw 'Verifica el estado en PostgreSQL antes de reintentar.' }
```

3. Con las escrituras aún suspendidas, ejecutar `verificar_003_propietarios.sql`. Esperar una versión registrada, un administrador válido, seis clientes y cinco operaciones del administrador, cero propietarios nulos y cinco referencias del mismo propietario. Confirmar dos columnas UUID anulables sin valor por defecto, dos claves foráneas validadas y dos índices válidos.
4. Repetir la comparación de integridad entre producción y el respaldo. En la comparación de clientes, usar `to_jsonb(c) - 'usuario_id'` en ambas ramas para conservar la representación previa. Para operaciones, mantener la comparación de `id` y `huella` sin mostrar los valores. Verificar también el administrador. Reabrir escrituras solo con el mecanismo de transición aprobado.

## Repetición y reversión

El migrador usa un bloqueo asesor y guarda el nombre de la versión dentro de la misma transacción que ejecuta el SQL. Después del commit, una nueva ejecución mediante el migrador omite la versión 003. Una ejecución manual del SQL sobre un esquema ya migrado fallaría si se intenta añadir una columna existente, por lo que debe usarse el migrador y conservarse su registro de versiones.

Ante un error antes del commit, mantener las escrituras cerradas y comprobar que el registro de versión y las columnas no aparecieron. Si la conexión o el cliente fallan alrededor del commit, consultar primero el estado real. Un error de salida por sí solo no distingue entre transacción revertida y respuesta perdida.

Después del commit, mantener el tráfico de escritura bloqueado ante una discrepancia. Comparar con el respaldo independiente y preparar un ajuste dirigido que preserve cualquier dato posterior. Quitar columnas o retirar la versión requiere confirmar qué asignaciones ya dependen de ellas y aprobar una reversión aparte. Evitar restaurar la rama operativa completa sobre datos nuevos.
