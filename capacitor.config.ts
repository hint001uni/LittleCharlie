import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'au.littlecharlie.app',
  appName: 'LittleCharlie',
  webDir: 'dist',
  android: {
    allowMixedContent: false
  }
};

export default config;
