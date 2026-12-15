export const API_ROOT = "https://opencode.ai/inference/go";
export const CHAT_URL = API_ROOT + "/openai/v1/chat/completions";
export const MODELS_URL = API_ROOT + "/v1/models";

export const CACHE_DB = "subtranslate-cache";
export const CACHE_STORE = "translations";
export const CACHE_VERSION = "v1";
export const CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const MAX_RETRIES = 2;
export const REQUEST_TIMEOUT_MS = 180_000;
