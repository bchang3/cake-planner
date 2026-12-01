import type { TraceMethod } from "@/lib/server";

export const TRACE_METHODS: {
  value: TraceMethod;
  label: string;
  description: string;
}[] = [
  {
    value: "transfer+mixed",
    label: "Transfer + mixed",
    description:
      "Groove built from frosting patches (P2), blended with mixed gradients (P3).",
  },
  {
    value: "transfer",
    label: "Texture transfer",
    description:
      "Groove built from frosting patches (P2), pasted with a soft matte.",
  },
  {
    value: "mixed",
    label: "Mixed gradients",
    description:
      "Shaded groove blended with mixed gradients (P3); no texture synthesis.",
  },
];

export const methodLabel = (m: TraceMethod) =>
  TRACE_METHODS.find((t) => t.value === m)!.label;

/** Whether the method runs texture transfer (and so uses the patch parameters). */
export const usesTransfer = (m: TraceMethod) => m !== "mixed";
