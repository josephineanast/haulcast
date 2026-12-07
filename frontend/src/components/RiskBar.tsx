import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import { type Exposure, RISK_LEVELS } from "../api/types";
import { formatMiles } from "../lib/format";
import { RISK_COLORS, RISK_LABELS } from "../lib/risk";

export function exposureSegments(exposure: Exposure) {
  const segments = RISK_LEVELS.map((level) => ({
    key: level,
    miles: exposure.miles_by_level[level] ?? 0,
    color: RISK_COLORS[level],
    label: RISK_LABELS[level],
  }));
  segments.push({
    key: "unknown" as never,
    miles: exposure.unknown_miles,
    color: RISK_COLORS.unknown,
    label: RISK_LABELS.unknown,
  });
  return segments.filter((segment) => segment.miles > 0);
}

export default function RiskBar({ exposure, height = 6 }: { exposure: Exposure; height?: number }) {
  const segments = exposureSegments(exposure);
  const total = segments.reduce((sum, segment) => sum + segment.miles, 0);
  return (
    <Box
      role="img"
      aria-label={segments
        .map((segment) => `${segment.label} ${formatMiles(segment.miles)}`)
        .join(", ")}
      sx={{
        display: "flex",
        gap: "2px",
        height,
        borderRadius: height,
        overflow: "hidden",
        bgcolor: "system.fill",
      }}
    >
      {total > 0 &&
        segments.map((segment) => (
          <Tooltip key={segment.key} title={`${segment.label} · ${formatMiles(segment.miles)}`}>
            <Box
              sx={{
                flexGrow: segment.miles,
                flexBasis: 0,
                minWidth: 3,
                bgcolor: segment.color,
              }}
            />
          </Tooltip>
        ))}
    </Box>
  );
}
