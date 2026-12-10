/**
 * יוצר במסד האמיתי את משפחת היימן ואת האירוע "שבת חנוכה בשדה דוד".
 * הרצה: npx tsx scripts/seed-heymann.ts
 * מדפיס את קוד ההצטרפות החדש.
 */
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { doc, initializeFirestore, setDoc } from 'firebase/firestore';
import { makeCode } from '../src/data';
import { FIREBASE_CONFIG } from '../src/firebase-config';
import { seedFamily } from '../src/seed';
import { eventOut } from '../src/serialize';

const app = initializeApp(FIREBASE_CONFIG!);
await signInAnonymously(getAuth(app));
const db = initializeFirestore(app, { ignoreUndefinedProperties: true });

const fam = seedFamily();
const code = makeCode();
await setDoc(doc(db, 'families', code), { name: fam.name, members: {}, people: fam.people ?? [], createdAt: Date.now() });
for (const ev of fam.events) await setDoc(doc(db, 'families', code, 'events', ev.id), eventOut(ev));
console.log('CODE=' + code);
process.exit(0);
