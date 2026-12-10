import type { FirebaseOptions } from 'firebase/app';

/**
 * הגדרות הפרויקט ב-Firebase. אלה מזהים ציבוריים ולא סודות
 * (האבטחה נקבעת ב-firestore.rules ולא בהסתרת המפתח).
 * כל עוד זה null האפליקציה עובדת במצב מקומי (הדגמה) בלי מסד משותף.
 */
export const FIREBASE_CONFIG: FirebaseOptions | null = {
  apiKey: 'AIzaSyA8js56StRx5iWiURSlUBsuwPveSulof2w',
  authDomain: 'alai-c6ba4.firebaseapp.com',
  projectId: 'alai-c6ba4',
  storageBucket: 'alai-c6ba4.firebasestorage.app',
  messagingSenderId: '1005561518243',
  appId: '1:1005561518243:web:c94acd6c823567cbfd4716',
  measurementId: 'G-T508GQK5LB',
};
