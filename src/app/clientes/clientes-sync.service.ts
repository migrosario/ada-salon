import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NetworkService } from '../services/network.service';
import { ClientesApiService } from './clientes-api.service';
import { ClientesService, ConflictoInicial, type Cliente } from './clientes.service';

type EstadoSync = { tipo: 'reposo' | 'enviando' | 'completada' } | { tipo: 'error'; mensaje: string };

@Injectable({ providedIn: 'root' })
export class ClientesSyncService {
  private readonly clientes = inject(ClientesService);
  private readonly api = inject(ClientesApiService);
  private readonly red = inject(NetworkService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly estadoInterno = signal<EstadoSync>({ tipo: 'reposo' });
  private enCurso = false;
  private enLinea = false;
  private autenticada = false;
  private revision = 0;
  private reintento?: ReturnType<typeof setTimeout>;
  private demora = 1000;

  readonly estado = computed<EstadoSync>(() => {
    const estado = this.estadoInterno();
    if (estado.tipo === 'completada' && (!this.disponible() || this.pendientes())) return { tipo: 'reposo' };
    return estado;
  });
  readonly pendientes = this.clientes.cantidadPendientes;

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.reintento));
    effect(() => {
      const conectada = this.red.status()?.connected === true;
      const autenticada = this.api.autenticada();
      const pendientes = this.pendientes();
      untracked(() => {
        const reconectada = conectada && !this.enLinea;
        const nuevaSesion = autenticada && !this.autenticada;
        if (conectada !== this.enLinea || autenticada !== this.autenticada) {
          this.revision++;
          if (this.estadoInterno().tipo === 'completada') this.estadoInterno.set({ tipo: 'reposo' });
        }
        this.enLinea = conectada;
        this.autenticada = autenticada;
        if (!conectada || !autenticada || reconectada) this.cancelarReintento();
        if (reconectada && !autenticada) {
          void firstValueFrom(this.api.consultarSesion()).catch(() => undefined);
        }
        if (conectada && autenticada && (reconectada || nuevaSesion || pendientes)) void this.procesar();
      });
    });
  }

  reintentar(): void {
    this.cancelarReintento();
    this.verificar();
  }

  verificar(): void {
    void this.procesar();
  }

  private disponible(): boolean {
    return !this.destroyRef.destroyed && this.red.status()?.connected === true && this.api.autenticada();
  }

  private async procesar(): Promise<void> {
    if (this.enCurso || this.reintento || !this.disponible()) return;

    this.enCurso = true;
    const revision = this.revision;
    const vigente = () => this.disponible() && revision === this.revision;
    try {
      await this.clientes.cargar();
      if (!vigente()) return;
      this.estadoInterno.set({ tipo: 'reposo' });
      let remotos: Cliente[] | undefined;
      while (vigente()) {
        if (this.pendientes()) {
          this.estadoInterno.set({ tipo: 'enviando' });
          if (!this.clientes.inicialPreparada()) {
            remotos ??= await this.leerRemotos();
            if (!vigente()) return;
            await this.clientes.prepararInicial(remotos);
            if (!vigente()) return;
          }
          await this.enviarLote();
          remotos = undefined;
          continue;
        }

        remotos ??= await this.leerRemotos();
        if (!vigente()) return;
        if ((await this.clientes.verificarRemotos(remotos, vigente)) && !this.pendientes() && vigente()) {
          this.demora = 1000;
          this.estadoInterno.set({ tipo: 'completada' });
          return;
        }
      }
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : undefined;
      if (revision !== this.revision && (status !== 401 || this.api.autenticada())) return;
      let mensaje = 'No se pudo sincronizar. Los cambios siguen guardados en el dispositivo.';
      if (status === 401) mensaje = 'La sesión expiró. Inicia sesión para enviar los cambios pendientes.';
      if (status === 409 || status === 404 || error instanceof ConflictoInicial) {
        const detalle = error instanceof ConflictoInicial ? ` (cliente ${error.clienteId})` : '';
        mensaje = `Hay un conflicto con los datos remotos${detalle}. Los cambios locales se conservaron.`;
      }
      this.estadoInterno.set({ tipo: 'error', mensaje });
      if (this.disponible() && (status === 0 || status === 429 || (status !== undefined && status >= 500))) {
        this.reintento = setTimeout(() => {
          this.reintento = undefined;
          void this.procesar();
        }, this.demora);
        this.demora = Math.min(this.demora * 2, 30000);
      }
    } finally {
      this.enCurso = false;
      if (revision !== this.revision) {
        if (this.estadoInterno().tipo === 'enviando') this.estadoInterno.set({ tipo: 'reposo' });
        if (this.disponible()) void this.procesar();
      }
    }
  }

  private async leerRemotos(): Promise<Cliente[]> {
    const remotos = await firstValueFrom(this.api.listar());
    if (!Array.isArray(remotos)) throw new Error('Listado remoto inválido.');
    const ids = new Set<string>();
    return remotos.map((cliente) => {
      if (
        !cliente ||
        !(typeof cliente.id === 'string' ? cliente.id.trim() : Number.isSafeInteger(cliente.id)) ||
        typeof cliente.nombre !== 'string' ||
        typeof cliente.telefono !== 'string' ||
        (cliente.ultimoServicio != null && typeof cliente.ultimoServicio !== 'string') ||
        ids.has(String(cliente.id))
      )
        throw new Error('Listado remoto inválido.');
      ids.add(String(cliente.id));
      return { ...cliente, ultimoServicio: cliente.ultimoServicio ?? undefined };
    });
  }

  private async enviarLote(): Promise<void> {
    const lote = this.clientes.pendientes().slice(0, 100);
    const ids = lote.map(({ id }) => id);
    const respuesta = await firstValueFrom(this.api.sincronizar(lote));
    if (
      !Array.isArray(respuesta?.confirmadas) ||
      respuesta.confirmadas.length !== ids.length ||
      !ids.every((id, i) => respuesta.confirmadas[i] === id)
    )
      throw new Error('Confirmación inválida.');
    await this.clientes.confirmar(ids);
  }

  private cancelarReintento(): void {
    clearTimeout(this.reintento);
    this.reintento = undefined;
    this.demora = 1000;
  }
}
