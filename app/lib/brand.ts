// ONE place for the product name. Change these lines to rename the whole app.
// History: «حَرَكة» (too grammar-specific) → «نِبراس» (rejected by owner) → «شاطر».
// Other candidates: مُعدّلي (Muadali) · دَرْبي (Darbi) · سُلّم (Sullam). Trademark/domain checks still to run.
export const APP_NAME = "شاطر";
export const APP_NAME_LATIN = "Shatir";
export const APP_MARK = "ش";           // the letter inside the logo square
/** Every lesson, exam and review is open to everyone. The plans add comfort (hearts, gems, room), they never unlock lessons.
 *  Set to false to lock units behind Super / Max again (the server needs migration 8 undone too). */
export const FREE_FOR_ALL: boolean = true;
/** Show the Super / Max plans. Website only: Google Play and the App Store refuse apps that offer a digital plan outside their own payment. */
export const PLANS_ON: boolean = process.env.NEXT_PUBLIC_NATIVE !== "1";
/** Where students write for help (NEXT_PUBLIC_SUPPORT_EMAIL). Empty: «المساعدة» opens the help part of /about. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";
export const APP_TAGLINE = "ذاكر كل موادك كأنك تلعب";
export const APP_DESCRIPTION = "تطبيق عراقي لكل المراحل: من الثالث المتوسط إلى السادس الإعدادي، وطلاب الجامعة. دروس قصيرة، خطة يومية حسب المعدل اللي تريده، وامتحانات ذكية.";
