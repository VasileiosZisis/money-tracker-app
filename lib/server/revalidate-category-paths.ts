import "server-only";

import { revalidatePath } from "next/cache";

export function revalidateCategoryPaths() {
  for (const path of ["/categories", "/transactions", "/settings", "/planned", "/dashboard", "/insights"]) revalidatePath(path);
}
