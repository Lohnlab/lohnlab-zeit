import { createElement, Fragment, isValidElement, type ReactNode } from "react";
import { formatMessage } from "./format-message";
import { textKey } from "./text-key";
import type { FlatMessages } from "./types";

/** Namespace prefix for texts looked up by their German wording. */
export const SOURCE_TEXT_NAMESPACE = "auto";

/** Catalog directory names with this prefix belong to `SOURCE_TEXT_NAMESPACE`. */
export const SOURCE_TEXT_SCOPE_PREFIX = "auto-";

export type TextParams = Record<string, string | number>;
export type RichTextParams = Record<string, string | number | ReactNode>;

/** With element placeholders (for example `<strong>`), the function returns React nodes. */
export interface SourceTextFn {
  (source: string, params?: TextParams): string;
  (source: string, params: RichTextParams): ReactNode;
}

function formatRichMessage(template: string, params: RichTextParams): ReactNode {
  const parts = template.split(/(\{\w+\})/).map((part, index) => {
    const name = part.match(/^\{(\w+)\}$/)?.[1];
    return createElement(Fragment, { key: index }, name !== undefined && name in params ? params[name] : part);
  });
  return createElement(Fragment, null, ...parts);
}

export function sourceTextMessageKey(source: string): string {
  return `${SOURCE_TEXT_NAMESPACE}.${textKey(source)}`;
}

/** Flat key of a catalog entry. Auto catalogs share one namespace. */
export function flatMessageKey(namespace: string, key: string): string {
  return namespace.startsWith(SOURCE_TEXT_SCOPE_PREFIX)
    ? `${SOURCE_TEXT_NAMESPACE}.${key}`
    : `${namespace}.${key}`;
}

/**
 * Translates a German string by its wording. Without a translation the string stays German.
 * Placeholders in the string are `{name}` and come from `params`.
 */
export function createSourceTranslator(messages: FlatMessages): SourceTextFn {
  const translate = (source: string, params?: RichTextParams): ReactNode => {
    const template = messages[sourceTextMessageKey(source)] ?? source;
    if (params && Object.values(params).some((value) => isValidElement(value))) {
      return formatRichMessage(template, params);
    }
    return formatMessage(template, params as TextParams | undefined);
  };
  return translate as SourceTextFn;
}

/**
 * Marks a German string in configs outside components so it reaches the catalog.
 * Display it with `txt(...)` where it is rendered.
 */
export function markText(source: string): string {
  return source;
}
