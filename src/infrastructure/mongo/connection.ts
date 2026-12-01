import { MongoClient } from "mongodb";
import { ApiError } from "../../shared/api.ts";

export function createMongoConnection(config: { uri?: string; database?: string; timeoutMs?: number }) {
  let pending: Promise<MongoClient> | undefined;
  const database = config.database ?? "openflow";

  async function connect() {
    if (!config.uri || !/^[a-zA-Z0-9_-]{1,63}$/.test(database) || ["admin", "local", "config"].includes(database.toLowerCase())) {
      throw new ApiError("PROVIDER_UNAVAILABLE");
    }
    let client: MongoClient | undefined;
    try {
      const timeout = config.timeoutMs ?? 5_000;
      const options = { serverSelectionTimeoutMS: timeout, connectTimeoutMS: timeout, socketTimeoutMS: timeout, waitQueueTimeoutMS: timeout, maxPoolSize: 10 };
      client = new MongoClient(config.uri, options);
      const { hosts, srvHost, tls, tlsInsecure, tlsAllowInvalidCertificates, tlsAllowInvalidHostnames } = client.options;
      if (tlsInsecure || tlsAllowInvalidCertificates || tlsAllowInvalidHostnames) throw new Error("Unsafe TLS configuration.");
      if (!tls) {
        if (srvHost || hosts.length !== 1 || !["127.0.0.1", "::1", "localhost"].includes(hosts[0].host ?? "")) {
          throw new Error("Verified TLS is required for non-loopback MongoDB.");
        }
        // A plaintext local connection must not discover remote replica members.
        await client.close();
        client = new MongoClient(config.uri, { ...options, directConnection: true });
      }
      await client.connect();
      const hello = await client.db("admin").command({ hello: 1 });
      if (!hello.setName || !hello.isWritablePrimary) throw new Error("A writable replica set is required.");
      return client;
    } catch {
      await client?.close().catch(() => undefined);
      throw new ApiError("PROVIDER_UNAVAILABLE");
    }
  }

  function getClient() {
    if (!pending) {
      const attempt = connect();
      pending = attempt;
      void attempt.catch(() => { if (pending === attempt) pending = undefined; });
    }
    return pending;
  }

  return {
    getClient,
    async db() { return (await getClient()).db(database); },
    async check() {
      try {
        const client = await getClient();
        const hello = await client.db("admin").command({ hello: 1 });
        if (!hello.setName || !hello.isWritablePrimary) throw new Error("A writable replica set is required.");
      } catch {
        throw new ApiError("PROVIDER_UNAVAILABLE");
      }
    },
    async close() {
      const active = pending;
      pending = undefined;
      await active?.then(client => client.close(), () => undefined);
    },
  };
}

export const mongo = createMongoConnection({ uri: process.env.MONGODB_URI, database: process.env.MONGODB_DB });
