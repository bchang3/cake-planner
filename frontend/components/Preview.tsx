"use client";

import Download from "@mui/icons-material/Download";
import Edit from "@mui/icons-material/Edit";
import Photo from "@mui/icons-material/Photo";
import Backdrop from "@mui/material/Backdrop";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import PlacementCanvas from "@/components/PlacementCanvas";
import ImageDropzone from "@/components/ui/ImageDropzone";
import type { FillPoint } from "@/lib/fills";
import type { LoadedImage } from "@/lib/images";
import { STAGE_META, type StageId } from "@/lib/pipeline";
import type { Placement } from "@/lib/placement";
import type { TraceMethod } from "@/lib/server";
import type { Topper } from "@/lib/toppers";
import { TRACE_METHODS } from "@/lib/traceMethods";

export type Mode = "edit" | "result";
export type ResultId = "photo" | StageId;
export type ResultImage = {
  id: ResultId;
  label: string;
  image: LoadedImage;
  /** rendered for settings that have changed since */
  outdated: boolean;
};

type Props = {
  /** the cake photo as uploaded; null = empty state */
  photo: LoadedImage | null;
  onCake: (file: File) => void | Promise<void>;
  mode: Mode;
  onMode: (mode: Mode) => void;
  /** Edit mode: what the overlays are drawn on (the frosted cake once rendered) */
  editBase: LoadedImage | null;
  /** Result mode: every step's latest output, in pipeline order */
  results: ResultImage[];
  /** shown result; null = the last one */
  resultId: ResultId | null;
  onResult: (id: ResultId) => void;
  traceMethod: TraceMethod;
  running: StageId | null;
  // overlays (Edit mode)
  outline: LoadedImage | null;
  placement: Placement;
  opacity: number;
  onPlacement: (p: Placement) => void;
  toppers: Topper[];
  selectedTopperId: number | null;
  lightAzimuth: number;
  onToppers: (toppers: Topper[]) => void;
  onSelectTopper: (id: number | null) => void;
  fills: FillPoint[];
  selectedFillId: number | null;
  onPickFill: ((x: number, y: number) => void) | null;
  onSelectFill: (id: number | null) => void;
};

function About({ title, children }: { title: string; children: string }) {
  return (
    <Box
      component="section"
      aria-label={`About ${title}`}
      sx={{
        px: 2,
        py: 1.5,
        borderRadius: 1,
        bgcolor: "action.hover",
        borderLeft: 3,
        borderColor: "primary.main",
      }}
    >
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {children}
      </Typography>
    </Box>
  );
}

/**
 * Main area. Edit: the cake with the outline, fill points and 3D object markers to drag
 * around. Result: the rendered cake, or any earlier step's output. Empty state: a drop zone.
 */
export default function Preview({
  photo,
  onCake,
  mode,
  onMode,
  editBase,
  results,
  resultId,
  onResult,
  traceMethod,
  running,
  outline,
  placement,
  opacity,
  onPlacement,
  toppers,
  selectedTopperId,
  lightAzimuth,
  onToppers,
  onSelectTopper,
  fills,
  selectedFillId,
  onPickFill,
  onSelectFill,
}: Props) {
  if (!photo || !editBase) {
    return (
      <ImageDropzone
        size="large"
        onFile={onCake}
        label="Drop a top-down cake photo here to start"
      />
    );
  }

  const shown =
    results.find((r) => r.id === resultId) ?? results[results.length - 1];
  const method = TRACE_METHODS.find((m) => m.value === traceMethod)!;

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        spacing={1.5}
        sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}
      >
        <ToggleButtonGroup
          exclusive
          size="small"
          color="primary"
          value={mode}
          onChange={(_, m: Mode | null) => m && onMode(m)}
        >
          <ToggleButton value="edit">
            <Edit fontSize="small" sx={{ mr: 0.75 }} />
            Edit
          </ToggleButton>
          <ToggleButton value="result">
            <Photo fontSize="small" sx={{ mr: 0.75 }} />
            Result
          </ToggleButton>
        </ToggleButtonGroup>

        {mode === "result" && results.length > 1 && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={shown.id}
            onChange={(_, id: ResultId | null) => id && onResult(id)}
            aria-label="Step to show"
            sx={{ flexWrap: "wrap" }}
          >
            {results.map((r) => (
              <ToggleButton key={r.id} value={r.id}>
                {r.label}
                {r.outdated && (
                  <Box
                    component="span"
                    aria-label="outdated"
                    sx={{
                      ml: 0.75,
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      bgcolor: "warning.main",
                    }}
                  />
                )}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}

        <Box sx={{ flex: 1 }} />
        {mode === "result" && (
          <Tooltip title="Download PNG">
            <IconButton
              component="a"
              href={shown.image.url}
              download={`cake-${shown.id}.png`}
            >
              <Download />
            </IconButton>
          </Tooltip>
        )}
      </Stack>

      {mode === "edit" && (
        <Typography variant="caption" color="text.secondary">
          Drag the outline or objects to move them, scroll to resize. Press
          Render to see the result.
        </Typography>
      )}
      {mode === "result" && shown.id === "trace" && (
        <About title={method.label}>{method.explanation}</About>
      )}
      {mode === "result" && shown.id === "insert" && (
        <About title="3D objects">
          Rendered with image-based lighting estimated from the photo, then
          composited with differential rendering: the cake keeps its own pixels
          and only gains the objects&apos; shadows and candle glow.
        </About>
      )}

      <Box sx={{ position: "relative" }}>
        {mode === "edit" ? (
          <>
            {running && (
              <LinearProgress
                sx={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 1 }}
              />
            )}
            <PlacementCanvas
              cake={editBase.img}
              outline={outline?.img ?? null}
              placement={placement}
              opacity={opacity}
              onChange={onPlacement}
              toppers={toppers}
              selectedTopperId={selectedTopperId}
              lightAzimuth={lightAzimuth}
              onToppers={onToppers}
              onSelectTopper={onSelectTopper}
              fills={fills}
              selectedFillId={selectedFillId}
              onPickFill={onPickFill}
              onSelectFill={onSelectFill}
            />
          </>
        ) : (
          <>
            <Box
              component="img"
              src={shown.image.url}
              alt={`Cake: ${shown.label}`}
              sx={{ width: "100%", borderRadius: 1, display: "block" }}
            />
            {shown.outdated && !running && (
              <Chip
                color="warning"
                size="small"
                label="Outdated: settings changed since this render"
                sx={{ position: "absolute", top: 8, left: 8 }}
              />
            )}
            <Backdrop
              open={!!running}
              sx={{
                position: "absolute",
                borderRadius: 1,
                color: "common.white",
                flexDirection: "column",
                gap: 1.5,
              }}
            >
              <CircularProgress color="inherit" />
              <Typography variant="body2">
                {running && STAGE_META[running].running}
              </Typography>
            </Backdrop>
          </>
        )}
      </Box>
    </Stack>
  );
}
