import React, { createContext, useContext } from "react";
import { en } from "./locales/en";
import { zhTW } from "./locales/zh-TW";
import { LocaleDescriptor, TranslationBundle } from "./types";

/**
 * To add a new language:
 * 1. Duplicate `src/i18n/locales/en.ts` into e.g. `src/i18n/locales/ja.ts`
 *    satisfying `TranslationBundle` (TypeScript enforces complete translation keys).
 * 2. Append its descriptor to `SUPPORTED_LOCALES` and add it to `LOCALE_BUNDLES`.
 */
export const SUPPORTED_LOCALES: LocaleDescriptor[] = [
  { id: "zh-TW", nativeLabel: "繁體中文", badge: "繁中" },
  { id: "en", nativeLabel: "English", badge: "EN" },
];

const LOCALE_BUNDLES: Record<string, TranslationBundle> = {
  "zh-TW": zhTW,
  en,
};

export const DEFAULT_LOCALE = "zh-TW";

export function resolveLocale(raw?: string | null): string {
  const cleaned = (raw ?? "").trim().replace("_", "-");
  if (cleaned && cleaned in LOCALE_BUNDLES) {
    return cleaned;
  }
  const lower = cleaned.toLowerCase();
  if (lower.startsWith("en")) return "en";
  if (lower.startsWith("zh")) return "zh-TW";
  return DEFAULT_LOCALE;
}

export function getTranslations(rawLocale?: string | null): TranslationBundle {
  return LOCALE_BUNDLES[resolveLocale(rawLocale)] ?? zhTW;
}

interface I18nContextValue {
  locale: string;
  t: TranslationBundle;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  t: zhTW,
});

export const I18nProvider: React.FC<{
  locale?: string | null;
  children: React.ReactNode;
}> = ({ locale, children }) => {
  const resolved = resolveLocale(locale);
  const value = React.useMemo<I18nContextValue>(
    () => ({
      locale: resolved,
      t: getTranslations(resolved),
    }),
    [resolved]
  );
  return React.createElement(I18nContext.Provider, { value }, children);
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export type { LocaleDescriptor, TranslationBundle };
