// Money and hour amounts typed in forms. Money is stored as integer cents and hours as whole
// minutes; these functions are the one place a typed amount becomes a stored number.

export type Parsed = { ok: true; value: number } | { ok: false; error: string };
export type ParsedOptional = { ok: true; value: number | null } | { ok: false; error: string };

const MONEY_ERROR = "Gib einen Euro-Betrag ein, zum Beispiel 150 oder 1.500,00.";
const HOURS_ERROR = "Enter hours, like 20 or 7.5";

/** Largest amount accepted, in cents: 10.000.000,00 €. */
export const MAX_CENTS = 1_000_000_000;

const EUR = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const EUR_WHOLE = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function looksGermanMoney(text: string): boolean {
  if (text.includes(",")) return /^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(text) || /^\d+,\d{1,2}$/.test(text);
  if (!/^\d{1,3}(\.\d{3})+$/.test(text)) return false;
  return Number(text.replace(/\./g, "")) >= 1000;
}

/** Parses "1.500,50 €", "1500.5", "€150" or "150" into cents. Refuses negatives and more than two decimals. */
export function parseMoney(input: string): Parsed {
  const text = input.trim().replace(/^[€$]\s*/, "").replace(/\s*[€$]\s*$/, "").trim();
  if (text === "") return { ok: false, error: MONEY_ERROR };
  // German: 1.500,50 or 1500,5. US-style: 1,500.50 or 1500.5. "0.50" stays a US decimal.
  let normalized = text;
  if (looksGermanMoney(text)) {
    normalized = text.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text) || /^\d+\.\d{1,2}$/.test(text) || /^\d+$/.test(text) || /^\.\d{1,2}$/.test(text)) {
    normalized = text.replace(/,/g, "");
  } else {
    return { ok: false, error: MONEY_ERROR };
  }
  if (!/^(\d+)?(\.\d{0,2})?$/.test(normalized) || normalized === ".") return { ok: false, error: MONEY_ERROR };
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) {
    return { ok: false, error: "Gib einen Betrag unter 10.000.000 € ein." };
  }
  return { ok: true, value: cents };
}

/** Like parseMoney, but an empty field means no amount. */
export function parseOptionalMoney(input: string): ParsedOptional {
  if (input.trim() === "") return { ok: true, value: null };
  return parseMoney(input);
}

/** Formats cents as "1.500,00 €". */
export function formatMoney(cents: number): string {
  return EUR.format(Math.round(cents) / 100);
}

/** Formats cents as euros without cents: 450000 is "4.500 €". Prefer formatMoney for amounts. */
export function formatMoneyWhole(cents: number): string {
  return EUR_WHOLE.format(Math.round(cents / 100));
}

/** Cents as the text a money field starts with: "1500,00", or "" for null. Always two decimals. */
export function moneyInputValue(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return (Math.round(cents) / 100).toFixed(2).replace(".", ",");
}

/**
 * Keeps a typed money field to digits and at most two decimal places.
 * "," or "." is the decimal separator (normalized to ","). Extra fractional digits are dropped.
 * Thousands dots in pastes like "1.500,00" are stripped when a comma is present.
 */
export function sanitizeMoneyInput(raw: string): string {
  const s = raw.replace(/[€$\s]/g, "");
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  let out: string;
  if (body.includes(",")) {
    const i = body.indexOf(",");
    const whole = body.slice(0, i).replace(/\D/g, "");
    const frac = body.slice(i + 1).replace(/\D/g, "").slice(0, 2);
    out = `${whole},${frac}`;
  } else if (body.includes(".")) {
    const i = body.indexOf(".");
    const whole = body.slice(0, i).replace(/\D/g, "");
    const frac = body.slice(i + 1).replace(/\D/g, "").slice(0, 2);
    out = `${whole},${frac}`;
  } else {
    out = body.replace(/\D/g, "");
  }
  return neg ? `-${out}` : out;
}

/** Pads a money field to two decimals on blur: "50" → "50,00", "50,5" → "50,50". Empty stays empty. */
export function completeMoneyInput(raw: string): string {
  if (raw.trim() === "") return "";
  const trimmed = raw.trim();
  const neg = trimmed.startsWith("-");
  const parsed = parseMoney(neg ? trimmed.slice(1) : trimmed);
  if (!parsed.ok) return raw;
  const text = moneyInputValue(parsed.value);
  return neg ? `-${text}` : text;
}

/**
 * Parses plain hours ("20", "7.5", "7:30") into whole minutes, for amounts that may pass a day,
 * such as monthly retainer hours, weekly hours and budgets. Zero is allowed.
 */
export function parseHours(input: string, maxHours = 100_000): Parsed {
  const text = input.trim().toLowerCase().replace(/\s*h(ours?)?$/, "").replace(/,/g, "");
  if (text === "") return { ok: false, error: HOURS_ERROR };
  let minutes: number;
  const clock = /^(\d+):(\d{2})$/.exec(text);
  if (clock) {
    if (Number(clock[2]) > 59) return { ok: false, error: HOURS_ERROR };
    minutes = Number(clock[1]) * 60 + Number(clock[2]);
  } else if (/^(\d+(\.\d*)?|\.\d+)$/.test(text)) {
    minutes = Math.round(parseFloat(text) * 60);
  } else {
    return { ok: false, error: HOURS_ERROR };
  }
  if (minutes > maxHours * 60) return { ok: false, error: `Enter at most ${maxHours.toLocaleString("de-DE")} hours` };
  return { ok: true, value: minutes };
}

/** Like parseHours, but an empty field means no amount. */
export function parseOptionalHours(input: string, maxHours?: number): ParsedOptional {
  if (input.trim() === "") return { ok: true, value: null };
  return parseHours(input, maxHours);
}

/** Minutes as plain hours: 1200 is "20", 450 is "7.5", 470 is "7.83". */
export function formatHours(minutes: number): string {
  const hours = Math.round((minutes / 60) * 100) / 100;
  return hours.toLocaleString("de-DE", { maximumFractionDigits: 2 });
}
