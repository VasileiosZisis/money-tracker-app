import { z } from "zod";

// Check the count before Zod or a preprocessing transform visits the members.
export function limitArraySize(maximum: number, message: string) {
  return z.custom<unknown>(
    (value) => !Array.isArray(value) || value.length <= maximum,
    message,
  );
}
