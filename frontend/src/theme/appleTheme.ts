import { alpha, createTheme, type PaletteMode } from "@mui/material/styles";

const systemFont = [
  "-apple-system",
  "BlinkMacSystemFont",
  '"SF Pro Text"',
  '"SF Pro Display"',
  '"Helvetica Neue"',
  "Inter",
  "system-ui",
  "sans-serif",
].join(",");

export const systemColors = {
  light: {
    blue: "#007AFF",
    green: "#34C759",
    orange: "#FF9500",
    red: "#FF3B30",
    purple: "#AF52DE",
    gray: "#8E8E93",
    label: "#1C1C1E",
    secondaryLabel: "rgba(60,60,67,0.6)",
    tertiaryLabel: "rgba(60,60,67,0.3)",
    separator: "rgba(60,60,67,0.18)",
    groupedBackground: "#F2F2F7",
    fill: "rgba(120,120,128,0.12)",
    material: "rgba(255,255,255,0.72)",
    card: "#FFFFFF",
  },
  dark: {
    blue: "#0A84FF",
    green: "#30D158",
    orange: "#FF9F0A",
    red: "#FF453A",
    purple: "#BF5AF2",
    gray: "#8E8E93",
    label: "#FFFFFF",
    secondaryLabel: "rgba(235,235,245,0.6)",
    tertiaryLabel: "rgba(235,235,245,0.3)",
    separator: "rgba(84,84,88,0.6)",
    groupedBackground: "#000000",
    fill: "rgba(118,118,128,0.24)",
    material: "rgba(30,30,32,0.72)",
    card: "#1C1C1E",
  },
};

declare module "@mui/material/styles" {
  interface Palette {
    system: (typeof systemColors)["light"];
  }
  interface PaletteOptions {
    system?: (typeof systemColors)["light"];
  }
}

export function createAppleTheme(mode: PaletteMode) {
  const colors = systemColors[mode];
  return createTheme({
    palette: {
      mode,
      primary: { main: colors.blue },
      success: { main: colors.green },
      warning: { main: colors.orange },
      error: { main: colors.red },
      text: {
        primary: colors.label,
        secondary: colors.secondaryLabel,
        disabled: colors.tertiaryLabel,
      },
      divider: colors.separator,
      background: { default: colors.groupedBackground, paper: colors.card },
      system: colors,
    },
    shape: { borderRadius: 4 },
    typography: {
      fontFamily: systemFont,
      h1: { fontSize: 28, fontWeight: 700, letterSpacing: "0.012em" },
      h2: { fontSize: 22, fontWeight: 700, letterSpacing: "0.016em" },
      h3: { fontSize: 20, fontWeight: 600, letterSpacing: "0.019em" },
      subtitle1: { fontSize: 17, fontWeight: 600, letterSpacing: "-0.022em" },
      body1: { fontSize: 17, letterSpacing: "-0.022em" },
      body2: { fontSize: 15, letterSpacing: "-0.012em" },
      caption: { fontSize: 13, letterSpacing: "-0.004em" },
      overline: {
        fontSize: 13,
        fontWeight: 400,
        letterSpacing: "-0.004em",
        textTransform: "uppercase",
        lineHeight: 1.4,
      },
      button: { textTransform: "none", fontWeight: 600, fontSize: 17, letterSpacing: "-0.022em" },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            WebkitFontSmoothing: "antialiased",
            MozOsxFontSmoothing: "grayscale",
            overscrollBehavior: "none",
          },
          "input[type=datetime-local]::-webkit-calendar-picker-indicator": {
            filter: mode === "dark" ? "invert(1)" : "none",
            opacity: 0.6,
            cursor: "pointer",
          },
        },
      },
      MuiButtonBase: { defaultProps: { disableRipple: true } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 12,
            minHeight: 50,
            transition: "opacity 120ms ease, transform 120ms ease",
            "&:active": { opacity: 0.7, transform: "scale(0.985)" },
          },
          contained: { "&:hover": { backgroundColor: alpha(colors.blue, 0.88) } },
          text: { minHeight: 0, padding: "4px 8px", fontWeight: 400 },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: { transition: "opacity 120ms ease", "&:active": { opacity: 0.6 } },
        },
      },
      MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
      MuiInputBase: {
        styleOverrides: {
          root: { fontSize: 17, letterSpacing: "-0.022em" },
          input: { "&::placeholder": { color: colors.tertiaryLabel, opacity: 1 } },
        },
      },
      MuiSwitch: {
        styleOverrides: {
          root: { width: 51, height: 31, padding: 0, overflow: "visible" },
          switchBase: {
            padding: 2,
            "&.Mui-checked": {
              transform: "translateX(20px)",
              color: "#fff",
              "& + .MuiSwitch-track": { backgroundColor: colors.green, opacity: 1 },
            },
            "&.Mui-focusVisible .MuiSwitch-thumb": {
              outline: `3px solid ${alpha(colors.blue, 0.5)}`,
            },
          },
          thumb: {
            width: 27,
            height: 27,
            boxShadow: "0 3px 8px rgba(0,0,0,0.15), 0 3px 1px rgba(0,0,0,0.06)",
          },
          track: {
            borderRadius: 16,
            opacity: 1,
            backgroundColor: mode === "dark" ? "rgba(120,120,128,0.32)" : "rgba(120,120,128,0.16)",
            transition: "background-color 200ms ease",
          },
        },
      },
      MuiSlider: {
        styleOverrides: {
          root: { height: 4, padding: "14px 0" },
          rail: { backgroundColor: colors.fill, opacity: 1 },
          track: { border: "none" },
          thumb: {
            width: 28,
            height: 28,
            backgroundColor: "#fff",
            boxShadow: "0 0.5px 4px rgba(0,0,0,0.12), 0 6px 13px rgba(0,0,0,0.12)",
            "&::before": { display: "none" },
            "&:hover, &.Mui-focusVisible, &.Mui-active": {
              boxShadow: `0 0.5px 4px rgba(0,0,0,0.12), 0 6px 13px rgba(0,0,0,0.12), 0 0 0 4px ${alpha(colors.blue, 0.2)}`,
            },
          },
          mark: { width: 2, height: 8, borderRadius: 1, backgroundColor: colors.tertiaryLabel },
          markActive: { backgroundColor: "rgba(255,255,255,0.7)" },
          markLabel: { fontSize: 11, color: colors.secondaryLabel, top: 34 },
        },
      },
      MuiToggleButtonGroup: {
        styleOverrides: {
          root: {
            backgroundColor: colors.fill,
            borderRadius: 9,
            padding: 2,
            gap: 2,
          },
          grouped: {
            border: 0,
            "&.MuiToggleButtonGroup-grouped": { borderRadius: 7, margin: 0 },
          },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            flex: 1,
            border: 0,
            padding: "5px 10px",
            fontSize: 13,
            fontWeight: 500,
            color: colors.label,
            textTransform: "none",
            letterSpacing: "-0.004em",
            transition: "background-color 180ms ease, box-shadow 180ms ease",
            "&.Mui-selected, &.Mui-selected:hover": {
              color: colors.label,
              fontWeight: 600,
              backgroundColor: mode === "dark" ? "#636366" : "#FFFFFF",
              boxShadow: "0 3px 8px rgba(0,0,0,0.12), 0 3px 1px rgba(0,0,0,0.04)",
            },
            "&:hover": { backgroundColor: "transparent" },
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: mode === "dark" ? "rgba(58,58,60,0.95)" : "rgba(28,28,30,0.9)",
            backdropFilter: "blur(20px)",
            fontSize: 13,
            borderRadius: 8,
            padding: "6px 10px",
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { borderRadius: 14, backgroundColor: colors.groupedBackground },
        },
      },
      MuiAutocomplete: {
        styleOverrides: {
          paper: {
            borderRadius: 12,
            marginTop: 6,
            backgroundColor: colors.material,
            backdropFilter: "saturate(180%) blur(30px)",
            boxShadow: "0 10px 40px rgba(0,0,0,0.18)",
            border: `0.5px solid ${colors.separator}`,
          },
          listbox: { padding: 4 },
          option: {
            borderRadius: 8,
            minHeight: 44,
            "&.Mui-focused": { backgroundColor: alpha(colors.blue, 0.12) },
            '&[aria-selected="true"]': { backgroundColor: alpha(colors.blue, 0.16) },
          },
          noOptions: { fontSize: 15, color: colors.secondaryLabel },
          loading: { fontSize: 15, color: colors.secondaryLabel },
        },
      },
      MuiAlert: {
        styleOverrides: { root: { borderRadius: 12, alignItems: "center" } },
      },
    },
  });
}

export function glass(mode: PaletteMode) {
  const colors = systemColors[mode];
  return {
    backgroundColor: colors.material,
    backdropFilter: "saturate(180%) blur(30px)",
    WebkitBackdropFilter: "saturate(180%) blur(30px)",
    border: `0.5px solid ${mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)"}`,
    boxShadow:
      mode === "dark"
        ? "0 12px 40px rgba(0,0,0,0.5)"
        : "0 12px 40px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.05)",
  } as const;
}
