import type { BlockPayload } from "../types";

export interface PortRecord {
  controllers: Map<string, AbortController>;
}

export interface InternalBlock extends BlockPayload {
  cached?: boolean;
}
