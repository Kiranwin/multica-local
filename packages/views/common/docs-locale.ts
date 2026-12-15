// Docs-site path prefix for a UI language. English docs are prefix-less;
// Simplified Chinese docs live under `/docs/zh/`.
export function docsLocalePrefix(language?: string): string {
  if (language?.startsWith("zh")) return "/zh";
  return "";
}
