import {
  addDays,
  parseDate
} from "./utils.js";

const holidayCache = new Map();

function createUtcDate(
  year,
  month,
  day
) {
  return new Date(
    Date.UTC(
      year,
      month - 1,
      day
    )
  );
}

function utcDateToString(date) {
  const year =
    date.getUTCFullYear();

  const month = String(
    date.getUTCMonth() + 1
  ).padStart(2, "0");

  const day = String(
    date.getUTCDate()
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function addUtcDays(
  date,
  numberOfDays
) {
  const result = new Date(date);

  result.setUTCDate(
    result.getUTCDate() +
      numberOfDays
  );

  return result;
}

function moveToNextMonday(date) {
  const weekday =
    date.getUTCDay();

  const daysUntilMonday =
    weekday === 1
      ? 0
      : (8 - weekday) % 7;

  return addUtcDays(
    date,
    daysUntilMonday
  );
}

function getEasterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);

  const g = Math.floor(
    (b - f + 1) / 3
  );

  const h =
    (
      19 * a +
      b -
      d -
      g +
      15
    ) % 30;

  const i = Math.floor(c / 4);
  const k = c % 4;

  const l =
    (
      32 +
      2 * e +
      2 * i -
      h -
      k
    ) % 7;

  const m = Math.floor(
    (
      a +
      11 * h +
      22 * l
    ) / 451
  );

  const month = Math.floor(
    (
      h +
      l -
      7 * m +
      114
    ) / 31
  );

  const day =
    (
      (
        h +
        l -
        7 * m +
        114
      ) % 31
    ) + 1;

  return createUtcDate(
    year,
    month,
    day
  );
}

function getStandardColombianHolidays(
  year
) {
  const holidays = new Set();

  function addFixed(
    month,
    day
  ) {
    holidays.add(
      utcDateToString(
        createUtcDate(
          year,
          month,
          day
        )
      )
    );
  }

  function addMondayHoliday(
    month,
    day
  ) {
    const originalDate =
      createUtcDate(
        year,
        month,
        day
      );

    holidays.add(
      utcDateToString(
        moveToNextMonday(
          originalDate
        )
      )
    );
  }

  // Festivos fijos
  addFixed(1, 1);
  addFixed(5, 1);
  addFixed(7, 20);
  addFixed(8, 7);
  addFixed(12, 8);
  addFixed(12, 25);

  // Festivos trasladados al lunes
  addMondayHoliday(1, 6);
  addMondayHoliday(3, 19);
  addMondayHoliday(6, 29);
  addMondayHoliday(8, 15);
  addMondayHoliday(10, 12);
  addMondayHoliday(11, 1);
  addMondayHoliday(11, 11);

  const easter =
    getEasterSunday(year);

  // Jueves Santo
  holidays.add(
    utcDateToString(
      addUtcDays(easter, -3)
    )
  );

  // Viernes Santo
  holidays.add(
    utcDateToString(
      addUtcDays(easter, -2)
    )
  );

  // Ascensión
  holidays.add(
    utcDateToString(
      moveToNextMonday(
        addUtcDays(easter, 39)
      )
    )
  );

  // Corpus Christi
  holidays.add(
    utcDateToString(
      moveToNextMonday(
        addUtcDays(easter, 60)
      )
    )
  );

  // Sagrado Corazón
  holidays.add(
    utcDateToString(
      moveToNextMonday(
        addUtcDays(easter, 68)
      )
    )
  );

  return holidays;
}

export function clearHolidayCache() {
  holidayCache.clear();
}

export function getColombianHolidays(
  year,
  state
) {
  const customHolidays =
    Array.isArray(
      state.customHolidays
    )
      ? state.customHolidays
      : [];

  const cacheKey =
    `${year}:${customHolidays.join(",")}`;

  if (
    holidayCache.has(cacheKey)
  ) {
    return holidayCache.get(
      cacheKey
    );
  }

  const holidays =
    getStandardColombianHolidays(
      year
    );

  customHolidays
    .filter(
      dateString =>
        dateString.startsWith(
          `${year}-`
        )
    )
    .forEach(
      dateString =>
        holidays.add(dateString)
    );

  holidayCache.set(
    cacheKey,
    holidays
  );

  return holidays;
}

export function isWeekend(
  dateString
) {
  const [
    year,
    month,
    day
  ] = dateString
    .split("-")
    .map(Number);

  const date = createUtcDate(
    year,
    month,
    day
  );

  const weekday =
    date.getUTCDay();

  return (
    weekday === 0 ||
    weekday === 6
  );
}

export function isColombianHoliday(
  dateString,
  state
) {
  const year = Number(
    dateString.slice(0, 4)
  );

  return getColombianHolidays(
    year,
    state
  ).has(dateString);
}

export function isBusinessDay(
  dateString,
  state
) {
  return (
    !isWeekend(dateString) &&
    !isColombianHoliday(
      dateString,
      state
    )
  );
}

export function getNextBusinessDay(
  dateString,
  state
) {
  let currentDate =
    dateString;

  while (
    !isBusinessDay(
      currentDate,
      state
    )
  ) {
    currentDate =
      addDays(
        currentDate,
        1
      );
  }

  return currentDate;
}

export function getPreviousBusinessDay(
  dateString,
  state
) {
  let currentDate =
    dateString;

  while (
    !isBusinessDay(
      currentDate,
      state
    )
  ) {
    currentDate =
      addDays(
        currentDate,
        -1
      );
  }

  return currentDate;
}

export function countBusinessDays(
  startDate,
  endDate,
  state
) {
  let count = 0;
  let currentDate =
    startDate;

  while (
    parseDate(currentDate) <=
    parseDate(endDate)
  ) {
    if (
      isBusinessDay(
        currentDate,
        state
      )
    ) {
      count++;
    }

    currentDate =
      addDays(
        currentDate,
        1
      );
  }

  return count;
}