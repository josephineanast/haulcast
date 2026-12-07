import BedtimeRoundedIcon from "@mui/icons-material/BedtimeRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CoffeeRoundedIcon from "@mui/icons-material/CoffeeRounded";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import { RISK_LEVELS, type TripPlan, type TripRoute } from "../api/types";
import { formatClock, formatDuration, formatMiles, formatNumber } from "../lib/format";
import { buildItinerary, describeConditions } from "../lib/itinerary";
import {
  explainRecommendation,
  FACTOR_LABELS,
  RISK_COLORS,
  RISK_LABELS,
  riskColor,
  riskLabel,
} from "../lib/risk";
import { GroupedList } from "./GroupedList";
import { routeName } from "./RouteList";

interface RouteDetailsProps {
  plan: TripPlan;
  route: TripRoute;
  activeCheckpoint: number | null;
  onCheckpoint: (index: number) => void;
  onShowRules: () => void;
}

function Recommendation({ plan, route }: { plan: TripPlan; route: TripRoute }) {
  const recommended = plan.routes.find((item) => item.key === plan.recommended_key) ?? route;
  const isRecommended = recommended.key === route.key;
  return (
    <Box sx={{ bgcolor: "background.paper", borderRadius: 3, p: 2, display: "flex", gap: 1.5 }}>
      <CheckCircleRoundedIcon sx={{ color: "system.green", mt: "1px" }} />
      <Box>
        <Typography variant="subtitle1" component="h3" sx={{ fontSize: 15 }}>
          {isRecommended ? "Recommended route" : `${routeName(recommended)} is recommended`}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {explainRecommendation(plan.deciding_criterion, plan.routes.length)}
        </Typography>
      </Box>
    </Box>
  );
}

function ExposureTable({ route }: { route: TripRoute }) {
  const exposure = route.exposure;
  const rows = [
    ...RISK_LEVELS.map((level) => ({
      key: level,
      label: RISK_LABELS[level],
      color: RISK_COLORS[level],
      miles: exposure.miles_by_level[level] ?? 0,
    })),
    {
      key: "unknown",
      label: RISK_LABELS.unknown,
      color: RISK_COLORS.unknown,
      miles: exposure.unknown_miles,
    },
  ].filter((row) => row.miles > 0 || row.key !== "unknown");
  const total = route.distance_miles || 1;
  return (
    <GroupedList
      header="Weather exposure"
      inset={36}
      footer={
        exposure.average_score !== null
          ? `Average risk ${formatNumber(exposure.average_score, 2)} on a 0 (Low) to 4 (No Travel) scale.`
          : undefined
      }
    >
      {rows.map((row) => (
        <Box
          key={row.key}
          sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2, minHeight: 40 }}
        >
          <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: row.color }} />
          <Typography variant="body2" sx={{ flex: 1 }}>
            {row.label}
          </Typography>
          <Typography
            variant="body2"
            color={row.miles > 0 ? "text.primary" : "text.disabled"}
            sx={{ fontVariantNumeric: "tabular-nums" }}
          >
            {row.miles > 0 ? formatMiles(row.miles) : "—"}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ width: 40, textAlign: "right", fontVariantNumeric: "tabular-nums" }}
          >
            {row.miles > 0 ? `${Math.max(1, Math.round((row.miles / total) * 100))}%` : ""}
          </Typography>
        </Box>
      ))}
    </GroupedList>
  );
}

function Summary({ route }: { route: TripRoute }) {
  const items = [
    ["Driving", formatDuration(route.driving_seconds)],
    ["Rest", route.resting_seconds > 0 ? formatDuration(route.resting_seconds) : "None"],
    ["Distance", formatMiles(route.distance_miles)],
    ["Arrive", formatClock(route.arrival_at)],
  ];
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        bgcolor: "background.paper",
        borderRadius: 3,
        rowGap: 1.5,
        py: 1.5,
      }}
    >
      {items.map(([label, value], index) => (
        <Box
          key={label}
          sx={{ px: 2, borderLeft: index % 2 ? 0.5 : 0, borderColor: "divider", minWidth: 0 }}
        >
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {label}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
            {value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function Itinerary({
  route,
  interval,
  activeCheckpoint,
  onCheckpoint,
}: Pick<RouteDetailsProps, "route" | "activeCheckpoint" | "onCheckpoint"> & { interval: number }) {
  const entries = buildItinerary(route);
  return (
    <Box component="section">
      <Typography variant="overline" color="text.secondary" component="h3" sx={{ px: 2, pb: 0.75 }}>
        Checkpoints every {interval} mi
      </Typography>
      <Box
        component="ol"
        sx={{ listStyle: "none", m: 0, p: 0, bgcolor: "background.paper", borderRadius: 3 }}
      >
        {entries.map((entry, position) => {
          const last = position === entries.length - 1;
          if (entry.kind === "rest") {
            const offDuty = entry.stop.kind === "off_duty";
            return (
              <Box
                component="li"
                key={`rest-${entry.at}`}
                sx={{ display: "flex", gap: 1.5, px: 2 }}
              >
                <Rail
                  color="#5856D6"
                  last={last}
                  icon={offDuty ? <BedtimeRoundedIcon /> : <CoffeeRoundedIcon />}
                />
                <Box sx={{ py: 1.25, flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {offDuty ? "10-hour rest" : "30-minute break"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" component="div">
                    Mile {formatNumber(entry.mile)} · {formatClock(entry.stop.arrive_at)} –{" "}
                    {formatClock(entry.stop.depart_at)}
                  </Typography>
                </Box>
              </Box>
            );
          }
          const { checkpoint } = entry;
          const level = checkpoint.risk?.level;
          const active = activeCheckpoint === checkpoint.index;
          const limiting = checkpoint.risk?.limiting_factors ?? [];
          return (
            <Box component="li" key={`cp-${checkpoint.index}`}>
              <ButtonBase
                onClick={() => onCheckpoint(checkpoint.index)}
                aria-pressed={active}
                sx={{
                  display: "flex",
                  gap: 1.5,
                  px: 2,
                  width: "100%",
                  textAlign: "left",
                  alignItems: "stretch",
                  bgcolor: active ? "action.selected" : "transparent",
                  "&:hover": { bgcolor: active ? "action.selected" : "action.hover" },
                }}
              >
                <Rail color={riskColor(level)} last={last} />
                <Box sx={{ py: 1.25, flex: 1, minWidth: 0 }}>
                  <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }} noWrap>
                      {formatClock(checkpoint.eta)}
                    </Typography>
                    <Typography variant="caption" sx={{ fontWeight: 600, color: riskColor(level) }}>
                      {riskLabel(level)}
                    </Typography>
                  </Box>
                  <Typography variant="caption" color="text.secondary" component="div" noWrap>
                    Mile {formatNumber(checkpoint.mile)} ·{" "}
                    {describeConditions(checkpoint.conditions)}
                  </Typography>
                  {level && level !== "low" && limiting.length > 0 && (
                    <Typography variant="caption" color="text.secondary" component="div">
                      Driven by{" "}
                      {limiting.map((factor) => FACTOR_LABELS[factor].toLowerCase()).join(" and ")}
                      {checkpoint.risk?.load_adjusted ? ", raised for this load" : ""}
                    </Typography>
                  )}
                </Box>
              </ButtonBase>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

function Rail({ color, last, icon }: { color: string; last: boolean; icon?: React.ReactNode }) {
  return (
    <Box
      sx={{
        position: "relative",
        width: 20,
        flexShrink: 0,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <Box
        sx={{
          position: "absolute",
          top: 0,
          bottom: last ? "50%" : 0,
          width: 2,
          bgcolor: "divider",
        }}
      />
      {icon ? (
        <Box
          sx={{
            position: "relative",
            mt: 1.5,
            width: 20,
            height: 20,
            borderRadius: "50%",
            bgcolor: color,
            color: "#fff",
            display: "grid",
            placeItems: "center",
            "& svg": { fontSize: 13 },
          }}
        >
          {icon}
        </Box>
      ) : (
        <Box
          sx={{
            position: "relative",
            mt: "17px",
            width: 12,
            height: 12,
            borderRadius: "50%",
            bgcolor: color,
            boxShadow: (theme) => `0 0 0 2px ${theme.palette.background.paper}`,
          }}
        />
      )}
    </Box>
  );
}

export default function RouteDetails({
  plan,
  route,
  activeCheckpoint,
  onCheckpoint,
  onShowRules,
}: RouteDetailsProps) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2.5 }}>
      <Recommendation plan={plan} route={route} />
      <Summary route={route} />
      <ExposureTable route={route} />
      <Itinerary
        route={route}
        interval={plan.checkpoint_interval_miles}
        activeCheckpoint={activeCheckpoint}
        onCheckpoint={onCheckpoint}
      />
      <Button
        onClick={onShowRules}
        startIcon={<InfoOutlinedIcon />}
        sx={{ justifySelf: "center", color: "system.blue" }}
        variant="text"
      >
        How risk is rated
      </Button>
    </Box>
  );
}
