import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.personal.studydicetree',
  appName: 'Study Dice Tree',
  webDir: 'dist',
  ios: {
    // Web content draws under the notch; the CSS uses env(safe-area-inset-*) like the original page.
    contentInset: 'never',
  },
  plugins: {
    LocalNotifications: {},
  },
};

export default config;
