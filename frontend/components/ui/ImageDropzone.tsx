"use client";

import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import FormHelperText from "@mui/material/FormHelperText";
import Typography from "@mui/material/Typography";
import { alpha } from "@mui/material/styles";
import { useState } from "react";
import { useDropzone } from "react-dropzone";

const MAX_BYTES = 25 * 1024 * 1024;

type Props = {
  onFile: (file: File) => void | Promise<void>;
  /** Object URL of the current image, shown as a thumbnail. */
  previewUrl?: string | null;
  label?: string;
  /** "large" fills its container (used as the empty preview area). */
  size?: "small" | "large";
};

/** Drag-and-drop (or click / paste) single image picker. */
export default function ImageDropzone({
  onFile,
  previewUrl,
  label = "Drop an image, paste, or click to browse",
  size = "small",
}: Props) {
  const [error, setError] = useState<string | null>(null);

  const { getRootProps, getInputProps, isDragActive, isDragReject } =
    useDropzone({
      accept: { "image/*": [] },
      maxFiles: 1,
      multiple: false,
      maxSize: MAX_BYTES,
      onDropAccepted: async ([file]) => {
        setError(null);
        try {
          await onFile(file);
        } catch (e) {
          setError(`${file.name}: ${(e as Error).message}`);
        }
      },
      onDropRejected: ([rejection]) =>
        setError(rejection?.errors[0]?.message ?? "file not accepted"),
    });

  const large = size === "large";
  const text = isDragActive
    ? isDragReject
      ? "Images only"
      : "Drop to upload"
    : previewUrl
      ? "Replace image"
      : label;

  return (
    <Box>
      <Box
        {...getRootProps()}
        sx={(theme) => ({
          display: "flex",
          flexDirection: large ? "column" : "row",
          alignItems: "center",
          justifyContent: large ? "center" : "flex-start",
          gap: large ? 1.5 : 2,
          p: large ? 4 : 1.5,
          minHeight: large ? 360 : undefined,
          aspectRatio: large ? "4 / 3" : undefined,
          cursor: "pointer",
          borderRadius: 1,
          border: "2px dashed",
          borderColor: isDragReject
            ? "error.main"
            : isDragActive
              ? "primary.main"
              : "text.disabled",
          bgcolor: isDragReject
            ? alpha(theme.palette.error.main, 0.06)
            : isDragActive
              ? "action.selected"
              : "background.paper",
          transition: theme.transitions.create([
            "border-color",
            "background-color",
          ]),
          "&:hover": { borderColor: "primary.main", bgcolor: "action.hover" },
          "&:focus-visible": {
            outline: `2px solid ${theme.palette.secondary.main}`,
            outlineOffset: 2,
          },
        })}
      >
        <input {...getInputProps()} />
        {previewUrl ? (
          <Avatar
            src={previewUrl}
            variant="rounded"
            sx={{ width: 56, height: 56 }}
          />
        ) : (
          <Avatar
            variant="rounded"
            sx={{
              bgcolor: "accent.light",
              color: "accent.dark",
              width: 40,
              height: 40,
            }}
          >
            <CloudUploadOutlined />
          </Avatar>
        )}
        <Typography
          variant={large ? "body1" : "body2"}
          color="text.secondary"
          align={large ? "center" : "left"}
        >
          {text}
        </Typography>
      </Box>
      {error && <FormHelperText error>{error}</FormHelperText>}
    </Box>
  );
}
