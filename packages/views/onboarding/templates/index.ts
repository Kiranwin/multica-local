import { matchLocale, type SupportedLocale } from "@multica/core/i18n";

import {
  INSTALL_RUNTIME_ISSUE_TITLE,
  INSTALL_RUNTIME_ISSUE_BODY,
  type InstallRuntimeIssueLang,
} from "./install-runtime-issue";
export {
  INSTALL_RUNTIME_ISSUE_TITLE,
  INSTALL_RUNTIME_ISSUE_BODY,
  type InstallRuntimeIssueLang,
};
export {
  getMikaOnboarding,
  type MikaContentLang,
  type MikaOnboardingDefinition,
} from "./mika";
type ContentLang = "en" | "zh";

const CONTENT_LANG_BY_LOCALE: Record<SupportedLocale, ContentLang> = {
  en: "en",
  "zh-Hans": "zh",
};

/**
 * Pick persisted onboarding content for the given user language. Maps
 * supported BCP-47 prefixes to the matching variant; everything else falls
 * back to English. Mirrors the locale picker used by the frontend i18n layer.
 */
export function pickContentLang(
  language: string | null | undefined,
): ContentLang {
  return CONTENT_LANG_BY_LOCALE[matchLocale(language ? [language] : [])];
}

// The setup guide is static frontend copy, so its translations are independent
// of Mika's kickoff languages. Keep this exhaustive: adding a SupportedLocale
// must decide which guide that locale gets.
const INSTALL_RUNTIME_ISSUE_LANG_BY_LOCALE: Record<
  SupportedLocale,
  InstallRuntimeIssueLang
> = {
  en: "en",
  "zh-Hans": "zh",
};

export function getInstallRuntimeIssue(language: string | null | undefined) {
  const contentLang =
    INSTALL_RUNTIME_ISSUE_LANG_BY_LOCALE[
      matchLocale(language ? [language] : [])
    ];
  return {
    title: INSTALL_RUNTIME_ISSUE_TITLE[contentLang],
    description: INSTALL_RUNTIME_ISSUE_BODY[contentLang],
  };
}
