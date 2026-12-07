import BedtimeRoundedIcon from "@mui/icons-material/BedtimeRounded";
import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import LocalShippingRoundedIcon from "@mui/icons-material/LocalShippingRounded";
import PlaceRoundedIcon from "@mui/icons-material/PlaceRounded";
import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import "maplibre-gl/dist/maplibre-gl.css";
import "../lib/maplibre";
import { useEffect, useMemo, useRef, useState } from "react";
import MapView, {
  Layer,
  type MapLayerMouseEvent,
  type MapRef,
  Marker,
  NavigationControl,
  Popup,
  Source,
} from "react-map-gl/maplibre";
import type { CorridorHeatmap, HeatmapMetric, LngLat, TripPlan, TripRoute } from "../api/types";
import { formatClock, formatCompactDuration, formatNumber } from "../lib/format";
import { buildHeatmapFeatures, cellRadius, colorAt } from "../lib/heatmap";
import { describeConditions, describeWeatherCode } from "../lib/itinerary";
import { FACTOR_LABELS, RISK_COLORS, riskColor, riskLabel } from "../lib/risk";
import { boundsOf, calloutAnchor, positionAtElapsed } from "../lib/timeline";

const MAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

const INITIAL_VIEW = { longitude: -98.5, latitude: 39.5, zoom: 3.6 };

export interface MapPadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface TripMapProps {
  plan: TripPlan | null;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  hour: number;
  heatmap: CorridorHeatmap | undefined;
  heatmapVisible: boolean;
  metric: HeatmapMetric;
  activeCheckpoint: number | null;
  onCheckpoint: (index: number | null) => void;
  padding: MapPadding;
}

function routeCollection(routes: TripRoute[]) {
  return {
    type: "FeatureCollection" as const,
    features: routes.map((route) => ({
      type: "Feature" as const,
      properties: { key: route.key },
      geometry: { type: "LineString" as const, coordinates: route.geometry.coordinates },
    })),
  };
}

function checkpointCollection(route: TripRoute | undefined) {
  return {
    type: "FeatureCollection" as const,
    features: (route?.checkpoints ?? []).map((checkpoint) => ({
      type: "Feature" as const,
      properties: {
        index: checkpoint.index,
        color: riskColor(checkpoint.risk?.level),
        severity: checkpoint.risk?.score ?? -1,
      },
      geometry: { type: "Point" as const, coordinates: [checkpoint.lon, checkpoint.lat] },
    })),
  };
}

function Callout({
  route,
  selected,
  recommended,
  onSelect,
}: {
  route: TripRoute;
  selected: boolean;
  recommended: boolean;
  onSelect: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={(event: React.MouseEvent) => {
        event.stopPropagation();
        onSelect();
      }}
      aria-label={`Select route taking ${formatCompactDuration(route.elapsed_seconds)}`}
      sx={{
        all: "unset",
        cursor: "pointer",
        position: "relative",
        px: 1.25,
        py: 0.625,
        borderRadius: "10px",
        bgcolor: selected ? "system.blue" : "background.paper",
        color: selected ? "#fff" : "text.primary",
        boxShadow: "0 2px 10px rgba(0,0,0,0.2)",
        transform: selected ? "scale(1.06)" : "none",
        transition: "transform 160ms ease, background-color 160ms ease",
        textAlign: "center",
        "&::after": {
          content: '""',
          position: "absolute",
          left: "50%",
          bottom: -5,
          width: 10,
          height: 10,
          transform: "translateX(-50%) rotate(45deg)",
          bgcolor: selected ? "system.blue" : "background.paper",
          borderRadius: "0 0 3px 0",
        },
        "&:focus-visible": { outline: "3px solid", outlineColor: "system.blue", outlineOffset: 2 },
      }}
    >
      <Typography
        component="span"
        sx={{ display: "block", fontSize: 14, fontWeight: 700, lineHeight: 1.2 }}
      >
        {formatCompactDuration(route.elapsed_seconds)}
      </Typography>
      {recommended && (
        <Typography
          component="span"
          sx={{ display: "block", fontSize: 11, fontWeight: 600, opacity: selected ? 0.9 : 0.7 }}
        >
          Recommended
        </Typography>
      )}
    </Box>
  );
}

function Truck({ selected, phase }: { selected: boolean; phase: string }) {
  return (
    <Box
      aria-hidden
      sx={{
        width: selected ? 30 : 22,
        height: selected ? 30 : 22,
        borderRadius: "50%",
        bgcolor: selected ? "system.blue" : "#8E8E93",
        color: "#fff",
        display: "grid",
        placeItems: "center",
        border: "2.5px solid #fff",
        boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
        opacity: phase === "arrived" && !selected ? 0.6 : 1,
        "& svg": { fontSize: selected ? 17 : 12 },
      }}
    >
      <LocalShippingRoundedIcon />
    </Box>
  );
}

function Endpoint({ kind }: { kind: "origin" | "destination" }) {
  if (kind === "origin") {
    return (
      <Box
        sx={{
          width: 18,
          height: 18,
          borderRadius: "50%",
          bgcolor: "#fff",
          border: "5px solid",
          borderColor: "system.blue",
          boxShadow: "0 1px 6px rgba(0,0,0,0.35)",
        }}
      />
    );
  }
  return (
    <Box
      sx={{
        width: 34,
        height: 34,
        borderRadius: "50% 50% 50% 0",
        transform: "rotate(-45deg)",
        bgcolor: "system.red",
        display: "grid",
        placeItems: "center",
        boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
        border: "2px solid #fff",
      }}
    >
      <PlaceRoundedIcon sx={{ color: "#fff", fontSize: 18, transform: "rotate(45deg)" }} />
    </Box>
  );
}

export default function TripMap({
  plan,
  selectedKey,
  onSelect,
  hour,
  heatmap,
  heatmapVisible,
  metric,
  activeCheckpoint,
  onCheckpoint,
  padding,
}: TripMapProps) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const mapRef = useRef<MapRef>(null);
  const [cursor, setCursor] = useState("");
  const [loaded, setLoaded] = useState(false);
  const paddingRef = useRef(padding);
  paddingRef.current = padding;

  const routes = plan?.routes ?? [];
  const selected = routes.find((route) => route.key === selectedKey);
  const routeData = useMemo(() => routeCollection(plan?.routes ?? []), [plan]);
  const checkpointData = useMemo(() => checkpointCollection(selected), [selected]);
  const heatmapData = useMemo(
    () => (heatmap ? buildHeatmapFeatures(heatmap, metric) : null),
    [heatmap, metric],
  );
  const callouts = useMemo(() => {
    const lines = (plan?.routes ?? []).map((route) => route.geometry.coordinates);
    return (plan?.routes ?? []).map((route, index) => ({
      route,
      anchor: calloutAnchor(
        route.geometry.coordinates,
        lines.filter((_, other) => other !== index),
      ),
    }));
  }, [plan]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !plan) return;
    const bounds = boundsOf(plan.routes.map((route) => route.geometry.coordinates));
    if (bounds) map.fitBounds(bounds, { padding: paddingRef.current, duration: 900, maxZoom: 12 });
  }, [plan, loaded]);

  const active = selected?.checkpoints.find((checkpoint) => checkpoint.index === activeCheckpoint);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !active) return;
    const point: LngLat = [active.lon, active.lat];
    const view = map.getBounds();
    if (!view.contains(point)) {
      map.easeTo({ center: point, padding: paddingRef.current, duration: 600 });
    }
  }, [active]);

  const heatmapOffsetHours =
    plan && heatmap ? (Date.parse(plan.departure_at) / 1000 - heatmap.start_epoch) / 3600 : 0;
  const lastHeatmapHour = heatmap ? heatmap.hours - 1 : 0;
  const heatmapHour = hour + heatmapOffsetHours;
  const meanLatitude = plan ? (plan.origin.lat + plan.destination.lat) / 2 : 0;

  function handleClick(event: MapLayerMouseEvent) {
    const feature = event.features?.[0];
    if (!feature) {
      onCheckpoint(null);
      return;
    }
    if (feature.layer.id === "checkpoints") {
      onCheckpoint(Number(feature.properties?.index));
    } else if (feature.layer.id === "route-hit") {
      onSelect(String(feature.properties?.key));
    }
  }

  return (
    <MapView
      ref={mapRef}
      initialViewState={INITIAL_VIEW}
      mapStyle={MAP_STYLES[mode]}
      style={{ position: "absolute", inset: 0 }}
      interactiveLayerIds={plan ? ["checkpoints", "route-hit"] : []}
      onClick={handleClick}
      onMouseEnter={() => setCursor("pointer")}
      onMouseLeave={() => setCursor("")}
      cursor={cursor}
      onLoad={() => setLoaded(true)}
      attributionControl={{ compact: true }}
      dragRotate={false}
      pitchWithRotate={false}
      touchPitch={false}
      maxPitch={0}
    >
      <NavigationControl position="top-right" showCompass={false} />

      {heatmapData && heatmap && (
        <Source id="corridor-weather" type="geojson" data={heatmapData}>
          <Layer
            id="corridor-weather"
            type="circle"
            layout={{ visibility: heatmapVisible ? "visible" : "none" }}
            paint={{
              "circle-color": colorAt(heatmapHour, lastHeatmapHour, metric),
              "circle-radius": cellRadius(heatmap.step_degrees, meanLatitude),
              "circle-blur": 0.9,
              "circle-opacity": mode === "dark" ? 0.55 : 0.6,
              "circle-pitch-alignment": "map",
            }}
          />
        </Source>
      )}

      <Source id="routes" type="geojson" data={routeData}>
        <Layer
          id="route-casing"
          type="line"
          layout={{ "line-cap": "round", "line-join": "round" }}
          paint={{
            "line-color": mode === "dark" ? "#1C1C1E" : "#FFFFFF",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 6, 10, 11],
          }}
        />
        <Layer
          id="route-alternates"
          type="line"
          filter={["!=", ["get", "key"], selectedKey ?? ""]}
          layout={{ "line-cap": "round", "line-join": "round" }}
          paint={{
            "line-color": mode === "dark" ? "#5E8BC7" : "#9DC1F2",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 10, 7],
          }}
        />
        <Layer
          id="route-selected-casing"
          type="line"
          filter={["==", ["get", "key"], selectedKey ?? ""]}
          layout={{ "line-cap": "round", "line-join": "round" }}
          paint={{
            "line-color": mode === "dark" ? "#0040A0" : "#0060D0",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 7, 10, 12],
          }}
        />
        <Layer
          id="route-selected"
          type="line"
          filter={["==", ["get", "key"], selectedKey ?? ""]}
          layout={{ "line-cap": "round", "line-join": "round" }}
          paint={{
            "line-color": theme.palette.system.blue,
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 5, 10, 9],
          }}
        />
        <Layer
          id="route-hit"
          type="line"
          paint={{ "line-color": "#000", "line-opacity": 0, "line-width": 18 }}
        />
      </Source>

      <Source id="checkpoints" type="geojson" data={checkpointData}>
        <Layer
          id="checkpoints"
          type="circle"
          layout={{ "circle-sort-key": ["get", "severity"] }}
          paint={{
            "circle-color": ["get", "color"],
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              4,
              ["case", ["==", ["get", "index"], activeCheckpoint ?? -1], 7, 3.5],
              10,
              ["case", ["==", ["get", "index"], activeCheckpoint ?? -1], 10, 6.5],
            ],
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 1.25, 10, 2],
          }}
        />
      </Source>

      {plan && (
        <>
          <Marker longitude={plan.origin.lon} latitude={plan.origin.lat}>
            <Endpoint kind="origin" />
          </Marker>
          <Marker
            longitude={plan.destination.lon}
            latitude={plan.destination.lat}
            anchor="bottom"
            offset={[0, -4]}
          >
            <Endpoint kind="destination" />
          </Marker>
        </>
      )}

      {selected?.rest_stops.map((stop) => (
        <Marker key={stop.arrive_at} longitude={stop.lon} latitude={stop.lat}>
          <Box
            title={`${stop.kind === "off_duty" ? "10-hour rest" : "30-minute break"} · ${formatClock(stop.arrive_at)}`}
            sx={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              bgcolor: "#5856D6",
              color: "#fff",
              border: "2px solid #fff",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 1px 5px rgba(0,0,0,0.3)",
              "& svg": { fontSize: 12 },
            }}
          >
            {stop.kind === "off_duty" ? <BedtimeRoundedIcon /> : <CoffeeRoundedIcon />}
          </Box>
        </Marker>
      ))}

      {routes.length > 1 &&
        callouts.map(({ route, anchor }) => (
          <Marker
            key={`callout-${route.key}`}
            longitude={anchor[0]}
            latitude={anchor[1]}
            anchor="bottom"
            offset={[0, -10]}
            style={{ zIndex: route.key === selectedKey ? 3 : 2 }}
          >
            <Callout
              route={route}
              selected={route.key === selectedKey}
              recommended={route.key === plan?.recommended_key}
              onSelect={() => onSelect(route.key)}
            />
          </Marker>
        ))}

      {routes.map((route) => {
        const truck = positionAtElapsed(route.geometry, hour * 3600);
        const isSelected = route.key === selectedKey;
        return (
          <Marker
            key={`truck-${route.key}`}
            longitude={truck.position[0]}
            latitude={truck.position[1]}
            style={{ zIndex: isSelected ? 5 : 4 }}
          >
            <Truck selected={isSelected} phase={truck.phase} />
          </Marker>
        );
      })}

      {active && (
        <Popup
          longitude={active.lon}
          latitude={active.lat}
          anchor="bottom"
          offset={12}
          closeButton={false}
          onClose={() => onCheckpoint(null)}
          maxWidth="280px"
          className="checkpoint-popup"
        >
          <Box sx={{ minWidth: 200 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
              <Box
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  bgcolor: riskColor(active.risk?.level),
                }}
              />
              <Typography variant="body2" sx={{ fontWeight: 700, flex: 1 }}>
                {riskLabel(active.risk?.level)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Mile {formatNumber(active.mile)}
              </Typography>
            </Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              ETA {formatClock(active.eta)}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              {[
                describeWeatherCode(active.conditions?.weather_code),
                describeConditions(active.conditions),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Typography>
            {active.risk && (
              <Box sx={{ display: "flex", gap: 0.75, mt: 1, flexWrap: "wrap" }}>
                {(
                  Object.entries(active.risk.factors) as [keyof typeof FACTOR_LABELS, string][]
                ).map(([factor, level]) => (
                  <Box
                    key={factor}
                    sx={{
                      fontSize: 11,
                      fontWeight: 600,
                      px: 0.75,
                      py: 0.25,
                      borderRadius: "6px",
                      color: RISK_COLORS[level as keyof typeof RISK_COLORS],
                      bgcolor: `color-mix(in srgb, ${RISK_COLORS[level as keyof typeof RISK_COLORS]} 14%, transparent)`,
                    }}
                  >
                    {FACTOR_LABELS[factor]} · {riskLabel(level as never)}
                  </Box>
                ))}
              </Box>
            )}
            {active.risk?.load_adjusted && (
              <Typography
                variant="caption"
                color="text.secondary"
                component="div"
                sx={{ mt: 0.75 }}
              >
                Wind rating raised for a {plan?.load_weight_lb.toLocaleString()} lb load.
              </Typography>
            )}
          </Box>
        </Popup>
      )}
    </MapView>
  );
}
