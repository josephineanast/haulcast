import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import type { Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { RISK_LEVELS } from "../api/types";
import { RISK_COLORS, RISK_LABELS } from "../lib/risk";
import { GroupedList } from "./GroupedList";

const THRESHOLDS: { factor: string; unit: string; values: string[] }[] = [
  { factor: "Wind", unit: "mph", values: ["< 25", "25–34", "35–44", "45–54", "55+"] },
  {
    factor: "Rain",
    unit: "in/h",
    values: ["< 0.10", "0.10–0.24", "0.25–0.49", "0.50–1.00", "> 1.00"],
  },
  { factor: "Snow", unit: "in/h", values: ["< 0.5", "0.5–0.9", "1.0–1.9", "2.0–3.0", "> 3.0"] },
];

const LOAD_RULES = [
  "Wind 55 mph or more is No Travel for any load.",
  "Wind 45–54 mph with more than 30,000 lb is No Travel.",
  "Wind 35–44 mph with more than 40,000 lb is Severe.",
];

const RANKING = [
  "Fewest No Travel miles",
  "Fewest Severe miles",
  "Fewest High miles",
  "Lowest average risk",
  "Shortest travel time",
];

export default function RiskRulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const fullScreen = useMediaQuery((theme: Theme) => theme.breakpoints.down("sm"));
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      fullScreen={fullScreen}
      scroll="paper"
      aria-labelledby="risk-rules-title"
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          px: 2,
          py: 1.5,
          borderBottom: 0.5,
          borderColor: "divider",
        }}
      >
        <Box sx={{ flex: 1 }} />
        <Typography variant="subtitle1" component="h2" id="risk-rules-title">
          How risk is rated
        </Typography>
        <Box sx={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
          <Button onClick={onClose} variant="text" sx={{ color: "system.blue", fontWeight: 600 }}>
            Done
          </Button>
        </Box>
      </Box>
      <Box
        sx={{
          p: 2,
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr)",
          gap: 3,
          overflowY: "auto",
        }}
      >
        <Box component="section">
          <Typography
            variant="overline"
            color="text.secondary"
            component="h3"
            sx={{ px: 2, pb: 0.75 }}
          >
            Thresholds
          </Typography>
          <Box sx={{ bgcolor: "background.paper", borderRadius: 3, overflowX: "auto" }}>
            <Box component="table" sx={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr>
                  <Box component="th" sx={{ p: 1.25 }} />
                  {RISK_LEVELS.map((level) => (
                    <Box
                      component="th"
                      key={level}
                      sx={{ p: 1.25, fontWeight: 600, textAlign: "left", whiteSpace: "nowrap" }}
                    >
                      <Box
                        component="span"
                        sx={{
                          display: "inline-block",
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          bgcolor: RISK_COLORS[level],
                          mr: 0.75,
                        }}
                      />
                      {RISK_LABELS[level]}
                    </Box>
                  ))}
                </tr>
              </thead>
              <tbody>
                {THRESHOLDS.map((row) => (
                  <Box
                    component="tr"
                    key={row.factor}
                    sx={{ borderTop: 0.5, borderColor: "divider" }}
                  >
                    <Box component="th" sx={{ p: 1.25, textAlign: "left", fontWeight: 600 }}>
                      {row.factor}
                      <Typography variant="caption" color="text.secondary" component="div">
                        {row.unit}
                      </Typography>
                    </Box>
                    {row.values.map((value, index) => (
                      <Box
                        component="td"
                        key={index}
                        sx={{ p: 1.25, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}
                      >
                        {value}
                      </Box>
                    ))}
                  </Box>
                ))}
              </tbody>
            </Box>
          </Box>
          <Typography
            variant="caption"
            color="text.secondary"
            component="p"
            sx={{ px: 2, pt: 0.75 }}
          >
            A checkpoint takes the worst of its wind, rain and snow levels. Wind is the sustained
            speed; gusts are shown for context. Rain includes showers.
          </Typography>
        </Box>

        <GroupedList header="Load adjustments">
          {LOAD_RULES.map((rule) => (
            <Typography key={rule} variant="body2" sx={{ px: 2, py: 1.25 }}>
              {rule}
            </Typography>
          ))}
        </GroupedList>

        <GroupedList
          header="Choosing a route"
          footer="Each checkpoint stands for the miles halfway to its neighbours. Miles past the 16-day forecast are counted separately and never treated as safe."
          inset={44}
        >
          {RANKING.map((rule, index) => (
            <Box
              key={rule}
              sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2, py: 1.25 }}
            >
              <Box
                sx={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  bgcolor: "system.fill",
                  fontSize: 12,
                  fontWeight: 600,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {index + 1}
              </Box>
              <Typography variant="body2">{rule}</Typography>
            </Box>
          ))}
        </GroupedList>
      </Box>
    </Dialog>
  );
}
