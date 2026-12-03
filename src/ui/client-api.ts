export class StudioRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

export async function studioRequest<T>(path: string, options: { method?: string; body?: unknown; revision?: number; key?: string } = {}): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.revision !== undefined) headers.set("If-Match", `"${options.revision}"`);
  if (options.key) headers.set("Idempotency-Key", options.key);
  const response = await fetch("/api/v1" + path, { method: options.method, headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body), cache: "no-store" });
  const result = await response.json();
  if (!response.ok || !result.success) throw new StudioRequestError(result.error?.message ?? "The request could not be completed.", response.status);
  return result.data as T;
}

export async function authRequest(path: string, body: object) {
  const response = await fetch("/api/auth/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    const message = result?.code === "EMAIL_NOT_VERIFIED" ? "Verify your email to finish signing in."
      : result?.code === "MAIL_UNAVAILABLE" ? "Account email delivery is unavailable. Contact your studio administrator."
      : result?.code === "TOKEN_EXPIRED" || result?.code === "INVALID_TOKEN" ? "This link has expired or was already used."
      : path === "sign-in/email" && response.status === 401 ? "The email or password didn’t match."
      : path === "local-signup" && response.status === 422 ? "Enter your name, a valid email and a password of at least 12 characters."
      : response.status === 429 ? "Too many requests. Wait a moment and try again."
      : response.status >= 500 ? "This service is temporarily unavailable. Try again in a moment."
      : path === "access-request" ? "Enter your name and a valid email address."
      : "Check your details or request a new link.";
    throw new StudioRequestError(message, response.status, result?.code);
  }
}
