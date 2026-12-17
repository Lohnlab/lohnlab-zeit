import { SOURCE_LOCALE } from "./types";

export function resolveIntlTag(localeCode: string): string {
  return localeCode === SOURCE_LOCALE ? "de-DE" : localeCode;
}

/** Numbers, money and dates in the format of the chosen app language. */
export function createIntlFormatters(localeCode: string) {
  const tag = resolveIntlTag(localeCode);

  return {
    formatNumber: (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(tag, options).format(value),
    formatCurrency: (value: number, currency = "EUR", options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(tag, {
        style: "currency",
        currency,
        maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
        ...options,
      }).format(value),
    formatDate: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(tag, options ?? { dateStyle: "medium" }).format(new Date(value)),
  };
}

export type IntlFormatters = ReturnType<typeof createIntlFormatters>;
