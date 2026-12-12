"use client";

import Check from "@mui/icons-material/Check";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import FormatColorFill from "@mui/icons-material/FormatColorFill";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ColorPicker from "@/components/ui/ColorPicker";
import ItemCard from "@/components/ui/ItemCard";
import TexturePicker from "@/components/ui/TexturePicker";
import type { FillPoint } from "@/lib/fills";
import { textureMeta } from "@/lib/frosting";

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
  /** no cake photo yet */
  disabled: boolean;
};

/** Click areas inside the outline and frost each in its own colour and texture (applied by Render). */
export default function FillPanel({
  fills,
  selectedId,
  onSelect,
  onChange,
  onRemove,
  picking,
  onPicking,
  hasOutline,
  disabled,
}: Props) {
  const selected = fills.find((f) => f.id === selectedId) ?? null;
  const set =
    <K extends keyof FillPoint>(key: K) =>
    (value: FillPoint[K]) =>
      selected && onChange({ ...selected, [key]: value });

  return (
    <Stack spacing={2}>
      <Typography variant="caption" color="text.secondary">
        {hasOutline
          ? "Click inside a closed part of the outline to fill it. Click outside the design to fill the rest of the cake."
          : "No outline yet: a click fills the whole cake top."}
      </Typography>
      <Button
        variant={picking ? "contained" : "outlined"}
        startIcon={picking ? <Check /> : <FormatColorFill />}
        disabled={disabled}
        onClick={() => onPicking(!picking)}
      >
        {picking ? "Done adding areas" : "Add fill areas"}
      </Button>

      {fills.length > 0 && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {fills.map((f, i) => (
            <Chip
              key={f.id}
              size="small"
              label={`${i + 1}. ${textureMeta(f.texture).label}`}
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
        <ItemCard
          title={`Fill ${fills.indexOf(selected) + 1}`}
          actions={
            <Tooltip title="Remove fill" arrow>
              <IconButton size="small" onClick={() => onRemove(selected.id)}>
                <DeleteOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
          }
        >
          <ColorPicker value={selected.color} onChange={set("color")} />
          <TexturePicker value={selected.texture} onChange={set("texture")} />
        </ItemCard>
      )}
    </Stack>
  );
}
