import { useMutation, useQuery } from "@tanstack/react-query";
import { fetchCorridorHeatmap, planTrip, searchPlaces } from "./client";
import type { TripRequest } from "./types";

export function usePlaceSearch(query: string) {
  const normalized = query.trim().replace(/\s+/g, " ");
  return useQuery({
    queryKey: ["places", normalized.toLowerCase()],
    queryFn: ({ signal }) => searchPlaces(normalized, signal),
    enabled: normalized.length >= 2,
    staleTime: 1000 * 60 * 60,
    retry: 1,
  });
}

export function useTripPlanner() {
  return useMutation({
    mutationKey: ["trip"],
    mutationFn: (trip: TripRequest) => planTrip(trip),
  });
}

export function useCorridorHeatmap(tripId: string | undefined) {
  return useQuery({
    queryKey: ["heatmap", tripId],
    queryFn: ({ signal }) => fetchCorridorHeatmap(tripId as string, signal),
    enabled: Boolean(tripId),
    staleTime: 1000 * 60 * 30,
    retry: 1,
  });
}
