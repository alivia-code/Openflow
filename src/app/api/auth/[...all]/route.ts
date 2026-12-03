import { accessRequestSchema, checkOrigin, createLocalAccount, getAuth, localMailEnabled, localSignupEnabled, localSignupSchema, queueAccessRequest } from "../../../../modules/identity/auth.ts";
import { ApiError, readJson } from "../../../../shared/api.ts";

export const dynamic = "force-dynamic";

const browserPaths = new Set([
  "sign-in/email", "sign-out", "get-session", "verify-email", "send-verification-email",
  "request-password-reset", "reset-password", "update-user", "change-password",
  "list-sessions", "revoke-session", "revoke-other-sessions", "revoke-sessions",
]);
const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const mailPaths = new Set(["access-request", "request-password-reset", "send-verification-email"]);

async function handler(request: Request, context: { params: Promise<{ all: string[] }> }) {
  const path = (await context.params).all.join("/");
  if (request.method === "POST" && mailPaths.has(path) && !localMailEnabled()) {
    return Response.json({ code: "MAIL_UNAVAILABLE", message: "Account email delivery is unavailable." }, { status: 503, headers: privateHeaders });
  }
  if ((path === "access-request" || path === "local-signup") && request.method === "POST") {
    if (path === "local-signup" && !localSignupEnabled()) {
      return Response.json({ message: "Sign up is unavailable." }, { status: 404, headers: privateHeaders });
    }
    try {
      checkOrigin(request);
      const accepted = path === "local-signup"
        ? await createLocalAccount(await readJson(request, localSignupSchema))
        : await queueAccessRequest(await readJson(request, accessRequestSchema));
      return Response.json({ accepted }, { status: accepted ? 201 : 429, headers: privateHeaders });
    } catch (error) {
      const status = error instanceof ApiError ? ({
        VALIDATION_FAILED: 422, INVALID_REQUEST: 400, FORBIDDEN: 403, UNSUPPORTED_MEDIA_TYPE: 415, PAYLOAD_TOO_LARGE: 413,
      } as Record<string, number>)[error.code] ?? 503 : 503;
      return Response.json({ message: "The account action could not be completed." }, { status, headers: privateHeaders });
    }
  }
  if (!browserPaths.has(path) && !/^reset-password\/[a-zA-Z0-9_-]{1,128}$/.test(path)) {
    return Response.json({ message: "This action is unavailable." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  try {
    let authRequest = request;
    if (path === "verify-email" && request.method === "GET") {
      const url = new URL(request.url);
      const token = url.searchParams.get("token");
      if (!token || token.length > 2048) return new Response(null, {
        status: 303, headers: { ...privateHeaders, Location: "/access?mode=verify&error=INVALID_TOKEN" },
      });
      // Keep both successful and failed verification in the access flow, including older invitation links.
      url.searchParams.set("callbackURL", "/access?mode=verify&verified=1");
      authRequest = new Request(url, { method: request.method, headers: request.headers });
    }
    const response = await (await getAuth()).handler(authRequest);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch {
    return Response.json({ message: "Sign-in is temporarily unavailable. Please try again later." }, {
      status: 503, headers: privateHeaders,
    });
  }
}

export const GET = handler;
export const POST = handler;
