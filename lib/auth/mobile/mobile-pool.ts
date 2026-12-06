import "server-only";

import pg from "pg";

import { createMobileTransactionExecutor, type MobileTransaction } from "./mobile-transaction";

export function readMobileDatabaseUrl(value: string | undefined): string {
  if (value && value === value.trim()) {
    try {
      const url = new URL(value);
      const hasOverrides = ["host", "port", "user", "database", "query_timeout"]
        .some((name) => url.searchParams.has(name));
      const sslModes = url.searchParams.getAll("sslmode");
      const useLibpq = url.searchParams.getAll("uselibpqcompat").includes("true");
      // The pinned driver verifies names and certificates for these modes.
      // Its opt-in libpq mode has different semantics except for verify-full.
      const allowedModes = useLibpq ? ["verify-full"] : ["require", "verify-full", "verify-ca", "prefer"];
      const verifiedTls = sslModes.every((mode) => allowedModes.includes(mode)) &&
        url.searchParams.getAll("ssl").every((ssl) => ssl === "true" || ssl === "1");
      if (["postgres:", "postgresql:"].includes(url.protocol) && url.hostname &&
        decodeURIComponent(url.username).trim() && decodeURIComponent(url.pathname.slice(1)).trim() &&
        !url.hash && !hasOverrides && verifiedTls && (url.port === "" || Number(url.port) > 0)) {
        return value;
      }
    } catch {
      // Keep even URL parsing exceptions out of returned errors and diagnostics.
    }
  }
  throw new Error("Invalid mobile database configuration");
}

function createPool(max: number, connectionTimeoutMillis: number) {
  const pool = new pg.Pool({
    connectionString: readMobileDatabaseUrl(process.env.DATABASE_URL),
    ssl: { rejectUnauthorized: true },
    max,
    connectionTimeoutMillis,
    idleTimeoutMillis: 10_000,
  });
  pool.on("error", () => {
    // pg evicts failed idle clients. Avoid logging driver errors or connection details.
  });
  return pool;
}

const runtime = globalThis as typeof globalThis & {
  cashContourMobilePool?: pg.Pool;
  cashContourMobileMaintenancePool?: pg.Pool;
  cashContourMobileTransactionExecutor?: ReturnType<typeof createMobileTransactionExecutor>;
  cashContourMobileMaintenanceExecutor?: ReturnType<typeof createMobileTransactionExecutor>;
};

const executeRequest = runtime.cashContourMobileTransactionExecutor ??=
  createMobileTransactionExecutor(() => runtime.cashContourMobilePool ??= createPool(2, 1_500));

// Hourly cleanup can be the first request to wake Neon. Isolate that longer
// acquisition window from the interactive mobile connection budget.
const executeMaintenance = runtime.cashContourMobileMaintenanceExecutor ??=
  createMobileTransactionExecutor(() => runtime.cashContourMobileMaintenancePool ??= createPool(1, 8_000), undefined, 9_000);

export function executeMobileDatabaseTransaction<T>(transition: (tx: MobileTransaction) => Promise<T>, purpose?: "maintenance") {
  return (purpose === "maintenance" ? executeMaintenance : executeRequest)(transition);
}
