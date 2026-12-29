import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { RegisterComponent } from './register.component';

describe('RegisterComponent', () => {
  let fixture: ComponentFixture<RegisterComponent>;
  let component: RegisterComponent;
  let authService: jasmine.SpyObj<AuthService>;

  beforeEach(async () => {
    authService = jasmine.createSpyObj('AuthService', ['register']);
    authService.register.and.returnValue(Promise.resolve());

    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: AuthService, useValue: authService },      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('consent and attestation checkboxes are unchecked by default', () => {
    expect(component.marketingConsent).toBeFalse();
    expect(component.usAttestation).toBeFalse();
  });

  it('submit passes the live consent value through to AuthService.register', async () => {
    component.displayName = 'A';
    component.farmName = 'Farm';
    component.email = 'a@b.com';
    component.password = 'password';
    component.confirmPassword = 'password';
    component.marketingConsent = true;
    component.usAttestation = true;
    await component.register();
    expect(authService.register).toHaveBeenCalledWith('a@b.com', 'password', 'A', 'Farm', true, 'USD', 'en', true);
  });

  it('passes a selected EUR currency through to AuthService.register', async () => {
    component.displayName = 'A';
    component.farmName = 'Farm';
    component.email = 'a@b.com';
    component.password = 'password';
    component.confirmPassword = 'password';
    component.currency = 'EUR';
    component.usAttestation = true;
    await component.register();
    expect(authService.register).toHaveBeenCalledWith('a@b.com', 'password', 'A', 'Farm', false, 'EUR', 'en', true);
  });

  it('shows an error when register rejects', async () => {
    authService.register.and.returnValue(Promise.reject(new Error('Trial signup is not open yet.')));
    component.displayName = 'A';
    component.farmName = 'Farm';
    component.email = 'a@b.com';
    component.password = 'password';
    component.confirmPassword = 'password';
    component.usAttestation = true;
    await component.register();
    expect(component.error()).toContain('Trial signup is not open yet.');
  });

  it('blocks submit until the US attestation is checked', async () => {
    component.displayName = 'A';
    component.farmName = 'Farm';
    component.email = 'a@b.com';
    component.password = 'password';
    component.confirmPassword = 'password';
    await component.register();
    expect(authService.register).not.toHaveBeenCalled();
  });
});
