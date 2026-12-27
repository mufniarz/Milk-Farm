import { Injectable, inject } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from '@angular/fire/auth';
import {
  DocumentReference,
  Firestore,
  doc,
  getDoc,
  setDoc,
  SetOptions,
} from '@angular/fire/firestore';

/** Thin injectable wrappers so AuthService can be tested without module spies. */
@Injectable({ providedIn: 'root' })
export class FirebaseAuthPort {
  private auth = inject(Auth);

  createUser(email: string, password: string) {
    return createUserWithEmailAndPassword(this.auth, email, password);
  }
  updateProfile(user: User, profile: { displayName?: string | null }) {
    return updateProfile(user, profile);
  }
  signInWithGoogle() {
    return signInWithPopup(this.auth, new GoogleAuthProvider());
  }
  signOut() {
    return signOut(this.auth);
  }
  sendPasswordReset(email: string) {
    return sendPasswordResetEmail(this.auth, email);
  }
  signInWithEmail(email: string, password: string) {
    return signInWithEmailAndPassword(this.auth, email, password);
  }
}

@Injectable({ providedIn: 'root' })
export class FirebaseFirestorePort {
  private firestore = inject(Firestore);

  doc(path: string): DocumentReference {
    return doc(this.firestore, path);
  }
  getDoc(ref: DocumentReference) {
    return getDoc(ref);
  }
  setDoc(ref: DocumentReference, data: any, options?: SetOptions) {
    return setDoc(ref, data, options as any);
  }
}
