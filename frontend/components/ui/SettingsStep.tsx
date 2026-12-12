"use client";

import ExpandMore from "@mui/icons-material/ExpandMore";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import Step, { type StepProps } from "@mui/material/Step";
import StepButton from "@mui/material/StepButton";
import StepContent from "@mui/material/StepContent";
import Typography from "@mui/material/Typography";

/**
 * empty: nothing set up · todo: set up, never rendered · fresh: rendered and current ·
 * outdated: settings changed since the last render · running · error
 */
export type SectionStatus =
  "empty" | "todo" | "fresh" | "outdated" | "running" | "error";

const BADGES: Partial<
  Record<
    SectionStatus,
    { label: string; color: "default" | "warning" | "error" }
  >
> = {
  todo: { label: "Not rendered", color: "default" },
  outdated: { label: "Outdated", color: "warning" },
  error: { label: "Failed", color: "error" },
};

type Props = Omit<StepProps, "children" | "expanded" | "completed"> & {
  label: string;
  hint?: string;
  status: SectionStatus;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
};

/**
 * Collapsible vertical-stepper section whose header shows whether its part of the
 * render is current. Extra props (`index`, `last`) injected by <Stepper> go to <Step>.
 */
export default function SettingsStep({
  label,
  hint,
  status,
  expanded,
  onToggle,
  children,
  ...stepProps
}: Props) {
  const badge = BADGES[status];
  return (
    <Step {...stepProps} completed={status === "fresh"} expanded={expanded}>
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
        {status === "running" && <CircularProgress size={16} sx={{ mx: 1 }} />}
        {badge && (
          <Chip
            size="small"
            variant="outlined"
            label={badge.label}
            color={badge.color}
          />
        )}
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
