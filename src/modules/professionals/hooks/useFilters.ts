import { useState, useCallback, useMemo, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import type { ProfessionalFilters } from "@/modules/professionals/types/professional";

export interface Filters extends ProfessionalFilters {
  selectedDate: Date | undefined;
  timeRange: [number, number];

  type: "" | "user" | "professional";
  race: string;
  ethnicity: string;
  bodyType: string;
  personalityType: string;
}

const defaultInitialFilters: Filters = {
  search: undefined,
  location: undefined,
  minRating: undefined,
  sortBy: "recommended",
  currentLat: undefined,
  currentLng: undefined,
  radius: undefined,
  unit: "miles",
  minAge: undefined,
  maxAge: undefined,
  onlineStatus: undefined,
  venue: undefined,
  selectedDate: undefined,
  timeRange: [0, 1410],
  page: 1,
  limit: 50,
  type: "",
  race: "",
  ethnicity: "",
  bodyType: "",
  personalityType: "",
  minRate: undefined,
  maxRate: undefined,
  languages: [],
  sex: undefined,
};

export function useFilters(initialFiltersFromUrl?: Partial<Filters>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: session } = useSession();

  // Combine defaults with initial URL params
  const baseFilters = useMemo(() => {
    return { ...defaultInitialFilters, ...initialFiltersFromUrl };
  }, [initialFiltersFromUrl]);

  const [filters, setFilters] = useState<Filters>(baseFilters);
  const [hasAppliedDefaultSex, setHasAppliedDefaultSex] = useState(false);

  // We derive applied filters directly from baseFilters (which includes URL state via Server Component injection)
  // Wait, if it's purely client side updates, we need to map searchParams to appliedFilters
  const appliedFilters = useMemo(() => {
    return { ...baseFilters };
  }, [baseFilters]);

  // Sync to URL
  const setAppliedFilters = useCallback((newFilters: Filters | ((prev: Filters) => Filters)) => {
    const nextFilters = typeof newFilters === "function" ? newFilters(appliedFilters) : newFilters;
    
    const params = new URLSearchParams(searchParams.toString());
    
    // We update URL params
    Object.entries(nextFilters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "" && (Array.isArray(value) ? value.length > 0 : true)) {
        if (key === "selectedDate" && value instanceof Date) {
          params.set("date", value.toISOString().split("T")[0]);
        } else if (key === "timeRange" && Array.isArray(value)) {
          if (value[0] !== 0 || value[1] !== 1410) {
            params.set("timeRangeStart", String(value[0]));
            params.set("timeRangeEnd", String(value[1]));
          } else {
            params.delete("timeRangeStart");
            params.delete("timeRangeEnd");
          }
        } else {
          params.set(key, String(value));
        }
      } else {
        params.delete(key);
      }
    });

    // Also update local unapplied state just in case
    setFilters(nextFilters);

    router.push(`${pathname}?${params.toString()}`);
  }, [appliedFilters, pathname, router, searchParams]);

  const reset = useCallback(() => {
    setFilters(defaultInitialFilters);
    router.push(pathname);
  }, [pathname, router]);

  const removeFilter = useCallback((key: keyof Filters) => {
    const updateFn = (prev: Filters): Filters => {
      const updated = { ...prev };
      switch (key) {
        case "minAge":
        case "maxAge":
          updated.minAge = undefined;
          updated.maxAge = undefined;
          break;
        case "radius":
          updated.radius = undefined;
          updated.currentLat = undefined;
          updated.currentLng = undefined;
          updated.location = undefined;
          break;
        case "minRate":
        case "maxRate":
          updated.minRate = undefined;
          updated.maxRate = undefined;
          break;
        case "timeRange":
          updated.timeRange = [0, 1410];
          break;
        case "selectedDate":
          updated.selectedDate = undefined;
          updated.date = undefined;
          break;
        default:
          (updated as Record<string, unknown>)[key] = defaultInitialFilters[key];
      }
      return updated;
    };
    setAppliedFilters(updateFn);
  }, [setAppliedFilters]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    const f = appliedFilters;
    if (f.location) count++;
    if (f.radius && f.currentLat && f.currentLng) count++;
    if (f.minAge !== undefined || f.maxAge !== undefined) count++;
    if (f.selectedDate) count++;
    if (f.timeRange[0] !== 0 || f.timeRange[1] !== 1410) count++;
    if (f.onlineStatus) count++;
    if (f.venue) count++;
    if (f.type) count++;
    if (f.minRating && f.minRating > 0) count++;
    if (f.race) count++;
    if (f.ethnicity) count++;
    if (f.bodyType) count++;
    if (f.personalityType) count++;
    if (f.minRate !== undefined || f.maxRate !== undefined) count++;
    if (f.languages && f.languages.length > 0) count++;
    if (f.sex) count++;
    return count;
  }, [appliedFilters]);

  const hasPendingChanges = useMemo(() => {
    return JSON.stringify(filters) !== JSON.stringify(appliedFilters);
  }, [filters, appliedFilters]);

  const hasActiveFilters = useMemo(() => {
    const f = appliedFilters;
    return !!(
      f.location ||
      f.radius ||
      f.minAge !== undefined ||
      f.maxAge !== undefined ||
      f.selectedDate ||
      f.timeRange[0] !== 0 ||
      f.timeRange[1] !== 1410 ||
      f.hasProfilePic ||
      f.onlineStatus ||
      f.venue ||
      f.type ||
      (f.minRating && f.minRating > 0) ||
      f.minRate !== undefined ||
      f.maxRate !== undefined ||
      f.race ||
      f.ethnicity ||
      f.bodyType ||
      f.personalityType ||
      (f.languages && f.languages.length > 0) ||
      f.sex
    );
  }, [appliedFilters]);

  const apiFilters = useMemo((): ProfessionalFilters => {
    const f = appliedFilters;
    return {
      search: f.search,
      location: f.location,
      venue: f.venue,
      minRating: f.minRating,
      minAge: f.minAge,
      maxAge: f.maxAge,
      hasProfilePic: f.hasProfilePic,
      onlineStatus: f.onlineStatus,
      currentLat: f.currentLat,
      currentLng: f.currentLng,
      radius: f.radius,
      unit: f.unit,
      date: f.selectedDate?.toISOString().split("T")[0],
      race: f.race || undefined,
      ethnicity: f.ethnicity || undefined,
      bodyType: f.bodyType || undefined,
      personalityType: f.personalityType || undefined,
      timeRangeStart: f.timeRange[0] !== 0 ? f.timeRange[0] : undefined,
      timeRangeEnd: f.timeRange[1] !== 1410 ? f.timeRange[1] : undefined,
      sortBy: f.sortBy,
      page: f.page,
      limit: f.limit,
      minRate: f.minRate,
      maxRate: f.maxRate,
      languages: f.languages && f.languages.length > 0 ? f.languages : undefined,
      sex: f.sex,
    };
  }, [appliedFilters]);

  return {
    filters,
    setFilters,
    appliedFilters,
    setAppliedFilters,
    apiFilters,
    reset,
    removeFilter,
    activeFilterCount,
    hasPendingChanges,
    hasActiveFilters,
  };
}
