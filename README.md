# AdaSalon

AdaSalon es una aplicación para la administración de un salón de belleza. Presenta un panel de inicio, un listado de clientes y un catálogo de servicios.

## Objetivo de la actividad AP3

Aplicar los contenidos de Programación de Dispositivos Móviles mediante el desarrollo de tres interfaces con componentes Ionic, navegación lateral y cuatro gestos táctiles. Las capturas documentan las interfaces y sus interacciones.

Las descripciones de interfaces y gestos de esta sección corresponden a AP3. AP4 incorporó autenticación, persistencia local, detección de red y sincronización con PostgreSQL.

## Tecnologías

Ionic Framework, Angular con componentes standalone, TypeScript, HTML y SCSS.

## Interfaces y componentes Ionic

Las tres pantallas comparten `ion-header`, `ion-toolbar`, `ion-title`, `ion-buttons`, `ion-menu-button` e `ion-content`. Clientes y Servicios también incorporan `ion-back-button`.

| Interfaz | Descripción | Componentes específicos |
| --- | --- | --- |
| Inicio | Presenta indicadores, accesos a Clientes y Servicios y un listado de actividad reciente. | `ion-card`, `ion-card-header`, `ion-card-title`, `ion-card-subtitle`, `ion-list`, `ion-item`, `ion-label`, `ion-icon`, `ion-fab` e `ion-fab-button`. Las opciones de actividad se muestran mediante `AlertController`. |
| Clientes | Lista el nombre, el teléfono y el último servicio de cada cliente de demostración. | `ion-list`, `ion-item-sliding`, `ion-item`, `ion-card`, `ion-card-header`, `ion-card-title`, `ion-card-content`, `ion-item-options`, `ion-item-option`, `ion-refresher` e `ion-refresher-content`. |
| Servicios | Muestra un catálogo con fotografías, nombres, precios y descripciones. Incluye controles para ampliar, reducir y restablecer el tamaño de cada imagen. | `ion-list`, `ion-card`, `ion-card-header`, `ion-card-title`, `ion-card-content`, `ion-button`, `ion-fab`, `ion-fab-button` e `ion-icon`. |

## Gestos táctiles

| Gesto | Interacción |
| --- | --- |
| Swipe | En Clientes, deslizar una fila hacia la izquierda revela la opción **Eliminar**. Al seleccionarla, el cliente se retira del listado en memoria. |
| Pull-to-refresh | En Clientes, arrastrar hacia abajo desde la parte superior del listado restaura los registros de demostración. |
| Pinch/Zoom | En Servicios, separar dos dedos sobre una fotografía la amplía y juntarlos reduce la ampliación. |
| Long-press | En Inicio, mantener presionada una actividad reciente abre un cuadro de opciones desde el cual se puede cambiar su estado de favorita. |

## Menú lateral

El menú lateral se abre desde la barra superior de cualquiera de las tres pantallas. Utiliza `ion-menu` en modo superpuesto y ofrece accesos a Inicio, Clientes y Servicios. La opción activa se resalta y el menú se cierra al seleccionar un destino mediante `ion-menu-toggle`.

## Evidencias

| Carpeta | Contenido |
| --- | --- |
| `interfaces/` | Capturas de Inicio, Clientes y Servicios, junto con copias de sus plantillas HTML. |
| `gestos/` | Una captura de cada gesto: Swipe, Pull-to-refresh, Pinch/Zoom y Long-press. |
| `menu/` | Captura del menú lateral abierto. |
| `detector_red/` y `modo_offline/` | Evidencias de conectividad, persistencia y sincronización de AP4. |
| [documentacion/INFORME_AP4.md](documentacion/INFORME_AP4.md) | Informe académico de AP4. |

## Ejecución local

1. Instala Node.js 24.15.0 o posterior de la rama 24 y prepara una base PostgreSQL vacía de desarrollo.
2. Desde `backend/`, ejecuta `npm ci` y copia `.env.example` a `.env`. Configura `DATABASE_URL` para tu base de desarrollo y conserva `ADASALON_CLIENTES_POR_PROPIETARIO=1`.
3. Desde `backend/`, ejecuta `npm run migrate` para aplicar las migraciones 001 a 004. Crea `admin@adasalon.test` con permiso local según [las instrucciones del backend](backend/README.md). Después ejecuta `npm start`.
4. En otra terminal, desde la raíz, ejecuta `npm ci` y `npm start`. Abre `http://localhost:4200` e inicia sesión con el correo y la contraseña de la cuenta creada. Ionic reenvía `/api` a Express en `127.0.0.1:3000`. Clientes utiliza esa misma sesión.

## Modo offline y sincronización

Capacitor Network detecta pérdida y recuperación de conectividad. Ionic Storage guarda clientes y operaciones pendientes por UUID. El primer acceso debe verificarse en línea. El administrador puede seguir trabajando sin conexión mientras su acceso local siga vigente. La aplicación intenta sincronizar al guardar en línea o reconectar y conserva la cola hasta que Express confirma el lote. PostgreSQL registra cada operación por propietario e ID para evitar duplicados al reintentar. Si el mismo ID tiene contenido incompatible, la API informa del conflicto y conserva los cambios locales pendientes.

## Pruebas y compilación

- Desde la raíz, ejecuta `npm run build` y `npm run test:unit`. Para Playwright, instala Chromium con `npx playwright install chromium` y ejecuta `npm run test:e2e`. La suite usa una API ficticia y un navegador aislado.
- Desde `backend/`, ejecuta `npm run build` y `npm test`. Las pruebas locales usan PostgreSQL en memoria.
