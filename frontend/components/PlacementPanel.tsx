"use client";

import RestartAlt from "@mui/icons-material/RestartAlt";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import LabeledSlider from "@/components/ui/LabeledSlider";
import { DEFAULT_PLACEMENT, type Placement } from "@/lib/placement";

type Props = {
  placement: Placement;
  opacity: number;
  onPlacement: (p: Placement) => void;
  onOpacity: (opacity: number) => void;
};

/** Step 3: size / rotation / overlay opacity (position is set by dragging on the canvas). */
export default function PlacementPanel({
  placement,
  opacity,
  onPlacement,
  onOpacity,
}: Props) {
  return (
    <Stack spacing={2}>
      <Typography variant="caption" color="text.secondary">
        Drag on the cake to move, scroll to resize.
      </Typography>
      <LabeledSlider
        label="Size"
        min={0.05}
        max={1.5}
        step={0.01}
        value={placement.width}
        format={(v) => `${Math.round(v * 100)}%`}
        onChange={(width) => onPlacement({ ...placement, width })}
      />
      <LabeledSlider
        label="Rotation"
        min={-180}
        max={180}
        step={1}
        value={placement.rotation}
        format={(v) => `${v}°`}
        onChange={(rotation) => onPlacement({ ...placement, rotation })}
      />
      <LabeledSlider
        label="Overlay opacity"
        min={0.1}
        max={1}
        step={0.05}
        value={opacity}
        format={(v) => `${Math.round(v * 100)}%`}
        onChange={onOpacity}
      />
      <Button
        size="small"
        variant="text"
        startIcon={<RestartAlt />}
        onClick={() => onPlacement(DEFAULT_PLACEMENT)}
        sx={{ alignSelf: "flex-start" }}
      >
        Reset placement
      </Button>
    </Stack>
  );
}
