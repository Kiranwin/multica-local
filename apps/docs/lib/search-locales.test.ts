// @vitest-environment node
import { describe, expect, it } from "vitest";
import { i18n } from "./i18n";
import { searchLocaleMap, tokenizeCJK } from "./search-locales";

describe("searchLocaleMap", () => {
  it("covers every Chinese locale declared in i18n with the character-level tokenizer", () => {
    // Latin-script locales can use Orama's default tokenizer; every Chinese
    // locale needs the CJK one or search returns nothing for Han text.
    const chinese = i18n.languages.filter((lang) => lang.startsWith("zh"));
    expect(chinese).toEqual(["zh"]);
    expect(searchLocaleMap.zh.components.tokenizer.tokenize).toBe(tokenizeCJK);
  });
});

describe("tokenizeCJK", () => {
  it("splits Han characters and keeps Romanized terms whole", () => {
    expect(tokenizeCJK("用 Claude Code 執行")).toEqual(["用", "claude", "code", "執", "行"]);
    expect(tokenizeCJK("建立 AI 代理")).toEqual(["建", "立", "ai", "代", "理"]);
  });
});
