import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { requireDatabaseUrl, redactSecret } from "@novara/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(__dirname, "../drizzle");

async function main() {
  // Always use the DIRECT (unpooled) Neon connection for schema migrations!
  const directUrl = requireDatabaseUrl(process.env, true);
  console.log(`Running Drizzle migrations against ${redactSecret(directUrl)}...`);

  const client = new Client({ connectionString: directUrl });
  await client.connect();
  try {
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
    console.log("Migrations applied successfully.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? redactSecret(err.message) : err);
  process.exit(1);
});
