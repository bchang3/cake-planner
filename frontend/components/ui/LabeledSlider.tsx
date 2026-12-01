"use client";

import Box from "@mui/material/Box";
import Slider from "@mui/material/Slider";
import Typography from "@mui/material/Typography";

type Props = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  disabled?: boolean;
  format?: (value: number) => string;
  onChange: (value: number) => void;
};

export default function LabeledSlider({
  label,
  min,
  max,
  step,
  value,
  disabled,
  format = String,
  onChange,
}: Props) {
  const id = `slider-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <Box sx={{ opacity: disabled ? 0.5 : 1 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between" }}>
        <Typography id={id} variant="body2">
          {label}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ fontVariantNumeric: "tabular-nums" }}
        >
          {format(value)}
        </Typography>
      </Box>
      <Slider
        aria-labelledby={id}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        valueLabelDisplay="auto"
        valueLabelFormat={format}
        onChange={(_, v) => onChange(v as number)}
      />
    </Box>
  );
}
