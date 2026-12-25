import Link from "@/lib/nav";
import { Logo } from "@/components/ui";
import { APP_NAME, APP_DESCRIPTION, SUPPORT_EMAIL , PLANS_ON } from "@/lib/brand";

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mt-5 text-[18px] font-extrabold text-strong">{children}</h3>;
const Contact = () => SUPPORT_EMAIL ? <>راسلنا على <a href={`mailto:${SUPPORT_EMAIL}`} className="font-bold text-info"><bdi dir="ltr">{SUPPORT_EMAIL}</bdi></a>.</> : <>عنوان التواصل ينضاف هنا قبل الإطلاق.</>;

// Every sentence here describes what the code really does. Change the text when the code changes. A lawyer has not read it yet.
export default function About() {
  return (
    <div className="mx-auto max-w-[700px] px-6 py-10 leading-loose">
      <Link href="/"><Logo /></Link>
      <h1 className="mt-8 text-[28px] font-extrabold text-strong">عن {APP_NAME}</h1>
      <p className="mt-3">{APP_NAME}: {APP_DESCRIPTION}</p>

      <h2 id="privacy" className="mt-8 text-[22px] font-extrabold text-strong">الخصوصية</h2>
      <p className="mt-2 text-[14px] text-muted">(مسودة، تُراجع قانونيًا قبل الإطلاق)</p>
      <H>شنو نحفظ</H>
      <ul className="list-disc ps-6">
        <li>حسابك: الاسم والإيميل والصورة إذا أضفتها. إذا دخلت بحساب Google أو Apple، ناخذ منه اسمك وإيميلك بس. كلمة المرور تنحفظ مشفّرة وما نقدر نقراها.</li>
        <li>دراستك: صفك وفرعك وخطتك وتقدّمك ونقاطك.</li>
        <li>ملزماتك وملاحظاتك: على جهازك، ونسخة خاصة بحسابك حتى تكمل من أي جهاز.</li>
        <li>استخدامك: أي صفحات تفتح ومدتها، ونوع الأسئلة وصحة جواباتك وسرعتها، ووين توقفت. ما نسجّل اسمك وياها ولا اللي تكتبه، وتنمسح تلقائيًا بعد 90 يوم. تقدر تطفيها وتمسحها من «تخصيص التجربة» بملفك الشخصي.</li>
      </ul>
      <H>منو يشوفها</H>
      <p>اسمك وصورتك ونقاطك تظهر للطلاب وياك بالدوري، ولأصدقائك بغرفة التحدي ويا تقدمك بيها. ملزماتك وملاحظاتك ما يشوفها طالب ثاني، بس إذا فتحت غرفة من مادتك يشوفون أسئلتها. الغرفة تنحذف بعد ساعات. ما نبيع بياناتك وما نعرض إعلانات.</p>
      <H>منو يساعدنا نشغّل التطبيق</H>
      <p>البيانات والملفات محفوظة عند Supabase، والموقع يشتغل على Vercel. نستعمل Cloudflare حتى نميّز الإنسان من البرامج. من تطلب أسئلة أو شرح، نص المحاضرة والشرح اللي تكتبه والأرقام الخاصة بدراستك تنرسل لمزوّد ذكاء اصطناعي. لا ترفع ملفات بيها معلومات شخصية.</p>
      {PLANS_ON && <><H>إذا اشتركت</H>
      <p>الدفع يصير بصفحة Qi Card. ما نشوف رقم بطاقتك ولا نحفظه. نحفظ بس رقم العملية والمبلغ والتاريخ ونوع الاشتراك.</p></>}
      <H>إذا عمرك أقل من 18</H>
      <p>خلّي واحد من أهلك يقرا هذه الصفحة وياك ويوافق قبل ما تسوي حساب. ولي الأمر يقدر يطلب منا نمسح حساب ابنه أو بنته.</p>
      <H>المسح</H>
      <p>تقدر تمسح حسابك من ملفك الشخصي، وينمسح وياه تقدّمك وملاحظاتك وملفاتك. <Link href="/delete-account" className="font-bold text-info">خطوات حذف الحساب</Link></p>

      <h2 id="terms" className="mt-8 text-[22px] font-extrabold text-strong">الشروط</h2>
      <p className="mt-2 text-[14px] text-muted">(مسودة، تُراجع قانونيًا قبل الإطلاق)</p>
      <ul className="mt-2 list-disc ps-6">
        <li>كل الدروس والامتحانات مجانية، والاشتراك اختياري. التطبيق يساعدك تذاكر. ما يعوّض الكتاب المدرسي ولا المدرّس.</li>
        <li>بعض الأسئلة والشروح يكتبها الذكاء الاصطناعي وممكن يغلط. تأكد من الكتاب إذا شكّيت.</li>
        <li>ارفع بس الملفات اللي عندك حق تستعملها.</li>
        <li>ممنوع الأسماء والصور المسيئة، والغش بالنقاط، ومحاولة تعطيل التطبيق أو الدخول لحساب غيرك. نقدر نوقف الحساب اللي يخالف. تقدر تبلّغ عن أي طالب أو تحظره من لوحة المتصدرين أو من الغرفة، ونراجع البلاغات خلال 24 ساعة.</li>
        <li>نحافظ على بياناتك قدر الإمكان، بس احتفظ بنسخة من ملزماتك المهمة.</li>
      </ul>

      <h2 id="contact" className="mt-8 text-[22px] font-extrabold text-strong">المساعدة والتواصل</h2>
      <p className="mt-2">عندك سؤال أو مشكلة أو لگيت غلط بسؤال؟ <Contact /></p>
    </div>
  );
}
