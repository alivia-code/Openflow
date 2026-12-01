import type { CollectionInfo, Db, Document, IndexDescription } from "mongodb";
import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import { accessStatuses, durations, membershipStatuses, platformRoles, projectBounds, projectStatuses, voiceKeys, workspaceRoles, workspaceStatuses } from "../../shared/validation.ts";

type Fields = Record<string, Document>;
const str = (maxLength: number) => ({ bsonType: "string", minLength: 1, maxLength });
const enumeration = (values: readonly (number | string | boolean)[]) => ({ enum: [...values] });
const id = { bsonType: "objectId" };
const date = { bsonType: "date" };
const deletionDate = { bsonType: ["date", "null"] };
const bool = { bsonType: "bool" };
const nat = { bsonType: "int", minimum: 0 };
const positive = { bsonType: "int", minimum: 1 };
const common = { _id: id, createdAt: date, updatedAt: date, schemaVersion: { ...positive, ...enumeration([1]) }, revision: positive };
const commonRequired = Object.keys(common);
const shape = (properties: Fields, required = Object.keys(properties)) => ({
  bsonType: "object", ...(required.length ? { required } : {}), additionalProperties: false, properties,
});
const schema = (required: string[], fields: Fields): Document => ({ $jsonSchema: shape({ ...common, ...fields }, [...commonRequired, ...required]) });
const voiceFormat = {
  voiceKey: enumeration(voiceKeys), durationSec: { ...positive, ...enumeration(durations) },
  aspectRatio: enumeration(["9:16"]), themeKey: enumeration(["editorial"]),
};
const extras = { audience: str(projectBounds.audience), tone: str(projectBounds.tone) };
const quotaLimits = {
  ...shape({ daily: nat, monthly: nat }, []),
  anyOf: [{ required: ["daily"] }, { required: ["monthly"] }],
};
const mapOf = (value: Document) => ({ bsonType: "object", additionalProperties: value });
const index = (name: string, key: IndexDescription["key"], options: Omit<IndexDescription, "name" | "key"> = {}): IndexDescription => ({ name, key, ...options });

const schemas: Record<string, { validator: Document; indexes: IndexDescription[] }> = {
  userAccess: {
    validator: schema(["userId", "status", "platformRole"], {
      userId: str(255), status: enumeration(accessStatuses), platformRole: enumeration(platformRoles),
      decidedBy: str(255), decidedAt: date, reasonCode: str(100), projectWriteFence: id,
    }),
    indexes: [
      index("user_access_user", { userId: 1 }, { unique: true }),
      index("user_access_status_created", { status: 1, createdAt: 1, _id: 1 }),
    ],
  },
  workspaces: {
    validator: schema(["name", "slug", "ownerUserId", "status", "timezone", "defaults", "limits", "budgetPolicyId"], {
      name: str(100), slug: str(80), ownerUserId: str(255), status: enumeration(workspaceStatuses),
      timezone: str(80), defaults: shape({ language: enumeration(["en-IN"]), ...voiceFormat, ...extras }, ["language", ...Object.keys(voiceFormat)]),
      limits: shape({ maxActiveJobs: positive, dailyCaps: { bsonType: "object", additionalProperties: nat } }),
      budgetPolicyId: id, deletedAt: deletionDate, projectWriteFence: id,
    }),
    indexes: [
      index("workspace_slug", { slug: 1 }, { unique: true }),
      index("workspace_owner_status", { ownerUserId: 1, status: 1 }),
      index("workspace_status_updated", { status: 1, updatedAt: -1 }),
    ],
  },
  memberships: {
    validator: { $and: [
      schema(["workspaceId", "userId", "role", "status", "canPublish", "joinedAt"], {
        workspaceId: id, userId: str(255), role: enumeration(workspaceRoles), status: enumeration(membershipStatuses), canPublish: bool, joinedAt: date, revokedAt: date, projectWriteFence: id,
      }),
      { $or: [{ role: { $ne: "viewer" } }, { canPublish: false }] },
    ] },
    indexes: [
      index("member_workspace_user", { workspaceId: 1, userId: 1 }, { unique: true }),
      index("member_active_owner", { workspaceId: 1 }, { unique: true, partialFilterExpression: { role: "owner", status: "active" } }),
      index("member_user_status_workspace", { userId: 1, status: 1, workspaceId: 1 }),
      index("member_workspace_role_status", { workspaceId: 1, role: 1, status: 1 }),
    ],
  },
  userPreferences: {
    validator: schema(["userId", "timezone", "notificationFlags", "uiPreferences"], {
      userId: str(255), timezone: str(80), notificationFlags: { bsonType: "object", additionalProperties: bool }, uiPreferences: { bsonType: "object", additionalProperties: { bsonType: ["bool", "string", "int"] } },
    }),
    indexes: [index("preferences_user", { userId: 1 }, { unique: true })],
  },
  budgetPolicies: {
    validator: schema(["workspaceId", "allowPaid", "ownerApprovedSpendMinor", "currency", "caps", "maxActiveJobs", "timezone"], {
      workspaceId: id, allowPaid: enumeration([false]), ownerApprovedSpendMinor: { ...nat, ...enumeration([0]) }, currency: enumeration(["INR"]),
      caps: mapOf(mapOf(mapOf(quotaLimits))), maxActiveJobs: positive, timezone: str(80), approvedBy: str(255), approvedAt: date,
    }),
    indexes: [index("budget_workspace", { workspaceId: 1 }, { unique: true })],
  },
  projects: {
    validator: schema(["workspaceId", "title", "brief", "createdBy", "status", "settings", "draftRevision", "contentEpoch"], {
      workspaceId: id, title: str(projectBounds.title), brief: str(projectBounds.brief), createdBy: str(255),
      status: enumeration(projectStatuses), draftRevision: positive, contentEpoch: positive,
      settings: shape({ locale: enumeration(["en-IN"]), ...voiceFormat, ...extras }, ["locale", ...Object.keys(voiceFormat)]),
      currentStoryboardVersionId: id, latestVideoVersionId: id, activeGenerationJobId: id, seriesIdeaId: id,
      archivedAt: date, deletedAt: deletionDate, purgeAfter: date,
    }),
    indexes: [
      index("project_workspace_visible_updated", { workspaceId: 1, deletedAt: 1, updatedAt: -1, _id: -1 }),
      index("project_workspace_status_updated", { workspaceId: 1, status: 1, updatedAt: -1, _id: -1 }),
      index("project_workspace_creator_created", { workspaceId: 1, createdBy: 1, createdAt: -1 }),
    ],
  },
};

const migration = { name: "foundation", version: 1 };
const checksum = createHash("sha256").update(JSON.stringify(schemas)).digest("hex");
const journalName = "schemaMigrations";
const journalIndex = index("schema_migration_name_version", { name: 1, version: 1 }, { unique: true });

export class FoundationMigrationError extends Error {}

function readCatalog(db: Db) {
  return db.listCollections({}, { nameOnly: false }).toArray();
}

async function pendingChanges(db: Db, catalog: Map<string, CollectionInfo>) {
  const plan: { name: string; validator?: Document; indexes: IndexDescription[] }[] = [];
  const definitions = [...Object.entries(schemas), [journalName, { validator: undefined, indexes: [journalIndex] }]] as const;
  for (const [name, definition] of definitions) {
    const existing = catalog.get(name);
    if (existing && (existing.type !== "collection" || existing.options?.capped
      || !isDeepStrictEqual(existing.options?.validator, definition.validator)
      || (existing.options?.validationAction ?? "error") !== "error"
      || (existing.options?.validationLevel ?? "strict") !== "strict"
      || existing.options?.collation)) {
      throw new FoundationMigrationError(`Incompatible collection options: ${name}.`);
    }
    const collection = db.collection(name);
    const current = existing ? await collection.indexes() : [];
    const ttl = current.find(actual => actual.expireAfterSeconds !== undefined);
    if (ttl) throw new FoundationMigrationError(`Unexpected TTL index: ${name}.${ttl.name}.`);
    // Installing a validator does not check documents that were already stored.
    if (existing && definition.validator && await collection.findOne({ $nor: [definition.validator] }, { projection: { _id: 1 } })) {
      throw new FoundationMigrationError(`Existing documents fail validation: ${name}.`);
    }
    const missing: IndexDescription[] = [];
    for (const expected of definition.indexes) {
      const key = Object.entries(expected.key);
      const sameKey = (actual: Document) => isDeepStrictEqual(Object.entries(actual.key), key);
      const matching = current.find(actual => actual.name === expected.name);
      if (matching) {
        if (!sameKey(matching) || Boolean(matching.unique) !== Boolean(expected.unique)
          || !isDeepStrictEqual(matching.partialFilterExpression, expected.partialFilterExpression)
          || matching.sparse || matching.hidden || matching.collation) {
          throw new FoundationMigrationError(`Incompatible index: ${name}.${expected.name}.`);
        }
        continue;
      }
      if (current.some(sameKey)) throw new FoundationMigrationError(`Conflicting index key: ${name}.${expected.name}.`);
      if (existing && expected.unique) {
        const fields = Object.fromEntries(key.map(([field], position) => [`k${position}`, { $ifNull: [`$${field}`, null] }]));
        const filter = expected.partialFilterExpression;
        const duplicate = await collection.aggregate([
          ...(filter ? [{ $match: filter }] : []),
          { $group: { _id: fields, count: { $sum: 1 } } },
          { $match: { count: { $gt: 1 } } }, { $limit: 1 },
        ]).hasNext();
        if (duplicate) throw new FoundationMigrationError(`Duplicate keys prevent index: ${name}.${expected.name}.`);
      }
      missing.push(expected);
    }
    if (!existing || missing.length) plan.push({ name, validator: definition.validator, indexes: missing });
  }
  return plan;
}

export async function applyFoundationSchema(target: Db, options: { apply?: boolean; backupReference?: string } = {}) {
  const db = target.client.db(target.databaseName, { readPreference: "primary", writeConcern: { w: "majority" } });
  const catalog = new Map((await readCatalog(db)).map(entry => [entry.name, entry]));
  const plan = await pendingChanges(db, catalog);
  const journal = db.collection(journalName);
  const record = catalog.has(journalName) ? await journal.findOne(migration) : null;
  if (record && (record.checksum !== checksum || !["applying", "failed", "applied"].includes(record.state))) {
    throw new FoundationMigrationError("Migration journal differs from the current version or checksum.");
  }
  if (record?.state === "applied" && plan.length) throw new FoundationMigrationError("Previously applied schema has drifted.");
  const summary = {
    collections: Object.keys(schemas).length,
    indexes: Object.values(schemas).reduce((count, definition) => count + definition.indexes.length, 0),
    pending: plan.map(({ name, indexes }) => ({ name, indexes: indexes.map(spec => spec.name) })),
    state: record?.state ?? "unapplied",
  };
  if (!options.apply || record?.state === "applied") return summary;
  if (record?.state === "applying") throw new FoundationMigrationError("Migration is already running or requires operator recovery.");
  if (catalog.size && !options.backupReference?.trim()) {
    throw new FoundationMigrationError("An existing database requires a verified backup reference before applying a migration.");
  }

  await journal.createIndexes([journalIndex]);
  if (record) {
    const claim = await journal.updateOne({ ...migration, state: "failed" }, {
      $set: { state: "applying", startedAt: new Date(), backupReference: options.backupReference },
    });
    if (!claim.matchedCount) throw new FoundationMigrationError("Migration was claimed by another process.");
  } else {
    await journal.insertOne({ ...migration, checksum, state: "applying", startedAt: new Date(), backupReference: options.backupReference ?? null });
  }
  try {
    for (const { name, validator, indexes } of plan) {
      if (name === journalName) continue;
      if (!catalog.has(name)) await db.createCollection(name, { validator, validationLevel: "strict", validationAction: "error" });
      if (indexes.length) await db.collection(name).createIndexes(indexes);
    }
    const current = new Map((await readCatalog(db)).map(entry => [entry.name, entry]));
    if ((await pendingChanges(db, current)).length) throw new FoundationMigrationError("Migration verification found pending changes.");
    const result = await journal.updateOne({ ...migration, state: "applying" }, { $set: { state: "applied", appliedAt: new Date() } });
    if (!result.matchedCount) throw new FoundationMigrationError("Migration journal claim was lost.");
  } catch (error) {
    await journal.updateOne({ ...migration, state: "applying" }, { $set: { state: "failed" } }).catch(() => undefined);
    throw error;
  }
  return { ...summary, pending: [], state: "applied" };
}
