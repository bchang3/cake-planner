"use client";

import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Tooltip from "@mui/material/Tooltip";
import FieldLabel from "@/components/ui/FieldLabel";
import { FROSTING_COLORS } from "@/lib/frosting";

type Props = {
  value: string; // #rrggbb
  onChange: (hex: string) => void;
  label?: string;
  /** preset swatches; empty = only the custom colour */
  swatches?: { name: string; hex: string }[];
  size?: number;
};

const RAINBOW =
  "conic-gradient(#f44, #fd4, #4d6, #4cf, #66f, #d4f, #f44)";

/** One row of preset colour swatches plus a custom colour, all the same round shape. */
export default function ColorPicker({
  value,
  onChange,
  label = "Colour",
  swatches = FROSTING_COLORS,
  size = 24,
}: Props) {
  const preset = swatches.some((c) => c.hex === value);
  const ring = (selected: boolean) => ({
    width: size,
    height: size,
    borderRadius: "50%",
    flexShrink: 0,
    border: 2,
    borderColor: selected ? "primary.main" : "divider",
    boxShadow: selected ? "0 0 0 2px var(--mui-palette-background-paper) inset" : "none",
  });

  return (
    <Box>
      {label && <FieldLabel>{label}</FieldLabel>}
      <Box
        role="group"
        aria-label={label}
        sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, alignItems: "center" }}
      >
        {swatches.map((c) => (
          <Tooltip key={c.hex} title={c.name} arrow>
            <ButtonBase
              aria-label={c.name}
              aria-pressed={value === c.hex}
              onClick={() => onChange(c.hex)}
              sx={{ ...ring(value === c.hex), bgcolor: c.hex }}
            />
          </Tooltip>
        ))}
        <Tooltip title="Custom colour" arrow>
          <Box
            component="label"
            sx={{
              ...ring(!preset),
              position: "relative",
              cursor: "pointer",
              // the rainbow means "pick any colour"; a custom pick shows its colour
              background: preset ? RAINBOW : value,
            }}
          >
            <Box
              component="input"
              type="color"
              aria-label={`Custom ${label.toLowerCase()}`}
              value={value}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onChange(e.target.value)
              }
              sx={{
                position: "absolute",
                inset: 0,
                opacity: 0,
                width: "100%",
                height: "100%",
                cursor: "pointer",
              }}
            />
          </Box>
        </Tooltip>
      </Box>
    </Box>
  );
}
