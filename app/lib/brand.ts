// ONE place for the product name. Change these lines to rename the whole app.
// History: «حَرَكة» (too grammar-specific) → «نِبراس» (rejected by owner) → «شاطر».
// Other candidates: مُعدّلي (Muadali) · دَرْبي (Darbi) · سُلّم (Sullam). Trademark/domain checks still to run.
export const APP_NAME = "شاطر";
export const APP_NAME_LATIN = "Shatir";
export const APP_MARK = "ش";           // the letter inside the logo square
/** Everything in the app is open to everyone and nothing is sold: no locked units, no plans, no upgrade buttons.
 *  Hearts and gems stay, they are the game. Set to false to bring the Super / Max plans back. */
export const FREE_FOR_ALL: boolean = true;
/** Where students write for help (NEXT_PUBLIC_SUPPORT_EMAIL). Empty: «المساعدة» opens the help part of /about. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";
export const APP_TAGLINE = "ذاكر كل موادك كأنك تلعب";
export const APP_DESCRIPTION = "تطبيق عراقي لكل المراحل: من الثالث المتوسط إلى السادس الإعدادي، وطلاب الجامعة. دروس قصيرة، خطة يومية حسب المعدل اللي تريده، وامتحانات ذكية.";
