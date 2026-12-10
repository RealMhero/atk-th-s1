import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { get, getDatabase, ref } from 'firebase/database';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const databaseURL = (firebaseConfig as { databaseURL?: string }).databaseURL || '';
export const USE_REALTIME_DATABASE = Boolean(databaseURL && !firebaseConfig.firestoreDatabaseId);
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);
export const rtdb = databaseURL ? getDatabase(app, databaseURL) : null;
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface FirebaseAuthDomainStatus {
  checked: boolean;
  authorized: boolean;
  hostname: string;
  projectId: string;
}

export async function checkFirebaseAuthDomain(): Promise<FirebaseAuthDomainStatus> {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const projectId = firebaseConfig.projectId || '';
  if (!hostname || hostname === 'localhost' || hostname === '127.0.0.1') {
    return { checked: true, authorized: true, hostname, projectId };
  }
  try {
    const res = await fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    );
    if (!res.ok) {
      return { checked: false, authorized: true, hostname, projectId };
    }
    const data = (await res.json()) as { authorizedDomains?: string[] };
    const domains = Array.isArray(data.authorizedDomains) ? data.authorizedDomains : [];
    const authorized = domains.some(
      (d) => d.toLowerCase() === hostname.toLowerCase(),
    );
    return { checked: true, authorized, hostname, projectId };
  } catch {
    return { checked: false, authorized: true, hostname, projectId };
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export class FirebasePermissionError extends Error {
  readonly code = 'firebase-permission-denied';
  constructor(message: string) {
    super(message);
    this.name = 'FirebasePermissionError';
  }
}

export function isFirebasePermissionError(error: unknown): boolean {
  if (error instanceof FirebasePermissionError) return true;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).toLowerCase()
      : '';
  if (code.includes('permission')) return true;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
  return msg.includes('permission denied') || msg.includes('permission_denied') || msg.includes('insufficient permissions');
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  if (isFirebasePermissionError(error)) {
    throw new FirebasePermissionError(
      USE_REALTIME_DATABASE
        ? 'ไม่มีสิทธิ์บันทึกข้อมูลบน Realtime Database (กรุณาอัปเดตกฎ Rules ใน Firebase Console > Realtime Database > Rules)'
        : 'ไม่มีสิทธิ์บันทึกข้อมูลบน Firebase (กรุณาตรวจสอบกฎการเข้าถึงฐานข้อมูลใน Firebase Console)',
    );
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreSaveError(error: unknown, fallback: string): string {
  if (isFirebasePermissionError(error)) {
    return USE_REALTIME_DATABASE
      ? 'ไม่มีสิทธิ์บันทึกข้อมูลบน Realtime Database (กรุณาอัปเดตกฎ Rules ใน Firebase Console > Realtime Database > Rules)'
      : 'ไม่มีสิทธิ์บันทึกข้อมูลบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore)';
  }
  const raw = error instanceof Error ? error.message : String(error ?? '');
  let inner = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (typeof parsed?.error === 'string' && parsed.error) {
      inner = parsed.error;
    }
  } catch {
    // Use raw message if not JSON
  }
  const lower = inner.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return USE_REALTIME_DATABASE
      ? 'ไม่มีสิทธิ์บันทึกข้อมูลบน Realtime Database (กรุณาอัปเดตกฎ Rules ใน Firebase Console > Realtime Database > Rules)'
      : 'ไม่มีสิทธิ์บันทึกข้อมูลบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore)';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'ไม่สามารถเชื่อมต่อ Firebase ได้ชั่วคราว กรุณาลองซิงค์อีกครั้ง';
  }
  return inner || fallback;
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  if (USE_REALTIME_DATABASE && rtdb) {
    try {
      await get(ref(rtdb, 'worldMaps/village_stamina_v1'));
      connectionTested = true;
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('network')) {
        return false;
      }
      connectionTested = true;
      return true;
    }
  }
  try {
    await getDocFromServer(doc(db, 'worldMaps', 'village_stamina_v1'));
    connectionTested = true;
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
      return false;
    }
    connectionTested = true;
    return true;
  }
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'ยกเลิกการเข้าสู่ระบบด้วย Google';
    case 'auth/popup-blocked':
      return 'เบราว์เซอร์บล็อกป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง';
    case 'auth/invalid-email':
      return 'รูปแบบอีเมลไม่ถูกต้อง';
    case 'auth/user-disabled':
      return 'บัญชีนี้ถูกระงับการใช้งาน';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง หากยังไม่มีบัญชีกรุณากดสมัครสมาชิก';
    case 'auth/email-already-in-use':
      return 'อีเมลนี้ถูกใช้งานแล้ว กรุณาเข้าสู่ระบบแทน';
    case 'auth/weak-password':
      return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'ระบบอีเมล/รหัสผ่านยังไม่ถูกเปิดใช้งานใน Firebase Console (Authentication > Sign-in method > Email/Password) หรือใช้ปุ่มเข้าสู่ระบบ Google แทน';
    case 'auth/too-many-requests':
      return 'มีการลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return `โดเมนนี้ (${host}) ยังไม่ได้รับอนุญาตใน Firebase Authentication > Settings > Authorized domains`;
    }
    case 'auth/account-exists-with-different-credential':
      return 'อีเมลนี้เชื่อมต่อกับวิธีเข้าสู่ระบบอื่นไว้แล้ว กรุณาใช้วิธีเดิมในการเข้าสู่ระบบ';
    case 'auth/network-request-failed':
      return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ยืนยันตัวตนได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
    default:
      return error instanceof Error ? error.message : 'ไม่สามารถเข้าสู่ระบบได้ในขณะนี้';
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim();
  const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return result.user;
}

let pendingRegistrationName: string | null = null;

export function getPendingRegistrationName(clear = false): string | null {
  const val = pendingRegistrationName;
  if (clear) {
    pendingRegistrationName = null;
  }
  return val;
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string,
): Promise<User> {
  const cleanEmail = email.trim();
  const cleanName = displayName.trim().slice(0, 48) || cleanEmail.split('@')[0] || 'Knight';
  pendingRegistrationName = cleanName;
  try {
    const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    await updateProfile(result.user, { displayName: cleanName });
    void sendEmailVerification(result.user).catch(() => {});
    return result.user;
  } catch (err) {
    pendingRegistrationName = null;
    throw err;
  }
}

export async function signOutAccount(): Promise<void> {
  pendingRegistrationName = null;
  await signOut(auth);
}
