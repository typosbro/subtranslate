import {
  isRecord,
  type ContentRequest,
  type PortEvent
} from "../types";

export function asContentRequest(message: unknown): ContentRequest | null {
  if (!isRecord(message) || typeof message.type !== "string") return null;

  switch (message.type) {
    case "ping":
      return { type: "ping" };
    case "getStatus":
      return { type: "getStatus" };
    case "toggle":
      return { type: "toggle" };
    case "start":
      return { type: "start" };
    case "stop":
      return { type: "stop" };
    case "retry":
      return typeof message.id === "number"
        ? ({ type: "retry", id: message.id } satisfies ContentRequest)
        : null;
    case "translateSelection":
      return {
        type: "translateSelection",
        text: typeof message.text === "string" ? message.text : ""
      };
    case "translateImage":
      return {
        type: "translateImage",
        srcUrl: typeof message.srcUrl === "string" ? message.srcUrl : ""
      };
    case "closePanel":
      return { type: "closePanel" };
    default:
      return null;
  }
}

export function isPortEvent(message: unknown): message is PortEvent {
  if (!isRecord(message) || typeof message.type !== "string") return false;
  if (typeof message.requestId !== "string") return false;

  switch (message.type) {
    case "translation":
      return typeof message.id === "number" && typeof message.text === "string";
    case "missing":
      return (
        Array.isArray(message.ids) &&
        message.ids.every((id) => typeof id === "number")
      );
    case "batchDone":
      return true;
    case "batchError":
      return typeof message.error === "string";
    default:
      return false;
  }
}
