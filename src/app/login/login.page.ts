import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonContent, IonIcon } from '@ionic/angular';
import { NavController } from '@ionic/angular';
import { cutOutline } from 'ionicons/icons';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-login',
  imports: [IonContent, IonIcon, ReactiveFormsModule],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage {
  protected readonly auth = inject(AuthService);
  private readonly nav = inject(NavController);
  protected readonly icono = cutOutline;
  protected readonly visible = signal(false);
  protected readonly ocupada = signal(false);
  protected readonly error = signal('');
  protected readonly formulario = inject(FormBuilder).nonNullable.group({
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    contrasena: ['', [Validators.required, Validators.maxLength(256)]],
  });

  protected async entrar(): Promise<void> {
    if (this.ocupada()) return;
    this.error.set('');
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) return;
    if (this.auth.sinConexion()) {
      this.error.set('Conéctate a internet para iniciar sesión.');
      return;
    }
    this.ocupada.set(true);
    const { correo, contrasena } = this.formulario.getRawValue();
    try {
      await this.auth.iniciar(correo, contrasena);
      await this.nav.navigateRoot('/home', { replaceUrl: true });
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : undefined;
      this.error.set(
        status === 401
          ? 'Correo o contraseña incorrectos.'
          : status === 429
            ? 'Demasiados intentos. Intenta más tarde.'
            : 'No se pudo iniciar sesión. Intenta de nuevo.',
      );
    } finally {
      this.formulario.controls.contrasena.reset();
      this.visible.set(false);
      this.ocupada.set(false);
    }
  }
}
