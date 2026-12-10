import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alai.app',
  appName: 'עליי',
  webDir: 'dist',
  server: {
    url: 'https://davidheymann.github.io/Alai/',
    androidScheme: 'https',
    cleartext: false,
  },
  android: { backgroundColor: '#FBF6EE' },
};
export default config;
