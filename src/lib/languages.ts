export interface Language {
  code: string;
  name: string;
}

export const LANGS: readonly Language[] = [
  { code: "en", name: "English" },
  { code: "zh-CN", name: "Simplified Chinese" },
  { code: "zh-TW", name: "Traditional Chinese" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "pt", name: "Portuguese" },
  { code: "ru", name: "Russian" },
  { code: "ar", name: "Arabic" },
  { code: "hi", name: "Hindi" },
  { code: "it", name: "Italian" },
  { code: "nl", name: "Dutch" },
  { code: "tr", name: "Turkish" },
  { code: "vi", name: "Vietnamese" },
  { code: "th", name: "Thai" },
  { code: "id", name: "Indonesian" },
  { code: "pl", name: "Polish" },
  { code: "uk", name: "Ukrainian" },
  { code: "sv", name: "Swedish" },
  { code: "da", name: "Danish" },
  { code: "no", name: "Norwegian" },
  { code: "fi", name: "Finnish" },
  { code: "cs", name: "Czech" },
  { code: "el", name: "Greek" },
  { code: "he", name: "Hebrew" },
  { code: "hu", name: "Hungarian" },
  { code: "ro", name: "Romanian" },
  { code: "bg", name: "Bulgarian" },
  { code: "sk", name: "Slovak" },
  { code: "sl", name: "Slovenian" },
  { code: "hr", name: "Croatian" },
  { code: "sr", name: "Serbian" },
  { code: "lt", name: "Lithuanian" },
  { code: "lv", name: "Latvian" },
  { code: "et", name: "Estonian" }
];

const NAME_BY_CODE = new Map(LANGS.map((lang) => [lang.code, lang.name]));

export function languageName(code: string): string {
  return NAME_BY_CODE.get(code) || code || "";
}

export function normalizeTargetLang(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) return "";

  const lower = raw.toLowerCase();
  if (lower === "zh" || lower === "zh-cn" || lower === "zh-hans") return "zh-CN";
  if (lower === "zh-tw" || lower === "zh-hk" || lower === "zh-hant") return "zh-TW";
  if (lower === "pt-br" || lower === "pt-pt") return "pt";
  if (lower === "en-us" || lower === "en-gb") return "en";

  const base = lower.split("-")[0] ?? "";
  const exact = LANGS.find((lang) => lang.code.toLowerCase() === lower);
  if (exact) return exact.code;

  const byBase = LANGS.find((lang) => lang.code.toLowerCase() === base);
  return byBase ? byBase.code : "";
}

export function defaultTargetLang(uiLanguage: string): string {
  const ui = String(uiLanguage || "en").toLowerCase();

  if (
    ui.startsWith("zh-tw") ||
    ui.startsWith("zh-hk") ||
    ui.startsWith("zh-hant")
  ) {
    return "zh-TW";
  }
  if (ui.startsWith("zh")) return "zh-CN";

  return normalizeTargetLang(ui) || "en";
}
