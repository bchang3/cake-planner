"use client";

import ExpandMore from "@mui/icons-material/ExpandMore";
import RestartAlt from "@mui/icons-material/RestartAlt";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Step, { type StepProps } from "@mui/material/Step";
import StepButton from "@mui/material/StepButton";
import StepContent from "@mui/material/StepContent";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";

type Props = Omit<StepProps, "children" | "expanded" | "completed"> & {
  label: string;
  hint?: string;
  completed: boolean;
  expanded: boolean;
  onToggle: () => void;
  onReset: () => void;
  resetLabel: string;
  /** Disable reset when the section is already in its initial state. */
  resetDisabled?: boolean;
  children: React.ReactNode;
};

/**
 * Collapsible vertical-stepper section with a reset button.
 * Extra props (`index`, `last`) injected by <Stepper> are forwarded to <Step>.
 */
export default function SettingsStep({
  label,
  hint,
  completed,
  expanded,
  onToggle,
  onReset,
  resetLabel,
  resetDisabled,
  children,
  ...stepProps
}: Props) {
  return (
    <Step {...stepProps} completed={completed} expanded={expanded}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <StepButton
          onClick={onToggle}
          aria-expanded={expanded}
          optional={
            hint && (
              <Typography variant="caption" color="text.secondary">
                {hint}
              </Typography>
            )
          }
          sx={{
            flex: 1,
            m: 0,
            p: 0.5,
            width: "auto",
            boxSizing: "border-box",
            borderRadius: 1,
          }}
        >
          {label}
        </StepButton>
        <Tooltip title={resetLabel}>
          {/* span keeps the tooltip working while the button is disabled */}
          <span>
            <IconButton
              size="small"
              aria-label={resetLabel}
              disabled={resetDisabled}
              onClick={onReset}
            >
              <RestartAlt fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <IconButton
          size="small"
          aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
          onClick={onToggle}
        >
          <ExpandMore
            fontSize="small"
            sx={(theme) => ({
              transform: expanded ? "rotate(180deg)" : "none",
              transition: theme.transitions.create("transform"),
            })}
          />
        </IconButton>
      </Box>
      <StepContent sx={{ pt: 1.5, pb: 1 }}>{children}</StepContent>
    </Step>
  );
}
