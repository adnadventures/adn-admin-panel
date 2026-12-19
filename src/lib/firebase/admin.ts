import "server-only";
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { instrumentFirestore } from "@/lib/audit-log/instrument-firestore";

const isNew = getApps().length === 0;
const projectId =
  process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

function initializeFirebaseAdmin() {
  if (clientEmail || privateKey) {
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error(
        "Firebase Admin service-account credentials are incomplete. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY together.",
      );
    }

    return initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    ...(projectId ? { projectId } : {}),
  });
}

const app = isNew ? initializeFirebaseAdmin() : getApp();

export const adminAuth = getAuth(app);
const rawDb = getFirestore(app);
if (isNew) {
  // settings() may only be called once, so it's guarded against hot reload
  rawDb.settings({ ignoreUndefinedProperties: true });
}
export const adminDb = instrumentFirestore(rawDb);