import type { Metadata } from "next";
import Link from "next/link";
import { getServerI18n } from "@/i18n/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Пользовательское соглашение",
  description: "Условия использования платформы MARRA, правила честной игры и ограничения ответственности.",
};

const UPDATED_AT = "06.12.2026";
const CONTACT_EMAIL = "mustafohabibullaev02@gmail.com";

export default async function TermsPage() {
  const { locale } = await getServerI18n();
  const isUz = locale === "uz";

  return (
    <div className="bsl-container py-14">
      <article className="mx-auto flex max-w-3xl flex-col gap-8">
        <header className="flex flex-col gap-2 border-b border-border pb-6">
          <p className="text-sm text-subtle-foreground">
            {isUz ? `Yangilangan sana: ${UPDATED_AT}` : `Дата обновления: ${UPDATED_AT}`}
          </p>
          <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
            {isUz ? "Foydalanish shartlari" : "Пользовательское соглашение"}
          </h1>
          <p className="text-base text-muted-foreground">
            {isUz
              ? "MARRA (marraapp.uz) platformasida ro‘yxatdan o‘tish, jamoalarni boshqarish va reyting tizimidan foydalanish qoidalari."
              : "Условия регистрации, управления командами и участия в рейтинговой системе MARRA (marraapp.uz)."}
          </p>
        </header>

        <div className="flex flex-col gap-6 rounded-[var(--radius-md)] border border-border bg-surface p-6 text-[15px] leading-relaxed text-muted-foreground sm:p-8">
          {isUz ? (
            <>
              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  1. Umumiy qoidalar
                </h2>
                <p>
                  MARRA — O‘zbekiston oliy ta’lim muassasalari, kompaniyalari, banklari va maktablari
                  o‘rtasidagi sport va akademik musobaqalarni hisobga olish, verifikatsiya qilish va
                  M-reyting yuritish uchun mo‘ljallangan raqamli platforma. Platforma egasi — Habibullayev
                  Muhammadmustafo (Toshkent shahri, O‘zbekiston Respublikasi).
                </p>
                <p>
                  Saytda ariza yuborish, taklifnomani qabul qilish yoki hisobdan foydalanish ushbu
                  Shartlar va{" "}
                  <Link
                    href="/privacy"
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    Maxfiylik siyosati
                  </Link>{" "}
                  bilan to‘liq rozilikni anglatadi.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  2. Ro‘yxatdan o‘tish va tashkilot vakilligi
                </h2>
                <p>
                  Tashkilot nomidan ariza topshirayotgan foydalanuvchi ushbu tashkilotni vakillik qilish
                  huquqiga ega ekanligini va taqdim etilgan barcha ma’lumotlar to‘g‘ri ekanligini
                  tasdiqlaydi. MARRA ma’muriyati tekshiruv natijasida arizani rad etish yoki noto‘g‘ri
                  ma’lumot aniqlanganda hisobni vaqtincha bloklash huquqiga ega.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  3. Halol o‘yin va M-reyting qoidalari
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    Tashkilotga aloqador bo‘lmagan (soxta) o‘yinchilarni jalb qilish, soxta HEMIS
                    havolalarini kiritish va kelishilgan natijalar qat’iyan taqiqlanadi.
                  </li>
                  <li>
                    Qoidabuzarlik aniqlanganda MARRA ma’muriyati yoki vakolatli tashkilotchi uchrashuv
                    natijasini bekor qilish, M-reyting ballarini qayta hisoblash hamda tashkilotni
                    mavsumdan chetlatish huquqiga ega.
                  </li>
                  <li>
                    M-reyting hisoblash formulasi va mavsumiy yangilanish qoidalari platforma reglamenti
                    asosida belgilanadi.
                  </li>
                </ul>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  4. Oflayn musobaqalar va javobgarlik chegarasi
                </h2>
                <p>
                  MARRA dasturiy platforma hisoblanadi va agar alohida yozma ravishda ko‘rsatilmagan
                  bo‘lsa, oflayn o‘yinlarning jismoniy tashkilotchisi emas. Ishtirokchilarning sog‘lig‘i,
                  tibbiy ruxsati, maydon xavfsizligi hamda o‘yinlar davomida yuzaga kelishi mumkin bo‘lgan
                  jarohatlar uchun javobgarlik to‘liq ishtirokchi tashkilotlar va o‘yinchilar zimmasida bo‘ladi.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  5. Yuklangan logotiplar, suratlar va kontent
                </h2>
                <p>
                  Tashkilot logotipi va tavsifini yuklagan foydalanuvchi ulardan foydalanish huquqiga ega
                  ekanligini tasdiqlaydi hamda MARRA platformasiga ushbu materiallarni reyting, turnir
                  sahifalari va rasmiy materiallarda ko‘rsatish uchun bepul, nomutlaq huquq beradi.
                  O‘yin suratlarini yuklagan foydalanuvchi suratdagi shaxslar (voyaga yetmaganlar uchun —
                  ularning ota-onalari) roziligi borligini tasdiqlaydi.
                </p>
                <p>
                  «Axborotlashtirish to‘g‘risida»gi Qonunning 12¹-moddasiga muvofiq platformada quyidagilarni
                  joylashtirish taqiqlanadi: zo‘ravonlik, ekstremizm va konstitutsiyaviy tuzumni o‘zgartirishga
                  chaqiriqlar; milliy, irqiy, diniy adovatni qo‘zg‘atish; haqorat va tuhmat; yolg‘on axborot;
                  davlat ramzlariga hurmatsizlik; bolalar sog‘lig‘iga zarar yetkazuvchi materiallar; boshqa
                  shaxslarning huquqlarini, shu jumladan mualliflik huquqini buzuvchi kontent.
                </p>
                <p>
                  Bunday kontent haqida shikoyatni{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>{" "}
                  manziliga yuboring. MARRA taqiqlangan kontentni aniqlagan yoki shikoyat olgan zahoti
                  uni o‘chiradi yoki yashiradi va qoidabuzar hisobini bloklashi mumkin.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  6. Nizolarni hal qilish va aloqa
                </h2>
                <p>
                  Ushbu Shartlar O‘zbekiston Respublikasi qonunchiligiga muvofiq tartibga solinadi.
                  Barcha e’tiroz va takliflar{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>{" "}
                  manziliga yuboriladi va 15 ish kuni ichida ko‘rib chiqiladi.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  1. Общие положения
                </h2>
                <p>
                  MARRA — цифровая платформа для учёта, верификации и ведения публичного M-рейтинга
                  спортивных и академических соревнований между вузами, компаниями, банками и школами
                  Узбекистана. Владелец платформы — Хабибуллаев Мухаммадмустафо (г. Ташкент, Республика Узбекистан).
                </p>
                <p>
                  Отправка заявки, принятие приглашения или использование учётной записи означает полное
                  согласие с настоящим Соглашением и{" "}
                  <Link
                    href="/privacy"
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    Политикой конфиденциальности
                  </Link>
                  .
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  2. Регистрация и представительство организаций
                </h2>
                <p>
                  Подавая заявку от имени организации, представитель подтверждает свои полномочия и
                  достоверность предоставленных данных. Администрация MARRA вправе отклонить заявку
                  по итогам проверки или приостановить доступ при выявлении недостоверных сведений.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  3. Правила честной игры и M-рейтинг
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    Запрещено выставлять подставных игроков (не относящихся к организации), указывать
                    поддельные ссылки HEMIS и участвовать в договорных матчах.
                  </li>
                  <li>
                    При выявлении нарушений администрация MARRA или аккредитованный организатор вправе
                    аннулировать результат матча, скорректировать M-рейтинг или отстранить команду/организацию.
                  </li>
                  <li>
                    Методика расчёта M-рейтинга и сезонных сбросов определяется регламентом платформы.
                  </li>
                </ul>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  4. Оффлайн-соревнования и ограничение ответственности
                </h2>
                <p>
                  MARRA является информационной платформой и не выступает физическим организатором
                  оффлайн-матчей, если иное прямо не указано в официальном регламенте конкретного турнира.
                  Ответственность за безопасность площадок, медицинский допуск участников и возможные
                  травмы во время игр несут участвующие организации и сами игроки.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  5. Логотипы, фото и загружаемый контент
                </h2>
                <p>
                  Загружая логотипы, названия и описания, представитель организации гарантирует наличие
                  прав на их использование и предоставляет MARRA неисключительное безвозмездное право
                  отображать их в рейтингах, карточках организаций и информационных материалах платформы.
                  Загружая фото с матчей, пользователь подтверждает согласие изображённых на них людей
                  (за несовершеннолетних — их родителей).
                </p>
                <p>
                  В соответствии со статьёй 12¹ Закона «Об информатизации» на платформе запрещено размещать:
                  призывы к насилию, экстремизму и насильственному изменению конституционного строя;
                  разжигание национальной, расовой и религиозной вражды; оскорбления и клевету; заведомо
                  ложную информацию; проявление неуважения к государственным символам; материалы, вредные
                  для здоровья детей; контент, нарушающий права других лиц, в том числе авторские.
                </p>
                <p>
                  Жалобу на такой контент можно направить на{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  . MARRA удаляет или скрывает запрещённый контент сразу после его обнаружения или получения
                  жалобы и может заблокировать учётную запись нарушителя.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  6. Применимое право и контакты
                </h2>
                <p>
                  Настоящее Соглашение регулируется законодательством Республики Узбекистан.
                  Претензии и обращения направляются на{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>{" "}
                  и рассматриваются в течение 15 рабочих дней.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
          <Link
            href="/privacy"
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            {isUz ? "Maxfiylik siyosati" : "Политика конфиденциальности"}
          </Link>
          <Link href="/" className="hover:text-foreground">
            {isUz ? "Bosh sahifaga qaytish" : "На главную"}
          </Link>
        </div>
      </article>
    </div>
  );
}