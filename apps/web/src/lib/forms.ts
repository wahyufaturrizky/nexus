import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { toApiError } from "./api";

/** Maps backend validation errors ({ errors: { field: message } }) onto form fields. Returns the top-level message. */
export function applyServerErrors<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, fields: readonly Path<T>[]) {
  const e = toApiError(err);
  for (const [field, message] of Object.entries(e.fieldErrors)) {
    if ((fields as readonly string[]).includes(field)) setError(field as Path<T>, { message });
  }
  return e.message;
}
