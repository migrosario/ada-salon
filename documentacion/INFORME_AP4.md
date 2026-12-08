# AdaSalon · Informe técnico de AP4

**Asignatura:** Programación de Dispositivos Móviles
**Rama de desarrollo:** `actividad-ap4`

## 1. Introducción y objetivo

AdaSalon es una aplicación para administrar un salón de belleza. En AP4 se amplió el módulo Clientes para mantenerlo operativo durante interrupciones de internet y reconciliar los cambios con PostgreSQL cuando se recupere la conexión. La solución combina Ionic y Angular Standalone en la interfaz, Capacitor para detectar la conectividad, Ionic Storage para persistir datos en el dispositivo y una API Express con TypeScript para acceder a PostgreSQL en Neon.

## 2. Funcionalidades

- **Conectividad.** `NetworkService` consulta el estado inicial con `Network.getStatus()` y escucha `networkStatusChange` mediante Capacitor Network. Sus señales exponen el estado y el tipo de conexión. El encabezado refleja la conectividad y un banner avisa que los cambios se guardan localmente durante una desconexión.
- **Clientes offline.** La lista y las operaciones pendientes se guardan juntas en Ionic Storage bajo una clave versionada por UUID. Cada alta, edición o baja actualiza la lista y añade una operación con ID único. Las escrituras se serializan y la interfaz refleja el cambio después de guardarlo. Al volver a abrir la aplicación, el administrador puede recuperar sus datos y su cola con el acceso local vigente.
- **Sesión general.** En el ensayo el administrador inicia sesión una sola vez con correo y contraseña. Express usa una cookie de sesión `HttpOnly`; la API valida la identidad y el ámbito de la cuenta. Clientes abre sin solicitar la API Key provisional. El primer inicio de sesión requiere conexión.

## 3. Flujo de sincronización

Con una sesión válida, la sincronización se activa al iniciar con conexión, al guardar cambios en línea o al reconectar. Ionic envía la cola en orden, en un lote a la vez, mediante `POST /api/sync`. El servidor aplica el lote en una transacción y confirma sus IDs. Ionic retira únicamente las operaciones que coinciden con la confirmación recibida. Si la red falla o la sesión vence, la cola se conserva para el siguiente intento.

```mermaid
flowchart TD
    A["Alta, edición o baja"] --> B["Guardar lista y cola en Ionic Storage"]
    B --> C{"¿Hay conexión y sesión válida?"}
    C -- No --> D["Mantener los cambios pendientes"]
    D -- Reconectar o renovar sesión --> C
    C -- Sí --> E["Enviar un lote a la API"]
    E --> F{"¿PostgreSQL confirmó el lote?"}
    F -- No --> D
    F -- Sí --> G["Retirar las operaciones confirmadas"]
    G --> H["Con la cola vacía, leer y conciliar los clientes"]
```

## 4. Decisiones de diseño

Guardar la lista y la cola juntas evita que una modificación local quede visible sin su operación pendiente. El espacio por UUID conserva el historial del administrador y permite cerrar la sesión sin borrar los cambios que aún esperan envío. Web Locks impide que dos pestañas escriban simultáneamente sobre ese espacio.

La detección de red indica cuándo intentar una solicitud. La validez de la sesión y la respuesta de la API determinan si procede el envío y si puede retirarse un lote. Al quedar vacía la cola, una lectura autenticada incorpora los clientes remotos que faltan. Si el mismo ID tiene datos distintos, se informa el conflicto y se conserva la versión local. «Clientes al día» aparece después de conciliar y persistir la lectura.

PostgreSQL registra cada operación por propietario e ID en la misma transacción que aplica el cambio. Si se reenvían el mismo ID y contenido, el servidor devuelve la confirmación existente. Si cambia el contenido, rechaza el reintento. Esto permite recuperarse de un corte posterior al guardado sin duplicar el alta.

## 5. Resultados y evidencias

El ensayo real se realizó en la rama `ensayo-propietarios-ap4` de Neon. Se verificó el login del administrador, el acceso a Clientes sin API Key y la recuperación de seis clientes históricos. Con la red desconectada se registró el cliente ficticio **Josefa Offline** y se observó una operación pendiente. Al reconectar, la aplicación sincronizó automáticamente y se comprobó la presencia del registro en PostgreSQL. Las pruebas automatizadas complementaron el ensayo al comprobar persistencia, reconexión y reintentos en un entorno controlado.

| Evidencia seleccionada | Qué documenta |
| --- | --- |
| [Clientes sin conexión](../modo_offline/registro%20offline.png) | Sesión iniciada, banner de desconexión y el cliente de prueba visible en la lista local. |
| [Una operación pendiente](../modo_offline/registro%20offlineB.png) | El contador durante una prueba de guardado offline. La captura muestra un momento distinto al del alta de Josefa. |
| [Conexión y conciliación](../detector_red/conexion%20online.png) | Conexión activa y «Clientes al día» con el registro de prueba visible. |
| Registro en PostgreSQL | El equipo comprobó la presencia del registro de prueba en la tabla de clientes de la rama de ensayo. La captura original se conserva localmente como material privado porque muestra identificadores internos. |

## 6. Conclusión y limitaciones

El ensayo demuestra que AdaSalon permite registrar clientes sin conexión, mantener los cambios en el dispositivo y enviarlos automáticamente al restablecerse la red. Los resultados de la activación en `production` y las validaciones pendientes se detallan en el cierre técnico.

## 7. Actualización de cierre técnico de AP4

Posteriormente al ensayo inicial, se completó la activación del esquema de propietarios en la rama `production` de PostgreSQL en Neon, mediante las migraciones correspondientes. Se habilitó el modo operativo del backend con autenticación por sesión y acceso único del administrador, verificando la consulta, creación y sincronización de clientes.

La validación técnica incluyó 43 pruebas automatizadas aprobadas, distribuidas entre pruebas unitarias, pruebas de integración del backend y pruebas funcionales con Playwright. También se verificó la compilación de Ionic y Express.

El desarrollo de AP4 quedó registrado en la rama `actividad-ap4` y posteriormente se integró en `main`, mediante el commit `1c7ebc6`, publicado correctamente en GitHub.

Como actividades futuras permanecen la validación del funcionamiento en un dispositivo Android y la evaluación de los requisitos necesarios para un eventual despliegue público. La autenticación provisional se conserva únicamente como parte del modo de compatibilidad anterior.
