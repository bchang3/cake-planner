"use client";

import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import RestartAlt from "@mui/icons-material/RestartAlt";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";

type Action = { label: string; onClick: () => void; disabled?: boolean };

type Props = {
  title: string;
  /** resets this part's settings */
  reset?: Action;
  /** removes this part's content (an image, all fills…) */
  remove?: Action;
  /** extra header control, e.g. an on/off switch */
  control?: React.ReactNode;
  children: React.ReactNode;
};

function ActionButton({ action, icon }: { action: Action; icon: React.ReactNode }) {
  return (
    <Tooltip title={action.label}>
      {/* span keeps the tooltip working while the button is disabled */}
      <span>
        <IconButton
          size="small"
          aria-label={action.label}
          disabled={action.disabled}
          onClick={action.onClick}
        >
          {icon}
        </IconButton>
      </span>
    </Tooltip>
  );
}

/** A titled group of settings inside a section, with optional reset / remove buttons. */
export default function SubSection({
  title,
  reset,
  remove,
  control,
  children,
}: Props) {
  return (
    <Box component="section" aria-label={title}>
      <Stack direction="row" sx={{ alignItems: "center", mb: 1, minHeight: 30 }}>
        <Typography
          variant="overline"
          color="text.secondary"
          sx={{ flex: 1, fontWeight: 700, lineHeight: 1.5 }}
        >
          {title}
        </Typography>
        {reset && (
          <ActionButton action={reset} icon={<RestartAlt fontSize="small" />} />
        )}
        {remove && (
          <ActionButton
            action={remove}
            icon={<DeleteOutlined fontSize="small" />}
          />
        )}
        {control}
      </Stack>
      {children}
    </Box>
  );
}
