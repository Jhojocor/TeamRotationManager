export function parseDate(dateString) {
  return new Date(`${dateString}T12:00:00`);
}

export function dateToString(date) {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, "0");

  const day = String(
    date.getDate()
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function getTodayString() {
  return dateToString(new Date());
}

export function addDays(
  dateString,
  numberOfDays
) {
  const date = parseDate(dateString);

  date.setDate(
    date.getDate() + numberOfDays
  );

  return dateToString(date);
}

export function formatDate(dateString) {
  if (!dateString) {
    return "Pendiente";
  }

  return new Intl.DateTimeFormat(
    "es-CO",
    {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    }
  ).format(parseDate(dateString));
}

export function formatShortDate(
  dateString
) {
  if (!dateString) {
    return "";
  }

  return new Intl.DateTimeFormat(
    "es-CO",
    {
      day: "numeric",
      month: "short",
      year: "numeric"
    }
  ).format(parseDate(dateString));
}

export function positiveModulo(
  value,
  divisor
) {
  if (divisor <= 0) {
    return 0;
  }

  return (
    ((value % divisor) + divisor) %
    divisor
  );
}

export function createId() {
  if (
    typeof crypto !== "undefined" &&
    crypto.randomUUID
  ) {
    return crypto.randomUUID();
  }

  return (
    Date.now().toString() +
    "-" +
    Math.random()
      .toString(16)
      .slice(2)
  );
}

export function clone(value) {
  return JSON.parse(
    JSON.stringify(value)
  );
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function getInitials(name) {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!parts.length) {
    return "NN";
  }

  return parts
    .slice(0, 2)
    .map(
      part =>
        part.charAt(0).toUpperCase()
    )
    .join("");
}

export function isValidDateString(
  dateString
) {
  return /^\d{4}-\d{2}-\d{2}$/.test(
    dateString
  );
}