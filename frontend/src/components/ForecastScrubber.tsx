import LayersClearRoundedIcon from "@mui/icons-material/LayersClearRounded";
import LayersRoundedIcon from "@mui/icons-material/LayersRounded";
import PauseRounded from "@mui/icons-material/PauseRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import Slider from "@mui/material/Slider";
import { useTheme } from "@mui/material/styles";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useEffect, useRef } from "react";
import type { HeatmapMetric } from "../api/types";
import { formatClock, formatCompactDuration } from "../lib/format";
import { METRIC_SCALES } from "../lib/heatmap";
import { glass } from "../theme/appleTheme";

export const FORECAST_HOURS = 48;
const PLAYBACK_HOURS_PER_SECOND = 4;

interface ForecastScrubberProps {
  departureAt: string;
  hour: number;
  onHour: (hour: number) => void;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
  metric: HeatmapMetric;
  onMetric: (metric: HeatmapMetric) => void;
  heatmapVisible: boolean;
  onHeatmapVisible: (visible: boolean) => void;
  heatmapStatus: "pending" | "error" | "success";
}

const MARKS = [0, 12, 24, 36, 48].map((value) => ({
  value,
  label: value === 0 ? "Depart" : `+${value}h`,
}));

export function usePlayback(
  playing: boolean,
  hour: number,
  onHour: (hour: number) => void,
  onPlaying: (playing: boolean) => void,
) {
  const hourRef = useRef(hour);
  hourRef.current = hour;
  useEffect(() => {
    if (!playing) return;
    if (hourRef.current >= FORECAST_HOURS) {
      hourRef.current = 0;
      onHour(0);
    }
    let frame = 0;
    let previous: number | null = null;
    const tick = (time: number) => {
      const delta = previous === null ? 0 : (time - previous) / 1000;
      previous = time;
      const next = Math.min(FORECAST_HOURS, hourRef.current + delta * PLAYBACK_HOURS_PER_SECOND);
      hourRef.current = next;
      onHour(next);
      if (next >= FORECAST_HOURS) {
        onPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, onHour, onPlaying]);
}

function Legend({ metric }: { metric: HeatmapMetric }) {
  const scale = METRIC_SCALES[metric];
  const gradient = scale.stops
    .filter(([stop]) => stop >= 0)
    .map(([stop, color]) => `${color} ${stop * 100}%`)
    .join(", ");
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box
        sx={{
          height: 6,
          borderRadius: 3,
          background: `linear-gradient(90deg, ${gradient})`,
          border: 0.5,
          borderColor: "divider",
        }}
      />
      <Box sx={{ position: "relative", height: 14, mt: 0.25 }}>
        {scale.ticks.map(([stop, label]) => (
          <Typography
            key={label}
            variant="caption"
            color="text.secondary"
            sx={{
              position: "absolute",
              left: `${stop * 100}%`,
              transform: stop >= 1 ? "translateX(-100%)" : "translateX(-50%)",
              fontSize: 10,
              lineHeight: "14px",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </Typography>
        ))}
      </Box>
    </Box>
  );
}

export default function ForecastScrubber({
  departureAt,
  hour,
  onHour,
  playing,
  onPlaying,
  metric,
  onMetric,
  heatmapVisible,
  onHeatmapVisible,
  heatmapStatus,
}: ForecastScrubberProps) {
  const theme = useTheme();
  usePlayback(playing, hour, onHour, onPlaying);
  const moment = Date.parse(departureAt) + hour * 3_600_000;
  const scale = METRIC_SCALES[metric];

  return (
    <Box
      sx={{
        ...glass(theme.palette.mode),
        borderRadius: 4,
        px: 2,
        pt: 1.25,
        pb: 0.5,
        width: "100%",
        maxWidth: 640,
        pointerEvents: "auto",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <IconButton
          aria-label={playing ? "Pause forecast" : "Play forecast"}
          onClick={() => onPlaying(!playing)}
          sx={{
            bgcolor: "system.fill",
            width: 36,
            height: 36,
            "&:hover": { bgcolor: "system.fill" },
          }}
        >
          {playing ? <PauseRounded /> : <PlayArrowRounded />}
        </IconButton>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            variant="body2"
            sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
            noWrap
          >
            {formatClock(moment)}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {hour < 1 / 60
              ? "At departure"
              : `${formatCompactDuration(hour * 3600)} after departure`}
          </Typography>
        </Box>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={metric}
          onChange={(_, value: HeatmapMetric | null) => value && onMetric(value)}
          aria-label="Heatmap layer"
          sx={{ display: { xs: "none", sm: "flex" } }}
        >
          {(Object.keys(METRIC_SCALES) as HeatmapMetric[]).map((key) => (
            <ToggleButton key={key} value={key} sx={{ px: 1.25 }}>
              {METRIC_SCALES[key].label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Tooltip title={heatmapVisible ? "Hide weather layer" : "Show weather layer"}>
          <IconButton
            aria-label={heatmapVisible ? "Hide weather layer" : "Show weather layer"}
            onClick={() => onHeatmapVisible(!heatmapVisible)}
            sx={{ color: heatmapVisible ? "system.blue" : "text.secondary" }}
          >
            {heatmapStatus === "pending" && heatmapVisible ? (
              <CircularProgress size={20} />
            ) : heatmapVisible ? (
              <LayersRoundedIcon />
            ) : (
              <LayersClearRoundedIcon />
            )}
          </IconButton>
        </Tooltip>
      </Box>
      <Box sx={{ px: 1 }}>
        <Slider
          value={hour}
          min={0}
          max={FORECAST_HOURS}
          step={0.25}
          marks={MARKS}
          onChange={(_, value) => {
            if (playing) onPlaying(false);
            onHour(value as number);
          }}
          aria-label="Forecast hour"
          getAriaValueText={(value) => `${value} hours after departure`}
          valueLabelDisplay="off"
          sx={{ mb: 2.25 }}
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          flexWrap: { xs: "wrap", sm: "nowrap" },
          alignItems: "center",
          columnGap: 1.5,
          rowGap: 1,
          pb: 0.75,
        }}
      >
        <ToggleButtonGroup
          exclusive
          size="small"
          value={metric}
          onChange={(_, value: HeatmapMetric | null) => value && onMetric(value)}
          aria-label="Heatmap layer"
          sx={{ display: { xs: "flex", sm: "none" }, flexShrink: 0 }}
        >
          {(Object.keys(METRIC_SCALES) as HeatmapMetric[]).map((key) => (
            <ToggleButton key={key} value={key} sx={{ px: 1 }}>
              {METRIC_SCALES[key].label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ whiteSpace: "nowrap", display: { xs: "none", sm: "block" } }}
        >
          {scale.label}
          {scale.unit ? ` (${scale.unit})` : ""}
        </Typography>
        <Box sx={{ flex: { xs: "1 1 100%", sm: 1 }, minWidth: 0, px: { xs: 0.5, sm: 0 } }}>
          {heatmapStatus === "error" ? (
            <Typography variant="caption" color="error">
              Weather layer is unavailable right now.
            </Typography>
          ) : (
            <Legend metric={metric} />
          )}
        </Box>
      </Box>
    </Box>
  );
}
