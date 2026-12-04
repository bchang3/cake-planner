"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import LabeledSlider from "@/components/ui/LabeledSlider";
import type { FrostingParams, FrostingTexture } from "@/lib/server";

export const FROSTING_COLORS: { name: string; hex: string }[] = [
  { name: "Vanilla", hex: "#fff1c9" },
  { name: "White", hex: "#fbfaf7" },
  { name: "Strawberry", hex: "#f6c1d0" },
  { name: "Chocolate", hex: "#6b3e26" },
  { name: "Mint", hex: "#bfe3c0" },
  { name: "Lemon", hex: "#fbe77a" },
  { name: "Blueberry", hex: "#9fb4e8" },
  { name: "Lavender", hex: "#cdb6e6" },
];

const TEXTURES: { value: FrostingTexture; label: string; info: string }[] = [
  { value: "smooth", label: "Smooth", info: "Fondant-like, almost flat." },
  { value: "buttercream", label: "Buttercream", info: "Spatula strokes." },
  { value: "swirl", label: "Swirl", info: "Spiral from the centre." },
  { value: "ruffle", label: "Ruffle", info: "Concentric piped rings." },
  { value: "rustic", label: "Rustic", info: "Rough, uneven surface." },
];

type Props = {
  params: FrostingParams;
  onParams: (params: FrostingParams) => void;
  hasCake: boolean;
  frosted: boolean;
  frosting: boolean;
  error: string | null;
  onApply: () => void;
  onShuffle: () => void;
  onRemove: () => void;
};

/** Step: pick a frosting colour + texture and apply it to the plain cake photo. */
export default function FrostingPanel({
  params,
  onParams,
  hasCake,
  frosted,
  frosting,
  error,
  onApply,
  onShuffle,
  onRemove,
}: Props) {
  const set =
    <K extends keyof FrostingParams>(key: K) =>
    (value: FrostingParams[K]) =>
      onParams({ ...params, [key]: value });

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Colour
        </Typography>
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1,
            alignItems: "center",
          }}
        >
          {FROSTING_COLORS.map((c) => (
            <Tooltip key={c.hex} title={c.name} arrow>
              <ButtonBase
                aria-label={c.name}
                aria-pressed={params.color === c.hex}
                onClick={() => set("color")(c.hex)}
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  bgcolor: c.hex,
                  border: 2,
                  borderColor:
                    params.color === c.hex ? "primary.main" : "divider",
                  boxShadow: params.color === c.hex ? 2 : 0,
                }}
              />
            </Tooltip>
          ))}
          <Tooltip title="Custom colour" arrow>
            <Box
              component="input"
              type="color"
              aria-label="Custom colour"
              value={params.color}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                set("color")(e.target.value)
              }
              sx={{
                width: 32,
                height: 32,
                p: 0,
                border: 0,
                bgcolor: "transparent",
                cursor: "pointer",
              }}
            />
          </Tooltip>
        </Box>
      </Box>

      <Box>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Texture
        </Typography>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={params.texture}
          onChange={(_, v) => v && set("texture")(v)}
          sx={{ flexWrap: "wrap" }}
        >
          {TEXTURES.map((t) => (
            <Tooltip key={t.value} title={t.info} arrow>
              <ToggleButton value={t.value}>{t.label}</ToggleButton>
            </Tooltip>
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
      <TextField
        select
        size="small"
        label="Edge blend"
        value={params.blend}
        onChange={(e) =>
          set("blend")(e.target.value as FrostingParams["blend"])
        }
      >
        <MenuItem value="alpha">Soft matte</MenuItem>
        <MenuItem value="mixed">Mixed gradients (Poisson)</MenuItem>
      </TextField>

      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" spacing={1}>
        <Button
          variant="contained"
          disabled={!hasCake || frosting}
          onClick={onApply}
        >
          {frosting
            ? "Frosting…"
            : frosted
              ? "Re-apply frosting"
              : "Apply frosting"}
        </Button>
        <Tooltip title="Use a different real cake photo for this texture" arrow>
          <span>
            <Button disabled={!hasCake || frosting} onClick={onShuffle}>
              Shuffle
            </Button>
          </span>
        </Tooltip>
        {frosted && (
          <Button onClick={onRemove} disabled={frosting}>
            Remove
          </Button>
        )}
      </Stack>
    </Stack>
  );
}
