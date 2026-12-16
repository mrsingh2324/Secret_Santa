import { initializeApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFunctions, connectFunctionsEmulator } from "firebase/functions";

const useFirebaseEmulators =
  import.meta.env.DEV || import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true";

const firebaseConfig = useFirebaseEmulators
  ? {
      apiKey: "demo-api-key",
      authDomain: "demo-secret-santa.firebaseapp.com",
      projectId: "demo-secret-santa",
      appId: "1:123456789:web:demo",
    }
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
      measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
    };

if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId) {
  throw new Error("Firebase environment configuration is incomplete.");
}

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const functions = getFunctions(app, "us-central1");

if (useFirebaseEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9100", { disableWarnings: true });
  connectFunctionsEmulator(functions, "127.0.0.1", 5011);
  connectFirestoreEmulator(db, "127.0.0.1", 8090);
}

export { auth, db, functions };
