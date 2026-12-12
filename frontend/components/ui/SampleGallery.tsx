"use client";

import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import ImageList from "@mui/material/ImageList";
import ImageListItem from "@mui/material/ImageListItem";
import ImageListItemBar from "@mui/material/ImageListItemBar";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { Sample } from "@/lib/samples";

type Props = {
  samples: Sample[];
  selectedId: string | null;
  onSelect: (sample: Sample) => void;
  label?: string;
};

/** Thumbnail picker for the built-in sample images. Renders nothing if there are no samples. */
export default function SampleGallery({
  samples,
  selectedId,
  onSelect,
  label = "Or pick a sample",
}: Props) {
  if (!samples.length) return null;
  const cols = Math.min(samples.length, 4); // one row for up to 4 samples

  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <ImageList
        cols={cols}
        gap={8}
        rowHeight={cols > 3 ? 64 : 84}
        sx={{ m: 0, overflow: "visible" }}
      >
        {samples.map((s) => {
          const selected = s.id === selectedId;
          return (
            <Tooltip
              key={s.id}
              title={
                <>
                  {s.name}
                  <br />
                  <Box component="span" sx={{ opacity: 0.8 }}>
                    Image: {s.owner}
                  </Box>
                </>
              }
              placement="top"
            >
              <ImageListItem
                component={ButtonBase}
                onClick={() => onSelect(s)}
                aria-label={`Use sample: ${s.name}`}
                aria-pressed={selected}
                sx={(theme) => ({
                  borderRadius: 1,
                  overflow: "hidden",
                  outline: selected
                    ? `2px solid ${theme.palette.primary.main}`
                    : "1px solid",
                  outlineColor: selected ? undefined : "divider",
                  outlineOffset: selected ? 1 : 0,
                  transition: theme.transitions.create([
                    "outline-color",
                    "transform",
                  ]),
                  "&:hover": {
                    outlineColor: theme.palette.primary.light,
                    transform: "translateY(-1px)",
                  },
                  "&:hover .MuiImageListItemBar-root": { opacity: 1 },
                })}
              >
                <Box
                  component="img"
                  src={s.thumb}
                  alt={s.name}
                  loading="lazy"
                  sx={{ objectFit: "cover", width: "100%", height: "100%" }}
                />
                <ImageListItemBar
                  title={s.name}
                  sx={{
                    opacity: selected ? 1 : 0,
                    transition: "opacity 150ms",
                    "& .MuiImageListItemBar-titleWrap": { p: 0.5 },
                    "& .MuiImageListItemBar-title": {
                      fontSize: 11,
                      lineHeight: 1.3,
                    },
                  }}
                />
              </ImageListItem>
            </Tooltip>
          );
        })}
      </ImageList>
    </Stack>
  );
}
