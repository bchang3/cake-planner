import type { FillPoint } from "@/lib/fills";
import type { LoadedImage } from "@/lib/images";
import type { Placement } from "@/lib/placement";
import type { FrostingParams, LightParams, TraceParams } from "@/lib/server";
import type { Topper } from "@/lib/toppers";

/**
 * The cake is rendered as a chain of steps, each working on the previous step's output:
 *   photo -> frost -> trace -> fill -> insert
 * A step with nothing to do (no frosting, no outline, no fills, no objects) is skipped and
 * passes its input through. Every step's output is cached with a key made of its input and
 * its own settings, so editing an earlier step marks the later ones outdated instead of
 * erasing them, and Render re-runs only what changed.
 */
export const STAGES = ["frost", "trace", "fill", "insert"] as const;
export type StageId = (typeof STAGES)[number];

export const STAGE_META: Record<
  StageId,
  { label: string; result: string; running: string }
> = {
  frost: {
    label: "Frosting",
    result: "Frosted",
    running: "Frosting the cake… a few seconds",
  },
  trace: {
    label: "Trace",
    result: "Traced",
    running: "Tracing the outline… this can take ~10s",
  },
  fill: { label: "Fill", result: "Filled", running: "Filling areas…" },
  insert: {
    label: "3D objects",
    result: "3D objects",
    running: "Rendering objects… a few seconds",
  },
};

/** Everything the rendered cake depends on. */
export type PipelineInputs = {
  photo: LoadedImage | null;
  frosting: FrostingParams | null; // null = frosting off
  outline: LoadedImage | null;
  placement: Placement;
  trace: TraceParams;
  fills: FillPoint[];
  toppers: Topper[];
  light: LightParams;
  mesh: File | null;
};

/**
 * skip: nothing to do · todo: never rendered · fresh: cached and current ·
 * outdated: cached for older settings · running · error: the last attempt failed
 */
export type StageStatus =
  "skip" | "todo" | "fresh" | "outdated" | "running" | "error";

const ids = new WeakMap<object, number>();
let nextId = 1;
/** Stable id per Blob/File object, so cache keys don't have to hash image bytes. */
function idOf(o: object | null | undefined) {
  if (!o) return null;
  if (!ids.has(o)) ids.set(o, nextId++);
  return ids.get(o)!;
}

/** Cache key per step (null = skipped). Each key includes the upstream output's key. */
export function stageKeys(i: PipelineInputs): Record<StageId, string | null> {
  const photo = `photo:${idOf(i.photo?.blob)}`;
  const frost = i.frosting
    ? JSON.stringify([photo, i.frosting])
    : null;
  const afterFrost = frost ?? photo;

  const mask = i.outline ? [idOf(i.outline.blob), i.placement] : null;
  const trace = i.outline
    ? JSON.stringify([afterFrost, mask, i.trace])
    : null;
  const afterTrace = trace ?? afterFrost;

  const fill = i.fills.length
    ? JSON.stringify([
        afterTrace,
        mask,
        i.trace.width,
        i.fills.map(({ x, y, color, texture }) => [x, y, color, texture]),
      ])
    : null;
  const afterFill = fill ?? afterTrace;

  const insert = i.toppers.length
    ? JSON.stringify([
        afterFill,
        // the plain photo is sent to estimate the light when the cake is frosted
        i.frosting ? idOf(i.photo?.blob) : null,
        i.toppers.map(({ kind, cx, cy, size, rotation, color }) => [
          kind,
          cx,
          cy,
          size,
          rotation,
          color,
        ]),
        i.light,
        idOf(i.mesh),
      ])
    : null;

  return { frost, trace, fill, insert };
}
