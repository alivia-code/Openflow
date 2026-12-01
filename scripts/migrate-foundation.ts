import { parseArgs } from "node:util";
import { applyFoundationSchema, FoundationMigrationError } from "../src/infrastructure/mongo/collections.ts";
import { mongo } from "../src/infrastructure/mongo/connection.ts";
import { ApiError } from "../src/shared/api.ts";

try {
  const { values } = parseArgs({ options: {
    database: { type: "string" }, apply: { type: "boolean" }, "backup-reference": { type: "string" },
  } });
  if (!values.database || values.database !== process.env.MONGODB_DB) {
    console.error("Pass --database with the exact, explicitly configured MONGODB_DB value.");
    process.exitCode = 1;
  } else {
    const summary = await applyFoundationSchema(await mongo.db(), {
      apply: values.apply, backupReference: values["backup-reference"],
    });
    console.log("Foundation %s. Journal state %s. %d domain collections, %d custom indexes.", values.apply ? "apply" : "dry run", summary.state, summary.collections, summary.indexes);
    for (const item of summary.pending) console.log("Pending %s (%s)", item.name, item.indexes.join(", "));
  }
} catch (error) {
  console.error(error instanceof FoundationMigrationError ? error.message : error instanceof ApiError
    ? "Database unavailable. Check the configured replica set and credentials."
    : "Schema migration refused or failed. Check flags, backup evidence, the migration journal, database permissions, validators and indexes.");
  process.exitCode = 1;
} finally {
  await mongo.close();
}
