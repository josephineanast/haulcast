import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

export default function Notices({ notices }: { notices: string[] }) {
  if (notices.length === 0) return null;
  return (
    <Box
      role="status"
      sx={{
        bgcolor: "color-mix(in srgb, #FF9500 12%, transparent)",
        borderRadius: 3,
        px: 2,
        py: 1.25,
        display: "grid",
        gap: 0.75,
      }}
    >
      {notices.map((notice) => (
        <Box key={notice} sx={{ display: "flex", gap: 1 }}>
          <ErrorOutlineRoundedIcon sx={{ fontSize: 18, color: "system.orange", mt: "2px" }} />
          <Typography variant="body2">{notice}</Typography>
        </Box>
      ))}
    </Box>
  );
}
