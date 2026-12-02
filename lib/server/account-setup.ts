import { isValidTimeZone } from "@/lib/dates/time-zone";

type SetupPreferences = {
  hasCompletedSetup: boolean;
  timeZone: string | null;
};

export function resolveAccountSetup({ hasCompletedSetup, timeZone }: SetupPreferences) {
  const confirmedTimeZone = timeZone && isValidTimeZone(timeZone) ? timeZone : null;
  if (!hasCompletedSetup) return { setupStatus: "SETUP_REQUIRED", timeZone: confirmedTimeZone } as const;
  if (!confirmedTimeZone) return { setupStatus: "TIME_ZONE_REQUIRED", timeZone: null } as const;
  return { setupStatus: "COMPLETE", timeZone: confirmedTimeZone } as const;
}
