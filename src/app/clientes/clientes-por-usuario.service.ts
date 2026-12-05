import { HttpClient } from '@angular/common/http';
import {
  DestroyRef,
  EnvironmentInjector,
  Injectable,
  InjectionToken,
  computed,
  createEnvironmentInjector,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Storage } from '@ionic/storage-angular';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { AMBITO_API_CLIENTES, ClientesApiService } from './clientes-api.service';
import { TITULAR_VERIFICADO_CLIENTES } from './clientes-config';
import { ClientesSyncService } from './clientes-sync.service';
import { AMBITO_CLIENTES, CLAVE_CLIENTES, ClientesService, type EstadoClientes } from './clientes.service';

// Se proveerá solo al desplegar la API por propietario. El UUID se verifica
// administrativamente contra el correo exacto admin@adasalon.test.
export const TITULAR_HISTORICO_CLIENTES = new InjectionToken<string>('UUID del titular histórico de AdaSalon');
export const SOLO_TITULAR_CLIENTES = new InjectionToken<boolean>('Acceso limitado al titular histórico');
export const INICIAR_CLIENTES_SIN_HISTORIAL = new InjectionToken<boolean>('Abrir v2 sin copiar el espacio v1');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const BLOQUEOS_CLIENTES = new InjectionToken<Pick<LockManager, 'request'> | undefined>('Bloqueos de Clientes', {
  providedIn: 'root',
  factory: () => globalThis.navigator?.locks,
});

type Ambito = {
  readonly usuarioId: string;
  readonly injector: EnvironmentInjector;
  readonly clientes: ClientesService;
  readonly sincronizacion: ClientesSyncService;
  cerrar(): Promise<void>;
};

type SesionRemota = { usuario?: { id?: string; accesoLocal?: boolean }; vence?: number };

function validarEstado(estado: EstadoClientes): void {
  if (
    !Array.isArray(estado.clientes) ||
    !Array.isArray(estado.pendientes) ||
    estado.clientes.some((cliente) => !cliente || !['number', 'string'].includes(typeof cliente.id)) ||
    estado.pendientes.some(
      (operacion) =>
        !operacion ||
        typeof operacion.id !== 'string' ||
        !operacion.id ||
        !['alta', 'edicion', 'eliminacion'].includes(operacion.tipo),
    ) ||
    new Set(estado.clientes.map(({ id }) => String(id))).size !== estado.clientes.length ||
    new Set(estado.pendientes.map(({ id }) => id)).size !== estado.pendientes.length
  ) {
    throw new Error('El estado local de Clientes requiere revisión antes de continuar.');
  }
}

@Injectable()
export class ClientesPorUsuarioService {
  private readonly auth = inject(AuthService);
  private readonly storage = inject(Storage);
  private readonly http = inject(HttpClient);
  private readonly padre = inject(EnvironmentInjector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly titular = inject(TITULAR_HISTORICO_CLIENTES);
  private readonly soloTitular = inject(SOLO_TITULAR_CLIENTES, { optional: true });
  private readonly sinHistorial = inject(INICIAR_CLIENTES_SIN_HISTORIAL, { optional: true });
  private readonly titularVerificado = inject(TITULAR_VERIFICADO_CLIENTES);
  private readonly bloqueos = inject(BLOQUEOS_CLIENTES);
  private readonly abierto = signal<Ambito | null>(null);
  private readonly errorInterno = signal('');
  private readonly usuarioId = computed(() => {
    const usuario = this.auth.sesion()?.usuario;
    if (!usuario) return null;
    if (this.soloTitular && (!usuario.accesoLocal || usuario.id !== (this.titular ?? this.titularVerificado()))) {
      return null;
    }
    return usuario.id;
  });
  private listo?: Promise<Storage>;
  private transicion = Promise.resolve();
  private revision = 0;

  readonly actual = computed(() => {
    const ambito = this.abierto();
    return ambito?.usuarioId === this.usuarioId() ? ambito : null;
  });
  readonly error = this.errorInterno.asReadonly();

  constructor() {
    this.destroyRef.onDestroy(() => this.cambiar(null));
    effect(() => {
      const usuario = this.usuarioId();
      untracked(() => this.cambiar(usuario));
    });
  }

  reintentar(): void {
    if (!this.actual()) this.cambiar(this.usuarioId());
  }

  private cambiar(usuarioId: string | null): void {
    const revision = ++this.revision;
    const anterior = this.abierto();
    this.abierto.set(null);
    this.errorInterno.set('');
    this.transicion = this.transicion
      .then(async () => {
        await anterior?.cerrar();
        if (!usuarioId || revision !== this.revision || this.destroyRef.destroyed) return;
        await this.abrir(usuarioId, revision);
      })
      .catch((error: unknown) => {
        if (revision === this.revision) {
          this.errorInterno.set(
            error instanceof Error ? error.message : 'No se pudo abrir el espacio local de Clientes.',
          );
        }
      });
  }

  private async abrir(usuarioId: string, revision: number): Promise<void> {
    if (this.soloTitular && ((this.titular && usuarioId !== this.titular) ||
        !this.auth.sesion()?.usuario.accesoLocal)) {
      throw new Error('Clientes está reservado al administrador autorizado.');
    }
    if (!UUID.test(usuarioId) || (this.titular && !UUID.test(this.titular)))
      throw new Error('El titular histórico o la cuenta no tienen un UUID válido.');
    const bloqueos = this.bloqueos;
    if (!bloqueos) throw new Error('El dispositivo no ofrece bloqueo exclusivo para Clientes.');
    const clave = `adasalon:clientes:v2:${usuarioId}`;
    const vigente = () => !this.destroyRef.destroyed && revision === this.revision && this.usuarioId() === usuarioId;

    await new Promise<void>((resolver, rechazar) => {
      const bloqueo = bloqueos.request(clave, { ifAvailable: true }, async (lock) => {
        if (!vigente()) {
          resolver();
          return;
        }
        if (!lock) throw new Error('Este espacio de Clientes ya está abierto en otra pestaña.');
        await this.preparar(clave, usuarioId, vigente);
        if (!vigente()) {
          resolver();
          return;
        }

        const ambito = createEnvironmentInjector(
          [
            ClientesService,
            ClientesApiService,
            ClientesSyncService,
            { provide: AMBITO_CLIENTES, useValue: { clave, usuarioId, vigente } },
            {
              provide: AMBITO_API_CLIENTES,
              useValue: {
                usuarioId,
                vigente,
                validar: () => this.validarRemoto(usuarioId, vigente, this.soloTitular === true),
              },
            },
          ],
          this.padre,
        );
        try {
          const clientes = ambito.get(ClientesService);
          await clientes.cargar();
          if (!vigente()) {
            resolver();
            return;
          }
          const sincronizacion = ambito.get(ClientesSyncService);
          let liberar!: () => void;
          const cierre = new Promise<void>((resolve) => {
            liberar = resolve;
          });
          this.abierto.set({
            usuarioId,
            injector: ambito,
            clientes,
            sincronizacion,
            cerrar: async () => {
              clientes.descartarAmbito();
              liberar();
              await bloqueo;
            },
          });
          resolver();
          await cierre;
          await clientes.esperarOperaciones();
        } finally {
          ambito.destroy();
        }
      });
      void bloqueo.catch(rechazar);
    });
  }

  private async preparar(clave: string, usuarioId: string, vigente: () => boolean): Promise<void> {
    const storage = await (this.listo ??= this.storage.create());
    const destino: EstadoClientes | null = await storage.get(clave);
    if (destino !== null) {
      validarEstado(destino);
      if (destino.usuarioId !== usuarioId) throw new Error('El espacio local pertenece a otra cuenta.');
      if (this.sinHistorial && destino.adopcionHistorica && destino.pendientes.length) {
        throw new Error('Este espacio ya contiene una cola migrada de v1. Se conservó y requiere revisión.');
      }
      return;
    }

    let nuevo: EstadoClientes = { usuarioId, clientes: [], pendientes: [] };
    if (this.sinHistorial) {
      nuevo = { ...nuevo, inicialPreparada: true };
    } else if (usuarioId === this.titular || (this.soloTitular && !this.titular)) {
      const origen: EstadoClientes | null = await storage.get(CLAVE_CLIENTES);
      if (origen !== null) {
        const permiso =
          this.auth.sesion()?.usuario.accesoLocal === true && (await this.validarRemoto(usuarioId, vigente, true));
        if (!permiso)
          throw new Error('Verifica en línea al titular autorizado antes de adoptar el historial de Clientes.');
        validarEstado(origen);
        nuevo = { ...structuredClone(origen), usuarioId, adopcionHistorica: true };
      }
    }

    if (!vigente()) return;
    await storage.set(clave, nuevo);
    const comprobado = await storage.get(clave);
    if (JSON.stringify(comprobado) !== JSON.stringify(nuevo)) {
      throw new Error('No pudo verificarse la copia local. El historial original se conservó.');
    }
  }

  private async validarRemoto(usuarioId: string, vigente: () => boolean, accesoLocal = false): Promise<boolean> {
    if (!vigente() || this.auth.sinConexion()) return false;
    const sesion = await firstValueFrom(this.http.get<SesionRemota>('/api/auth/session', { timeout: 5000 }));
    if (
      !vigente() ||
      this.auth.sinConexion() ||
      sesion?.usuario?.id !== usuarioId ||
      typeof sesion.vence !== 'number' ||
      sesion.vence <= Date.now() ||
      (accesoLocal && sesion.usuario.accesoLocal !== true)
    )
      return false;

    const ambito = await firstValueFrom(
      this.http.get<{ version: number; usuarioId: string; titularHistorico: boolean }>('/api/clientes/ambito', {
        timeout: 5000,
        headers: { 'X-AdaSalon-Usuario': usuarioId },
      }),
    );
    return vigente() && ambito?.version === 1 && ambito.usuarioId === usuarioId &&
      (!accesoLocal || ambito.titularHistorico === true);
  }
}
