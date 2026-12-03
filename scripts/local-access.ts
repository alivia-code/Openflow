import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { z } from "zod";
import { mongo } from "../src/infrastructure/mongo/connection.ts";
import { applyStudioSchema } from "../src/infrastructure/mongo/studio-schema.ts";
import { authOrigin, getAuth } from "../src/modules/identity/auth.ts";
import { meta } from "../src/modules/identity/workspace.ts";

try {
  const { values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" }, migrate: { type: "boolean" } } });
  if (process.env.OPENFLOW_LOCAL_MAIL !== "1" || process.env.MONGODB_DB !== "openflow_local"
    || !["localhost", "127.0.0.1"].includes(new URL(authOrigin()).hostname)
    || !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=openflow_local$/.test(process.env.MONGODB_URI ?? "")) {
    throw new Error("Invalid local target");
  }
  const db = await mongo.db();
  if (values.migrate) await applyStudioSchema(db);
  if (values.email) {
    const email = z.email().parse(values.email).toLowerCase();
    const name = z.string().trim().min(1).max(100).parse(values.name ?? "OpenFlow creator");
    const auth = await getAuth();
    const existing = await (await auth.$context).internalAdapter.findUserByEmail(email);
    const user = existing?.user ?? (await auth.api.createUser({ body: { email, name, password: randomBytes(36).toString("base64url") } })).user;
    await db.collection("userAccess").updateOne({ userId: user.id }, { $setOnInsert: { userId: user.id, status: "approved",
      platformRole: "user", decidedAt: new Date(), ...meta() } }, { upsert: true });
    if (!user.emailVerified) await auth.api.sendVerificationEmail({ body: { email, callbackURL: "/access" } });
    await auth.api.requestPasswordReset({ body: { email, redirectTo: `${authOrigin()}/access?mode=reset` } });
    console.log("OpenFlow access messages saved in runs/local-mail.");
  } else if (values.migrate) {
    console.log("Local studio indexes are ready.");
  } else {
    throw new Error("Pass --migrate or --email");
  }
} catch {
  console.error("Local access setup failed. Check the local replica set, address and input.");
  process.exitCode = 1;
} finally {
  await mongo.close();
}
