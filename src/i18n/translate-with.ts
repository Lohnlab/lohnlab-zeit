import { GERMAN_MESSAGES, type MessageKey } from "./catalog";
import { formatMessage } from "./format-message";
import type { FlatMessages } from "./types";

export type TranslateFn = (key: MessageKey, params?: Record<string, string | number>) => string;

/** Translates with the texts of one language. Missing keys fall back to German one by one. */
export function createTranslator(messages: FlatMessages): TranslateFn {
  return (key, params) => formatMessage(messages[key] ?? GERMAN_MESSAGES[key] ?? key, params);
}
