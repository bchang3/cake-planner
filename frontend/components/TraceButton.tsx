"use client";

import AutoFixHigh from "@mui/icons-material/AutoFixHigh";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";

type Props = {
  /** Why tracing isn't possible yet (shown as a tooltip), or null when ready. */
  missing: string | null;
  tracing: boolean;
  error: string | null;
  onTrace: () => void;
};

/** Primary action pinned to the bottom of the settings panel. */
export default function TraceButton({
  missing,
  tracing,
  error,
  onTrace,
}: Props) {
  return (
    <Stack spacing={1.5}>
      <Tooltip title={missing ?? ""} placement="top">
        {/* span keeps the tooltip working while the button is disabled */}
        <span>
          <Button
            fullWidth
            variant="contained"
            size="large"
            startIcon={<AutoFixHigh />}
            loading={tracing}
            loadingPosition="start"
            disabled={!!missing}
            onClick={onTrace}
          >
            {tracing ? "Tracing…" : "Trace"}
          </Button>
        </span>
      </Tooltip>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
