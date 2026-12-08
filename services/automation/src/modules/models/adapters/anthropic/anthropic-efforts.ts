// How much thinking the model does before it answers. Its own file, so the
// configuration can list the values without loading the SDK.
export const anthropicEfforts = ["low", "medium", "high", "xhigh", "max"] as const;

export type AnthropicEffort = (typeof anthropicEfforts)[number];
