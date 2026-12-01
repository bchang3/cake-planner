import type { TraceMethod } from "@/lib/server";

export const TRACE_METHODS: {
  value: TraceMethod;
  label: string;
  description: string;
  /** Longer explanation shown under the tabs when that method's result is selected. */
  explanation: string;
}[] = [
  {
    value: "transfer+mixed",
    label: "Transfer + mixed",
    description:
      "Groove built from frosting patches, blended with mixed gradients.",
    explanation:
      "Builds the groove from patches of the cake's own surface using texture transfer, then blends it in with mixed gradients so the edges stay crisp and the surrounding texture shows through.",
  },
  {
    value: "transfer",
    label: "Texture transfer",
    description:
      "Groove built from frosting patches, pasted with a soft matte.",
    explanation:
      "Builds the groove from patches of the cake's own surface using texture transfer, then pastes it on with a soft-edged mask.",
  },
  {
    value: "mixed",
    label: "Mixed gradients",
    description:
      "Shaded groove blended with mixed gradients; no texture synthesis.",
    explanation:
      "Darkens the cake along the outline and blends it in with mixed gradients, keeping whichever edge is stronger. Fastest option, with no texture synthesis.",
  },
];

export const methodLabel = (m: TraceMethod) =>
  TRACE_METHODS.find((t) => t.value === m)!.label;

/** Whether the method runs texture transfer (and so uses the patch parameters). */
export const usesTransfer = (m: TraceMethod) => m !== "mixed";
