import { ApiError } from "./api";

export interface ZodIssueLike {
  path: PropertyKey[];
  message: string;
}

/** Turn Zod issues into a flat map keyed by dotted field path (for example "emergencyContact.name"). */
export function zodFieldErrors(issues: ZodIssueLike[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const path = issue.path.map(String).join(".");
    const key = path || "form";
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** Field errors returned by the API (422 validation, 409 duplicates, 400 invalid password). */
export function apiFieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError) return error.fieldErrors;
  return {};
}

/** Merge client and server errors; server errors win when both exist for a field. */
export function mergeErrors(
  clientErrors: Record<string, string>,
  serverError: unknown,
): Record<string, string> {
  return { ...clientErrors, ...apiFieldErrors(serverError) };
}

/** Convert an empty string to undefined (for optional text/date fields in API payloads). */
export function optionalValue(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}
