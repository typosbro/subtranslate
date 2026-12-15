import {
  formatContext,
  formatPrice,
  isCheap,
  type Model
} from "../lib/models";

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

export function defaultTargetLang(): string {
  const ui = String(
    browser.i18n.getUILanguage() || navigator.language || "en"
  ).toLowerCase();

  if (ui.startsWith("zh-tw") || ui.startsWith("zh-hk") || ui.startsWith("zh-hant")) {
    return "zh-TW";
  }
  if (ui.startsWith("zh")) return "zh-CN";

  const normalized = normalizeTargetLang(ui);
  return normalized || "en";
}

export function pickDefaultModel(
  models: Model[],
  current: string | undefined
): string {
  if (!models.length) return "";

  if (current && models.some((model) => model.id === current)) return current;

  const preferred = models.find((model) => model.id === "hy4-flash");
  if (preferred) return preferred.id;

  const cheap = models.find((model) => isCheap(model));
  const fallback = cheap ?? models[0];
  return fallback ? fallback.id : "";
}

export function getModel(models: Model[], id: string): Model | null {
  return models.find((model) => model.id === id) ?? null;
}

export function modelOptionLabel(model: Model | null): string {
  if (!model) return "";
  const cheap = isCheap(model) ? "★ " : "";
  const price =
    model.inputPrice != null || model.outputPrice != null
      ? formatPrice(model.inputPrice) +
        " / " +
        formatPrice(model.outputPrice) +
        " per 1M"
      : "price n/a";
  return cheap + model.name + " — " + price;
}

export function modelMeta(model: Model | null): string {
  if (!model) return "";
  const bits: string[] = [];
  if (model.inputPrice != null || model.outputPrice != null) {
    bits.push(
      formatPrice(model.inputPrice) +
        " input / " +
        formatPrice(model.outputPrice) +
        " output per 1M tokens"
    );
  }
  if (model.context) bits.push(formatContext(model.context));
  if (model.goMonthly != null) bits.push("$" + model.goMonthly + "/mo Go allowance");
  if (model.reasoning) bits.push("reasoning-capable");
  if (model.vision) bits.push("image input");
  if (model.training) bits.push("trains on data");
  else if (model.zdr) bits.push("ZDR");
  if (/contributor/i.test(model.id) || /contributor/i.test(model.name)) {
    bits.push("contributor data terms");
  }
  if (model.limitedRegions) bits.push("limited regions");
  return bits.join(" · ");
}

export function formatTimestamp(timestamp: number | null | undefined): string {
  if (!timestamp) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(timestamp));
  } catch {
    return "";
  }
}
