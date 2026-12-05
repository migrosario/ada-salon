# Backend de AdaSalon

Express y TypeScript con PostgreSQL. Para utilizar la aplicación completa, sigue también el [README principal](../README.md).

## Instalación limpia

1. Prepara una base PostgreSQL vacía y dedicada al desarrollo de AdaSalon.
2. Desde `backend/`, ejecuta `npm ci`. Copia `.env.example` a `.env` y configura `DATABASE_URL` con la conexión privada de esa base. La plantilla selecciona el modo por propietario con `ADASALON_CLIENTES_POR_PROPIETARIO=1`.
3. Ejecuta `npm run migrate`. El migrador aplica las versiones 001 a 004 en orden, en una sola transacción, y registra las versiones aplicadas.
4. Crea `admin@adasalon.test` con permiso local. Introduce una contraseña de al menos 12 caracteres y hasta 256 bytes, en una sola línea. En PowerShell:

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$claveAdaSalon = Read-Host 'Contraseña del administrador' -AsSecureString
try {
  [Net.NetworkCredential]::new('', $claveAdaSalon).Password |
    npm.cmd run user:create -- admin@adasalon.test --acceso-local
} finally {
  $claveAdaSalon.Dispose()
}
```

5. Ejecuta `npm start`. Comprueba `http://127.0.0.1:3000/api/health` y `/api/health/db`.

En una instalación nueva, 003 añade propietario a las tablas vacías y 004 exige propietario y crea claves compuestas. Para bases históricas, 003 conserva las precondiciones de la auditoría y 004 exige que se detengan los escritores de la API anterior. Revisa la base y sus respaldos antes de migrar una instalación existente.

## Sesión y endpoints

`POST /api/auth/session` autentica por correo y contraseña, `GET` consulta y renueva la sesión y `DELETE` la cierra. El servidor verifica hashes Argon2id y emite una cookie `HttpOnly`, `SameSite=Strict` y `Secure` con `NODE_ENV=production`. En ese entorno, sirve la interfaz y la API bajo el mismo origen HTTPS. El proxy debe preservar el encabezado público `Host`. Reiniciar Express invalida las sesiones en memoria.

`GET /api/clientes/ambito` certifica el propietario. El CRUD bajo `/api/clientes` y `POST /api/sync` requieren la sesión del administrador con acceso local y su UUID en `X-AdaSalon-Usuario`. El backend compara el UUID de la solicitud con la sesión. En modo por propietario, el arranque exige 003 y 004. Las variables de clave provisional quedan vacías en la instalación de login único.

Ionic envía lotes ordenados de hasta 100 altas, ediciones y bajas. Express confirma los IDs después del commit. PostgreSQL deduplica por propietario e ID de operación. Un reintento con el mismo contenido devuelve la confirmación previa, y el mismo ID con contenido distinto devuelve HTTP 409. Si falla una operación del lote, se revierten sus cambios y registros de idempotencia.

## Pruebas

`npm run build` compila Express y `npm test` ejecuta las pruebas locales con PostgreSQL en memoria y datos ficticios. Las pruebas opcionales de PostgreSQL real usan exclusivamente `ADASALON_TEST_DATABASE_URL` en el archivo ignorado `.env.test`. Configura una base desechable con permiso de creación de esquemas antes de ejecutar `npm run test:db`.
