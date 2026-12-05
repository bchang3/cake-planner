"use client";

import Box from "@mui/material/Box";
import { useEffect, useRef } from "react";
import { drawOutline, type Placement } from "@/lib/placement";
import { drawFills, hitFill, type FillPoint } from "@/lib/fills";
import { drawToppers, hitTopper, type Topper } from "@/lib/toppers";

const MAX_CANVAS = 1200; // display resolution cap; the mask is rendered at full size separately

type Props = {
  cake: HTMLImageElement;
  outline: HTMLImageElement | null;
  placement: Placement;
  opacity: number;
  onChange: (p: Placement) => void;
  toppers: Topper[];
  selectedTopperId: number | null;
  /** light direction for the shadow hints on the markers */
  lightAzimuth: number;
  onToppers: (toppers: Topper[]) => void;
  onSelectTopper: (id: number | null) => void;
  fills: FillPoint[];
  selectedFillId: number | null;
  /** fill mode: a click adds a fill point here (fractions of the image) */
  onPickFill: ((x: number, y: number) => void) | null;
  onSelectFill: (id: number | null) => void;
};

/**
 * Cake photo with the outline and 3D object markers overlaid. Drag to move, scroll to
 * resize (an object when the pointer is over one, otherwise the outline).
 */
export default function PlacementCanvas({
  cake,
  outline,
  placement,
  opacity,
  onChange,
  toppers,
  selectedTopperId,
  lightAzimuth,
  onToppers,
  onSelectTopper,
  fills,
  selectedFillId,
  onPickFill,
  onSelectFill,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<
    | { x: number; y: number; start: Placement; topper?: undefined }
    | { x: number; y: number; topper: Topper; start?: undefined }
    | null
  >(null);
  const latest = useRef({ placement, onChange, toppers, onToppers });

  useEffect(() => {
    latest.current = { placement, onChange, toppers, onToppers };
  });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const s = Math.min(
      1,
      MAX_CANVAS / Math.max(cake.naturalWidth, cake.naturalHeight),
    );
    canvas.width = Math.round(cake.naturalWidth * s);
    canvas.height = Math.round(cake.naturalHeight * s);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(cake, 0, 0, canvas.width, canvas.height);
    if (outline) {
      ctx.globalAlpha = opacity;
      drawOutline(ctx, outline, placement, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
    drawFills(ctx, fills, selectedFillId, canvas.width, canvas.height);
    drawToppers(
      ctx,
      toppers,
      selectedTopperId,
      lightAzimuth,
      canvas.width,
      canvas.height,
    );
  }, [
    cake,
    outline,
    placement,
    opacity,
    toppers,
    selectedTopperId,
    lightAzimuth,
    fills,
    selectedFillId,
  ]);

  // wheel needs a non-passive listener to stop the page scrolling
  useEffect(() => {
    const canvas = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const {
        placement: p,
        onChange: change,
        toppers: ts,
        onToppers: setTs,
      } = latest.current;
      const rect = canvas.getBoundingClientRect();
      const hit = hitTopper(
        ts,
        ((e.clientX - rect.left) / rect.width) * canvas.width,
        ((e.clientY - rect.top) / rect.height) * canvas.height,
        canvas.width,
        canvas.height,
      );
      if (hit) {
        const size = Math.min(
          0.5,
          Math.max(0.01, hit.size * Math.exp(-e.deltaY * 0.001)),
        );
        setTs(ts.map((t) => (t.id === hit.id ? { ...t, size } : t)));
        return;
      }
      const width = Math.min(
        3,
        Math.max(0.02, p.width * Math.exp(-e.deltaY * 0.001)),
      );
      change({ ...p, width });
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const hit = hitTopper(
      toppers,
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height,
      canvas.width,
      canvas.height,
    );
    if (hit) {
      onSelectTopper(hit.id);
      canvas.setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, y: e.clientY, topper: hit };
      return;
    }
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    const fillHit = hitFill(
      fills,
      fx * canvas.width,
      fy * canvas.height,
      canvas.width,
      canvas.height,
    );
    if (fillHit) {
      onSelectFill(fillHit.id);
      return;
    }
    if (onPickFill) {
      onPickFill(fx, fy);
      return;
    }
    if (!outline) return;
    canvas.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: placement };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const { x, y, start, topper } = drag.current;
    if (topper) {
      const moved = {
        ...topper,
        cx: topper.cx + (e.clientX - x) / rect.width,
        cy: topper.cy + (e.clientY - y) / rect.height,
      };
      onToppers(toppers.map((t) => (t.id === topper.id ? moved : t)));
      return;
    }
    onChange({
      ...start,
      cx: start.cx + (e.clientX - x) / rect.width,
      cy: start.cy + (e.clientY - y) / rect.height,
    });
  };

  const onPointerUp = () => {
    drag.current = null;
  };

  return (
    <Box
      component="canvas"
      ref={canvasRef}
      sx={{
        display: "block",
        width: "100%",
        height: "auto",
        touchAction: "none",
        borderRadius: 1,
        cursor: onPickFill
          ? "crosshair"
          : outline || toppers.length
            ? "move"
            : "default",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}
