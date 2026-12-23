import type { Metadata } from "next";
import Link from "next/link";
import { getServerI18n } from "@/i18n/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Политика конфиденциальности",
  description: "Порядок сбора, хранения и обработки персональных данных на платформе MARRA.",
};

const UPDATED_AT = "06.12.2026";
const CONTACT_EMAIL = "mustafohabibullaev02@gmail.com";

export default async function PrivacyPage() {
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
            {isUz ? "Maxfiylik siyosati" : "Политика конфиденциальности"}
          </h1>
          <p className="text-base text-muted-foreground">
            {isUz
              ? "Ushbu hujjat MARRA platformasida (marraapp.uz) shaxsga doir ma’lumotlarni yig‘ish, saqlash va qayta ishlash tartibini belgilaydi."
              : "Настоящий документ определяет порядок сбора, хранения и обработки персональных данных пользователей платформы MARRA (marraapp.uz)."}
          </p>
        </header>

        <div className="flex flex-col gap-6 rounded-[var(--radius-md)] border border-border bg-surface p-6 text-[15px] leading-relaxed text-muted-foreground sm:p-8">
          {isUz ? (
            <>
              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  1. Ma’lumotlar operatori va huquqiy asos
                </h2>
                <p>
                  Shaxsga doir ma’lumotlar operatori — MARRA platformasi egasi, jismoniy shaxs
                  Habibullayev Muhammadmustafo (Toshkent shahri, O‘zbekiston Respublikasi).
                  Ma’lumotlar O‘zbekiston Respublikasining «Shaxsga doir ma’lumotlar to‘g‘risida»gi
                  O‘RQ-547-son Qonuniga muvofiq qayta ishlanadi.
                </p>
                <p>
                  Murojaatlar uchun aloqa manzili:{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  2. Qanday ma’lumotlar yig‘iladi
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong className="text-foreground">Tashkilot vakillari va administratorlar:</strong>{" "}
                    F.I.Sh., lavozimi, elektron pochta manzili, ish telefoni va parol (faqat shifrlangan xesh ko‘rinishida).
                  </li>
                  <li>
                    <strong className="text-foreground">Jamoa ishtirokchilari:</strong>{" "}
                    F.I.Sh., tashkilot va jamoaga tegishliligi, OTM talabasi maqomini tasdiqlovchi HEMIS havolasi (faqat universitetlar divizioni uchun), o‘quvchining sinfi (faqat maktablar divizioni uchun), musobaqa natijalari va reyting tarixi.
                  </li>
                  <li>
                    <strong className="text-foreground">Yuklanadigan fayllar:</strong>{" "}
                    tashkilot logotiplari va profil materiallari.
                  </li>
                  <li>
                    <strong className="text-foreground">Texnik ma’lumotlar:</strong>{" "}
                    xavfsizlik va spamdan himoya qilish uchun IP-manzil va texnik cookie fayllar.
                  </li>
                </ul>
                <p>
                  Platforma biometrik yoki genetik ma’lumotlarni yig‘maydi va qayta ishlamaydi.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  3. Qayta ishlash maqsadlari
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>Tashkilotlar arizalarini tekshirish va hisoblarni boshqarish.</li>
                  <li>Ishtirokchilarning haqiqiyligini tasdiqlash va soxta o‘yinchilarning oldini olish.</li>
                  <li>Turnirlar, chorlovlar va M-reyting jadvalini yuritish.</li>
                  <li>Tizim xabarnomalari, taklifnomalar va parolni tiklash xatlarini yuborish.</li>
                </ul>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  4. Cookie fayllar
                </h2>
                <p>
                  MARRA faqat saytning ishlashi uchun zarur bo‘lgan texnik cookie fayllardan foydalanadi:
                  tizimga kirish sessiyasi, interfeys tili (<code className="text-foreground">bsl_locale</code>) va tanlangan mavzu (<code className="text-foreground">marra_theme</code>).
                  Reklama trekerlari va uchinchi tomon kuzatuv piksellari ishlatilmaydi. Brauzer sozlamalarida
                  cookie fayllarni o‘chirish mumkin, biroq bu shaxsiy kabinetga kirishni cheklaydi.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  5. Ma’lumotlarni saqlash va transchegaraviy uzatish
                </h2>
                <p>
                  Platformaning ishlashini ta’minlash uchun xavfsiz bulutli infratuzilma qo‘llaniladi:
                  veb-xosting (Render, Germaniya), fayl saqlash (Vercel), ma’lumotlar bazasi (Neon, Yevropa Ittifoqi),
                  hamda tizim xatlarini yuborish xizmati (Resend). Ma’lumotlar shifrlangan kanallar (HTTPS/TLS)
                  orqali uzatiladi va ruxsatsiz kirishdan himoyalanadi.
                </p>
                <p>
                  Ma’lumotlar faqat shaxsga doir ma’lumotlar subyektlari huquqlarining adekvat himoyasini
                  ta’minlaydigan davlatlarga (Yevropa Ittifoqi, GDPR) uzatiladi, bu O‘RQ-547-son Qonunning
                  15-moddasiga muvofiq. Ro‘yxatdan o‘tishda ma’lumotlarni qayta ishlashga rozilik berib,
                  foydalanuvchi ularning shu tarzda saqlanishiga ham rozilik bildiradi. Biometrik va genetik
                  ma’lumotlar yig‘ilmaydi, shuning uchun ularni O‘zbekistonda saqlash talabi platformaga taalluqli emas.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  6. Voyaga yetmagan ishtirokchilar (maktablar divizioni)
                </h2>
                <p>
                  O‘quvchilar haqida platforma faqat F.I.Sh. va sinfni saqlaydi. Tug‘ilgan sana,
                  hujjatlar, kontaktlar va boshqa ma’lumotlar so‘ralmaydi va saqlanmaydi.
                </p>
                <p>
                  Tarkiblarni maktabning o‘zi yuritadi. O‘quvchini qo‘shayotgan maktab vakili maktabda
                  uning ota-onasi yoki qonuniy vakillarining MARRA musobaqalarida qatnashish hamda F.I.Sh.
                  va sinfini e’lon qilish uchun yozma roziligi borligini tasdiqlaydi. Bu roziliklarni olish
                  va saqlash — maktabning majburiyati va javobgarligi.
                </p>
                <p>
                  Maktab ishtirok etgan o‘yinlar suratlari faqat maktab profilda bu imkoniyatni o‘zi
                  yoqqan va ota-onalarning suratga olish uchun roziligini tasdiqlagan holda e’lon qilinadi.
                  Maktab uni istalgan payt o‘chirishi mumkin — suratlar darhol tomoshabinlardan yashiriladi.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  7. Foydalanuvchi huquqlari va ma’lumotlarni o‘chirish
                </h2>
                <p>
                  Siz o‘zingizga tegishli shaxsiy ma’lumotlar haqida axborot olish, ularni tuzatish,
                  rozilikni qaytarib olish yoki hisobni o‘chirishni talab qilish huquqiga egasiz. Buning uchun{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>{" "}
                  manziliga murojaat yuboring. Ma’lumotlarni o‘zgartirish va to‘ldirish murojaat kelib tushgan
                  paytdan boshlab uch kundan kechiktirmay amalga oshiriladi, noto‘g‘ri ma’lumotlar esa darhol
                  tuzatiladi (O‘RQ-547-son Qonunning 11-moddasi). Boshqa so‘rovlar 10 kun ichida ko‘rib
                  chiqiladi. O‘yinlar va
                  M-reyting yaxlitligini saqlash maqsadida yakunlangan uchrashuvlarning shaxssizlashtirilgan
                  hisoblari arxivda qolishi mumkin.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  1. Оператор персональных данных и правовая основа
                </h2>
                <p>
                  Оператором персональных данных является владелец платформы MARRA — физическое лицо
                  Хабибуллаев Мухаммадмустафо (г. Ташкент, Республика Узбекистан). Обработка данных
                  осуществляется в соответствии с Законом Республики Узбекистан «О персональных данных»
                  № ЗРУ-547.
                </p>
                <p>
                  Email для обращений по вопросам персональных данных:{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  2. Какие данные мы собираем
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong className="text-foreground">Представители организаций и администраторы:</strong>{" "}
                    ФИО, должность, email, рабочий телефон и пароль (хранится исключительно в виде криптографического хэша).
                  </li>
                  <li>
                    <strong className="text-foreground">Участники команд:</strong>{" "}
                    ФИО, принадлежность к организации и команде, ссылка на подтверждение статуса студента в системе HEMIS (только для вузовского дивизиона), класс ученика (только для школьного дивизиона), результаты матчей и история рейтинга.
                  </li>
                  <li>
                    <strong className="text-foreground">Загружаемые материалы:</strong>{" "}
                    логотипы и описания организаций.
                  </li>
                  <li>
                    <strong className="text-foreground">Технические данные:</strong>{" "}
                    IP-адрес для защиты от злоупотреблений (rate limiting) и технические файлы cookie.
                  </li>
                </ul>
                <p>
                  Платформа не собирает и не обрабатывает биометрические и генетические данные.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  3. Цели обработки данных
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>Верификация заявок организаций и управление учётными записями.</li>
                  <li>Проверка допуска участников и предотвращение участия подставных игроков.</li>
                  <li>Проведение вызовов, турниров и расчёт публичного M-рейтинга.</li>
                  <li>Отправка служебных писем: приглашений, уведомлений и сброса пароля.</li>
                </ul>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  4. Файлы Cookie
                </h2>
                <p>
                  MARRA использует только строго необходимые технические cookies: токен авторизованной
                  сессии, выбранный язык интерфейса (<code className="text-foreground">bsl_locale</code>) и тема оформления (<code className="text-foreground">marra_theme</code>).
                  Рекламные трекеры и сторонние счётчики поведенческого отслеживания не используются.
                  Вы можете отключить cookies в настройках браузера, однако это сделает невозможным вход в личный кабинет.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  5. Хранение и трансграничная передача данных
                </h2>
                <p>
                  Для стабильной работы платформы используется защищённая облачная инфраструктура:
                  веб-хостинг (Render, Германия), хранилище файлов (Vercel), база данных PostgreSQL (Neon, регион ЕС) и
                  почтовый шлюз для транзакционных писем (Resend). Все данные передаются по защищённому
                  протоколу HTTPS/TLS с разграничением прав доступа.
                </p>
                <p>
                  Данные передаются только в государства, обеспечивающие адекватную защиту прав субъектов
                  персональных данных (Европейский союз, GDPR), в соответствии со статьёй 15 Закона
                  № ЗРУ-547. Давая согласие на обработку данных при регистрации, пользователь соглашается и
                  на такое хранение. Биометрические и генетические данные платформа не собирает, поэтому
                  требование об их хранении на территории Узбекистана к ней не относится.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  6. Несовершеннолетние участники (школьный дивизион)
                </h2>
                <p>
                  Об учениках платформа хранит только ФИО и класс. Дату рождения, документы,
                  контакты и другие сведения об учениках мы не запрашиваем и не храним.
                </p>
                <p>
                  Составы ведёт сама школа. Добавляя ученика, представитель школы подтверждает, что у
                  школы есть письменное согласие его родителей или законных представителей на участие
                  в соревнованиях MARRA и публикацию ФИО и класса. Получение и хранение этих согласий —
                  обязанность и ответственность школы.
                </p>
                <p>
                  Фото с матчей, в которых участвует школа, публикуются только если школа сама включила
                  эту возможность в профиле, подтвердив наличие согласия родителей на фотосъёмку. Школа
                  может отключить её в любой момент — фото сразу скрываются от зрителей.
                </p>
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold text-foreground">
                  7. Права пользователя и удаление данных
                </h2>
                <p>
                  Вы вправе запросить сведения о своих данных, их исправление, отзыв согласия или
                  удаление учётной записи, написав на{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  . Изменение и дополнение данных выполняется не позднее трёх дней с момента обращения,
                  недостоверные данные исправляются незамедлительно (статья 11 Закона № ЗРУ-547). Остальные
                  запросы рассматриваются в течение 10 дней. Обезличенные результаты
                  состоявшихся матчей и история M-рейтинга организаций могут сохраняться для
                  целостности спортивной статистики.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
          <Link
            href="/terms"
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            {isUz ? "Foydalanish shartlari" : "Пользовательское соглашение"}
          </Link>
          <Link href="/" className="hover:text-foreground">
            {isUz ? "Bosh sahifaga qaytish" : "На главную"}
          </Link>
        </div>
      </article>
    </div>
  );
}