import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { ApiError } from "./api/client";
import { useCorridorHeatmap, useTripPlanner } from "./api/queries";
import type { HeatmapMetric, TripRequest } from "./api/types";
import ForecastScrubber from "./components/ForecastScrubber";
import Notices from "./components/Notices";
import RiskRulesDialog from "./components/RiskRulesDialog";
import RouteDetails from "./components/RouteDetails";
import RouteList from "./components/RouteList";
import TripForm from "./components/TripForm";
import type { MapPadding } from "./components/TripMap";
import TripSummary from "./components/TripSummary";
import { mapServerErrors, newDraft, type TripDraft } from "./lib/tripForm";
import { glass } from "./theme/appleTheme";

const TripMap = lazy(() => import("./components/TripMap"));

const PANEL_WIDTH = 392;
const GAP = 16;

function failureMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError) {
    if (error.status === 400) return null;
    return error.message;
  }
  return "Something went wrong. Try again.";
}

export default function App() {
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down("md"));
  const planner = useTripPlanner();
  const plan = planner.data ?? null;
  const heatmap = useCorridorHeatmap(plan?.trip_id);

  const [draft, setDraft] = useState<TripDraft>(() => newDraft());
  const [editing, setEditing] = useState(true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hour, setHour] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [metric, setMetric] = useState<HeatmapMetric>("risk");
  const [heatmapVisible, setHeatmapVisible] = useState(true);
  const [activeCheckpoint, setActiveCheckpoint] = useState<number | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    if (!plan) return;
    setSelectedKey(plan.recommended_key);
    setHour(0);
    setPlaying(false);
    setActiveCheckpoint(null);
    setEditing(false);
  }, [plan]);

  const submit = useCallback(
    (request: TripRequest) => {
      setPlaying(false);
      planner.mutate(request);
    },
    [planner],
  );

  const selectRoute = useCallback((key: string) => {
    setSelectedKey(key);
    setActiveCheckpoint(null);
  }, []);

  const serverErrors =
    planner.error instanceof ApiError && planner.error.status === 400
      ? mapServerErrors(planner.error.fields)
      : {};
  const failure = failureMessage(planner.error);
  const selected = plan?.routes.find((route) => route.key === selectedKey) ?? null;

  const padding: MapPadding = compact
    ? { top: 48, bottom: 170, left: 40, right: 40 }
    : { top: 64, bottom: 200, left: PANEL_WIDTH + GAP * 3, right: 72 };

  const panel = (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2.5, p: 2, pb: 4 }}>
      <Box sx={{ px: 0.5, pt: 0.5 }}>
        <Typography variant="h1" component="h1">
          Haulcast
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Truck routes checked against the forecast, mile by mile.
        </Typography>
      </Box>

      {plan && !editing && <TripSummary plan={plan} onEdit={() => setEditing(true)} />}
      <Box sx={{ display: plan && !editing ? "none" : "block" }}>
        <TripForm
          draft={draft}
          onDraftChange={setDraft}
          pending={planner.isPending}
          serverErrors={serverErrors}
          onSubmit={submit}
        />
      </Box>

      {failure && (
        <Alert severity="error" variant="filled" onClose={() => planner.reset()}>
          {failure}
        </Alert>
      )}

      {plan && selected && !planner.isPending && (
        <>
          <Notices notices={plan.notices} />
          <Box component="section" sx={{ display: "grid", gap: 0.75 }}>
            <Typography variant="overline" color="text.secondary" component="h2" sx={{ px: 2 }}>
              {plan.routes.length === 1 ? "1 route" : `${plan.routes.length} routes`}
            </Typography>
            <RouteList
              routes={plan.routes}
              recommendedKey={plan.recommended_key}
              selectedKey={selected.key}
              onSelect={selectRoute}
            />
          </Box>
          <RouteDetails
            plan={plan}
            route={selected}
            activeCheckpoint={activeCheckpoint}
            onCheckpoint={(index) =>
              setActiveCheckpoint((current) => (current === index ? null : index))
            }
            onShowRules={() => setRulesOpen(true)}
          />
        </>
      )}
    </Box>
  );

  const map = (
    <Suspense
      fallback={<Box sx={{ position: "absolute", inset: 0, bgcolor: "background.default" }} />}
    >
      <TripMap
        plan={plan}
        selectedKey={selected?.key ?? null}
        onSelect={selectRoute}
        hour={hour}
        heatmap={heatmap.data}
        heatmapVisible={heatmapVisible}
        metric={metric}
        activeCheckpoint={activeCheckpoint}
        onCheckpoint={setActiveCheckpoint}
        padding={padding}
      />
    </Suspense>
  );

  const scrubber = plan && (
    <ForecastScrubber
      departureAt={plan.departure_at}
      hour={hour}
      onHour={setHour}
      playing={playing}
      onPlaying={setPlaying}
      metric={metric}
      onMetric={setMetric}
      heatmapVisible={heatmapVisible}
      onHeatmapVisible={setHeatmapVisible}
      heatmapStatus={heatmap.status}
    />
  );

  if (compact) {
    return (
      <Box sx={{ minHeight: "100dvh", bgcolor: "background.default" }}>
        <Box component="main" sx={{ position: "sticky", top: 0, height: "58dvh", zIndex: 0 }}>
          {map}
          <Box
            sx={{
              position: "absolute",
              left: 8,
              right: 8,
              bottom: 24,
              display: "flex",
              justifyContent: "center",
              pointerEvents: "none",
            }}
          >
            {scrubber}
          </Box>
        </Box>
        <Box
          component="aside"
          sx={{
            position: "relative",
            zIndex: 1,
            mt: -2,
            borderRadius: "16px 16px 0 0",
            bgcolor: "background.default",
            boxShadow: "0 -6px 24px rgba(0,0,0,0.12)",
            minHeight: "50dvh",
          }}
        >
          <Box
            sx={{
              width: 36,
              height: 5,
              borderRadius: 3,
              bgcolor: "text.disabled",
              mx: "auto",
              mt: 1,
            }}
          />
          {panel}
        </Box>
        <RiskRulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </Box>
    );
  }

  return (
    <Box sx={{ position: "fixed", inset: 0, overflow: "hidden" }}>
      <Box component="main" sx={{ position: "absolute", inset: 0, zIndex: 0 }}>
        {map}
      </Box>
      <Box
        component="aside"
        sx={{
          ...glass(theme.palette.mode),
          bgcolor: theme.palette.mode === "dark" ? "rgba(0,0,0,0.72)" : "rgba(242,242,247,0.82)",
          position: "absolute",
          zIndex: 1,
          top: GAP,
          left: GAP,
          bottom: GAP,
          width: PANEL_WIDTH,
          borderRadius: 5,
          overflowY: "auto",
          overflowX: "hidden",
          overscrollBehavior: "contain",
          scrollbarWidth: "thin",
        }}
      >
        {panel}
      </Box>
      <Box
        sx={{
          position: "absolute",
          zIndex: 1,
          left: PANEL_WIDTH + GAP * 2,
          right: GAP,
          bottom: GAP + 12,
          display: "flex",
          justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        {scrubber}
      </Box>
      <RiskRulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </Box>
  );
}
