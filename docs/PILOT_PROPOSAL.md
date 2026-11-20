# Bank Sports League (BSL) — Предложение о пилотном участии / Pilot ishtirok taklifi

Документ содержит два равнозначных раздела:
1. **Русская версия** — Предложение о проведении и участии в пилотном турнире Bank Sports League.
2. **O'zbekcha (Lotin)** — Bank Sports League pilot turnirida ishtirok etish bo'yicha taklif.

> **Прозрачность / Shaffoflik:** Предложение касается запуска первого контролируемого пилота на базе уже разработанной цифровой платформы BSL. В документе не заявляются неподтверждённые партнёрства, спонсоры или исторические метрики аудитории.

---

# Часть 1. Предложение по участию в пилотном турнире (Русский)

## 1. Цель пилотного запуска

Провести первый организованный межбанковский футбольный кубок **Bank Sports League (BSL)** в Ташкенте с участием **4–8 коммерческих банков** на единой цифровой платформе. Пилот позволяет банкам-основателям проверить формат соревнований, оценить вовлечённость сотрудников и совместно сформировать регламент регулярного сезона 2026–2027.

## 2. Формат и ориентировочные сроки пилота

- **Вид спорта:** футбол (корпоративный формат — 7×7, 8×8 или 11×11 согласуется с банками-участниками до утверждения регламента).
- **Участники:** 4–8 верифицированных банков Республики Узбекистан (по 1 официальной команде от банка в зачёт пилотного кубка).
- **Структура турнира:** групповой этап + плей-офф (полуфиналы, матч за 3-е место, финал с серией пенальти при ничьей).
- **Длительность:** **4–6 недель** (ориентировочно 1 игровой тур в неделю, по выходным или в вечернее время по Ташкенту).
- **Итоги:** официальная таблица, сетка плей-офф, протоколы всех матчей и первые официальные очки в **Сезонном рейтинге банков BSL** (настраиваемая пилотная шкала: 100 / 70 / 50 / 30 / 10).

## 3. Что обеспечивает платформа и команда BSL

1. **Верифицированная цифровая платформа (`RU` / `UZ`):**
   - Публичный портал турнира: календарь, таблицы, сетка плей-офф, карточки матчей, каталог банков и сезонный рейтинг.
   - Личный кабинет представителя банка с изоляцией данных каждого банка на уровне СУБД PostgreSQL (Row-Level Security).
   - Кабинет организатора с контролем регламента и неизменяемый журнал аудита действий.
2. **Операционное сопровождение пилота:**
   - Согласование регламента, календаря, игровых слотов и площадок.
   - Утверждение заявок, оперативное внесение и подтверждение официальных результатов.
   - Сбор обратной связи от представителей банков после завершения кубка.

## 4. Требования к банку-участнику

Участие в пилоте не требует интеграции с внутренними ИТ-системами банка:

- Назначить **одного официального представителя банка** (HR, подразделение корпоративной культуры или руководитель спортивного направления) с рабочим email для верификации в BSL.
- Подтвердить состав корпоративной команды (сотрудники банка в рамках согласованного регламента допуска).
- Предоставить разрешённый к публикации официальный логотип и краткое описание банка (по согласованию с PR/маркетингом).
- Обеспечить явку команды на согласованные туры пилотного турнира и соблюдение спортивного регламента.

## 5. Безопасность данных и соответствие законодательству РУз (ЗРУ-547)

- **Минимизация данных:** платформа не запрашивает паспортные данные, ПИНФЛ, финансовые реквизиты или чувствительные кадровые сведения. В заявке игрока хранятся только ФИО, игровая позиция, игровой номер и год рождения (опционально).
- **Локализация ПДн:** текущая демонстрация проводится локально на синтетических данных. Перед приёмом заявок с реальными персональными данными сотрудников банков рабочая среда BSL разворачивается на сервере на территории Республики Узбекистан с защищённым HTTPS-соединением, шифрованием паролей (`scrypt`), разграничением прав доступа и ежедневным резервным копированием в соответствии с Законом РУз «О персональных данных» № ЗРУ-547.
- **Учётные записи и логотипы:** доступ представителя активируется только после ручной верификации администратором лиги или по одноразовому приглашению.

## 6. Порядок подключения к пилоту (4 шага)

1. **Знакомство и живая демонстрация** (5–15 минут — онлайн или в офисе банка).
2. **Подтверждение предварительного интереса** и назначение контактного лица от банка.
3. **Совместное утверждение регламента пилота** (формат поля, даты, площадки, распределение организационных расходов между участниками).
4. **Верификация банка на платформе, регистрация состава и старт 1-го тура.**

---

# 2-qism. Pilot turnirda ishtirok etish taklifi (O'zbekcha — Lotin)

## 1. Pilot loyihaning maqsadi

Toshkent shahrida **4–8 ta tijorat banki** ishtirokida yagona raqamli platformada birinchi rasmiy **Bank Sports League (BSL)** banklararo futbol kubogini o'tkazish. Pilot turnir ishtirokchi banklarga musobaqa formatini amalda sinab ko'rish, xodimlar faolligini baholash va 2026–2027-yillar doimiy mavsumi reglamentini birgalikda shakllantirish imkonini beradi.

## 2. Pilot formati va taxminiy muddatlari

- **Sport turi:** futbol (korporativ format — 7×7, 8×8 yoki 11×11 reglament tasdiqlanishidan oldin ishtirokchi banklar bilan kelishiladi).
- **Ishtirokchilar:** O'zbekiston Respublikasining 4–8 ta tasdiqlangan tijorat banki (pilot kubok hisobida har bir bankdan 1 ta rasmiy jamoa).
- **Musobaqa tuzilmasi:** guruh bosqichi + pley-off (yarim finallar, 3-o'rin uchun uchrashuv, durang holatida penaltilar seriyasi bilan final).
- **Davomiyligi:** **4–6 hafta** (taxminan haftasiga 1 tur, dam olish kunlari yoki Toshkent vaqti bilan kechki soatlarda).
- **Natijalar:** rasmiy guruh jadvali, pley-off setkasi, barcha o'yinlar protokollari hamda **BSL Mavsumiy banklar reytingi** bo'yicha ilk rasmiy ochkolar (sozlanuvchi pilot shkalasi: 100 / 70 / 50 / 30 / 10).

## 3. BSL platformasi va jamoasi nimalarni ta'minlaydi

1. **Tasdiqlangan ikki tilli raqamli platforma (`RU` / `UZ`):**
   - Ochiq turnir portali: o'yinlar taqvimi, jadvallar, pley-off setkasi, o'yin sahifalari, banklar katalogi va mavsumiy reyting.
   - Bank vakilining shaxsiy kabineti — har bir bank ma'lumotlari PostgreSQL ma'lumotlar bazasi darajasida (`Row-Level Security`) alohida himoyalangan.
   - Tashkilotchi kabineti, reglament nazorati va o'zgartirib bo'lmaydigan audit jurnali.
2. **Pilotning tashkiliy yordami:**
   - Reglament, taqvim, o'yin vaqtlari va maydonlarni muvofiqlashtirish.
   - Jamoa arizalarini tekshirish, rasmiy hisoblarni tezkor kiritish va tasdiqlash.
   - Turnir yakunida bank vakillaridan fikr-mulohazalar yig'ish.

## 4. Ishtirokchi bankdan talab qilinadigan shartlar

Pilotda ishtirok etish bankning ichki IT tizimlari bilan integratsiya qilishni talab etmaydi:

- BSL tizimida tasdiqlash uchun ishchi elektron pochtasiga ega **bitta rasmiy bank vakilini** (HR, korporativ madaniyat bo'limi yoki sport yo'nalishi mas'uli) tayinlash.
- Korporativ jamoa tarkibini shakllantirish (kelishilgan reglament asosida bank xodimlaridan iborat).
- Ochiq katalogda joylashtirish uchun bankning rasmiy logotipi va qisqacha tavsifini taqdim etish (PR/marketing bilan kelishilgan holda).
- Pilot turnirining kelishilgan turlarida jamoa ishtirokini va musobaqa reglamentiga rioya qilinishini ta'minlash.

## 5. Ma'lumotlar xavfsizligi va O'zbekiston qonunchiligiga muvofiqlik (O'RQ-547)

- **Ma'lumotlarni minimallashtirish:** platforma pasport ma'lumotlari, JSHSHIR (PINFL), moliyaviy rekvizitlar yoki maxfiy kadr ma'lumotlarini talab qilmaydi. O'yinchi kartochkasida faqat F.I.Sh., maydondagi pozitsiyasi, forma raqami va tug'ilgan yili (ixtiyoriy) saqlanadi.
- **Shaxsga doir ma'lumotlarni lokalizatsiya qilish:** joriy namoyish sun'iy demo ma'lumotlarida mahalliy tarzda o'tkaziladi. Bank xodimlarining haqiqiy ma'lumotlarini qabul qilishdan avval BSL ishchi muhiti O'zbekiston Respublikasi «Shaxsga doir ma'lumotlar to'g'risida»gi O'RQ-547-son Qonuni talablariga muvofiq O'zbekiston hududidagi serverda HTTPS shifrlash, `scrypt` parol himoyasi, rollar nazorati va muntazam zaxira nusxalash bilan ishga tushiriladi.
- **Tasdiqlangan kirish:** bank vakili kabineti faqat liga superadministratori tekshiruvidan so'ng yoki bir martalik taklifnoma orqali faollashtiriladi.

## 6. Pilotga ulanish tartibi (4 bosqich)

1. **Tanishuv va jonli namoyish** (5–15 daqiqa — onlayn yoki bank ofisida).
2. **Dastlabki qiziqishni tasdiqlash** va bank tomonidan mas'ul vakilni belgilash.
3. **Pilot reglamentini birgalikda kelishish** (maydon formati, sanalar, stadionlar va tashkiliy xarajatlarni taqsimlash tartibi).
4. **Platformada bankni tasdiqlash, jamoa tarkibini kiritish va 1-turga start berish.**
