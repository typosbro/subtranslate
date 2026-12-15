(function (root) {
  "use strict";

  const CACHE_VERSION = 1;

  function numberOrNull(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function normalizeModel(raw) {
    if (!raw || typeof raw !== "object" || !raw.id) return null;

    const go = raw.go && typeof raw.go === "object" ? raw.go : {};
    const monthly = go.monthly_usage && typeof go.monthly_usage === "object" ? go.monthly_usage : {};
    const goMonthly = numberOrNull(monthly.go);
    const type = typeof raw.type === "string" ? raw.type : "chat";
    const inputModalities =
      raw.modalities && Array.isArray(raw.modalities.input) ? raw.modalities.input : [];

    return {
      id: String(raw.id),
      name: String(raw.name || raw.id),
      description: typeof raw.description === "string" ? raw.description : "",
      type,
      family: typeof raw.family === "string" ? raw.family : "",
      context: numberOrNull(raw.limit && raw.limit.context),
      maxOutput: numberOrNull(raw.limit && raw.limit.output),
      inputPrice: numberOrNull(raw.cost && raw.cost.text && raw.cost.text.input && raw.cost.text.input.price),
      outputPrice: numberOrNull(raw.cost && raw.cost.text && raw.cost.text.output && raw.cost.text.output.price),
      goMonthly,
      featured: !!go.featured,
      limitedRegions: !!go.limited_regions,
      training: !!go.training,
      zdr: !!go.zdr,
      vision: inputModalities.some((modality) =>
        String(modality).toLowerCase().startsWith("image")
      ),
      reasoning: !!(raw.capabilities && raw.capabilities.reasoning && raw.capabilities.reasoning.supported),
      structuredOutput: !!(raw.capabilities && raw.capabilities.structured_output),
      temperature: !!(raw.capabilities && raw.capabilities.temperature),
      released: raw.release_date || null,
      updated: raw.last_updated || null,
      cacheVersion: CACHE_VERSION
    };
  }

  function normalizeModels(payload) {
    const list = Array.isArray(payload)
      ? payload
      : payload && Array.isArray(payload.data)
        ? payload.data
        : payload && Array.isArray(payload.models)
          ? payload.models
          : [];

    const byId = new Map();
    for (const raw of list) {
      const model = normalizeModel(raw);
      if (!model) continue;

      // Embedding / decision / image models are not chat models.
      if (model.type && model.type !== "chat") continue;

      // Free / contributor chat models only work inside OpenCode itself; API keys
      // get HTTP 403. Usable Go models always carry a positive monthly allowance.
      if (model.goMonthly == null || model.goMonthly <= 0) continue;

      byId.set(model.id, model);
    }

    return [...byId.values()].sort(compareModels);
  }

  function compareModels(a, b) {
    const aOut = a.outputPrice == null ? Infinity : a.outputPrice;
    const bOut = b.outputPrice == null ? Infinity : b.outputPrice;
    if (aOut !== bOut) return aOut - bOut;

    const aIn = a.inputPrice == null ? Infinity : a.inputPrice;
    const bIn = b.inputPrice == null ? Infinity : b.inputPrice;
    if (aIn !== bIn) return aIn - bIn;

    return a.name.localeCompare(b.name);
  }

  function isCheap(model) {
    return model && model.outputPrice != null && model.outputPrice <= 0.6;
  }

  function formatPrice(value) {
    if (value == null) return "—";
    if (value === 0) return "free";
    if (value < 0.01) return "$" + value.toFixed(4);
    return "$" + value.toFixed(2);
  }

  function formatContext(tokens) {
    if (!tokens) return "—";
    if (tokens >= 1000000) {
      const millions = tokens / 1000000;
      return (Number.isInteger(millions) ? millions : millions.toFixed(1)) + "M ctx";
    }
    if (tokens >= 1000) return Math.round(tokens / 1000) + "K ctx";
    return tokens + " ctx";
  }

  function shortSummary(model) {
    if (!model) return "";
    const bits = [];
    if (model.inputPrice != null || model.outputPrice != null) {
      bits.push(formatPrice(model.inputPrice) + " in / " + formatPrice(model.outputPrice) + " out");
    }
    if (model.context) bits.push(formatContext(model.context));
    return bits.join(" · ");
  }

  root.SubtranslateModels = {
    normalizeModels,
    normalizeModel,
    compareModels,
    isCheap,
    formatPrice,
    formatContext,
    shortSummary
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
