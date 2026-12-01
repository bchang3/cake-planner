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
import type { TraceMethod } from "@/lib/server";
import { TRACE_METHODS } from "@/lib/traceMethods";

export type View = "plan" | TraceMethod;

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
}: Props) {
  const result = view === "plan" ? undefined : results[view];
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
        </Tabs>
        {result && (
          <Tooltip title="Download PNG">
            <IconButton
              component="a"
              href={result.url}
              download={`traced-${view.replace("+", "-")}.png`}
            >
              <Download />
            </IconButton>
          </Tooltip>
        )}
      </Stack>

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
            alt={`Traced cake (${view})`}
            sx={{ width: "100%", borderRadius: 1 }}
          />
        ) : (
          <PlacementCanvas
            cake={cake.img}
            outline={outline?.img ?? null}
            placement={placement}
            opacity={opacity}
            onChange={onPlacement}
          />
        )}

        <Backdrop
          open={tracing}
          sx={{
            position: "absolute",
            borderRadius: 1,
            color: "common.white",
            flexDirection: "column",
            gap: 1.5,
          }}
        >
          <CircularProgress color="inherit" />
          <Typography variant="body2">Tracing… this can take ~10s</Typography>
        </Backdrop>
      </Box>
    </Stack>
  );
}
