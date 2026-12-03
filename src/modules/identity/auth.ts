import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { betterAuth } from "better-auth/minimal";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { admin } from "better-auth/plugins";
import type { Db } from "mongodb";
import { mongo } from "../../infrastructure/mongo/connection.ts";
import { ApiError } from "../../shared/api.ts";
import { z } from "zod";

export function authOrigin() {
  const configured = process.env.BETTER_AUTH_URL;
  if (!configured || !process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) {
    throw new ApiError("PROVIDER_UNAVAILABLE");
  }
  const url = new URL(configured);
  if (configured !== url.origin || (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new ApiError("PROVIDER_UNAVAILABLE");
  }
  return url.origin;
}

export function localSignupEnabled() {
  if (process.env.OPENFLOW_LOCAL_SIGNUP !== "1" || process.env.OPENFLOW_LOCAL_MAIL !== "1"
    || process.env.MONGODB_DB !== "openflow_local"
    || !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=openflow_local$/.test(process.env.MONGODB_URI ?? "")) return false;
  try {
    return localMailEnabled() && new URL(authOrigin()).protocol === "http:";
  } catch { return false; }
}

export function localMailEnabled() {
  if (process.env.OPENFLOW_LOCAL_MAIL !== "1") return false;
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(authOrigin()).hostname);
  } catch { return false; }
}

async function localMail(to: string, subject: string, message: string) {
  if (!localMailEnabled()) {
    throw new ApiError("PROVIDER_UNAVAILABLE");
  }
  const directory = join(process.cwd(), "runs", "local-mail");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, `${Date.now()}-${randomUUID()}.txt`), `To: ${to}\nSubject: ${subject}\n\n${message}\n`, { flag: "wx", mode: 0o600 });
}

export const accessRequestSchema = z.strictObject({ name: z.string().trim().min(1).max(100)
  .refine(name => !/[\r\n\u0000-\u001f]/.test(name)), email: z.email().max(255) });

export const localSignupSchema = accessRequestSchema.extend({ password: z.string().min(12).max(128) });

async function rateAllowed(db: Db, action: string) {
  const now = Date.now();
  const currentWindow = { $gte: ["$lastRequest", now - 600_000] };
  const limit = await db.collection("rateLimit").findOneAndUpdate({ key: `openflow:${action}` }, [
    { $set: { count: { $cond: [currentWindow, { $add: ["$count", 1] }, 1] },
      lastRequest: { $cond: [currentWindow, "$lastRequest", now] } } },
  ], { upsert: true, returnDocument: "after" });
  return Boolean(limit && limit.count <= 20);
}

export async function queueAccessRequest(input: z.infer<typeof accessRequestSchema>) {
  if (!localMailEnabled()) {
    throw new ApiError("PROVIDER_UNAVAILABLE");
  }
  if (!await rateAllowed(await mongo.db(), "access-request")) return false;
  const email = input.email.toLowerCase();
  await localMail(email, "OpenFlow access request", `Name: ${input.name}\nEmail: ${email}\n\nReview this request before sending an invitation.`);
  return true;
}

export async function createLocalAccount(input: z.infer<typeof localSignupSchema>) {
  if (!localSignupEnabled()) throw new ApiError("FORBIDDEN");
  const auth = await getAuth();
  if (!await rateAllowed(await mongo.db(), "local-signup")) return false;
  const email = input.email.toLowerCase();
  try {
    await auth.api.createUser({ body: { ...input, email, data: { localSignup: true } } });
  } catch (error) {
    if ((error as { body?: { code?: string } })?.body?.code !== "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") throw error;
  }
  await auth.api.sendVerificationEmail({ body: { email, callbackURL: "/access?mode=verify&verified=1" } });
  return true;
}

function makeAuth(db: Db) {
  const baseURL = authOrigin();
  const host = new URL(baseURL);
  const trustedOrigins = [baseURL];
  if (host.protocol === "http:" && trustedOrigins[0].startsWith("http://localhost")) {
    trustedOrigins.push(baseURL.replace("localhost", "127.0.0.1"));
  }
  return betterAuth({
    appName: "OpenFlow", baseURL, trustedOrigins, secret: process.env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(db, { client: db.client, transaction: true }),
    user: { additionalFields: { localSignup: { type: "boolean", required: false, input: false } } },
    plugins: [admin()],
    disabledPaths: ["/sign-up/email", "/sign-in/social", "/delete-user", "/delete-user/callback", "/change-email"],
    emailAndPassword: {
      enabled: true, disableSignUp: true, requireEmailVerification: true, minPasswordLength: 12,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) => localMail(user.email, "Reset your OpenFlow password", url),
    },
    emailVerification: {
      sendOnSignIn: false, expiresIn: 3600,
      sendVerificationEmail: ({ user, url }) => localMail(user.email, "Verify your OpenFlow email", url),
    },
    rateLimit: { enabled: true, storage: "database" },
    advanced: { useSecureCookies: host.protocol === "https:" },
    telemetry: { enabled: false },
    logger: { disabled: true },
  });
}

let pendingAuth: Promise<ReturnType<typeof makeAuth>> | undefined;

export function getAuth() {
  if (!pendingAuth) {
    const request = mongo.db().then(makeAuth);
    pendingAuth = request;
    void request.catch(() => { if (pendingAuth === request) pendingAuth = undefined; });
  }
  return pendingAuth;
}

export function checkOrigin(request: Request) {
  const trusted = authOrigin();
  const origin = request.headers.get("origin");
  const alias = trusted.startsWith("http://localhost") && trusted.replace("localhost", "127.0.0.1");
  if (origin !== trusted && (!alias || origin !== alias)) throw new ApiError("FORBIDDEN");
}
