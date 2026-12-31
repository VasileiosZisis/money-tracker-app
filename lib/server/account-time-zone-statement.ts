import "server-only";

export const updateAccountTimeZoneStatement = `
  UPDATE "User" SET "timeZone" = $2,
    "updatedAt" = GREATEST("updatedAt" + interval '1 millisecond',
      date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'))
  WHERE "id" = $1 AND ($3::timestamp IS NULL OR ("updatedAt" = $3::timestamp AND "hasCompletedSetup"))
`;
