"use client";

import Box from "@mui/material/Box";
import { useEffect, useRef } from "react";
import { drawOutline, type Placement } from "@/lib/placement";

const MAX_CANVAS = 1200; // display resolution cap; the mask is rendered at full size separately

type Props = {
  cake: HTMLImageElement;
  outline: HTMLImageElement | null;
  placement: Placement;
  opacity: number;
  onChange: (p: Placement) => void;
};

/** Cake photo with the outline overlaid. Drag to move, scroll to resize. */
export default function PlacementCanvas({
  cake,
  outline,
  placement,
  opacity,
  onChange,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; start: Placement } | null>(null);
  const latest = useRef({ placement, onChange });

  useEffect(() => {
    latest.current = { placement, onChange };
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
  }, [cake, outline, placement, opacity]);

  // wheel needs a non-passive listener to stop the page scrolling
  useEffect(() => {
    const canvas = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { placement: p, onChange: change } = latest.current;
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
    if (!outline) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: placement };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const { x, y, start } = drag.current;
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
        cursor: outline ? "move" : "default",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}
