import PlaceRoundedIcon from "@mui/icons-material/PlaceRounded";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import InputBase from "@mui/material/InputBase";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { usePlaceSearch } from "../api/queries";
import type { Place } from "../api/types";

interface PlaceFieldProps {
  label: string;
  placeholder: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  marker: React.ReactNode;
  error?: string;
  autoFocus?: boolean;
}

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function splitLabel(label: string): [string, string] {
  const [head, ...rest] = label.split(", ");
  return [head ?? label, rest.join(", ")];
}

export default function PlaceField({
  label,
  placeholder,
  value,
  onChange,
  marker,
  error,
  autoFocus,
}: PlaceFieldProps) {
  const [input, setInput] = useState(value?.label ?? "");
  const [open, setOpen] = useState(false);
  const query = useDebounced(input, 250);
  const typing = value === null || input !== value.label;
  const search = usePlaceSearch(typing ? query : "");

  useEffect(() => {
    setInput(value?.label ?? "");
  }, [value]);

  const tooShort = input.trim().length < 2;
  const settling = input.trim() !== query.trim() || search.isFetching;
  const options = typing ? (tooShort ? [] : (search.data ?? [])) : value ? [value] : [];
  const showSuggestions = open && typing && !tooShort;

  return (
    <Box>
      <Autocomplete<Place, false, false, false>
        value={value}
        inputValue={input}
        options={options}
        open={showSuggestions}
        filterOptions={(items) => items}
        getOptionLabel={(option) => option.label}
        isOptionEqualToValue={(option, selected) =>
          option.lat === selected.lat && option.lon === selected.lon
        }
        onOpen={() => setOpen(true)}
        onClose={(_, reason) => {
          if (reason !== "toggleInput") setOpen(false);
        }}
        onInputChange={(_, next, reason) => {
          if (reason === "reset") return;
          setInput(next);
          if (reason === "input") setOpen(next.trim().length >= 2);
          if (reason === "clear") {
            setOpen(false);
            onChange(null);
          }
        }}
        onChange={(_, place) => onChange(place)}
        onBlur={() => {
          setOpen(false);
          if (value && input !== value.label) setInput(value.label);
        }}
        loading={typing && !tooShort && settling && options.length === 0}
        noOptionsText={
          tooShort
            ? "Type at least two letters"
            : search.isError
              ? "Search is unavailable right now"
              : "No matching places"
        }
        loadingText="Searching…"
        autoHighlight
        openOnFocus={false}
        renderOption={({ key, ...props }, option) => {
          const [title, subtitle] = splitLabel(option.label);
          return (
            <Box component="li" key={key} {...props} sx={{ gap: 1.5 }}>
              <PlaceRoundedIcon sx={{ color: "system.red", fontSize: 22, flexShrink: 0 }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
                  {title}
                </Typography>
                {subtitle && (
                  <Typography variant="caption" color="text.secondary" noWrap component="div">
                    {subtitle}
                  </Typography>
                )}
              </Box>
            </Box>
          );
        }}
        renderInput={(params) => (
          <Box
            ref={params.slotProps.input.ref}
            onMouseDown={params.slotProps.input.onMouseDown}
            sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2, minHeight: 48 }}
          >
            {marker}
            <InputBase
              inputProps={{ ...params.slotProps.htmlInput, "aria-label": label }}
              placeholder={placeholder}
              autoFocus={autoFocus}
              sx={{ flex: 1 }}
            />
            {typing && !tooShort && settling && <CircularProgress size={16} />}
          </Box>
        )}
      />
      {error && (
        <Typography variant="caption" color="error" sx={{ display: "block", px: 2, pb: 1 }}>
          {error}
        </Typography>
      )}
    </Box>
  );
}
