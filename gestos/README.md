# Gestos táctiles de AdaSalon

## Swipe

Deslizar una fila de Clientes hacia la izquierda revela la opción **Eliminar**, que retira el registro del listado en memoria.

- [`src/app/clientes/clientes.page.html`](../src/app/clientes/clientes.page.html) contiene el `ion-item-sliding` y la acción que llama a `eliminar(cliente.id)`.
- [`src/app/clientes/clientes.page.ts`](../src/app/clientes/clientes.page.ts) implementa `ClientesPage.eliminar()`.
- [Captura de Swipe](swipe.png).

Fragmento de `src/app/clientes/clientes.page.html`

```html
<ion-item-options side="end">
            <ion-item-option color="danger" (click)="eliminar(cliente.id)">
              Eliminar
            </ion-item-option>
          </ion-item-options>
```

## Pull-to-refresh

Arrastrar hacia abajo desde la parte superior del listado de Clientes restaura los registros de demostración.

- [`src/app/clientes/clientes.page.html`](../src/app/clientes/clientes.page.html) conecta el evento `ionRefresh` con `actualizar(refresher)`.
- [`src/app/clientes/clientes.page.ts`](../src/app/clientes/clientes.page.ts) implementa `ClientesPage.actualizar()`, que repone los datos locales y finaliza la animación del refresco.
- [Captura de Pull-to-refresh](<captura pull to refresh.png>).

Fragmento de `src/app/clientes/clientes.page.ts`

```ts
protected async actualizar(refresher: IonRefresher): Promise<void> {
    try {
      this.clientes.set([...CLIENTES_DEMO]);
    } finally {
      await refresher.complete();
    }
  }
```

## Pinch/Zoom

Separar o juntar dos dedos sobre una fotografía del catálogo de Servicios ajusta su ampliación entre 1× y 3×.

- [`src/app/servicios/servicios.page.html`](../src/app/servicios/servicios.page.html) vincula los eventos táctiles del marco y aplica la escala a la imagen.
- [`src/app/servicios/servicios.page.ts`](../src/app/servicios/servicios.page.ts) implementa `ServiciosPage.iniciarZoom()`, `aplicarZoom()` y `terminarZoom()`. Los métodos `distanciaEntreDedos()` y `fijarEscala()` calculan la distancia y limitan la ampliación, respectivamente.
- [`src/app/servicios/servicios.page.scss`](../src/app/servicios/servicios.page.scss) establece `touch-action: none` en el marco de la fotografía.
- [Captura de Pinch/Zoom](<Pinch - zoom.png>).

Fragmento de `src/app/servicios/servicios.page.ts`

```ts
protected aplicarZoom(evento: TouchEvent, foto: Servicio): void {
    const gesto = this.gesto;
    if (gesto?.foto !== foto || evento.targetTouches.length !== 2) return;

    if (evento.cancelable) evento.preventDefault();

    const escala = gesto.escala * this.distanciaEntreDedos(evento.targetTouches) / gesto.distancia;
    this.fijarEscala(foto, escala);
  }
```

## Long-press

Mantener presionada una actividad reciente de Inicio abre una hoja de acciones para ver sus detalles o cambiar su estado de favorita.

- [`src/app/home/home.page.html`](../src/app/home/home.page.html) vincula los eventos de puntero de cada actividad con los métodos de pulsación.
- [`src/app/home/home.page.ts`](../src/app/home/home.page.ts) implementa `HomePage.iniciarPulsacion()`, `verificarMovimiento()`, `cancelarPulsacion()` y `abrirOpciones()`. Al cumplirse el tiempo de pulsación, `abrirOpciones()` presenta la hoja de acciones mediante `ActionSheetController`. Si se elige **Ver detalles**, muestra una alerta mediante `AlertController`.
- [Captura de Long-press](captura-long-press.png).

Fragmento de `src/app/home/home.page.ts`

```ts
temporizador: setTimeout(() => {
        this.pulsacion = undefined;
        void this.abrirOpciones(actividad);
      }, DURACION_PULSACION_MS),
```
