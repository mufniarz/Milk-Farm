import { Injectable, inject, signal, computed } from '@angular/core';
import { Auth, user, User } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { Router } from '@angular/router';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { UserProfile } from '../models/user.model';
import { FirebaseAuthPort, FirebaseFirestorePort } from './firebase-ports';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  private firestore = inject(Firestore);
  private authPort = inject(FirebaseAuthPort);
  private firestorePort = inject(FirebaseFirestorePort);
  private router = inject(Router);
  private functions = inject(Functions);

  /** Current Firebase user (observable converted to signal) */
  private _currentUser = signal<User | null>(null);
  readonly currentUser = this._currentUser.asReadonly();

  /** User profile loaded from Firestore */
  private _userProfile = signal<UserProfile | null>(null);
  readonly userProfile = this._userProfile.asReadonly();

  /** Convenience computed signals */
  readonly isAuthenticated = computed(() => this._currentUser() !== null);
  readonly farmId = computed(() => this._userProfile()?.farmId ?? '');
  readonly displayName = computed(
    () => this._userProfile()?.displayName || this._currentUser()?.displayName || '',
  );

  constructor() {
    // Subscribe to auth state changes
    user(this.auth).subscribe(async (firebaseUser) => {
      this._currentUser.set(firebaseUser);
      if (firebaseUser) {
        await this.loadUserProfile(firebaseUser.uid);
      } else {
        this._userProfile.set(null);
      }
    });
  }

  /**
   * Register a new user with email/password, create farm and user profile.
   */
  async register(
    email: string,
    password: string,
    displayName: string,
    farmName: string,
    marketingConsent = false,
    currency: 'USD' | 'EUR' = 'USD',
    language: 'en' | 'it' = 'en',
    usAttestation = false,
  ): Promise<void> {
    const credential = await this.authPort.createUser(email, password);
    await this.authPort.updateProfile(credential.user, { displayName });
    // Phase 1A: Auth only here. The server owns farm, membership, profile and
    // sample data. If this call fails the user lands on the retry screen.
    await this.startTrial(marketingConsent, farmName, currency, language, usAttestation, displayName);
    this.router.navigate(['/dashboard']);
  }

  async startTrial(marketingConsent: boolean, farmName?: string, currency?: 'USD' | 'EUR', language?: 'en' | 'it', usAttestation = false, displayName?: string): Promise<{ farmId: string; isNew: boolean; trialEndsAt: number }> {
    const callable = httpsCallable<{ marketingConsent: boolean; farmName?: string; currency?: 'USD' | 'EUR'; language?: 'en' | 'it'; usAttestation?: boolean; displayName?: string }, { farmId: string; isNew: boolean; trialEndsAt: number }>(
      this.functions,
      'start_trial',
    );
    const result = await callable({ marketingConsent, farmName, currency, language, usAttestation, displayName });
    // The auth-state listener fires before start_trial creates the profile and
    // membership. Reload the profile so FarmContextService sees the new farm
    // without requiring a re-login (and picks up the display name).
    const uid = this.auth.currentUser?.uid ?? this._currentUser()?.uid;
    if (uid) {
      await this.loadUserProfile(uid);
    }
    return result.data;
  }

  /**
   * Sign in with email and password.
   */
  async loginWithEmail(
    email: string,
    password: string,
    afterLoginPath?: string,
  ): Promise<void> {
    const userCredential = await this.authPort.signInWithEmail(email, password);
    const firebaseUser = userCredential.user;

    // Sync real Firebase Auth info into Firestore profile
    const userRef = this.firestorePort.doc('users/' + firebaseUser.uid);
    await this.firestorePort.setDoc(
      userRef,
      {
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName || 'User',
        email: firebaseUser.email || '',
        lastLoginAt: new Date(),
      },
      { merge: true }
    );

    this.navigateAfterLogin(afterLoginPath);
  }

  /**
   * Sign in with Google OAuth.
   */
  async loginWithGoogle(afterLoginPath?: string): Promise<void> {
    const credential = await this.authPort.signInWithGoogle();

    // Check if user profile exists; if not, this is a new user
    const userRef = this.firestorePort.doc('users/' + credential.user.uid);
    const snapshot = await this.firestorePort.getDoc(userRef);

    if (!snapshot.exists()) {
      // New Google user: signup goes through the same server callable as the
      // email path, with marketing consent explicitly false (no checkbox here).
      const flags = await this.firestorePort.getDoc(this.firestorePort.doc('system/featureFlags'));
      if (flags.data()?.['phase1Trial'] !== true) {
        await this.authPort.signOut();
        throw new Error('Trial signup is not open yet.');
      }
      // New Google users must confirm the US business attestation before a
      // trial can be created; /setup collects that and calls start_trial.
      this.router.navigate(['/setup']);
      return;
    }

    this.navigateAfterLogin(afterLoginPath);
  }

  /** Allow only same-app absolute paths, never protocol-relative URLs. */
  private navigateAfterLogin(afterLoginPath?: string): void {
    const path = (afterLoginPath ?? '').trim();
    if (
      path.startsWith('/') &&
      !path.startsWith('//') &&
      !path.includes('\\')
    ) {
      void this.router.navigateByUrl(path);
      return;
    }
    this.router.navigate(['/dashboard']);
  }

  /**
   * Sign in for invitation acceptance without the usual post-login redirect.
   * The /accept-invite page decides what happens after the account matches the
   * invitation; a mismatched account must stay on that page so it can switch.
   */
  async signInForInvitationWithEmail(
    email: string,
    password: string,
  ): Promise<string> {
    const credential = await this.authPort.signInWithEmail(email, password);
    this._currentUser.set(credential.user);
    await this.loadUserProfile(credential.user.uid);
    return (credential.user.email ?? email).toLowerCase();
  }

  /** Google sign-in without trial gating, for an existing invited account. */
  async signInForInvitationWithGoogle(): Promise<string> {
    const credential = await this.authPort.signInWithGoogle();
    this._currentUser.set(credential.user);
    await this.loadUserProfile(credential.user.uid);
    return (credential.user.email ?? '').toLowerCase();
  }

  /**
   * Create an invitation-only Auth account. This deliberately does not create
   * a trial farm, collect attestation or navigate. The accept_invitation
   * callable creates the profile and membership against the inviting farm.
   */
  async createAccountForInvitation(
    email: string,
    password: string,
    displayName: string,
  ): Promise<string> {
    const credential = await this.authPort.createUser(email, password);
    await this.authPort.updateProfile(credential.user, { displayName });
    this._currentUser.set(credential.user);
    this._userProfile.set(null);
    return (credential.user.email ?? email).toLowerCase();
  }

  /** Sign out without navigating, used when switching accounts on an invite. */
  async signOutForInvitation(): Promise<void> {
    await this.authPort.signOut();
    this._currentUser.set(null);
    this._userProfile.set(null);
  }

  /**
   * Persist the active farm for a multi-farm account through the server-owned
   * profile field. The server verifies an active membership first.
   */
  async setActiveFarm(farmId: string): Promise<void> {
    const callable = httpsCallable<{ farmId: string }, { farmId: string }>(
      this.functions,
      'set_active_farm',
    );
    await callable({ farmId });
    await this.refreshProfile();
  }

  /**
   * Send a password reset email for the given address.
   */
  async sendPasswordResetEmail(email: string): Promise<void> {
    await this.authPort.sendPasswordReset(email);
  }

  /**
   * Update the caller's marketing consent via the server-owned profile fields.
   * Returns only after the refreshed profile is available to the UI.
   */
  async setEmailPreferences(marketingConsent: boolean): Promise<void> {
    const callable = httpsCallable<{ marketingConsent: boolean }, { marketingConsent: boolean }>(
      this.functions,
      'set_email_preferences',
    );
    await callable({ marketingConsent });
    await this.refreshProfile();
  }

  /** Refresh the signed-in user's Firestore profile from the server. */
  async refreshProfile(): Promise<void> {
    const uid = this._currentUser()?.uid;
    if (uid) {
      await this.loadUserProfile(uid);
    }
  }

  /**
   * Sign out and redirect to login.
   */
  async logout(): Promise<void> {
    await this.signOutForInvitation();
    this.router.navigate(['/login']);
  }

  /**
   * Load user profile from Firestore.
   */
  private async loadUserProfile(uid: string): Promise<void> {
    const userRef = this.firestorePort.doc('users/' + uid);
    const snapshot = await this.firestorePort.getDoc(userRef);
    if (snapshot.exists()) {
      this._userProfile.set(snapshot.data() as UserProfile);
    }
  }
}
