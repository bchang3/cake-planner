"use client";

import { createTheme } from "@mui/material/styles";
import {
  linen,
  midnightViolet,
  paleSlate,
  slateBlue,
  softPeriwinkle,
} from "@/lib/palette";

declare module "@mui/material/styles" {
  interface Palette {
    accent: Palette["primary"];
  }
  interface PaletteOptions {
    accent?: PaletteOptions["primary"];
  }
}

declare module "@mui/material/Chip" {
  interface ChipPropsColorOverrides {
    accent: true;
  }
}

/**
 * Roles: primary = main actions / selection, secondary = soft fills,
 * accent (linen) = warm highlights. `cssVariables` exposes everything as --mui-* vars,
 * which globals.css maps to Tailwind tokens.
 */
export const theme = createTheme({
  cssVariables: true,
  palette: {
    mode: "light",
    primary: {
      main: slateBlue[600],
      dark: slateBlue[700],
      light: slateBlue[400],
      contrastText: "#fff",
    },
    secondary: {
      main: softPeriwinkle[400],
      light: softPeriwinkle[100],
      dark: softPeriwinkle[600],
      contrastText: "#fff",
    },
    accent: {
      main: linen[500],
      light: linen[100],
      dark: linen[700],
      contrastText: "#fff",
    },
    background: { default: linen[50], paper: "#ffffff" },
    text: {
      primary: midnightViolet[900],
      secondary: paleSlate[500],
      disabled: paleSlate[300],
    },
    divider: paleSlate[200],
    action: { hover: softPeriwinkle[50], selected: softPeriwinkle[100] },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
    button: { textTransform: "none", fontWeight: 600 },
    h1: { fontSize: "1.75rem", fontWeight: 600, letterSpacing: "-0.01em" },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiPaper: { defaultProps: { variant: "outlined" } },
    MuiSlider: { defaultProps: { size: "small" } },
    MuiToggleButton: { styleOverrides: { root: { textTransform: "none" } } },
    MuiTab: {
      styleOverrides: { root: { textTransform: "none", minHeight: 40 } },
    },
    MuiTabs: { styleOverrides: { root: { minHeight: 40 } } },
    // steps are all expanded (no "active" step), so keep labels at full strength
    MuiStepLabel: {
      styleOverrides: {
        label: ({ theme }) => ({
          color: theme.palette.text.primary,
          fontWeight: 600,
          "&.Mui-completed": {
            color: theme.palette.text.primary,
            fontWeight: 600,
          },
        }),
      },
    },
    MuiStepIcon: {
      styleOverrides: {
        root: ({ theme }) => ({
          color: theme.palette.accent.light,
          "& .MuiStepIcon-text": { fill: theme.palette.accent.dark },
          "&.Mui-completed": { color: theme.palette.primary.main },
        }),
      },
    },
  },
});
