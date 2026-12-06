// Free hosting (Render, see infra/render/README.md) gives one always-on instance, so this one process brings the
// database up to date, then serves the API and runs the background worker. Its Redis runs in the same
// container and starts empty after every restart, so it first restores what only Redis held: sign-outs whose
// access tokens may still be valid, and events relayed but perhaps not yet handled.
import { parseEnv } from "@gym/config";
import { createDb, runMigrations } from "@gym/db";
import { createApp } from "./app";
import { SessionService } from "./auth/session.service";
import { apiEnvSchema } from "./env";
import { createWorker } from "./worker/create-worker";
import { republishRecent } from "./worker/outbox-relay";

const DAY = 24 * 3_600_000; // completed jobs are kept a day (create-worker.ts), so older ones were handled

const env = parseEnv(apiEnvSchema);
const { db, pool } = createDb(env.DATABASE_URL, 1);
try {
  await runMigrations(db);
  await republishRecent(db, new Date(Date.now() - DAY));
} finally {
  await pool.end();
}

const { app } = await createApp(env);
await app.get(SessionService).restoreRevocations();
const worker = await createWorker(env);

const shutdown = () => {
  void Promise.allSettled([worker.close(), app.close()]).then(() => process.exit(0));
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
await app.listen({ port: env.PORT, host: env.HOST });
