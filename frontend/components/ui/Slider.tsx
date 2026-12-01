"use client";

type Props = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
};

export default function Slider({
  label,
  min,
  max,
  step,
  value,
  disabled,
  onChange,
}: Props) {
  return (
    <label
      className={`flex flex-col gap-1 text-sm ${disabled ? "opacity-40" : ""}`}
    >
      <span className="flex justify-between">
        {label}
        <span className="tabular-nums text-muted">{value}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
