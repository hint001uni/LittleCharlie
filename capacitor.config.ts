import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'au.littlecharlie.app',
  appName: 'LittleCharlie',
  webDir: 'dist',
  server: {
    url: 'https://hint001uni.github.io/LittleCharlie/',
    cleartext: false,
    allowNavigation: ['hint001uni.github.io']
  },
  android: {
    allowMixedContent: false
  }
};

export default config;
