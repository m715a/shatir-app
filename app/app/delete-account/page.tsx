import Link from "@/lib/nav";
import { Logo } from "@/components/ui";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/brand";

// Google Play asks for a public page that says how to delete an account, also without the app. Keep it true to lib/cloud.ts deleteAccountCloud.
export default function DeleteAccount() {
  return (
    <div className="mx-auto max-w-[700px] px-6 py-10 leading-loose">
      <Link href="/"><Logo /></Link>
      <h1 className="mt-8 text-[28px] font-extrabold text-strong">حذف حسابك من {APP_NAME}</h1>
      <h2 className="mt-6 text-[20px] font-extrabold text-strong">من التطبيق أو الموقع</h2>
      <ol className="list-decimal ps-6"><li>سجّل دخول بحسابك.</li><li>افتح «ملفي».</li><li>انزل لآخر الصفحة واضغط «حذف حسابي نهائيًا»، وأكّد.</li></ol>
      <Link href="/profile" className="btn3d mt-4 px-8">افتح ملفي</Link>
      {SUPPORT_EMAIL && <><h2 className="mt-6 text-[20px] font-extrabold text-strong">إذا ما تقدر تدخل</h2><p>راسلنا من نفس إيميل الحساب على <a href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20account`} className="font-bold text-info"><bdi dir="ltr">{SUPPORT_EMAIL}</bdi></a> واكتب «احذف حسابي».</p></>}
      <h2 className="mt-6 text-[20px] font-extrabold text-strong">شنو ينمسح</h2>
      <p>حسابك وإيميلك واسمك وصورتك، وتقدّمك ونقاطك، وملزماتك وملاحظاتك. ينمسح مباشرة وما يرجع. إذا بلّغت عن محتوى قبل، البلاغ يبقى بدون ما ينعرف منو أرسله.</p>
      <h2 className="mt-8 text-[20px] font-extrabold text-strong" dir="ltr" lang="en">Delete your account</h2>
      <p dir="ltr" lang="en">Sign in, open Profile, scroll to the end and choose “حذف حسابي نهائيًا”. Your account, email, name, photo, progress, uploaded files and notes are deleted right away and cannot be recovered. Reports you sent are kept without your identity.</p>
    </div>
  );
}
