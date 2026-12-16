const fs = require("node:fs");
const path = require("node:path");

const pnpmRoot = path.join(process.env.MULTICA_VISUAL_WORKSPACE_ROOT ?? process.cwd(), "node_modules/.pnpm");
const interPackage = fs.readdirSync(pnpmRoot).find((name) => name.startsWith("@fontsource-variable+inter@"));
if (!interPackage) throw new Error("The workspace Inter test font is missing");
const filesDir = path.join(pnpmRoot, interPackage, "node_modules/@fontsource-variable/inter/files");
const fontFile = path.join(filesDir, "inter-latin-wght-normal.woff2");
const italicFile = path.join(filesDir, "inter-latin-wght-italic.woff2");

// Next.js reads this object by the complete Google Fonts CSS URL. A Proxy keeps
// the fixture resilient to the generated subset/axis query string while
// returning local Inter bytes instead of contacting Google Fonts.
module.exports = new Proxy({}, {
  get(_target, url) {
    if (typeof url !== "string") return undefined;
    let parsed;
    try {
      parsed = new URL(url, "https://fonts.googleapis.com");
    } catch {
      return undefined;
    }
    const familyParam = parsed.searchParams.get("family") ?? "Inter";
    const family = decodeURIComponent(familyParam.split(":")[0].replaceAll("+", " "));
    const italic = /ital/i.test(familyParam) || /ital/i.test(url);
    const file = italic ? italicFile : fontFile;
    return `@font-face { font-family: '${family}'; font-style: ${italic ? "italic" : "normal"}; font-weight: 100 900; src: url(${file}) format('woff2'); }`;
  },
});
