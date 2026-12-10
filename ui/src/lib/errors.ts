/**
 * The HTTP status of a failed request to the backend, if it was one. The SDK client throws
 * `ApiError`, but the SDK does not export the class or a type guard for addons, so this reads the
 * field it carries.
 */
export function httpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}

/**
 * The backend answers validation and conflicts with `{code, message}` only, never per field. Forms
 * put a failure on a field when it carries `fieldErrors`, so a refusal that clearly concerns one
 * field is rethrown with it.
 */
export function onField(error: unknown, field: string): Error {
  const message = error instanceof Error ? error.message : String(error);
  return Object.assign(new Error(message), { fieldErrors: { [field]: [message] } });
}
