import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadExplicitDbEnv, printEnvPreflight, sanitizeEndpoint } from "./env-loader";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(__dirname, "../drizzle");

async function main() {
  // Load the explicitly selected env file BEFORE importing database / config modules!
  const loaded = loadExplicitDbEnv({ requireDirect: true, requirePooled: false });
  printEnvPreflight(loaded);

  const directShape = sanitizeEndpoint(loaded.directUrl);
  if (directShape.isPooler) {
    throw new Error(
      `BLOCKED: DATABASE_URL_UNPOOLED in "${loaded.envFileName}" points to a pooled endpoint (${directShape.host}). ` +
        `Provide the direct (unpooled) Neon URL for Drizzle migrations.`
    );
  }

  const [{ migrate }, { drizzle }, { Client }, { redactSecret }] = await Promise.all([
    import("drizzle-orm/node-postgres/migrator"),
    import("drizzle-orm/node-postgres"),
    import("pg"),
    import("@novara/config"),
  ]);

  console.log(`Running Drizzle migrations on "${loaded.target}" host ${directShape.host} (db=${directShape.database})...`);

  const client = new Client({ connectionString: loaded.directUrl });
  await client.connect();
  try {
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    console.log(`Migrations applied successfully on "${loaded.target}" (${loaded.envFileName}).`);
  } catch (err) {
    throw new Error(err instanceof Error ? redactSecret(err.message) : String(err));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Migration blocked/failed:", err instanceof Error ? err.message : String(err));
  process.exit(2);
});
