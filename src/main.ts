import { Injector, effect, importProvidersFrom, inject, provideAppInitializer, untracked } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withPreloading,
  PreloadAllModules,
} from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { IonicStorageModule } from '@ionic/storage-angular';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { loginUnicoClientes } from './app/clientes/clientes-config';
import { ClientesSyncService } from './app/clientes/clientes-sync.service';
import { AuthService } from './app/services/auth.service';

bootstrapApplication(AppComponent, {
  providers: [
    provideAppInitializer(() => {
      if (loginUnicoClientes) return;
      const auth = inject(AuthService);
      const injector = inject(Injector);
      effect(() => {
        if (auth.sesion()?.usuario.accesoLocal) untracked(() => injector.get(ClientesSyncService));
      });
    }),
    provideHttpClient(),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular(),
    importProvidersFrom(IonicStorageModule.forRoot()),
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
  ],
});
