import { initializeApp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged, 
  setPersistence, 
  browserLocalPersistence 
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";

// Web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDGduULYvv-eorZAmbFzqy3rrOz_9hXuFw",
  authDomain: "lista-lugares-comida.firebaseapp.com",
  projectId: "lista-lugares-comida",
  storageBucket: "lista-lugares-comida.firebasestorage.app",
  messagingSenderId: "616482357089",
  appId: "1:616482357089:web:2401ca16fbeee94c904f20"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Cloud Firestore and Auth
export const db = getFirestore(app);
export const auth = getAuth(app);

// Export Auth utilities
export {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence
};
