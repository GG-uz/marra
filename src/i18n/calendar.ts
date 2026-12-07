import type { Locale } from "@/i18n/config";

/** Words for the date and time picker (src/components/ui/date-time-input.tsx). */
export const CALENDAR_TEXT: Record<
  Locale,
  {
    months: string[];
    monthsGenitive: string[];
    weekdays: string[];
    prevMonth: string;
    nextMonth: string;
    hours: string;
    minutes: string;
    today: string;
    done: string;
    clear: string;
    pickDate: string;
    pickDateTime: string;
  }
> = {
  ru: {
    months: [
      "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
      "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
    ],
    monthsGenitive: [
      "января", "февраля", "марта", "апреля", "мая", "июня",
      "июля", "августа", "сентября", "октября", "ноября", "декабря",
    ],
    weekdays: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
    prevMonth: "Предыдущий месяц",
    nextMonth: "Следующий месяц",
    hours: "Часы",
    minutes: "Минуты",
    today: "Сегодня",
    done: "Готово",
    clear: "Очистить",
    pickDate: "Выберите дату",
    pickDateTime: "Выберите дату и время",
  },
  uz: {
    months: [
      "Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun",
      "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr",
    ],
    monthsGenitive: [
      "yanvar", "fevral", "mart", "aprel", "may", "iyun",
      "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr",
    ],
    weekdays: ["Du", "Se", "Ço", "Pa", "Ju", "Şa", "Ya"],
    prevMonth: "Oldingi oy",
    nextMonth: "Keyingi oy",
    hours: "Soat",
    minutes: "Daqiqa",
    today: "Bugun",
    done: "Tayyor",
    clear: "Tozalaş",
    pickDate: "Sanani tanlang",
    pickDateTime: "Sana va vaqtni tanlang",
  },
};
