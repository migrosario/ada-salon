# Integración del administrador de AP4

Registro histórico de la transición de la clave provisional al login único. El flujo final reutiliza la sesión general y verifica el UUID del administrador con `/api/clientes/ambito`.

La validación incluyó lectura de clientes históricos, alta offline, persistencia, reconexión y sincronización con PostgreSQL en una rama aislada de Neon. Al activar el modo final, un espacio nuevo por UUID comienza con una cola vacía y conserva la clave histórica por separado. El [informe de AP4](../../documentacion/INFORME_AP4.md) incluye la evidencia.

Para reproducir el flujo en una base de desarrollo, sigue el [procedimiento vigente](../README.md).
