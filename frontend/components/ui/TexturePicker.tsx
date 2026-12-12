"use client";

import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { FROSTING_TEXTURES, textureMeta } from "@/lib/frosting";
import type { FrostingTexture } from "@/lib/server";

type Props = {
  value: FrostingTexture;
  onChange: (t: FrostingTexture) => void;
};

/** Frosting texture dropdown, styled like the trace Method select. */
export default function TexturePicker({ value, onChange }: Props) {
  return (
    <TextField
      select
      fullWidth
      size="small"
      label="Texture"
      value={value}
      onChange={(e) => onChange(e.target.value as FrostingTexture)}
      slotProps={{
        select: { renderValue: (v) => textureMeta(v as FrostingTexture).label },
      }}
    >
      {FROSTING_TEXTURES.map((t) => (
        <MenuItem key={t.value} value={t.value}>
          <ListItemText primary={t.label} secondary={t.info} />
        </MenuItem>
      ))}
    </TextField>
  );
}
