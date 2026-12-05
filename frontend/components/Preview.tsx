"use client";

import Download from "@mui/icons-material/Download";
import Backdrop from "@mui/material/Backdrop";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import PlacementCanvas from "@/components/PlacementCanvas";
import ImageDropzone from "@/components/ui/ImageDropzone";
import type { LoadedImage } from "@/lib/images";
import type { Placement } from "@/lib/placement";
import type { FillPoint } from "@/lib/fills";
import type { Topper } from "@/lib/toppers";
import type { TraceMethod } from "@/lib/server";
import { TRACE_METHODS } from "@/lib/traceMethods";

export type View = "plan" | TraceMethod | "filled" | "toppers";

type Props = {
  cake: LoadedImage | null;
  outline: LoadedImage | null;
  placement: Placement;
  opacity: number;
  results: Partial<Record<TraceMethod, LoadedImage>>;
  tracing: boolean;
  view: View;
  onView: (view: View) => void;
  onPlacement: (p: Placement) => void;
  onCake: (file: File) => void | Promise<void>;
  toppers: Topper[];
  selectedTopperId: number | null;
  lightAzimuth: number;
  onToppers: (toppers: Topper[]) => void;
  onSelectTopper: (id: number | null) => void;
  toppersResult: LoadedImage | null;
  inserting: boolean;
  fills: FillPoint[];
  selectedFillId: number | null;
  onPickFill: ((x: number, y: number) => void) | null;
  onSelectFill: (id: number | null) => void;
  filledResult: LoadedImage | null;
  filling: boolean;
};

/** Main area: the placement editor, or a traced result per method. Empty state is a cake drop zone. */
export default function Preview({
  cake,
  outline,
  placement,
  opacity,
  results,
  tracing,
  view,
  onView,
  onPlacement,
  onCake,
  toppers,
  selectedTopperId,
  lightAzimuth,
  onToppers,
  onSelectTopper,
  toppersResult,
  inserting,
  fills,
  selectedFillId,
  onPickFill,
  onSelectFill,
  filledResult,
  filling,
}: Props) {
  const result =
    view === "plan"
      ? undefined
      : view === "toppers"
        ? (toppersResult ?? undefined)
        : view === "filled"
          ? (filledResult ?? undefined)
          : results[view];
  const method = TRACE_METHODS.find((m) => m.value === view);

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        sx={{ alignItems: "center", borderBottom: 1, borderColor: "divider" }}
      >
        <Tabs
          value={view}
          onChange={(_, v: View) => onView(v)}
          variant="scrollable"
          sx={{ flex: 1 }}
        >
          <Tab value="plan" label="Placement" />
          {TRACE_METHODS.map((m) => (
            <Tab
              key={m.value}
              value={m.value}
              label={m.label}
              disabled={!results[m.value]}
            />
          ))}
          <Tab value="filled" label="Filled" disabled={!filledResult} />
          <Tab value="toppers" label="3D objects" disabled={!toppersResult} />
        </Tabs>
        {result && (
          <Tooltip title="Download PNG">
            <IconButton
              component="a"
              href={result.url}
              download={
                view === "toppers"
                  ? "cake-3d-objects.png"
                  : view === "filled"
                    ? "cake-filled.png"
                    : `traced-${view.replace("+", "-")}.png`
              }
            >
              <Download />
            </IconButton>
          </Tooltip>
        )}
      </Stack>

      {view === "toppers" && toppersResult && (
        <Box
          component="section"
          aria-label="About 3D objects"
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
            3D objects
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Rendered with image-based lighting estimated from the photo, then
            composited with differential rendering: the cake keeps its own
            pixels and only gains the objects&apos; shadows and candle glow.
          </Typography>
        </Box>
      )}

      {method && (
        <Box
          component="section"
          aria-label={`About ${method.label}`}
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
            {method.label}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {method.explanation}
          </Typography>
        </Box>
      )}

      <Box sx={{ position: "relative" }}>
        {!cake ? (
          <ImageDropzone
            size="large"
            onFile={onCake}
            label="Drop a top-down cake photo here to start"
          />
        ) : result ? (
          <Box
            component="img"
            src={result.url}
            alt={
              view === "toppers"
                ? "Cake with 3D objects"
                : `Traced cake (${view})`
            }
            sx={{ width: "100%", borderRadius: 1 }}
          />
        ) : (
          <PlacementCanvas
            cake={cake.img}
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
        )}

        <Backdrop
          open={tracing || inserting || filling}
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
            {inserting
              ? "Rendering objects… a few seconds"
              : filling
                ? "Filling areas…"
                : "Tracing… this can take ~10s"}
          </Typography>
        </Backdrop>
      </Box>
    </Stack>
  );
}
