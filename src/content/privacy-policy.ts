/**
 * Privacy policy, checked on 2026-12-22 against the law of Uzbekistan:
 * ZRU-547 "On personal data" (as amended by ZRU-1125 of 2026-03-26), the standard
 * processing procedure (Ministry of Justice, No. 3478) and the list of countries with
 * adequate protection (Cabinet of Ministers, No. 415 of 2026-07-29).
 *
 * Every outside service that receives personal data must be listed here. Adding one
 * (SMS, analytics, a new host) means changing this text first. Keep RU and UZ identical.
 */
export const PRIVACY_UPDATED_AT = "01.01.2027";
export const CONTACT_EMAIL = "mustafohabibullaev02@gmail.com";

type PolicyBlock = string | { label?: string; text: string }[];

interface Policy {
  title: string;
  updatedLabel: string;
  intro: string;
  sections: { title: string; blocks: PolicyBlock[] }[];
}

export const PRIVACY_POLICY: Record<"ru" | "uz", Policy> = {
  ru: {
    title: "Политика конфиденциальности",
    updatedLabel: "Дата обновления",
    intro:
      "Здесь написано, какие персональные данные собирает платформа MARRA (marraapp.uz), зачем, где они хранятся и как их удалить.",
    sections: [
      {
        title: "Кто отвечает за данные",
        blocks: [
          "Собственник и оператор базы персональных данных — физическое лицо Хабибуллаев Мухаммадмустафо, г. Ташкент, Республика Узбекистан. Он же отвечает за обработку и защиту данных. Почтовый адрес сообщаем по запросу.",
          `Связь по любым вопросам о данных: ${CONTACT_EMAIL}.`,
          "Мы работаем по Закону Республики Узбекистан «О персональных данных» № ЗРУ-547 и Типовому порядку обработки персональных данных (рег. № 3478 от 15.11.2023).",
        ],
      },
      {
        title: "Какие данные мы собираем",
        blocks: [
          [
            {
              label: "Представители организаций и администраторы",
              text: "ФИО, должность, email, рабочий телефон, пароль (хранится только в виде хэша).",
            },
            {
              label: "Игроки вузов и компаний",
              text: "ФИО, организация и команда, позиция, игровой номер, результаты матчей. По желанию — год рождения, а для студентов также HEMIS ID и ссылка на справку HEMIS.",
            },
            {
              label: "Ученики школ",
              text: "на сайте — ФИО, класс, команда, позиция, игровой номер и результаты матчей. Подробнее в разделе 7.",
            },
            {
              label: "Списки игроков",
              text: "для допуска к турниру вуз или школа присылает нам список: фамилия, имя, год рождения, курс или класс. Он не публикуется.",
            },
            {
              label: "Фотографии",
              text: "фото с матчей и фото, которыми команды подтверждают счёт. Мы не используем их для распознавания лиц.",
            },
            {
              label: "Технические данные",
              text: "IP-адрес, сведения о браузере, посещения открытых страниц, время входа и журнал действий в личном кабинете.",
            },
          ],
          "Отпечатки пальцев, генетические данные, сведения о здоровье, национальности, религии и политических взглядах мы не собираем.",
        ],
      },
      {
        title: "Откуда данные и на каком основании",
        blocks: [
          "Представитель организации сообщает свои данные сам и даёт согласие при подаче заявки или принятии приглашения. Данные игроков передаёт их вуз, компания или школа.",
          "Мы обрабатываем данные с согласия человека, для выполнения договорённостей с ним и для защиты законных интересов: честной игры и безопасности сайта (статья 18 Закона № ЗРУ-547).",
          "До передачи данных организация обязана получить согласие каждого игрока, а за несовершеннолетнего — письменное согласие родителя, опекуна или попечителя. Согласие должно охватывать цели, публикацию, получателей и хранение за рубежом, описанные в этой политике. Организация хранит его и передаёт нам копию по запросу.",
        ],
      },
      {
        title: "Зачем нужны данные",
        blocks: [
          [
            { text: "Проверить заявку организации и дать доступ в личный кабинет." },
            { text: "Допустить игроков и не дать выставить подставных." },
            { text: "Проводить матчи и турниры, решать споры о счёте, считать M-рейтинг." },
            { text: "Отправлять служебные письма: подтверждение почты, приглашения, уведомления, сброс пароля." },
            { text: "Защищать сайт от взлома, спама и ошибок." },
            { text: "Считать посещения сайта, чтобы понимать, сколько людей приходит и откуда." },
          ],
          "Для других целей мы данные не используем: не продаём их и не передаём для рекламы. Если цель изменится, попросим новое согласие. Решений, которые влияют на права человека, полностью автоматически мы не принимаем.",
        ],
      },
      {
        title: "Что видно всем на сайте",
        blocks: [
          "Публично показываются название организации и команды, результаты и рейтинг, а в составах и событиях матчей — ФИО и игровой номер игрока; у учеников также может показываться класс. Фото с матчей видны всем, кроме случаев из раздела 7.",
          "Не публикуются: email и телефоны, год рождения, данные HEMIS, списки игроков и фото, которыми подтверждали счёт.",
          `Чтобы убрать своё имя или фото с сайта, напишите на ${CONTACT_EMAIL}.`,
        ],
      },
      {
        title: "Кому передаются данные и где хранятся",
        blocks: [
          "Доступ есть у администрации MARRA, у представителя организации — к данным своих игроков, у организатора турнира — к данным заявленных на него игроков. Кроме того, мы пользуемся такими сервисами:",
          [
            { label: "Render", text: "работа сайта, серверы в Германии." },
            { label: "Vercel", text: "хранение файлов." },
            { label: "Neon", text: "база данных, серверы в Европейском союзе." },
            { label: "Resend", text: "отправка служебных писем." },
            {
              label: "Cloudflare Turnstile",
              text: "защита форм от ботов; получает IP-адрес и технические сведения о браузере.",
            },
            {
              label: "Cloudflare Web Analytics",
              text: "счётчик посещений открытых страниц, без cookies; получает IP-адрес, адрес страницы, откуда вы пришли, сведения о браузере и устройстве.",
            },
            {
              label: "Sentry",
              text: "отчёты об ошибках сайта, серверы в Германии; перед отправкой email, телефоны и IP-адреса из отчётов удаляются.",
            },
            { label: "Telegram", text: "переписка с нами и получение списков игроков." },
          ],
          "Поэтому данные передаются за пределы Узбекистана: в Европейский союз и США. Государства ЕС и США (для компаний — участников EU-US Data Privacy Framework) входят в Перечень, утверждённый постановлением Кабинета Министров № 415 от 29.07.2026.",
          "Telegram может хранить переписку в разных странах, в том числе вне этого Перечня. Поэтому списки игроков передаются через него с согласия игроков или родителей. Если согласия на Telegram нет, список можно передать нам на бумаге.",
          "Государственным органам данные передаются только в случаях, предусмотренных законом.",
        ],
      },
      {
        title: "Ученики школ",
        blocks: [
          "Об ученике на сайте хранятся только ФИО, класс и игровые данные: команда, позиция, номер, результаты. Год рождения, документы и контакты ученика на сайт не вносятся.",
          "Год рождения указывается только в списке игроков, который школа присылает для допуска к турниру. Он нужен, чтобы проверить возраст и то, что ребёнок учится в этой школе. Список видит только администрация MARRA.",
          "Школа вносит ученика и отправляет список только после письменного согласия родителя, опекуна или попечителя. Без согласия ученика заявлять нельзя. Родитель может в любой момент отозвать согласие через школу или напрямую у нас.",
          "Фото с матчей школ по умолчанию закрыты. Они видны, только если каждая школа из этого матча подтвердила согласие родителей на съёмку и публикацию. Когда школа отключает разрешение, фото сразу скрываются.",
        ],
      },
      {
        title: "Сколько хранятся данные",
        blocks: [
          [
            { label: "Учётная запись", text: "пока представитель работает с MARRA." },
            { label: "Данные игрока", text: "пока он участвует в MARRA или пока не отозвано согласие." },
            {
              label: "Список игроков",
              text: "до конца турнира, затем удаляется в течение трёх дней, в том числе из переписки в Telegram.",
            },
            { label: "Отклонённая заявка", text: "до 12 месяцев, чтобы замечать повторные и поддельные заявки." },
            { label: "Вход в кабинет", text: "сессия действует 14 дней." },
            {
              label: "Журнал действий",
              text: "пока он нужен для безопасности сайта и разбора споров.",
            },
          ],
          "Когда цель достигнута, данные удаляются или обезличиваются в течение трёх дней. Результаты матчей и рейтинг организаций сохраняются без персональных данных.",
        ],
      },
      {
        title: "Ваши права",
        blocks: [
          `Вы можете узнать, какие ваши данные у нас есть, кому они переданы и зачем; исправить их; приостановить обработку; отозвать согласие; потребовать удаления. Напишите на ${CONTACT_EMAIL}, за ребёнка пишет родитель, опекун или попечитель. Это бесплатно. Мы можем попросить подтвердить, что данные ваши.`,
          [
            { label: "Исправление", text: "не позднее трёх дней, явные ошибки — сразу." },
            {
              label: "Отзыв согласия",
              text: "удаляем данные не позднее следующего рабочего дня после обращения и сообщаем вам об этом.",
            },
            { label: "Сведения о ваших данных", text: "в течение 10 дней." },
          ],
          "После удаления данных игрок не сможет участвовать в новых матчах, а представитель — входить в кабинет. Если вы не согласны с нашим ответом, можно обратиться в Департамент миграции и персонализации при Министерстве внутренних дел или в суд.",
        ],
      },
      {
        title: "Cookies",
        blocks: [
          "Мы используем только необходимые cookies: вход в кабинет (bsl_session), язык (bsl_locale) и тема оформления (marra_theme). Рекламных трекеров нет. Счётчик посещений Cloudflare Web Analytics работает без cookies, только на открытых страницах; тех, кто вошёл в кабинет, он не считает. Если отключить cookies в браузере, войти в кабинет не получится.",
        ],
      },
      {
        title: "Защита данных и изменения политики",
        blocks: [
          "Данные передаются по зашифрованному соединению, пароли хранятся в виде хэша, доступ ограничен по ролям, действия в кабинете записываются в журнал. Если при передаче за рубеж произойдёт утечка, мы сообщим уполномоченному органу в течение 24 часов, а подробности — в течение 72 часов.",
          "Новую версию политики мы публикуем на этой странице с датой обновления. О важных изменениях сообщаем представителям организаций по email.",
        ],
      },
    ],
  },
  uz: {
    title: "Maxfiylik siyosati",
    updatedLabel: "Yangilangan sana",
    intro:
      "Bu yerda MARRA platformasi (marraapp.uz) qanday şaxsga doir ma'lumotlarni yiğişi, ular nima uçun kerakligi, qayerda saqlanişi va qanday öçirilişi yozilgan.",
    sections: [
      {
        title: "Ma'lumotlar uçun kim javob beradi",
        blocks: [
          "Şaxsga doir ma'lumotlar bazasining mulkdori va operatori — jismoniy şaxs Habibullayev Muhammadmustafo, Toşkent şahri, Özbekiston Respublikasi. Ma'lumotlarga işlov beriş va ularni himoya qilişga ham u javob beradi. Poçta manzilini sörov böyiça bildiramiz.",
          `Ma'lumotlarga oid har qanday savol uçun: ${CONTACT_EMAIL}.`,
          "Biz Özbekiston Respublikasining «Şaxsga doir ma'lumotlar töğrisida»gi ÖRQ-547-son Qonuni hamda Şaxsga doir ma'lumotlarga işlov berişning namunaviy tartibi (röyxat raqami 3478, 15.11.2023) asosida işlaymiz.",
        ],
      },
      {
        title: "Qanday ma'lumotlarni yiğamiz",
        blocks: [
          [
            {
              label: "Taşkilot vakillari va administratorlar",
              text: "F.I.Ş., lavozimi, email, iş telefoni, parol (faqat xeş körinişida saqlanadi).",
            },
            {
              label: "Universitet va kompaniya öyinçilari",
              text: "F.I.Ş., taşkiloti va jamoasi, pozitsiyasi, öyin raqami, öyin natijalari. Ixtiyoriy ravişda — tuğilgan yili, talabalar uçun esa HEMIS ID va HEMIS ma'lumotnomasi havolasi.",
            },
            {
              label: "Maktab öquvçilari",
              text: "saytda — F.I.Ş., sinfi, jamoasi, pozitsiyasi, öyin raqami va öyin natijalari. Batafsil 7-bölimda.",
            },
            {
              label: "Öyinçilar röyxati",
              text: "turnirga qöyiş uçun universitet yoki maktab bizga röyxat yuboradi: familiya, ism, tuğilgan yil, kurs yoki sinf. U e'lon qilinmaydi.",
            },
            {
              label: "Fotosuratlar",
              text: "öyin suratlari va jamoalar hisobni tasdiqlaş uçun yuboradigan suratlar. Biz ulardan yuzni aniqlaş uçun foydalanmaymiz.",
            },
            {
              label: "Texnik ma'lumotlar",
              text: "IP-manzil, brauzer haqidagi ma'lumot, oçiq sahifalarga taşriflar, kiriş vaqti va şaxsiy kabinetdagi harakatlar jurnali.",
            },
          ],
          "Barmoq izlari, genetik ma'lumotlar, soğliq, millat, din va siyosiy qaraşlar haqidagi ma'lumotlarni yiğmaymiz.",
        ],
      },
      {
        title: "Ma'lumotlar qayerdan va qanday asosda olinadi",
        blocks: [
          "Taşkilot vakili öz ma'lumotlarini özi beradi va ariza yuborişda yoki taklifnomani qabul qilişda rozilik bildiradi. Öyinçilar ma'lumotlarini ularning universiteti, kompaniyasi yoki maktabi beradi.",
          "Biz ma'lumotlarga insonning roziligi bilan, u bilan kelişuvlarni bajariş uçun hamda qonuniy manfaatlarni — halol öyin va sayt xavfsizligini himoya qiliş uçun işlov beramiz (ÖRQ-547-son Qonunning 18-moddasi).",
          "Ma'lumotlarni berişdan oldin taşkilot har bir öyinçining roziligini, voyaga yetmaganlar uçun esa ota-onasi, vasiysi yoki homiysining yozma roziligini olişi şart. Rozilik uşbu siyosatda yozilgan maqsadlar, e'lon qiliş, oluvçilar va çet elda saqlaşni qamrab olişi kerak. Taşkilot uni saqlaydi va sörov böyiça bizga nusxasini beradi.",
        ],
      },
      {
        title: "Ma'lumotlar nima uçun kerak",
        blocks: [
          [
            { text: "Taşkilot arizasini tekşiriş va şaxsiy kabinetga kiriş beriş." },
            { text: "Öyinçilarni qöyiş va soxta öyinçilarning oldini oliş." },
            { text: "Öyin va turnirlarni ötkaziş, hisob böyiça nizolarni hal qiliş, M-reytingni hisoblaş." },
            { text: "Xizmat xatlarini yuboriş: poçtani tasdiqlaş, taklifnoma, xabarnoma, parolni tiklaş." },
            { text: "Saytni buziş, spam va xatolardan himoya qiliş." },
            { text: "Saytga qança odam va qayerdan kelişini bilib turiş uçun taşriflarni hisoblaş." },
          ],
          "Ma'lumotlardan boşqa maqsadda foydalanmaymiz: ularni sotmaymiz va reklama uçun bermaymiz. Maqsad özgarsa, yangi rozilik söraymiz. Inson huquqlariga ta'sir qiladigan qarorlarni töliq avtomatik tarzda qabul qilmaymiz.",
        ],
      },
      {
        title: "Saytda hammaga nima körinadi",
        blocks: [
          "Taşkilot va jamoa nomi, natijalar va reyting, tarkiblar va öyin voqealarida esa öyinçining F.I.Ş. va öyin raqami oçiq körsatiladi; öquvçilarda sinfi ham körsatilişi mumkin. Öyin suratlari hammaga körinadi, 7-bölimdagi holatlar bundan mustasno.",
          "E'lon qilinmaydi: email va telefonlar, tuğilgan yil, HEMIS ma'lumotlari, öyinçilar röyxatlari va hisobni tasdiqlagan suratlar.",
          `Ismingiz yoki suratingizni saytdan olib taşlaş uçun ${CONTACT_EMAIL} manziliga yozing.`,
        ],
      },
      {
        title: "Ma'lumotlar kimga beriladi va qayerda saqlanadi",
        blocks: [
          "Ma'lumotlarni MARRA ma'muriyati, taşkilot vakili — öz öyinçilari ma'lumotlarini, turnir taşkilotçisi — şu turnirga qöyilgan öyinçilar ma'lumotlarini köradi. Bundan taşqari, quyidagi xizmatlardan foydalanamiz:",
          [
            { label: "Render", text: "sayt işlaşi, serverlari Germaniyada." },
            { label: "Vercel", text: "fayllarni saqlaş." },
            { label: "Neon", text: "ma'lumotlar bazasi, serverlari Yevropa Ittifoqida." },
            { label: "Resend", text: "xizmat xatlarini yuboriş." },
            {
              label: "Cloudflare Turnstile",
              text: "şakllarni botlardan himoya qiliş; IP-manzil va brauzer haqidagi texnik ma'lumotni oladi.",
            },
            {
              label: "Cloudflare Web Analytics",
              text: "oçiq sahifalarga taşriflar hisoblagiçi, cookie fayllarsiz; IP-manzil, sahifa manzili, qayerdan kelganingiz, brauzer va qurilma haqidagi ma'lumotni oladi.",
            },
            {
              label: "Sentry",
              text: "sayt xatolari haqida hisobotlar, serverlari Germaniyada; yuborişdan oldin hisobotlardan email, telefon va IP-manzillar öçiriladi.",
            },
            { label: "Telegram", text: "biz bilan yozişuv va öyinçilar röyxatlarini oliş." },
          ],
          "Şu sababli ma'lumotlar Özbekistondan taşqariga — Yevropa Ittifoqi va AQŞga uzatiladi. YI davlatlari va AQŞ (EU-US Data Privacy Framework iştirokçisi bölgan kompaniyalar uçun) Vazirlar Mahkamasining 29.07.2026 yildagi 415-son qarori bilan tasdiqlangan Röyxatga kiradi.",
          "Telegram yozişuvni turli davlatlarda, jumladan bu Röyxatga kirmagan davlatlarda ham saqlaşi mumkin. Şuning uçun öyinçilar röyxatlari u orqali öyinçilar yoki ota-onalar roziligi bilan yuboriladi. Telegram uçun rozilik bölmasa, röyxatni bizga qoğozda beriş mumkin.",
          "Davlat organlariga ma'lumotlar faqat qonunda nazarda tutilgan hollarda beriladi.",
        ],
      },
      {
        title: "Maktab öquvçilari",
        blocks: [
          "Saytda öquvçi haqida faqat F.I.Ş., sinf va öyin ma'lumotlari saqlanadi: jamoa, pozitsiya, raqam, natijalar. Öquvçining tuğilgan yili, hujjatlari va kontaktlari saytga kiritilmaydi.",
          "Tuğilgan yil faqat maktab turnirga qöyiş uçun yuboradigan öyinçilar röyxatida körsatiladi. U bolaning yoşini va şu maktabda öqişini tekşiriş uçun kerak. Röyxatni faqat MARRA ma'muriyati köradi.",
          "Maktab öquvçini faqat ota-onasi, vasiysi yoki homiysining yozma roziligidan keyin kiritadi va röyxatni yuboradi. Roziliksiz öquvçini qöyiş mumkin emas. Ota-ona rozilikni istalgan payt maktab orqali yoki bevosita bizga yozib qaytarib olişi mumkin.",
          "Maktab öyinlari suratlari odatda yopiq. Ular faqat şu öyindagi har bir maktab ota-onalarning suratga oliş va e'lon qilişga roziligini tasdiqlagan bölsa körinadi. Maktab ruxsatni öçirsa, suratlar darhol yaşiriladi.",
        ],
      },
      {
        title: "Ma'lumotlar qança saqlanadi",
        blocks: [
          [
            { label: "Hisob", text: "vakil MARRA bilan işlagan davrda." },
            {
              label: "Öyinçi ma'lumotlari",
              text: "u MARRAda qatnaşgan davrda yoki rozilik qaytarib olingunça.",
            },
            {
              label: "Öyinçilar röyxati",
              text: "turnir tugagunça, keyin uç kun içida öçiriladi, jumladan Telegram yozişuvidan ham.",
            },
            {
              label: "Rad etilgan ariza",
              text: "takroriy va soxta arizalarni aniqlaş uçun 12 oygaça.",
            },
            { label: "Kabinetga kiriş", text: "sessiya 14 kun amal qiladi." },
            {
              label: "Harakatlar jurnali",
              text: "sayt xavfsizligi va nizolarni körib çiqiş uçun kerak bölgan davrda.",
            },
          ],
          "Maqsadga erişilgaç, ma'lumotlar uç kun içida öçiriladi yoki şaxssizlantiriladi. Öyin natijalari va taşkilotlar reytingi şaxsga doir ma'lumotlarsiz saqlanadi.",
        ],
      },
      {
        title: "Sizning huquqlaringiz",
        blocks: [
          `Siz bizda qanday ma'lumotlaringiz borligini, ular kimga va nima uçun berilganini bilişingiz, ularni tuzatişingiz, işlov berişni töxtatib turişni, rozilikni qaytarib olişni va ma'lumotlarni öçirişni talab qilişingiz mumkin. ${CONTACT_EMAIL} manziliga yozing, bola uçun ota-onasi, vasiysi yoki homiysi yozadi. Bu bepul. Ma'lumotlar sizniki ekanini tasdiqlaşni söraşimiz mumkin.`,
          [
            { label: "Tuzatiş", text: "uç kundan keçiktirmay, aniq xatolar esa darhol." },
            {
              label: "Rozilikni qaytarib oliş",
              text: "murojaatdan keyingi iş kunidan keçiktirmay ma'lumotlarni öçiramiz va bu haqda sizga xabar beramiz.",
            },
            { label: "Ma'lumotlaringiz haqida axborot", text: "10 kun içida." },
          ],
          "Ma'lumotlar öçirilgaç, öyinçi yangi öyinlarda qatnaşa olmaydi, vakil esa kabinetga kira olmaydi. Javobimizga rozi bölmasangiz, Içki işlar vazirligi huzuridagi Migratsiya va personallaştiriş departamentiga yoki sudga murojaat qilişingiz mumkin.",
        ],
      },
      {
        title: "Cookies",
        blocks: [
          "Biz faqat zarur cookie fayllardan foydalanamiz: kabinetga kiriş (bsl_session), til (bsl_locale) va mavzu (marra_theme). Reklama trekerlari yöq. Cloudflare Web Analytics taşrif hisoblagiçi cookie fayllarsiz va faqat oçiq sahifalarda işlaydi; kabinetga kirganlarni hisoblamaydi. Brauzerda cookie öçirilsa, kabinetga kirib bölmaydi.",
        ],
      },
      {
        title: "Ma'lumotlarni himoya qiliş va siyosatdagi özgarişlar",
        blocks: [
          "Ma'lumotlar şifrlangan ulaniş orqali uzatiladi, parollar xeş körinişida saqlanadi, kiriş rollar böyiça çeklangan, kabinetdagi harakatlar jurnalga yoziladi. Çet elga uzatişda ma'lumotlar sizib çiqsa, vakolatli organga 24 soat içida, tafsilotlarni esa 72 soat içida bildiramiz.",
          "Siyosatning yangi tahririni şu sahifada yangilangan sanasi bilan e'lon qilamiz. Muhim özgarişlar haqida taşkilot vakillariga email orqali xabar beramiz.",
        ],
      },
    ],
  },
};
