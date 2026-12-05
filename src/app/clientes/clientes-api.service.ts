import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { defer, tap } from 'rxjs';
import type { Cliente, OperacionPendiente } from './clientes.service';

export type ClienteRemoto = Omit<Cliente, 'ultimoServicio'> & {
  ultimoServicio: string | null;
  creadoEn: string;
  actualizadoEn: string;
};

export const AMBITO_API_CLIENTES = new InjectionToken<{
  usuarioId: string;
  vigente(): boolean;
  validar(): Promise<boolean>;
}>('Ámbito de sesión general para la API de Clientes');

@Injectable({ providedIn: 'root' })
export class ClientesApiService {
  private readonly http = inject(HttpClient);
  private readonly ambito = inject(AMBITO_API_CLIENTES, { optional: true });
  private readonly estadoSesion = signal(false);
  private revisionSesion = 0;
  readonly autenticada = this.estadoSesion.asReadonly();

  consultarSesion() {
    return defer(() => {
      if (this.ambito) {
        const ambito = this.ambito;
        return ambito.validar().then((valida) => {
          const autenticada = valida && ambito.vigente();
          this.estadoSesion.set(autenticada);
          return { autenticada };
        });
      }
      const revision = this.revisionSesion;
      return this.http.get<{ autenticada: boolean }>('/api/session').pipe(
        tap(({ autenticada }) => {
          if (revision === this.revisionSesion) this.estadoSesion.set(autenticada === true);
        }),
      );
    });
  }

  iniciarSesion(clave: string) {
    return defer(() => {
      if (this.ambito) throw new Error('Este espacio utiliza la sesión general.');
      this.revisionSesion++;
      return this.http.post<void>('/api/session', { clave }).pipe(tap(() => this.estadoSesion.set(true)));
    });
  }

  cerrarSesion() {
    return defer(() => {
      if (this.ambito) throw new Error('Cierra la sesión general para salir de este espacio.');
      this.revisionSesion++;
      return this.http.delete<void>('/api/session').pipe(tap(() => this.estadoSesion.set(false)));
    });
  }

  listar() {
    return this.solicitar<ClienteRemoto[]>('GET', '/api/clientes');
  }

  sincronizar(pendientes: readonly OperacionPendiente[]) {
    const operaciones = pendientes.map((operacion) => {
      const { id, tipo } = operacion;
      if (tipo === 'alta') return { id, tipo: 'create', cliente: operacion.cliente };
      if (tipo === 'edicion')
        return {
          id,
          tipo: 'update',
          cliente: operacion.cliente,
          anterior: operacion.anterior,
        };
      return { id, tipo: 'delete', clienteId: operacion.clienteId, anterior: operacion.anterior };
    });
    return this.solicitar<{ confirmadas: string[] }>('POST', '/api/sync', { operaciones });
  }

  registrar(cliente: Cliente) {
    return this.solicitar<ClienteRemoto>('POST', '/api/clientes', cliente);
  }

  editar(cliente: Cliente) {
    return this.solicitar<ClienteRemoto>('PUT', this.ruta(cliente.id), cliente);
  }

  eliminar(id: Cliente['id']) {
    return this.solicitar<void>('DELETE', this.ruta(id));
  }

  private ruta(id: Cliente['id']): string {
    return `/api/clientes/${encodeURIComponent(id)}`;
  }

  private solicitar<T>(metodo: string, ruta: string, body?: unknown) {
    return defer(() => {
      const ambito = this.ambito;
      if (ambito && (!ambito.vigente() || !this.autenticada())) {
        throw new HttpErrorResponse({ status: 401, statusText: 'Sesión de Clientes no vigente' });
      }
      const revision = this.revisionSesion;
      return this.http
        .request<T>(metodo, ruta, {
          body,
          timeout: 15000,
          ...(ambito ? { headers: { 'X-AdaSalon-Usuario': ambito.usuarioId } } : {}),
        })
        .pipe(
          tap({
            next: () => {
              if (ambito && !ambito.vigente()) {
                throw new HttpErrorResponse({ status: 401, statusText: 'Sesión de Clientes no vigente' });
              }
            },
            error: (error: unknown) => {
              if (revision === this.revisionSesion && error instanceof HttpErrorResponse && error.status === 401) {
                this.estadoSesion.set(false);
              }
            },
          }),
        );
    });
  }
}
