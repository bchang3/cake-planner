"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadImage, revoke, type LoadedImage } from "@/lib/images";
import {
  STAGES,
  stageKeys,
  type PipelineInputs,
  type StageId,
  type StageStatus,
} from "@/lib/pipeline";
import { renderMask } from "@/lib/placement";
import {
  fillAreas,
  frostCake,
  insertObjects,
  traceOutline,
} from "@/lib/server";

type Light = { azimuth: number; elevation: number };
type Cached = { key: string; image: LoadedImage; light?: Light };
type Cache = Partial<Record<StageId, Cached>>;

/** Runs one step on `input` (the previous step's output). */
async function runStage(
  stage: StageId,
  input: LoadedImage,
  i: PipelineInputs,
): Promise<{ blob: Blob; light?: Light }> {
  switch (stage) {
    case "frost":
      return { blob: await frostCake(input.blob, i.frosting!) };
    case "trace": {
      const mask = await renderMask(input.img, i.outline!.img, i.placement);
      return { blob: await traceOutline(input.blob, mask, i.trace) };
    }
    case "fill": {
      const mask = i.outline
        ? await renderMask(input.img, i.outline.img, i.placement)
        : null;
      const points = i.fills.map(({ x, y, color, texture }) => ({
        x,
        y,
        color,
        texture,
      }));
      return {
        blob: await fillAreas(input.blob, mask, points, i.trace.width),
      };
    }
    case "insert": {
      const objects = i.toppers.map(
        ({ kind, cx, cy, size, rotation, color }) => ({
          kind,
          cx,
          cy,
          size,
          rotation,
          color,
        }),
      );
      const plain = i.frosting ? i.photo!.blob : null;
      const out = await insertObjects(
        input.blob,
        objects,
        i.light,
        plain,
        i.mesh,
      );
      return {
        blob: out.blob,
        light: { azimuth: out.azimuth, elevation: out.elevation },
      };
    }
  }
}

/**
 * Keeps each step's last output and works out which steps are outdated for the current
 * inputs. `render()` re-runs only those, in order; nothing is thrown away when settings change.
 */
export function usePipeline(inputs: PipelineInputs) {
  const [cache, setCache] = useState<Cache>({});
  const cacheRef = useRef<Cache>({});
  const inputsRef = useRef(inputs);
  const [running, setRunning] = useState<StageId | null>(null);
  const [error, setError] = useState<{
    stage: StageId;
    key: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    inputsRef.current = inputs;
  });

  const put = useCallback((next: Cache) => {
    cacheRef.current = next;
    setCache(next);
  }, []);

  useEffect(
    () => () => Object.values(cacheRef.current).forEach((c) => revoke(c.image)),
    [],
  );

  const keys = stageKeys(inputs);

  const status = (stage: StageId): StageStatus => {
    const key = keys[stage];
    if (!key) return "skip";
    if (running === stage) return "running";
    if (error?.stage === stage && error.key === key) return "error";
    const c = cache[stage];
    if (!c) return "todo";
    return c.key === key ? "fresh" : "outdated";
  };
  const statuses = Object.fromEntries(
    STAGES.map((s) => [s, status(s)]),
  ) as Record<StageId, StageStatus>;
  const pending = STAGES.filter((s) =>
    ["todo", "outdated", "error"].includes(statuses[s]),
  );

  const render = useCallback(async () => {
    const snap = inputsRef.current;
    if (!snap.photo) return false;
    const plan = stageKeys(snap);
    let current: LoadedImage = snap.photo;
    setError(null);
    try {
      for (const stage of STAGES) {
        const key = plan[stage];
        if (!key) continue;
        const hit = cacheRef.current[stage];
        if (hit?.key === key) {
          current = hit.image;
          continue;
        }
        setRunning(stage);
        try {
          const out = await runStage(stage, current, snap);
          const image = await loadImage(out.blob);
          revoke(cacheRef.current[stage]?.image);
          put({ ...cacheRef.current, [stage]: { key, image, light: out.light } });
          current = image;
        } catch (e) {
          setError({
            stage,
            key,
            message: e instanceof Error ? e.message : String(e),
          });
          return false;
        }
      }
      return true;
    } finally {
      setRunning(null);
    }
  }, [put]);

  /** Drop every cached result (e.g. a new cake photo makes them meaningless). */
  const reset = useCallback(() => {
    Object.values(cacheRef.current).forEach((c) => revoke(c.image));
    put({});
    setError(null);
  }, [put]);

  /** Last output of a step (current or outdated), ignoring steps that are now skipped. */
  const output = (stage: StageId) =>
    keys[stage] ? (cache[stage]?.image ?? null) : null;

  return {
    statuses,
    pending,
    running,
    error,
    render,
    reset,
    output,
    light: cache.insert?.light ?? null,
  };
}
