import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Children, Fragment, isValidElement } from "react";

interface GroupedListProps {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  inset?: number;
  children: React.ReactNode;
}

export function GroupedList({ header, footer, inset = 16, children }: GroupedListProps) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <Box component="section">
      {header && (
        <Typography
          variant="overline"
          color="text.secondary"
          component="h3"
          sx={{ px: 2, pb: 0.75 }}
        >
          {header}
        </Typography>
      )}
      <Box sx={{ bgcolor: "background.paper", borderRadius: 3, overflow: "hidden" }}>
        {rows.map((row, index) => (
          <Fragment key={row.key ?? index}>
            {index > 0 && <Box sx={{ ml: `${inset}px`, borderTop: 0.5, borderColor: "divider" }} />}
            {row}
          </Fragment>
        ))}
      </Box>
      {footer && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ px: 2, pt: 0.75 }}>
          {footer}
        </Typography>
      )}
    </Box>
  );
}

interface ListRowProps {
  label: React.ReactNode;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  error?: string;
  htmlFor?: string;
}

export function ListRow({ label, icon, children, error, htmlFor }: ListRowProps) {
  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2, minHeight: 48 }}>
        {icon}
        <Typography
          variant="body1"
          component={htmlFor ? "label" : "span"}
          htmlFor={htmlFor}
          sx={{ flex: 1, whiteSpace: "nowrap" }}
        >
          {label}
        </Typography>
        {children}
      </Box>
      {error && (
        <Typography
          variant="caption"
          color="error"
          sx={{ display: "block", px: 2, pb: 1, mt: -0.5 }}
        >
          {error}
        </Typography>
      )}
    </Box>
  );
}

export function IconTile({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <Box
      sx={{
        width: 29,
        height: 29,
        borderRadius: "7px",
        bgcolor: color,
        color: "#fff",
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        "& svg": { fontSize: 19 },
      }}
    >
      {children}
    </Box>
  );
}
