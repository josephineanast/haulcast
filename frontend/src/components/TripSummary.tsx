import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import type { TripPlan } from "../api/types";
import { formatClock } from "../lib/format";

function shortLabel(label: string): string {
  return label.split(", ")[0] ?? label;
}

export default function TripSummary({ plan, onEdit }: { plan: TripPlan; onEdit: () => void }) {
  return (
    <ButtonBase
      onClick={onEdit}
      aria-label="Edit trip"
      sx={{
        width: "100%",
        textAlign: "left",
        bgcolor: "background.paper",
        borderRadius: 3,
        px: 2,
        py: 1.5,
        display: "flex",
        gap: 1.5,
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle1" noWrap>
          {shortLabel(plan.origin.label)} to {shortLabel(plan.destination.label)}
        </Typography>
        <Typography variant="caption" color="text.secondary" component="div" noWrap>
          Departs {formatClock(plan.departure_at)} · {plan.load_weight_lb.toLocaleString()} lb ·
          every {plan.checkpoint_interval_miles} mi
        </Typography>
      </Box>
      <Typography variant="body2" sx={{ color: "system.blue", whiteSpace: "nowrap" }}>
        Edit
      </Typography>
      <ChevronRightRoundedIcon sx={{ color: "text.disabled", ml: -1 }} />
    </ButtonBase>
  );
}
