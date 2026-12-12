"use client";

import InfoOutlined from "@mui/icons-material/InfoOutlined";
import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";

type Props = {
  children: React.ReactNode;
  /** Short explanation shown in a tooltip on the info icon. */
  info?: string;
  id?: string;
  /** right-aligned value, e.g. a slider's current setting */
  value?: React.ReactNode;
  mb?: number;
};

/** The one label style used above every control in the settings panel. */
export default function FieldLabel({ children, info, id, value, mb = 0.75 }: Props) {
  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        mb,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
        <Typography id={id} variant="body2">
          {children}
        </Typography>
        {info && (
          <Tooltip title={info} placement="top" arrow>
            <InfoOutlined
              tabIndex={0}
              aria-label={info}
              sx={{ fontSize: 15, color: "text.secondary", cursor: "help" }}
            />
          </Tooltip>
        )}
      </Box>
      {value !== undefined && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ fontVariantNumeric: "tabular-nums" }}
        >
          {value}
        </Typography>
      )}
    </Box>
  );
}
