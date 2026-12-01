"use client";

import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Paper from "@mui/material/Paper";
import Step from "@mui/material/Step";
import StepContent from "@mui/material/StepContent";
import StepLabel from "@mui/material/StepLabel";
import Stepper from "@mui/material/Stepper";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import PlacementPanel from "@/components/PlacementPanel";
import Preview, { type View } from "@/components/Preview";
import ReferencePanel from "@/components/ReferencePanel";
import TracePanel from "@/components/TracePanel";
import ImageDropzone from "@/components/ui/ImageDropzone";
import { useLoadedImage } from "@/hooks/useLoadedImage";
import { useOutline } from "@/hooks/useOutline";
import { useTraceResults } from "@/hooks/useTraceResults";
import { DEFAULT_PLACEMENT, type Placement } from "@/lib/placement";
import type { EdgeParams, TraceParams } from "@/lib/server";

const DEFAULT_EDGES: EdgeParams = {
  mode: "auto",
  detail: 0.5,
  smoothing: 5,
  minLength: 20,
};
const DEFAULT_TRACE: TraceParams = {
  method: "transfer+mixed",
  patchSize: 9,
  overlap: 3,
  tol: 5,
  alpha: 0.3,
  depth: 1,
  width: 3,
};

export default function Planner() {
  const [cake, setCake] = useLoadedImage();
  const [reference, setReference] = useLoadedImage();

  const [edgeParams, setEdgeParams] = useState(DEFAULT_EDGES);
  const {
    outline,
    usedMode,
    detecting,
    error: edgeError,
  } = useOutline(reference?.blob ?? null, edgeParams);

  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT);
  const [opacity, setOpacity] = useState(0.7);

  const [traceParams, setTraceParams] = useState(DEFAULT_TRACE);
  const trace = useTraceResults();
  const [view, setView] = useState<View>("plan");

  async function onCake(file: File) {
    await setCake(file);
    trace.clear();
    setView("plan");
  }

  async function onReference(file: File) {
    await setReference(file);
    setPlacement(DEFAULT_PLACEMENT);
    setView("plan");
  }

  async function onTrace() {
    if (!cake || !outline) return;
    if (await trace.run(cake, outline, placement, traceParams))
      setView(traceParams.method);
  }

  const steps = [
    {
      label: "Cake photo",
      hint: "Top-down view",
      done: !!cake,
      content: <ImageDropzone onFile={onCake} previewUrl={cake?.url} />,
    },
    {
      label: "Reference image",
      hint: "Outline is extracted automatically",
      done: !!outline,
      content: (
        <ReferencePanel
          reference={reference}
          outline={outline}
          usedMode={usedMode}
          detecting={detecting}
          error={edgeError}
          params={edgeParams}
          onReference={onReference}
          onParams={setEdgeParams}
        />
      ),
    },
    {
      label: "Place outline",
      done: !!cake && !!outline,
      content: (
        <PlacementPanel
          placement={placement}
          opacity={opacity}
          onPlacement={setPlacement}
          onOpacity={setOpacity}
        />
      ),
    },
    {
      label: "Toothpick trace",
      done: Object.keys(trace.results).length > 0,
      content: (
        <TracePanel
          params={traceParams}
          canTrace={!!cake && !!outline}
          tracing={trace.tracing}
          error={trace.error}
          onParams={setTraceParams}
          onTrace={onTrace}
        />
      ),
    },
  ];

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Box component="header" sx={{ mb: 3 }}>
        <Typography variant="h1">Cake Planner</Typography>
        <Typography variant="body2" color="text.secondary">
          Trace a reference outline onto your cake.
        </Typography>
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 3,
          alignItems: "start",
          gridTemplateColumns: { xs: "1fr", md: "360px 1fr" },
        }}
      >
        <Paper component="aside" sx={{ p: 2.5 }}>
          <Stepper orientation="vertical" nonLinear activeStep={-1}>
            {steps.map((s) => (
              <Step key={s.label} expanded completed={s.done}>
                <StepLabel
                  optional={
                    s.hint && (
                      <Typography variant="caption" color="text.secondary">
                        {s.hint}
                      </Typography>
                    )
                  }
                >
                  {s.label}
                </StepLabel>
                <StepContent sx={{ pt: 1.5, pb: 1 }}>{s.content}</StepContent>
              </Step>
            ))}
          </Stepper>
        </Paper>

        <Paper
          component="main"
          sx={{
            p: { xs: 2, md: 2.5 },
            position: { md: "sticky" },
            top: { md: 24 },
          }}
        >
          <Preview
            cake={cake}
            outline={outline}
            placement={placement}
            opacity={opacity}
            results={trace.results}
            tracing={trace.tracing}
            view={view}
            onView={setView}
            onPlacement={setPlacement}
            onCake={onCake}
          />
        </Paper>
      </Box>
    </Container>
  );
}
