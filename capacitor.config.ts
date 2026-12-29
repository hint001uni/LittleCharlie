import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'au.littlecharlie.app',
  appName: 'LittleCharlie',
  webDir: 'dist',
  backgroundColor: '#11151E',
  android: {
    allowMixedContent: false,
    backgroundColor: '#11151E'
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover'
    }
  }
};

export default config;
