import type { CapacitorConfig } from "@capacitor/cli";
// The phone apps. appId can never change after the first upload to a store.
const config: CapacitorConfig = {
  appId: "iq.shatir.app",
  appName: "شاطر",
  webDir: ".next-app",
  backgroundColor: "#ffffff",
  plugins: { LocalNotifications: { smallIcon: "ic_stat_shatir", iconColor: "#1f3fb5" }, SplashScreen: { launchAutoHide: true, launchShowDuration: 3000, backgroundColor: "#1f3fb5", showSpinner: false } }, // components/native-shell.tsx hides it earlier; 3 seconds is the longest it can stay
};
export default config;
