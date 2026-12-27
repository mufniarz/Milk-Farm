import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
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
