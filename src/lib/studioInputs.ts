// Shallow compatibility facade over the modular Studio core under `src/lib/studio/`.
export const BOF3_EMBED_PROTOCOL_MESSAGES = [
  "bof3:ready",
  "bof3:preview",
  "bof3:live",
  "bof3:live-state",
  "bof3:mount-inputs",
  "bof3:stage-scene",
  "bof3:apply-settings",
  "bof3:read-range",
  "bof3:play-slice",
  "bof3:load-state",
  "bof3:unload-state",
  "bof3:telemetry",
] as const;

export type Bof3EmbedProtocolMessageType = (typeof BOF3_EMBED_PROTOCOL_MESSAGES)[number];

export * from "./studio/types.ts";
export * from "./studio/discovery.ts";
export * from "./studio/protocol.ts";
export * from "./studio/streamHost.ts";
