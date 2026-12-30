import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { FirebaseFirestorePort } from '../../core/services/firebase-ports';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let firestorePort: jasmine.SpyObj<FirebaseFirestorePort>;

  async function setup(flag: boolean): Promise<void> {
    firestorePort = jasmine.createSpyObj('FirebaseFirestorePort', ['doc', 'getDoc']);
    firestorePort.doc.and.returnValue({} as any);
    firestorePort.getDoc.and.returnValue(Promise.resolve({ exists: () => true, data: () => ({ phase1Trial: flag }) } as any));

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: AuthService, useValue: jasmine.createSpyObj('AuthService', ['loginWithEmail', 'loginWithGoogle']) },
        { provide: FirebaseFirestorePort, useValue: firestorePort },      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('hides the register link when phase1Trial is false', async () => {
    await setup(false);
    expect(fixture.debugElement.query(By.css('a[href="/register"]'))).toBeNull();
  });

  it('shows the register link when phase1Trial is true', async () => {
    await setup(true);
    expect(fixture.debugElement.query(By.css('a[href="/register"]'))).not.toBeNull();
  });

  it('shows the Google sign-in button regardless of the trial flag', async () => {
    await setup(false);
    expect(fixture.debugElement.query(By.css('#login-google'))).not.toBeNull();
  });
});

describe('LoginComponent return paths', () => {
  it('forwards the query returnUrl to email and Google sign-in', async () => {
    const authService = jasmine.createSpyObj('AuthService', [
      'loginWithEmail',
      'loginWithGoogle',
    ]);
    authService.loginWithEmail.and.resolveTo();
    authService.loginWithGoogle.and.resolveTo();
    const firestorePort = jasmine.createSpyObj('FirebaseFirestorePort', [
      'doc',
      'getDoc',
    ]);
    firestorePort.doc.and.returnValue({} as any);
    firestorePort.getDoc.and.returnValue(
      Promise.resolve({
        exists: () => true,
        data: () => ({ phase1Trial: true }),
      } as any),
    );

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([{ path: 'login', component: LoginComponent }]),
        provideNoopAnimations(),
        provideTranslateService({ lang: 'en' }),
        { provide: AuthService, useValue: authService },
        { provide: FirebaseFirestorePort, useValue: firestorePort },
      ],
    }).compileComponents();

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(
      '/login?returnUrl=%2Fconfirm-ownership%3Ftoken%3Dabc',
    );
    const component = harness.routeDebugElement!
      .componentInstance as LoginComponent;
    component.email = 'target@example.test';
    component.password = 'pw';

    await component.login();
    expect(authService.loginWithEmail).toHaveBeenCalledWith(
      'target@example.test',
      'pw',
      '/confirm-ownership?token=abc',
    );
    await component.loginWithGoogle();
    expect(authService.loginWithGoogle).toHaveBeenCalledWith(
      '/confirm-ownership?token=abc',
    );
  });
});
