"use client";

import AutoFixHigh from "@mui/icons-material/AutoFixHigh";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { STAGE_META, type StageId } from "@/lib/pipeline";

type Props = {
  /** Why rendering isn't possible yet (shown as a tooltip), or null when ready. */
  missing: string | null;
  /** steps that will run, in order */
  pending: StageId[];
  running: StageId | null;
  error: { stage: StageId; message: string } | null;
  onRender: () => void;
};

/** The one primary action, pinned below the settings: render every outdated step in order. */
export default function RenderBar({
  missing,
  pending,
  running,
  error,
  onRender,
}: Props) {
  const upToDate = !missing && !running && pending.length === 0;
  const steps = pending.map((s) => STAGE_META[s].label).join(" → ");

  return (
    <Stack spacing={1}>
      {error && (
        <Alert severity="error">
          {STAGE_META[error.stage].label} failed: {error.message}
        </Alert>
      )}
      <Tooltip title={missing ?? ""} placement="top">
        {/* span keeps the tooltip working while the button is disabled */}
        <span>
          <Button
            fullWidth
            variant="contained"
            size="large"
            startIcon={upToDate ? <CheckCircleOutlined /> : <AutoFixHigh />}
            loading={!!running}
            loadingPosition="start"
            disabled={!!missing || upToDate}
            onClick={onRender}
          >
            {running
              ? `${STAGE_META[running].label}…`
              : upToDate
                ? "Up to date"
                : "Render"}
          </Button>
        </span>
      </Tooltip>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ textAlign: "center", minHeight: "1.66em" }}
      >
        {missing
          ? missing
          : running
            ? `Running: ${steps}`
            : pending.length
              ? `Will run: ${steps}`
              : "Change any setting, then render again."}
      </Typography>
    </Stack>
  );
}
