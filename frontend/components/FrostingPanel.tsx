"use client";

import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import ColorPicker from "@/components/ui/ColorPicker";
import FieldLabel from "@/components/ui/FieldLabel";
import LabeledSlider from "@/components/ui/LabeledSlider";
import TexturePicker from "@/components/ui/TexturePicker";
import { textureMeta } from "@/lib/frosting";
import type { FrostingParams } from "@/lib/server";

type Props = {
  params: FrostingParams;
  onParams: (params: FrostingParams) => void;
  /** off = the cake photo is used as it is (the switch lives in the section header) */
  enabled: boolean;
};

/** Frosting colour, texture and source photo for the plain cake (applied by Render). */
export default function FrostingPanel({ params, onParams, enabled }: Props) {
  const set =
    <K extends keyof FrostingParams>(key: K) =>
    (value: FrostingParams[K]) =>
      onParams({ ...params, [key]: value });

  if (!enabled) {
    return (
      <Typography variant="caption" color="text.secondary">
        Off: the cake photo is used as it is. Turn on to cover it in frosting
        made from a real frosted cake photo.
      </Typography>
    );
  }

  // the backend picks source photo `seed % sources`
  const sources = textureMeta(params.texture).sources;

  return (
    <Stack spacing={2}>
      <ColorPicker value={params.color} onChange={set("color")} />
      <TexturePicker value={params.texture} onChange={set("texture")} />
      <Box>
        <FieldLabel info="Which real frosted-cake photo the texture is taken from.">
          Source photo
        </FieldLabel>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={params.seed % sources}
          onChange={(_, v: number | null) => v !== null && set("seed")(v)}
          aria-label="Source photo"
        >
          {Array.from({ length: sources }, (_, i) => (
            <ToggleButton key={i} value={i}>
              {i + 1}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
      <LabeledSlider
        label="Texture depth"
        info="How strong the frosting's ridges and shadows look."
        min={0}
        max={3}
        step={0.1}
        value={params.depth}
        onChange={set("depth")}
      />
      <LabeledSlider
        label="Texture scale"
        info="Zoom into the source frosting: bigger strokes / piping."
        min={1}
        max={2}
        step={0.1}
        value={params.scale}
        format={(v) => `${v.toFixed(1)}x`}
        onChange={set("scale")}
      />
    </Stack>
  );
}
