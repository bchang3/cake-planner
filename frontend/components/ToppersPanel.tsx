"use client";

import Add from "@mui/icons-material/Add";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import UploadFile from "@mui/icons-material/UploadFile";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ColorPicker from "@/components/ui/ColorPicker";
import FieldLabel from "@/components/ui/FieldLabel";
import ItemCard from "@/components/ui/ItemCard";
import LabeledSlider from "@/components/ui/LabeledSlider";
import type { TopperKind } from "@/lib/server";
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
};

/** Place 3D objects on the cake (rendered in by Render; lighting is in LightingPanel). */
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
}: Props) {
  const selected = toppers.find((t) => t.id === selectedId) ?? null;
  const meta = selected ? topperKind(selected.kind) : null;
  const set =
    <K extends keyof Topper>(key: K) =>
    (value: Topper[K]) =>
      selected && onChange({ ...selected, [key]: value });

  // the custom kind is only offered once a model is loaded
  const kinds = TOPPER_KINDS.filter((k) => k.value !== "mesh" || mesh);

  return (
    <Stack spacing={2}>
      <Box>
        <FieldLabel>Add an object</FieldLabel>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {kinds.map((k) => (
            <Tooltip key={k.value} title={k.info} arrow>
              <Chip
                icon={<Add />}
                label={k.value === "mesh" ? mesh!.name : k.label}
                variant="outlined"
                onClick={() => onAdd(k.value)}
                onDelete={k.value === "mesh" ? () => onMesh(null) : undefined}
              />
            </Tooltip>
          ))}
        </Box>
      </Box>

      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Button component="label" size="small" startIcon={<UploadFile />}>
          {mesh ? "Replace .obj model" : "Upload .obj model"}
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
      </Stack>

      {toppers.length > 0 && (
        <Box>
          <FieldLabel>On the cake</FieldLabel>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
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
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 1 }}
          >
            Drag objects on the cake to move them, scroll over one to resize.
          </Typography>
        </Box>
      )}

      {selected && meta && (
        <ItemCard
          title={`${toppers.indexOf(selected) + 1}. ${meta.label}`}
          actions={
            <Tooltip title="Remove object" arrow>
              <IconButton size="small" onClick={() => onRemove(selected.id)}>
                <DeleteOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
          }
        >
          {meta.color !== null && (
            <ColorPicker value={selected.color} onChange={set("color")} />
          )}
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
        </ItemCard>
      )}
    </Stack>
  );
}
