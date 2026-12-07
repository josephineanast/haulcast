import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import LocalShippingRoundedIcon from "@mui/icons-material/LocalShippingRounded";
import PlaceRoundedIcon from "@mui/icons-material/PlaceRounded";
import ScaleRoundedIcon from "@mui/icons-material/ScaleRounded";
import SwapVertRoundedIcon from "@mui/icons-material/SwapVertRounded";
import TimelineRoundedIcon from "@mui/icons-material/TimelineRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import Switch from "@mui/material/Switch";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import { useState } from "react";
import type { CheckpointInterval, TripRequest } from "../api/types";
import { localTimeZoneName, nextWholeHour, toDateTimeInputValue } from "../lib/format";
import { type DraftErrors, MAX_DAYS_AHEAD, type TripDraft, validateDraft } from "../lib/tripForm";
import { GroupedList, IconTile, ListRow } from "./GroupedList";
import PlaceField from "./PlaceField";

interface TripFormProps {
  pending: boolean;
  serverErrors: DraftErrors;
  onSubmit: (request: TripRequest) => void;
}

const INTERVALS: CheckpointInterval[] = [10, 25, 50];

function OriginDot() {
  return (
    <Box
      sx={{
        width: 14,
        height: 14,
        mx: "4px",
        borderRadius: "50%",
        border: "3px solid",
        borderColor: "system.blue",
        flexShrink: 0,
      }}
    />
  );
}

function DestinationPin() {
  return <PlaceRoundedIcon sx={{ color: "system.red", fontSize: 22, flexShrink: 0 }} />;
}

export default function TripForm({ pending, serverErrors, onSubmit }: TripFormProps) {
  const [draft, setDraft] = useState<TripDraft>(() => ({
    origin: null,
    destination: null,
    departure: toDateTimeInputValue(nextWholeHour()),
    load: "30,000",
    interval: 25,
    hoursOfService: true,
  }));
  const [errors, setErrors] = useState<DraftErrors>({});
  const shown = { ...serverErrors, ...errors };

  function update<K extends keyof TripDraft>(key: K, value: TripDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      if (key === "departure") delete next.departure;
      if (key === "load") delete next.load;
      if (key === "origin" || key === "destination") {
        delete next.origin;
        delete next.destination;
      }
      return next;
    });
  }

  function swap() {
    setDraft((current) => ({
      ...current,
      origin: current.destination,
      destination: current.origin,
    }));
    setErrors({});
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const result = validateDraft(draft);
    setErrors(result.errors);
    if (result.request) onSubmit(result.request);
  }

  const now = new Date();
  const latest = new Date(now.getTime() + MAX_DAYS_AHEAD * 86_400_000);

  return (
    <Box component="form" noValidate onSubmit={submit} sx={{ display: "grid", gap: 2.5 }}>
      <Box sx={{ position: "relative" }}>
        <GroupedList inset={50}>
          <PlaceField
            label="Starting point"
            placeholder="Starting point"
            value={draft.origin}
            onChange={(place) => update("origin", place)}
            marker={<OriginDot />}
            error={shown.origin}
          />
          <PlaceField
            label="Destination"
            placeholder="Destination"
            value={draft.destination}
            onChange={(place) => update("destination", place)}
            marker={<DestinationPin />}
            error={shown.destination}
          />
        </GroupedList>
        <Tooltip title="Swap start and destination">
          <IconButton
            aria-label="Swap start and destination"
            onClick={swap}
            size="small"
            sx={{
              position: "absolute",
              right: 8,
              top: "50%",
              transform: "translateY(-50%)",
              bgcolor: "background.paper",
              color: "system.blue",
              border: 0.5,
              borderColor: "divider",
              "&:hover": { bgcolor: "background.paper" },
            }}
          >
            <SwapVertRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>

      <GroupedList
        inset={57}
        header="Trip"
        footer={`Hours of service adds a 30-minute break after 8 hours of driving and a 10-hour rest after 11. Times are in ${localTimeZoneName()}.`}
      >
        <ListRow
          label="Departs"
          htmlFor="departure"
          icon={
            <IconTile color="#FF3B30">
              <CalendarMonthRoundedIcon />
            </IconTile>
          }
          error={shown.departure}
        >
          <InputBase
            id="departure"
            type="datetime-local"
            value={draft.departure}
            onChange={(event) => update("departure", event.target.value)}
            inputProps={{
              min: toDateTimeInputValue(now),
              max: toDateTimeInputValue(latest),
              step: 900,
            }}
            sx={{
              fontSize: 15,
              bgcolor: "system.fill",
              borderRadius: "8px",
              px: 1,
              "& input": { py: 0.75, textAlign: "right" },
            }}
          />
        </ListRow>
        <ListRow
          label="Load"
          htmlFor="load"
          icon={
            <IconTile color="#FF9500">
              <ScaleRoundedIcon />
            </IconTile>
          }
          error={shown.load}
        >
          <InputBase
            id="load"
            value={draft.load}
            onChange={(event) => update("load", event.target.value)}
            onBlur={() => {
              const digits = draft.load.replace(/[,\s_]/g, "");
              if (/^\d+$/.test(digits)) update("load", Number(digits).toLocaleString("en-US"));
            }}
            inputProps={{ inputMode: "numeric", "aria-describedby": "load-unit" }}
            endAdornment={
              <Box id="load-unit" component="span" sx={{ color: "text.secondary", ml: 0.5 }}>
                lb
              </Box>
            }
            sx={{ width: 130, "& input": { textAlign: "right" } }}
          />
        </ListRow>
        <ListRow
          label="Checkpoints"
          icon={
            <IconTile color="#34C759">
              <TimelineRoundedIcon />
            </IconTile>
          }
        >
          <ToggleButtonGroup
            exclusive
            value={draft.interval}
            onChange={(_, value: CheckpointInterval | null) => value && update("interval", value)}
            aria-label="Checkpoint spacing in miles"
            sx={{ width: 168, flexShrink: 0 }}
          >
            {INTERVALS.map((interval) => (
              <ToggleButton
                key={interval}
                value={interval}
                aria-label={`Every ${interval} miles`}
                sx={{ whiteSpace: "nowrap", px: 0.5 }}
              >
                {interval} mi
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </ListRow>
        <ListRow
          label="Hours of service"
          htmlFor="hos"
          icon={
            <IconTile color="#5856D6">
              <LocalShippingRoundedIcon />
            </IconTile>
          }
        >
          <Switch
            id="hos"
            checked={draft.hoursOfService}
            onChange={(event) => update("hoursOfService", event.target.checked)}
          />
        </ListRow>
      </GroupedList>

      <Button type="submit" variant="contained" size="large" disabled={pending} fullWidth>
        {pending ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <CircularProgress size={18} sx={{ color: "inherit" }} />
            Checking routes and weather…
          </Box>
        ) : (
          "Get Routes"
        )}
      </Button>
    </Box>
  );
}
