import {
  formatContext,
  formatPrice,
  isCheap,
  type Model
} from "../lib/models";
import {
  LANGS,
  defaultTargetLang as defaultTargetLangForLocale,
  languageName,
  normalizeTargetLang
} from "../lib/languages";

export { LANGS, languageName, normalizeTargetLang };

export function defaultTargetLang(): string {
  return defaultTargetLangForLocale(
    browser.i18n.getUILanguage() || navigator.language
  );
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
