"use client";

import AutoFixHigh from "@mui/icons-material/AutoFixHigh";
import ExpandMore from "@mui/icons-material/ExpandMore";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import LabeledSlider from "@/components/ui/LabeledSlider";
import type { TraceMethod, TraceParams } from "@/lib/server";
import { TRACE_METHODS, methodLabel, usesTransfer } from "@/lib/traceMethods";

type Props = {
  params: TraceParams;
  canTrace: boolean;
  tracing: boolean;
  error: string | null;
  onParams: (params: TraceParams) => void;
  onTrace: () => void;
};

/** Step 4: blending method, groove shape, texture-transfer parameters, and the trace button. */
export default function TracePanel({
  params,
  canTrace,
  tracing,
  error,
  onParams,
  onTrace,
}: Props) {
  const set =
    <K extends keyof TraceParams>(key: K) =>
    (value: TraceParams[K]) =>
      onParams({ ...params, [key]: value });
  const transfer = usesTransfer(params.method);

  return (
    <Stack spacing={2}>
      <TextField
        select
        size="small"
        label="Method"
        value={params.method}
        onChange={(e) => set("method")(e.target.value as TraceMethod)}
        slotProps={{
          select: { renderValue: (v) => methodLabel(v as TraceMethod) },
        }}
      >
        {TRACE_METHODS.map((m) => (
          <MenuItem
            key={m.value}
            value={m.value}
            sx={{ maxWidth: 360, whiteSpace: "normal" }}
          >
            <ListItemText primary={m.label} secondary={m.description} />
          </MenuItem>
        ))}
      </TextField>

      <LabeledSlider
        label="Toothpick width"
        info="Groove width in pixels."
        min={1}
        max={9}
        step={1}
        value={params.width}
        format={(v) => `${v}px`}
        onChange={set("width")}
      />
      <LabeledSlider
        label="Groove depth"
        info="How dark and deep the groove looks."
        min={0}
        max={2}
        step={0.1}
        value={params.depth}
        onChange={set("depth")}
      />

      <Accordion
        disableGutters
        elevation={0}
        sx={{ "&::before": { display: "none" } }}
      >
        <AccordionSummary expandIcon={<ExpandMore />}>
          <Typography variant="body2">Texture transfer parameters</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.5}>
            {!transfer && (
              <Typography variant="caption" color="text.secondary">
                Not used by the mixed-gradients method.
              </Typography>
            )}
            <LabeledSlider
              label="Patch size"
              info="Size of the surface patches copied into the groove."
              min={5}
              max={25}
              step={2}
              value={params.patchSize}
              disabled={!transfer}
              onChange={(patchSize) =>
                onParams({
                  ...params,
                  patchSize,
                  overlap: Math.min(params.overlap, patchSize - 1),
                })
              }
            />
            <LabeledSlider
              label="Overlap"
              info="Overlap between neighboring patches."
              min={1}
              max={params.patchSize - 1}
              step={1}
              value={params.overlap}
              disabled={!transfer}
              onChange={set("overlap")}
            />
            <LabeledSlider
              label="Tolerance"
              info="Picks randomly among this many best-matching patches."
              min={1}
              max={20}
              step={1}
              value={params.tol}
              disabled={!transfer}
              onChange={set("tol")}
            />
            <LabeledSlider
              label="Alpha (overlap vs. guidance)"
              info="Higher favors seamless patches; lower follows the groove shading."
              min={0}
              max={1}
              step={0.05}
              value={params.alpha}
              disabled={!transfer}
              onChange={set("alpha")}
            />
          </Stack>
        </AccordionDetails>
      </Accordion>

      <Button
        variant="contained"
        size="large"
        startIcon={<AutoFixHigh />}
        loading={tracing}
        loadingPosition="start"
        disabled={!canTrace}
        onClick={onTrace}
      >
        {tracing ? "Tracing…" : "Trace onto cake"}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
