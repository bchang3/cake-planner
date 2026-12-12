"use client";

import Add from "@mui/icons-material/Add";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import ExpandMore from "@mui/icons-material/ExpandMore";
import UploadFile from "@mui/icons-material/UploadFile";
import ViewInAr from "@mui/icons-material/ViewInAr";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import LabeledSlider from "@/components/ui/LabeledSlider";
import type { LightParams, TopperKind } from "@/lib/server";
import { TOPPER_KINDS, topperKind, type Topper } from "@/lib/toppers";

type Props = {
  toppers: Topper[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  onAdd: (kind: TopperKind) => void;
  onChange: (t: Topper) => void;
  onRemove: (id: number) => void;
  mesh: File | null;
  onMesh: (file: File | null) => void;
  onSampleMesh: () => void;
  light: LightParams;
  onLight: (params: LightParams) => void;
  /** light direction the last render used (the estimate when auto) */
  usedLight: { azimuth: number; elevation: number } | null;
  /** what the objects will be rendered onto, e.g. "traced cake (Transfer + mixed)" */
  baseLabel: string | null;
  inserting: boolean;
  error: string | null;
  onInsert: () => void;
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

/** Step: place 3D objects on the cake and render them in, lit to match the photo. */
export default function ToppersPanel({
  toppers,
  selectedId,
  onSelect,
  onAdd,
  onChange,
  onRemove,
  mesh,
  onMesh,
  onSampleMesh,
  light,
  onLight,
  usedLight,
  baseLabel,
  inserting,
  error,
  onInsert,
}: Props) {
  const selected = toppers.find((t) => t.id === selectedId) ?? null;
  const meta = selected ? topperKind(selected.kind) : null;
  const setLight =
    <K extends keyof LightParams>(key: K) =>
    (value: LightParams[K]) =>
      onLight({ ...light, [key]: value });
  const set =
    <K extends keyof Topper>(key: K) =>
    (value: Topper[K]) =>
      selected && onChange({ ...selected, [key]: value });

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Add an object
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          {TOPPER_KINDS.map((k) => (
            <Tooltip key={k.value} title={k.info} arrow>
              <span>
                <Chip
                  icon={<Add />}
                  label={k.label}
                  variant="outlined"
                  disabled={k.value === "mesh" && !mesh}
                  onClick={() => onAdd(k.value)}
                />
              </span>
            </Tooltip>
          ))}
        </Box>
      </Box>

      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Button
          component="label"
          size="small"
          startIcon={<UploadFile />}
          sx={{ flexShrink: 0 }}
        >
          {mesh ? "Replace .obj" : "Upload .obj"}
          <input
            hidden
            type="file"
            accept=".obj"
            onChange={(e) => onMesh(e.target.files?.[0] ?? null)}
          />
        </Button>
        {!mesh && (
          <Button size="small" onClick={onSampleMesh}>
            Try sample star
          </Button>
        )}
        {mesh && (
          <Chip
            size="small"
            label={mesh.name}
            onDelete={() => onMesh(null)}
            sx={{ minWidth: 0 }}
          />
        )}
      </Stack>

      {toppers.length > 0 && (
        <Box>
          <Typography variant="caption" color="text.secondary">
            Drag objects on the cake to move them, scroll over one to resize.
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mt: 1 }}>
            {toppers.map((t, i) => (
              <Chip
                key={t.id}
                size="small"
                label={`${i + 1}. ${topperKind(t.kind).label}`}
                color={t.id === selectedId ? "primary" : "default"}
                variant={t.id === selectedId ? "filled" : "outlined"}
                onClick={() => onSelect(t.id === selectedId ? null : t.id)}
              />
            ))}
          </Box>
        </Box>
      )}

      {selected && meta && (
        <Box
          sx={{
            p: 1.5,
            borderRadius: 1,
            bgcolor: "action.hover",
          }}
        >
          <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
            <Typography variant="subtitle2" sx={{ flex: 1, fontWeight: 700 }}>
              {meta.label}
            </Typography>
            {meta.color !== null && (
              <Tooltip title="Colour" arrow>
                <Box
                  component="input"
                  type="color"
                  aria-label="Object colour"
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
            )}
            <Tooltip title="Remove object" arrow>
              <IconButton size="small" onClick={() => onRemove(selected.id)}>
                <DeleteOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
          <LabeledSlider
            label="Size"
            info="Largest dimension (a candle's height) relative to the cake photo."
            min={0.01}
            max={0.5}
            step={0.005}
            value={selected.size}
            format={(v) => `${Math.round(v * 1000) / 10}%`}
            onChange={set("size")}
          />
          <LabeledSlider
            label="Rotation"
            info="Turns the object around its vertical axis."
            min={-180}
            max={180}
            step={1}
            value={selected.rotation}
            format={(v) => `${v}°`}
            onChange={set("rotation")}
          />
        </Box>
      )}

      <Accordion
        disableGutters
        elevation={0}
        sx={{ "&::before": { display: "none" } }}
      >
        <AccordionSummary expandIcon={<ExpandMore />}>
          <Typography variant="body2">Lighting</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.5}>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={light.auto}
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
              }
              label={
                <Typography variant="body2">
                  Estimate light from photo
                </Typography>
              }
            />
            {light.auto && usedLight && (
              <Typography variant="caption" color="text.secondary">
                Estimated: light from the {side(usedLight.azimuth)} (
                {Math.round(usedLight.azimuth)}°). Turn this off to adjust it.
              </Typography>
            )}
            <LabeledSlider
              label="Light direction"
              info="Where the main light comes from: 0° = top of the photo, 90° = right."
              min={-180}
              max={180}
              step={1}
              value={light.azimuth}
              disabled={light.auto}
              format={(v) => `${v}° (${side(v)})`}
              onChange={setLight("azimuth")}
            />
            <LabeledSlider
              label="Light height"
              info="Angle of the light above the cake: lower = longer shadows."
              min={15}
              max={90}
              step={1}
              value={light.elevation}
              format={(v) => `${v}°`}
              onChange={setLight("elevation")}
            />
            <LabeledSlider
              label="Shadow softness"
              info="Size of the light: soft window light vs. a hard spotlight."
              min={0}
              max={1}
              step={0.05}
              value={light.softness}
              onChange={setLight("softness")}
            />
            <LabeledSlider
              label="Shadow strength"
              info="Differential rendering constant c: how much of the rendered shadow / glow is added to the photo."
              min={0}
              max={2}
              step={0.05}
              value={light.strength}
              onChange={setLight("strength")}
            />
            <LabeledSlider
              label="Object brightness"
              info="Scales the light estimated from the photo's white patch."
              min={0.2}
              max={3}
              step={0.05}
              value={light.brightness}
              format={(v) => `${v.toFixed(2)}x`}
              onChange={setLight("brightness")}
            />
          </Stack>
        </AccordionDetails>
      </Accordion>

      {error && <Alert severity="error">{error}</Alert>}
      <Stack spacing={0.75}>
        <Button
          variant="contained"
          startIcon={<ViewInAr />}
          disabled={!baseLabel || toppers.length === 0 || inserting}
          loading={inserting}
          loadingPosition="start"
          onClick={onInsert}
        >
          {inserting ? "Rendering…" : "Render objects"}
        </Button>
        {baseLabel && (
          <Typography variant="caption" color="text.secondary">
            Renders onto the {baseLabel}.
          </Typography>
        )}
      </Stack>
    </Stack>
  );
}
