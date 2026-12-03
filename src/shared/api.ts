import type { z } from "zod";
import { int32Max } from "./validation.ts";

const errors = {
  INVALID_REQUEST: [400, "Check the request and try again."],
  UNAUTHENTICATED: [401, "Sign in to continue."],
  ACCESS_PENDING: [403, "Your account is awaiting approval."],
  ACCESS_DISABLED: [403, "Your account no longer has access."],
  FORBIDDEN: [403, "You do not have access to this action."],
  FEATURE_NOT_AVAILABLE: [403, "This action is not available."],
  NOT_FOUND: [404, "Resource not found."],
  INVALID_STATE: [409, "The resource is not ready for this action."],
  REVISION_CONFLICT: [409, "The draft changed. Reload or merge your edits."],
  IDEMPOTENCY_KEY_REUSED: [409, "This request key was already used for different input."],
  INVALID_CURSOR: [400, "This page link is no longer valid."],
  PAYLOAD_TOO_LARGE: [413, "The request body exceeds the size limit."],
  UNSUPPORTED_MEDIA_TYPE: [415, "Send an application/json request body."],
  VALIDATION_FAILED: [422, "Check the highlighted fields."],
  PRECONDITION_REQUIRED: [428, "Fetch the current revision before retrying."],
  PROVIDER_UNAVAILABLE: [503, "A required service is temporarily unavailable."],
  INTERNAL_ERROR: [500, "Something went wrong. Use the request ID for support."],
} as const;

type Details = { currentRevision?: number; fields?: { path: string; code: string; message: string }[] };

export class ApiError extends Error {
  readonly code: keyof typeof errors;
  readonly details?: Details;
  readonly retryable: boolean;

  constructor(code: keyof typeof errors, details?: Details, retryable = false) {
    super(errors[code][1]);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
    this.retryable = retryable;
  }
}

export function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ApiError("VALIDATION_FAILED", {
    fields: result.error.issues.slice(0, 20).map(issue => ({
      path: issue.path.join("."), code: issue.code === "invalid_value" ? "INVALID_ENUM" : issue.code.toUpperCase(),
      message: issue.code === "invalid_value" && issue.path.join(".") === "settings.durationSec" ? "Choose 60 or 90 seconds." : "Check this field.",
    })),
  });
}

export function apiResponse(options: { sensitive?: boolean } = {}) {
  const requestId = crypto.randomUUID();
  function headers(extra?: HeadersInit) {
    const result = new Headers(extra);
    result.set("X-Request-Id", requestId);
    result.set("Cache-Control", options.sensitive ? "private, no-store" : "no-store");
    return result;
  }
  return {
    success: (data: unknown, options: { headers?: HeadersInit } = {}) =>
      Response.json({ success: true, data }, { headers: headers(options.headers) }),
    accepted: <T extends { id: string; status: string; statusUrl: string }>(data: T) => {
      // Call only after the referenced resource is durably admitted.
      if (typeof data?.id !== "string" || !data.id.trim() || typeof data.status !== "string" || !data.status.trim()
        || typeof data.statusUrl !== "string" || !/^\/api\/v1(?:\/[a-z0-9_-]+)+$/i.test(data.statusUrl)) {
        throw new ApiError("INTERNAL_ERROR");
      }
      return Response.json({ success: true, data }, { status: 202, headers: headers() });
    },
    created: (data: unknown, location: string) =>
      Response.json({ success: true, data }, { status: 201, headers: headers({ Location: location }) }),
    page: <T>(data: T[], pagination: { limit: number; nextCursor: string | null; hasMore: boolean }) =>
      Response.json({ success: true, data, pagination }, { headers: headers() }),
    empty: () => new Response(null, { status: 204, headers: headers() }),
    failure: (error: unknown) => {
      const safe = error instanceof ApiError ? error : new ApiError("INTERNAL_ERROR");
      const [status, message] = errors[safe.code];
      return Response.json({ success: false, error: { code: safe.code, message, requestId, details: safe.details, retryable: safe.retryable } }, { status, headers: headers() });
    },
  };
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new ApiError("UNSUPPORTED_MEDIA_TYPE");
  const limit = 64 * 1024;
  if (Number(request.headers.get("content-length")) > limit) throw new ApiError("PAYLOAD_TOO_LARGE");
  if (!request.body) throw new ApiError("INVALID_REQUEST");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let size = 0;
  let json: unknown;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new ApiError("PAYLOAD_TOO_LARGE");
      text += decoder.decode(value, { stream: true });
    }
    json = JSON.parse(text + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (error instanceof ApiError) throw error;
    throw new ApiError("INVALID_REQUEST");
  } finally {
    reader.releaseLock();
  }
  return validate(schema, json);
}

export function expectedRevision(request: Request): number {
  const match = request.headers.get("If-Match");
  if (match === null) throw new ApiError("PRECONDITION_REQUIRED");
  const revision = /^"([1-9][0-9]{0,9})"$/.exec(match);
  if (!revision || Number(revision[1]) > int32Max) throw new ApiError("INVALID_REQUEST");
  return Number(revision[1]);
}
