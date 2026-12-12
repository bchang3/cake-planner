"use client";

import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import FormatColorFill from "@mui/icons-material/FormatColorFill";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { FROSTING_COLORS, FROSTING_TEXTURES } from "@/components/FrostingPanel";
import type { FillPoint } from "@/lib/fills";

type Props = {
  fills: FillPoint[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  onChange: (f: FillPoint) => void;
  onRemove: (id: number) => void;
  /** while on, clicking the cake adds a fill point */
  picking: boolean;
  onPicking: (on: boolean) => void;
  hasOutline: boolean;
  /** what the fills will be applied to, e.g. "traced cake (Transfer + mixed)" */
  baseLabel: string | null;
  filling: boolean;
  error: string | null;
  onFill: () => void;
};

/** Step: click areas inside the outline and frost each in its own colour and texture. */
export default function FillPanel({
  fills,
  selectedId,
  onSelect,
  onChange,
  onRemove,
  picking,
  onPicking,
  hasOutline,
  baseLabel,
  filling,
  error,
  onFill,
}: Props) {
  const selected = fills.find((f) => f.id === selectedId) ?? null;
  const set =
    <K extends keyof FillPoint>(key: K) =>
    (value: FillPoint[K]) =>
      selected && onChange({ ...selected, [key]: value });

  return (
    <Stack spacing={2}>
      <Button
        variant={picking ? "contained" : "outlined"}
        startIcon={<FormatColorFill />}
        disabled={!baseLabel}
        onClick={() => onPicking(!picking)}
      >
        {picking ? "Click areas on the cake… (done)" : "Add fill areas"}
      </Button>
      <Typography variant="caption" color="text.secondary">
        {hasOutline
          ? "Each click fills the closed area of the outline around it; click outside the design to fill the rest of the cake."
          : "No outline yet: a click fills the whole cake top. Add a reference image to fill inside its outline."}
      </Typography>

      {fills.length > 0 && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {fills.map((f, i) => (
            <Chip
              key={f.id}
              size="small"
              label={`${i + 1}. ${FROSTING_TEXTURES.find((t) => t.value === f.texture)!.label}`}
              icon={
                <Box
                  component="span"
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    bgcolor: f.color,
                    border: 1,
                    borderColor: "divider",
                  }}
                />
              }
              color={f.id === selectedId ? "primary" : "default"}
              variant={f.id === selectedId ? "filled" : "outlined"}
              onClick={() => onSelect(f.id === selectedId ? null : f.id)}
            />
          ))}
        </Box>
      )}

      {selected && (
        <Box sx={{ p: 1.5, borderRadius: 1, bgcolor: "action.hover" }}>
          <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
            <Typography variant="subtitle2" sx={{ flex: 1, fontWeight: 700 }}>
              Fill {fills.indexOf(selected) + 1}
            </Typography>
            <Tooltip title="Remove fill" arrow>
              <IconButton size="small" onClick={() => onRemove(selected.id)}>
                <DeleteOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              gap: 1,
              alignItems: "center",
              mb: 1.5,
            }}
          >
            {FROSTING_COLORS.map((c) => (
              <Tooltip key={c.hex} title={c.name} arrow>
                <ButtonBase
                  aria-label={c.name}
                  aria-pressed={selected.color === c.hex}
                  onClick={() => set("color")(c.hex)}
                  sx={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    bgcolor: c.hex,
                    border: 2,
                    borderColor:
                      selected.color === c.hex ? "primary.main" : "divider",
                  }}
                />
              </Tooltip>
            ))}
            <Tooltip title="Custom colour" arrow>
              <Box
                component="input"
                type="color"
                aria-label="Custom fill colour"
                value={selected.color}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  set("color")(e.target.value)
                }
                sx={{
                  width: 28,
                  height: 28,
                  p: 0,
                  border: 0,
                  bgcolor: "transparent",
                  cursor: "pointer",
                }}
              />
            </Tooltip>
          </Box>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={selected.texture}
            onChange={(_, v) => v && set("texture")(v)}
            sx={{ flexWrap: "wrap" }}
          >
            {FROSTING_TEXTURES.map((t) => (
              <Tooltip key={t.value} title={t.info} arrow>
                <ToggleButton value={t.value}>{t.label}</ToggleButton>
              </Tooltip>
            ))}
          </ToggleButtonGroup>
        </Box>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      <Stack spacing={0.75}>
        <Button
          variant="contained"
          startIcon={<FormatColorFill />}
          disabled={!baseLabel || fills.length === 0 || filling}
          loading={filling}
          loadingPosition="start"
          onClick={onFill}
        >
          {filling ? "Filling…" : "Fill areas"}
        </Button>
        {baseLabel && (
          <Typography variant="caption" color="text.secondary">
            Fills the {baseLabel}.
          </Typography>
        )}
      </Stack>
    </Stack>
  );
}
