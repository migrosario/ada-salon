# AdaSalon

AdaSalon es una aplicación para la administración de un salón de belleza. Presenta un panel de inicio, un listado de clientes y un catálogo de servicios.

## Objetivo de la actividad AP3

Aplicar los contenidos de Programación de Dispositivos Móviles mediante el desarrollo de tres interfaces con componentes Ionic, navegación lateral y cuatro gestos táctiles. Las capturas documentan las interfaces y sus interacciones.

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

## Ejecución local

1. Instala Node.js 24.15.0 o una versión posterior de la rama 24, con npm.
2. Abre una terminal en la raíz de AdaSalon e instala las dependencias.

   ```bash
   npm ci
   ```

3. Inicia el servidor de desarrollo.

   ```bash
   npm start
   ```

4. Abre `http://localhost:4200` en el navegador.

La aplicación opera con datos locales de demostración y recursos incluidos en el proyecto. Los cambios de los gestos se gestionan en memoria. La ejecución no requiere un backend ni una base de datos externa.
