import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { FirebaseFirestorePort } from '../../core/services/firebase-ports';
import { LoginComponent } from './login.component';
import { RegisterComponent } from './register.component';
import { ResetPasswordComponent } from './reset-password.component';

describe('Auth pages have no in-app Guide', () => {
  const authStub = {
    login: async () => undefined,
    loginWithGoogle: async () => undefined,
    register: async () => undefined,
    resetPassword: async () => undefined,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LoginComponent, RegisterComponent, ResetPasswordComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: AuthService, useValue: authStub },
        { provide: FirebaseFirestorePort, useValue: { doc: () => ({}), getDoc: () => Promise.resolve({ exists: () => true, data: () => ({ phase1Trial: false }) }) } },
      ],
    });
  });

  for (const component of [
    LoginComponent,
    RegisterComponent,
    ResetPasswordComponent,
  ] as any[]) {
    it(`${component.name} renders no Guide trigger`, () => {
      const fixture = TestBed.createComponent(component);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('mf-page-guide')).toBeNull();
      expect(
        fixture.nativeElement.querySelector('[data-testid="page-guide"]'),
      ).toBeNull();
    });
  }
});
