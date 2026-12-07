import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import type { TripRoute } from "../api/types";
import { formatClock, formatDuration, formatMiles } from "../lib/format";
import { riskColor, riskLabel } from "../lib/risk";
import RiskBar from "./RiskBar";

interface RouteListProps {
  routes: TripRoute[];
  recommendedKey: string;
  selectedKey: string;
  onSelect: (key: string) => void;
}

function Tag({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <Box
      component="span"
      sx={{
        px: 0.875,
        py: 0.25,
        borderRadius: "6px",
        fontSize: 12,
        fontWeight: 600,
        color,
        bgcolor: `color-mix(in srgb, ${color} 14%, transparent)`,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </Box>
  );
}

function viaLabel(route: TripRoute): string {
  const names = route.road_names.slice(0, 2);
  return names.length > 0 ? `via ${names.join(" and ")}` : formatMiles(route.distance_miles);
}

export function routeName(route: TripRoute): string {
  return route.road_names[0] ? `via ${route.road_names[0]}` : `Route ${route.rank}`;
}

export default function RouteList({
  routes,
  recommendedKey,
  selectedKey,
  onSelect,
}: RouteListProps) {
  const ordered = [...routes].sort((a, b) => a.rank - b.rank);
  return (
    <Box
      role="radiogroup"
      aria-label="Route options"
      sx={{ bgcolor: "background.paper", borderRadius: 3, overflow: "hidden" }}
    >
      {ordered.map((route, index) => {
        const selected = route.key === selectedKey;
        const peak = route.exposure.peak_level;
        return (
          <ButtonBase
            key={route.key}
            role="radio"
            aria-checked={selected}
            onClick={() => onSelect(route.key)}
            sx={{
              display: "block",
              width: "100%",
              textAlign: "left",
              px: 2,
              py: 1.5,
              borderTop: index > 0 ? 0.5 : 0,
              borderColor: "divider",
              position: "relative",
              transition: "background-color 150ms ease",
              "&::before": {
                content: '""',
                position: "absolute",
                left: 0,
                top: 10,
                bottom: 10,
                width: 4,
                borderRadius: "0 4px 4px 0",
                bgcolor: selected ? "system.blue" : "transparent",
                transition: "background-color 150ms ease",
              },
              "&:hover": { bgcolor: "action.hover" },
              "&.Mui-focusVisible": { bgcolor: "action.focus" },
            }}
          >
            <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
              <Typography
                component="span"
                sx={{ fontSize: 22, fontWeight: 700, letterSpacing: "0.016em", lineHeight: 1.2 }}
              >
                {formatDuration(route.elapsed_seconds)}
              </Typography>
              <Box sx={{ flex: 1 }} />
              {route.key === recommendedKey && <Tag color="#34C759">Recommended</Tag>}
              {route.is_fastest && <Tag color="#007AFF">Fastest</Tag>}
            </Box>
            <Typography variant="body2" color="text.secondary" noWrap sx={{ mt: 0.25 }}>
              {formatMiles(route.distance_miles)} · Arrive {formatClock(route.arrival_at)}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {viaLabel(route)}
              {route.has_tolls ? " · Tolls" : ""}
              {route.has_ferry ? " · Ferry" : ""}
            </Typography>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
              <Box sx={{ flex: 1 }}>
                <RiskBar exposure={route.exposure} />
              </Box>
              <Typography
                variant="caption"
                sx={{ fontWeight: 600, color: riskColor(peak), minWidth: 72, textAlign: "right" }}
              >
                {peak ? `Peak ${riskLabel(peak)}` : riskLabel(peak)}
              </Typography>
            </Box>
          </ButtonBase>
        );
      })}
    </Box>
  );
}
