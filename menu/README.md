# Menú lateral de AdaSalon

El botón de menú de la barra superior abre un panel superpuesto al contenido. Al elegir una opción, Angular navega a la ruta correspondiente e Ionic cierra el panel mediante `ion-menu-toggle`. La opción de la pantalla actual queda resaltada.

| Opción | Ruta | Icono de Ionicons |
| --- | --- | --- |
| Inicio | `/home` | Casa (`homeOutline`) |
| Clientes | `/clientes` | Personas (`peopleOutline`) |
| Servicios | `/servicios` | Tijeras (`cutOutline`) |

El encabezado del menú también utiliza el icono de tijeras (`cutOutline`) junto al nombre AdaSalon.

## Archivos de implementación

- [`src/app/app.component.ts`](../src/app/app.component.ts) define el icono del encabezado y las opciones de navegación.
- [`src/app/app.component.html`](../src/app/app.component.html) define el menú en modo `overlay`, su vínculo con `ion-router-outlet` y los enlaces con sus iconos.
- [`src/app/app.component.scss`](../src/app/app.component.scss) aplica los estilos del panel y resalta la opción con la clase `active-route`.
- [`src/app/app.routes.ts`](../src/app/app.routes.ts) asocia las rutas con sus pantallas.
- [`src/app/home/home.page.html`](../src/app/home/home.page.html), [`src/app/clientes/clientes.page.html`](../src/app/clientes/clientes.page.html) y [`src/app/servicios/servicios.page.html`](../src/app/servicios/servicios.page.html) incluyen el botón que abre el menú.
- [Captura del menú lateral](<menu lateral.png>).

## Fragmentos de código

Icono del encabezado y opciones en `src/app/app.component.ts`

```ts
protected readonly iconoSalon = cutOutline;
  protected readonly opciones = [
    { ruta: '/home', titulo: 'Inicio', icono: homeOutline },
    { ruta: '/clientes', titulo: 'Clientes', icono: peopleOutline },
    { ruta: '/servicios', titulo: 'Servicios', icono: cutOutline },
  ];
```

Enlace de navegación en `src/app/app.component.html`

```html
<ion-menu-toggle menu="menu-adasalon">
              <ion-item
                [routerLink]="opcion.ruta"
                routerDirection="root"
                routerLinkActive="active-route"
                [routerLinkActiveOptions]="{ exact: true }"
                ariaCurrentWhenActive="page"
                [detail]="false"
              >
                <ion-icon slot="start" [icon]="opcion.icono" aria-hidden="true"></ion-icon>
                <ion-label>{{ opcion.titulo }}</ion-label>
              </ion-item>
            </ion-menu-toggle>
```
