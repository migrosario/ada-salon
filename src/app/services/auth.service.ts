import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NetworkService } from './network.service';

interface SesionUsuario {
  usuario: { id: string; accesoLocal: boolean; nombre?: string };
  vence: number;
}

const RUTA = '/api/auth/session';
const CLAVE_LOCAL = 'adasalon:acceso-offline:v1';

function sesionValida(value: unknown): value is SesionUsuario {
  const sesion = value as Partial<SesionUsuario> | null;
  return (
    typeof sesion?.usuario?.id === 'string' &&
    sesion.usuario.id.length > 0 &&
    typeof sesion.usuario.accesoLocal === 'boolean' &&
    typeof sesion.vence === 'number' &&
    Number.isFinite(sesion.vence) &&
    sesion.vence > Date.now()
  );
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly red = inject(NetworkService);
  private readonly actual = signal<SesionUsuario | null>(null);
  private consulta?: Promise<SesionUsuario | null>;
  private revision = 0;
  private expiracion?: ReturnType<typeof setTimeout>;

  readonly sesion = this.actual.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.expiracion));
  }

  sinConexion(): boolean {
    return this.red.status()?.connected === false || globalThis.navigator?.onLine === false;
  }

  async consultar(): Promise<SesionUsuario | null> {
    if (this.sinConexion()) return this.registrar(this.leerLocal(), false);
    if (this.consulta) return this.consulta;
    const revision = this.revision;
    this.consulta = firstValueFrom(this.http.get<unknown>(RUTA, { timeout: 5000 }))
      .then((sesion) =>
        revision === this.revision ? this.registrar(sesionValida(sesion) ? sesion : null) : this.actual(),
      )
      .catch((error: unknown) => {
        if (revision !== this.revision) return this.actual();
        if (error instanceof HttpErrorResponse && error.status === 401) return this.registrar(null);
        return this.registrar(this.sinConexion() ? this.leerLocal() : null, false);
      })
      .finally(() => {
        this.consulta = undefined;
      });
    return this.consulta;
  }

  async iniciar(correo: string, contrasena: string): Promise<void> {
    if (this.sinConexion()) throw new Error('Sin conexión.');
    const revision = ++this.revision;
    const sesion = await firstValueFrom(this.http.post<unknown>(RUTA, { correo, contrasena }, { timeout: 10000 }));
    if (!sesionValida(sesion) || revision !== this.revision) throw new Error('Sesión inválida.');
    this.registrar(sesion);
  }

  async cerrar(): Promise<void> {
    ++this.revision;
    await firstValueFrom(this.http.delete<void>(RUTA, { timeout: 5000 }));
    this.registrar(null);
  }

  private leerLocal(): SesionUsuario | null {
    try {
      const valor: unknown = JSON.parse(localStorage.getItem(CLAVE_LOCAL) ?? 'null');
      return sesionValida(valor) ? valor : null;
    } catch {
      return null;
    }
  }

  private registrar(sesion: SesionUsuario | null, persistir = true): SesionUsuario | null {
    clearTimeout(this.expiracion);
    this.actual.set(sesion);
    if (sesion) {
      this.expiracion = setTimeout(() => this.registrar(null), Math.min(sesion.vence - Date.now(), 2_147_483_647));
    }
    if (persistir) {
      try {
        if (sesion) localStorage.setItem(CLAVE_LOCAL, JSON.stringify(sesion));
        else localStorage.removeItem(CLAVE_LOCAL);
      } catch {
        // La sesión en línea sigue disponible si el navegador restringe el almacenamiento.
      }
    }
    return sesion;
  }
}
