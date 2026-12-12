"use client";

import Box from "@mui/material/Box";
import Slider from "@mui/material/Slider";
import FieldLabel from "@/components/ui/FieldLabel";

type Props = {
  label: string;
  /** Short explanation shown in a tooltip on the info icon. */
  info?: string;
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
  info,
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
      <FieldLabel id={id} info={info} value={format(value)} mb={0}>
        {label}
      </FieldLabel>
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
