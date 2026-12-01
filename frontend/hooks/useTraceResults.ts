"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadImage, revoke, type LoadedImage } from "@/lib/images";
import { renderMask, type Placement } from "@/lib/placement";
import { traceOutline, type TraceMethod, type TraceParams } from "@/lib/server";

type Results = Partial<Record<TraceMethod, LoadedImage>>;

/** Runs /trace and keeps the latest result per method, so methods can be compared side by side. */
export function useTraceResults() {
  const [results, setResults] = useState<Results>({});
  const [tracing, setTracing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Results>({});

  const update = useCallback((next: Results) => {
    current.current = next;
    setResults(next);
  }, []);

  const run = useCallback(
    async (cake: LoadedImage, outline: LoadedImage, placement: Placement, params: TraceParams) => {
      setTracing(true);
      setError(null);
      try {
        const mask = await renderMask(cake.img, outline.img, placement);
        const loaded = await loadImage(await traceOutline(cake.blob, mask, params));
        revoke(current.current[params.method]);
        update({ ...current.current, [params.method]: loaded });
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        setTracing(false);
      }
    },
    [update],
  );

  const clear = useCallback(() => {
    Object.values(current.current).forEach(revoke);
    update({});
  }, [update]);

  useEffect(() => () => Object.values(current.current).forEach(revoke), []);

  return { results, tracing, error, run, clear };
}
