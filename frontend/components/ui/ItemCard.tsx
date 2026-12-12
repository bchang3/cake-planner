"use client";

import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";

type Props = {
  title: string;
  /** right side of the header, e.g. a remove button */
  actions?: React.ReactNode;
  children: React.ReactNode;
};

/** Settings card for the selected item in a list (a fill area, a 3D object). */
export default function ItemCard({ title, actions, children }: Props) {
  return (
    <Box sx={{ p: 1.5, borderRadius: 1, bgcolor: "action.hover" }}>
      <Stack direction="row" sx={{ alignItems: "center", mb: 1.5 }}>
        <Typography variant="subtitle2" sx={{ flex: 1, fontWeight: 700 }}>
          {title}
        </Typography>
        {actions}
      </Stack>
      <Stack spacing={2}>{children}</Stack>
    </Box>
  );
}
