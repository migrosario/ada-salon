import { ChangeDetectorRef, Component, inject } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonToolbar,
} from '@ionic/angular';
import { bluetoothOutline, checkmarkCircleOutline } from 'ionicons/icons';

import {
  IdentidadEncabezadoComponent,
  NetworkIndicatorComponent,
  OfflineBannerComponent,
} from '../shared/network-header.component';


// Tipos mínimos para utilizar Web Bluetooth.
interface DispositivoBLE {
  gatt?: {
    connect(): Promise<ServidorBLE>;
    disconnect(): void;
  };
}

interface ServidorBLE {
  getPrimaryService(uuid: string): Promise<ServicioBLE>;
  disconnect(): void;
}

interface ServicioBLE {
  getCharacteristic(uuid: string): Promise<CaracteristicaBLE>;
}

interface CaracteristicaBLE {
  readValue(): Promise<DataView>;
}

interface NavegadorBLE extends Navigator {
  bluetooth?: {
    requestDevice(opciones: {
      filters: { name: string }[];
      optionalServices: string[];
    }): Promise<DispositivoBLE>;
  };
}

@Component({
  selector: 'app-check-in-bluetooth',
  standalone: true,
  imports: [
    IonButton,
    IonButtons,
    IonCard,
    IonCardContent,
    IonContent,
    IonHeader,
    IonIcon,
    IonMenuButton,
    IonToolbar,
    IdentidadEncabezadoComponent,
    NetworkIndicatorComponent,
    OfflineBannerComponent,
  ],
  templateUrl: './check-in-bluetooth.page.html',
  styleUrl: './check-in-bluetooth.page.scss',
})
export class CheckInBluetoothPage {
  protected readonly iconoBluetooth = bluetoothOutline;
  protected readonly iconoConfirmacion = checkmarkCircleOutline;

private readonly cdr = inject(ChangeDetectorRef);
  private readonly servicioUUID =
    '0000aaa0-0000-1000-8000-aabbccddeeff';

  private readonly caracteristicaUUID =
    '0000aaa1-0000-1000-8000-aabbccddeeff';

    estado = 'Esperando conexión Bluetooth';
    clienteIdentificado = '';
    conectando = false;

    llegadaConfirmada = false;
    horaLlegada = '';

  async conectarCliente(): Promise<void> {
    const navegador = navigator as NavegadorBLE;

    this.clienteIdentificado = '';
    this.llegadaConfirmada = false;
    this.horaLlegada = '';

    if (!navegador.bluetooth) {
      this.estado = 'Web Bluetooth no está disponible en este navegador.';
      return;
    }

    this.conectando = true;
    this.estado = 'Selecciona el dispositivo Bluetooth del cliente.';

    let servidor: ServidorBLE | undefined;

    try {
      const dispositivo = await navegador.bluetooth.requestDevice({
        filters: [{ name: 'Redmi Note 12 Pro+ 5G' }],
        optionalServices: [this.servicioUUID],
      });

      if (!dispositivo.gatt) {
        throw new Error('El dispositivo no ofrece conexión GATT.');
      }

      this.estado = 'Conectando por Bluetooth...';

      servidor = await dispositivo.gatt.connect();

      const servicio = await servidor.getPrimaryService(
        this.servicioUUID
      );

      const caracteristica = await servicio.getCharacteristic(
        this.caracteristicaUUID
      );

      const valor = await caracteristica.readValue();

      const identificador = new TextDecoder()
        .decode(valor)
        .replace(/\0/g, '')
        .trim();

      if (identificador !== 'CLIENTE-001') {
        this.estado =
          'Identificador no reconocido: ' + identificador;
        return;
      }

        this.clienteIdentificado = identificador;
        this.llegadaConfirmada = true;
        this.horaLlegada = new Date().toLocaleTimeString('es-DO', {
        hour: '2-digit',
        minute: '2-digit',
        });

this.estado = 'Llegada confirmada mediante Bluetooth BLE.';
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === 'NotFoundError'
      ) {
        this.estado = 'No se seleccionó ningún dispositivo Bluetooth.';
      } else {
        this.estado =
          'Error Bluetooth: ' +
          (error instanceof Error ? error.message : String(error));
      }
    } finally {
    servidor?.disconnect();
    this.conectando = false;
    this.cdr.detectChanges();
    }
  }
}
