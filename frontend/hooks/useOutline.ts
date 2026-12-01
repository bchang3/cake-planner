"use client";

import { useEffect, useState } from "react";
import { useLoadedImage } from "@/hooks/useLoadedImage";
import { extractOutline, type EdgeParams, type OutlineMode } from "@/lib/server";

const DEBOUNCE_MS = 300;

/** Re-runs edge detection (debounced) whenever the reference image or edge parameters change. */
export function useOutline(reference: Blob | null, params: EdgeParams) {
  const [outline, setOutline] = useLoadedImage();
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedMode, setUsedMode] = useState<Exclude<OutlineMode, "auto"> | null>(null);

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setDetecting(true);
      try {
        const { blob, mode } = await extractOutline(reference, params);
        if (cancelled) return;
        await setOutline(blob);
        setUsedMode(mode);
        setError(null);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setDetecting(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [reference, params, setOutline]);

  return { outline, usedMode, detecting, error };
}
