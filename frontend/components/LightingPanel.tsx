"use client";

import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import FieldLabel from "@/components/ui/FieldLabel";
import LabeledSlider from "@/components/ui/LabeledSlider";
import type { LightParams } from "@/lib/server";

type Props = {
  light: LightParams;
  onLight: (params: LightParams) => void;
  /** light direction the last render used (the estimate when auto) */
  usedLight: { azimuth: number; elevation: number } | null;
};

/** Compass name for a light azimuth (degrees clockwise from the top of the photo). */
function side(azimuth: number) {
  const names = [
    "top",
    "top right",
    "right",
    "bottom right",
    "bottom",
    "bottom left",
    "left",
    "top left",
  ];
  return names[Math.round((((azimuth % 360) + 360) % 360) / 45) % 8];
}

/** How the 3D objects are lit and shadowed. */
export default function LightingPanel({ light, onLight, usedLight }: Props) {
  const set =
    <K extends keyof LightParams>(key: K) =>
    (value: LightParams[K]) =>
      onLight({ ...light, [key]: value });

  return (
    <Stack spacing={2}>
      <Box>
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between" }}
        >
          <FieldLabel
            mb={0}
            info="Find the light direction from the photo's shading and shadows."
          >
            Estimate direction from photo
          </FieldLabel>
          <Switch
            size="small"
            edge="end"
            checked={light.auto}
            slotProps={{ input: { "aria-label": "Estimate direction from photo" } }}
            onChange={(e) =>
              onLight({
                ...light,
                auto: e.target.checked,
                // start manual mode from the last estimate
                azimuth:
                  !e.target.checked && usedLight
                    ? Math.round(usedLight.azimuth)
                    : light.azimuth,
              })
            }
          />
        </Stack>
        {light.auto && (
          <Typography variant="caption" color="text.secondary">
            {usedLight
              ? `Estimated: from the ${side(usedLight.azimuth)} (${Math.round(usedLight.azimuth)}°). Turn off to set it yourself.`
              : "Estimated when you render."}
          </Typography>
        )}
      </Box>
      {!light.auto && (
        <LabeledSlider
          label="Light direction"
          info="Where the main light comes from: 0° = top of the photo, 90° = right."
          min={-180}
          max={180}
          step={1}
          value={light.azimuth}
          format={(v) => `${v}° (${side(v)})`}
          onChange={set("azimuth")}
        />
      )}
      <LabeledSlider
        label="Light height"
        info="Angle of the light above the cake: lower = longer shadows."
        min={15}
        max={90}
        step={1}
        value={light.elevation}
        format={(v) => `${v}°`}
        onChange={set("elevation")}
      />
      <LabeledSlider
        label="Shadow softness"
        info="Size of the light: soft window light vs. a hard spotlight."
        min={0}
        max={1}
        step={0.05}
        value={light.softness}
        onChange={set("softness")}
      />
      <LabeledSlider
        label="Shadow strength"
        info="How much of the rendered shadow and glow is added to the photo."
        min={0}
        max={2}
        step={0.05}
        value={light.strength}
        onChange={set("strength")}
      />
      <LabeledSlider
        label="Object brightness"
        info="Scales the light estimated from the photo's white patch."
        min={0.2}
        max={3}
        step={0.05}
        value={light.brightness}
        format={(v) => `${v.toFixed(2)}x`}
        onChange={set("brightness")}
      />
    </Stack>
  );
}
