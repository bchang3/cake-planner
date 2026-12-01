"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import ImageDropzone from "@/components/ui/ImageDropzone";
import SampleGallery from "@/components/ui/SampleGallery";
import LabeledSlider from "@/components/ui/LabeledSlider";
import type { LoadedImage } from "@/lib/images";
import { REFERENCE_SAMPLES, type Sample } from "@/lib/samples";
import type { EdgeParams, OutlineMode } from "@/lib/server";

const MODE_LABELS: Record<OutlineMode, string> = {
  auto: "Auto",
  edges: "Photo",
  lineart: "Line art",
};

type Props = {
  reference: LoadedImage | null;
  outline: LoadedImage | null;
  usedMode: Exclude<OutlineMode, "auto"> | null;
  detecting: boolean;
  error: string | null;
  params: EdgeParams;
  onReference: (file: File) => void | Promise<void>;
  referenceSampleId: string | null;
  onReferenceSample: (sample: Sample) => void;
  onParams: (params: EdgeParams) => void;
};

/** Step 2: reference image drop zone, extracted outline preview, and edge-detection controls. */
export default function ReferencePanel({
  reference,
  outline,
  usedMode,
  detecting,
  error,
  params,
  onReference,
  referenceSampleId,
  onReferenceSample,
  onParams,
}: Props) {
  const set =
    <K extends keyof EdgeParams>(key: K) =>
    (value: EdgeParams[K]) =>
      onParams({ ...params, [key]: value });

  return (
    <Stack spacing={2}>
      <ImageDropzone onFile={onReference} previewUrl={reference?.url} />
      <SampleGallery
        samples={REFERENCE_SAMPLES}
        selectedId={referenceSampleId}
        onSelect={onReferenceSample}
      />

      {reference && (
        <Box
          className="checker"
          sx={{
            position: "relative",
            aspectRatio: "4 / 3",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
            overflow: "hidden",
          }}
        >
          {outline && (
            <Box
              component="img"
              src={outline.url}
              alt="Extracted outline"
              sx={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
            />
          )}
          {params.mode === "auto" && usedMode && (
            <Chip
              size="small"
              color="accent"
              label={`Detected: ${MODE_LABELS[usedMode]}`}
              sx={{ position: "absolute", top: 8, left: 8 }}
            />
          )}
          {detecting && (
            <LinearProgress
              sx={{ position: "absolute", bottom: 0, left: 0, right: 0 }}
            />
          )}
        </Box>
      )}

      <ToggleButtonGroup
        exclusive
        fullWidth
        size="small"
        color="primary"
        value={params.mode}
        onChange={(_, mode: OutlineMode | null) => mode && set("mode")(mode)}
        aria-label="Outline mode"
      >
        {(Object.keys(MODE_LABELS) as OutlineMode[]).map((m) => (
          <ToggleButton key={m} value={m}>
            {MODE_LABELS[m]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <LabeledSlider
        label="Detail"
        info="Higher keeps fainter edges and lighter strokes."
        min={0}
        max={1}
        step={0.05}
        value={params.detail}
        onChange={set("detail")}
      />
      <LabeledSlider
        label="Smoothing"
        info="Blurs away texture before finding lines."
        min={0}
        max={15}
        step={1}
        value={params.smoothing}
        onChange={set("smoothing")}
      />
      <LabeledSlider
        label="Min fragment length"
        info="Drops lines shorter than this many pixels."
        min={0}
        max={200}
        step={5}
        value={params.minLength}
        onChange={set("minLength")}
      />

      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
