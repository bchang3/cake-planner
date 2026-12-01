"use client";

import InfoOutlined from "@mui/icons-material/InfoOutlined";
import Box from "@mui/material/Box";
import Slider from "@mui/material/Slider";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";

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
      <Box sx={{ display: "flex", justifyContent: "space-between" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <Typography id={id} variant="body2">
            {label}
          </Typography>
          {info && (
            <Tooltip title={info} placement="top" arrow>
              <InfoOutlined
                tabIndex={0}
                aria-label={info}
                sx={{ fontSize: 15, color: "text.secondary", cursor: "help" }}
              />
            </Tooltip>
          )}
        </Box>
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
