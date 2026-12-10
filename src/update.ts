import { ask } from './ui';

const BASE = 'https://davidheymann.github.io/Alai/';

// בודק באפליקציית האנדרואיד אם יצאה גרסה חדשה ומציע להתקין אותה (עדכון במקום, בלי להסיר)
export async function checkForUpdate() {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const { App } = await import('@capacitor/app');
    const { Browser } = await import('@capacitor/browser');
    const info = await App.getInfo();
    const r = await fetch(BASE + 'version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const v = (await r.json()) as { versionCode: number; versionName: string; apk: string };
    if (v.versionCode > Number(info.build)) {
      ask(`יצאה גרסה חדשה (${v.versionName}). לעדכן עכשיו?`, 'עדכן', () => void Browser.open({ url: BASE + v.apk }), false);
    }
  } catch {
    /* אין רשת או שאין גרסה: מתעלמים */
  }
}
