// The same code makes the website and the phone apps (Android, iPhone). scripts/build-native.mjs sets NEXT_PUBLIC_NATIVE=1 for the phones.
export const NATIVE = process.env.NEXT_PUBLIC_NATIVE === "1";
/** Public address of the website: the phone app asks its AI there, and links inside mails open there. */
export const siteUrl = () => (NATIVE ? process.env.NEXT_PUBLIC_SITE_URL! : location.origin);
