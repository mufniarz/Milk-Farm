import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { Functions } from '@angular/fire/functions';
import { of } from 'rxjs';
import { AuthService } from './auth.service';
import { FirebaseAuthPort, FirebaseFirestorePort } from './firebase-ports';

describe('AuthService', () => {
  let service: AuthService;
  let authPort: jasmine.SpyObj<FirebaseAuthPort>;
  let firestorePort: jasmine.SpyObj<FirebaseFirestorePort>;
  let startTrialSpy: jasmine.Spy;
  let routerNavigateSpy: jasmine.Spy;
  let routerNavigateByUrlSpy: jasmine.Spy;

  const userDoc = (exists: boolean, data: any) =>
    ({ exists: () => exists, data: () => data }) as any;
  const docRef = () => ({}) as any;

  beforeEach(async () => {
    authPort = jasmine.createSpyObj('FirebaseAuthPort', [
      'createUser', 'updateProfile', 'signInWithGoogle', 'signOut',
      'sendPasswordReset', 'signInWithEmail',
    ]);
    firestorePort = jasmine.createSpyObj('FirebaseFirestorePort', ['doc', 'getDoc', 'setDoc']);
    firestorePort.doc.and.callFake(() => docRef());
    firestorePort.getDoc.and.returnValue(Promise.resolve(userDoc(false, undefined)));

    await TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: Auth, useValue: { onAuthStateChanged: (cb: any) => { cb(null); return () => {}; } } },
        { provide: Firestore, useValue: {} },
        { provide: Functions, useValue: {} },
        {
          provide: Router,
          useValue: { navigate: jasmine.createSpy(), navigateByUrl: jasmine.createSpy() },
        },
        { provide: FirebaseAuthPort, useValue: authPort },
        { provide: FirebaseFirestorePort, useValue: firestorePort },
      ],
    }).compileComponents();

    service = TestBed.inject(AuthService);
    startTrialSpy = spyOn(service, 'startTrial').and.returnValue(
      Promise.resolve({ farmId: 'farm-u1', isNew: true, trialEndsAt: 0 }),
    );
    routerNavigateSpy = TestBed.inject(Router).navigate as jasmine.Spy;
    routerNavigateByUrlSpy = TestBed.inject(Router).navigateByUrl as jasmine.Spy;
  });

  it('register creates the Auth user and calls startTrial without client Firestore writes', async () => {
    authPort.createUser.and.returnValue(Promise.resolve({ user: { uid: 'u1' } } as any));
    authPort.updateProfile.and.returnValue(Promise.resolve());
    await service.register('a@b.com', 'password', 'Trial User', 'My Farm', true);
    expect(authPort.createUser).toHaveBeenCalledWith('a@b.com', 'password');
    expect(startTrialSpy).toHaveBeenCalledWith(true, 'My Farm', 'USD', 'en', false, 'Trial User');
    expect(firestorePort.doc).not.toHaveBeenCalled();
    expect(firestorePort.setDoc).not.toHaveBeenCalled();
  });

  it('displayName prefers the reloaded user profile and falls back to the auth user', () => {
    (service as any)._userProfile.set({ displayName: 'Profile Name' });
    expect(service.displayName()).toBe('Profile Name');
    (service as any)._userProfile.set(null);
    (service as any)._currentUser.set({ displayName: 'Auth Name' });
    expect(service.displayName()).toBe('Auth Name');
  });

  it('register propagates startTrial rejection', async () => {
    authPort.createUser.and.returnValue(Promise.resolve({ user: { uid: 'u1' } } as any));
    authPort.updateProfile.and.returnValue(Promise.resolve());
    startTrialSpy.and.returnValue(Promise.reject(new Error('Trial signup is not open yet.')));
    await expectAsync(service.register('a@b.com', 'password', 'Trial User', 'My Farm')).toBeRejectedWithError(
      'Trial signup is not open yet.',
    );
    expect(routerNavigateSpy).not.toHaveBeenCalled();
  });

  it('loginWithGoogle existing user does not call startTrial', async () => {
    authPort.signInWithGoogle.and.returnValue(Promise.resolve({ user: { uid: 'u1' } } as any));
    firestorePort.getDoc.and.returnValue(Promise.resolve(userDoc(true, { farmId: 'farm-u1' })));
    await service.loginWithGoogle();
    expect(startTrialSpy).not.toHaveBeenCalled();
    expect(routerNavigateSpy).toHaveBeenCalledWith(['/dashboard']);
  });

  it('loginWithGoogle new user with flag on routes to /setup for US attestation', async () => {
    authPort.signInWithGoogle.and.returnValue(Promise.resolve({ user: { uid: 'u1' } } as any));
    firestorePort.getDoc.and.returnValues(
      Promise.resolve(userDoc(false, undefined)),
      Promise.resolve(userDoc(true, { phase1Trial: true })),
    );
    await service.loginWithGoogle();
    expect(startTrialSpy).not.toHaveBeenCalled();
    expect(routerNavigateSpy).toHaveBeenCalledWith(['/setup']);
  });

  it('loginWithGoogle new user with flag off signs out and throws', async () => {
    authPort.signInWithGoogle.and.returnValue(Promise.resolve({ user: { uid: 'u1' } } as any));
    authPort.signOut.and.returnValue(Promise.resolve());
    firestorePort.getDoc.and.returnValues(
      Promise.resolve(userDoc(false, undefined)),
      Promise.resolve(userDoc(true, { phase1Trial: false })),
    );
    await expectAsync(service.loginWithGoogle()).toBeRejected();
    expect(authPort.signOut).toHaveBeenCalled();
    expect(startTrialSpy).not.toHaveBeenCalled();
  });

  it('invitation sign-in does not navigate or create a trial', async () => {
    authPort.signInWithEmail.and.returnValue(
      Promise.resolve({ user: { uid: 'u2', email: 'Invitee@Test.com' } } as any),
    );
    firestorePort.getDoc.and.returnValue(
      Promise.resolve(userDoc(true, { email: 'invitee@test.com' })),
    );

    const email = await service.signInForInvitationWithEmail(
      'invitee@test.com',
      'password',
    );

    expect(email).toBe('invitee@test.com');
    expect(authPort.signInWithEmail).toHaveBeenCalledWith(
      'invitee@test.com',
      'password',
    );
    expect(routerNavigateSpy).not.toHaveBeenCalled();
    expect(startTrialSpy).not.toHaveBeenCalled();
  });

  it('invitation account creation makes Auth-only account and no trial or profile write', async () => {
    authPort.createUser.and.returnValue(
      Promise.resolve({ user: { uid: 'u3', email: 'invitee@test.com' } } as any),
    );
    authPort.updateProfile.and.returnValue(Promise.resolve());

    const email = await service.createAccountForInvitation(
      'invitee@test.com',
      'password',
      'Invited Person',
    );

    expect(email).toBe('invitee@test.com');
    expect(authPort.createUser).toHaveBeenCalledWith(
      'invitee@test.com',
      'password',
    );
    expect(authPort.updateProfile).toHaveBeenCalled();
    expect(startTrialSpy).not.toHaveBeenCalled();
    expect(firestorePort.setDoc).not.toHaveBeenCalled();
    expect(routerNavigateSpy).not.toHaveBeenCalled();
  });

  it('invitation sign-out clears the session without redirecting', async () => {
    authPort.signOut.and.returnValue(Promise.resolve());
    await service.signOutForInvitation();
    expect(authPort.signOut).toHaveBeenCalled();
    expect(routerNavigateSpy).not.toHaveBeenCalled();
  });

  it('login honors a safe internal return path after sign-in', async () => {
    authPort.signInWithEmail.and.returnValue(
      Promise.resolve({ user: { uid: 'u2', email: 'target@example.test' } } as any),
    );
    await service.loginWithEmail(
      'target@example.test',
      'password',
      '/confirm-ownership?token=abc',
    );

    expect(routerNavigateByUrlSpy).toHaveBeenCalledWith(
      '/confirm-ownership?token=abc',
    );
    expect(routerNavigateSpy).not.toHaveBeenCalledWith(['/dashboard']);
  });

  it('rejects protocol-relative post-login redirects', async () => {
    authPort.signInWithEmail.and.returnValue(
      Promise.resolve({ user: { uid: 'u2', email: 'target@example.test' } } as any),
    );
    await service.loginWithEmail(
      'target@example.test',
      'password',
      '//evil.example.test/phish',
    );

    expect(routerNavigateByUrlSpy).not.toHaveBeenCalled();
    expect(routerNavigateSpy).toHaveBeenCalledWith(['/dashboard']);
  });

  it('Google login honors a safe internal return path for an existing user', async () => {
    authPort.signInWithGoogle.and.returnValue(
      Promise.resolve({ user: { uid: 'u2', email: 'target@example.test' } } as any),
    );
    firestorePort.getDoc.and.returnValue(
      Promise.resolve(userDoc(true, { farmId: 'farm-1' })),
    );
    await service.loginWithGoogle('/confirm-ownership?token=abc');

    expect(routerNavigateByUrlSpy).toHaveBeenCalledWith(
      '/confirm-ownership?token=abc',
    );
    expect(routerNavigateSpy).not.toHaveBeenCalledWith(['/dashboard']);
  });
});
