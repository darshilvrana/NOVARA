import { loadExplicitDbEnv, printEnvPreflight, sanitizeEndpoint } from "./env-loader";

async function main() {
  // Load the explicitly selected env file BEFORE importing database / config modules!
  const loaded = loadExplicitDbEnv({ requireDirect: true, requirePooled: true });
  printEnvPreflight(loaded);

  const pooled = sanitizeEndpoint(loaded.databaseUrl);
  const direct = sanitizeEndpoint(loaded.directUrl);

  if (!pooled.isPooler) {
    console.warn(`WARNING: DATABASE_URL in "${loaded.envFileName}" does not use a Neon '-pooler.' endpoint.`);
  }
  if (direct.isPooler) {
    console.warn(
      `WARNING: DATABASE_URL_UNPOOLED in "${loaded.envFileName}" uses a pooled '-pooler.' endpoint; use the direct URL for migrations.`
    );
  }

  const [{ Client }, { redactSecret }] = await Promise.all([import("pg"), import("@novara/config")]);

  const client = new Client({ connectionString: loaded.directUrl });
  await client.connect();
  try {
    const info = await client.query<{ version: string; db: string; schema: string }>(
      "SELECT version(), current_database() AS db, current_schema() AS schema"
    );
    const tables = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
    );
    const fks = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM information_schema.table_constraints WHERE constraint_schema = 'public' AND constraint_type = 'FOREIGN KEY'"
    );
    const uniques = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM information_schema.table_constraints WHERE constraint_schema = 'public' AND constraint_type = 'UNIQUE'"
    );
    const indexes = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM pg_indexes WHERE schemaname = 'public'"
    );
    const enums = await client.query<{ typname: string }>(
      "SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype = 'e' ORDER BY t.typname"
    );

    const rowCounts: Record<string, number> = {};
    let totalRows = 0;
    for (const { table_name } of tables.rows) {
      const safeIdent = `"${table_name.replace(/"/g, '""')}"`;
      const rc = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM "public".${safeIdent}`);
      const n = Number(rc.rows[0]?.count ?? 0);
      rowCounts[table_name] = n;
      totalRows += n;
    }

    let appliedMigrations = 0;
    let migrationHashes: string[] = [];
    const migTable = await client.query<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'drizzle' AND table_name = '__drizzle_migrations') AS exists"
    );
    if (migTable.rows[0]?.exists) {
      const mRes = await client.query<{ hash: string }>(
        "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at ASC"
      );
      appliedMigrations = mRes.rows.length;
      migrationHashes = mRes.rows.map((r) => r.hash.slice(0, 12));
    }

    const expectedEmpty = tables.rows.length === 0 && enums.rows.length === 0 && appliedMigrations === 0;
    const matchesTargetSchema = tables.rows.length === 34 && enums.rows.length === 12 && appliedMigrations === 3;

    console.log("=== LIVE NEON DATABASE INSPECTION (READ-ONLY) ===");
    console.log(
      JSON.stringify(
        {
          target: loaded.target,
          envFile: loaded.envFileName,
          postgresVersion: info.rows[0]?.version?.split(" on ")[0] ?? "unknown",
          database: info.rows[0]?.db,
          schema: info.rows[0]?.schema,
          hostsMatch: pooled.host.replace(/-pooler\./i, ".") === direct.host,
          databasesMatch: pooled.database === direct.database,
          expectedTables: 34,
          actualPublicTables: tables.rows.length,
          expectedEnums: 12,
          actualPublicEnums: enums.rows.length,
          appliedMigrations,
          migrationHashes,
          foreignKeys: Number(fks.rows[0]?.count ?? 0),
          uniqueConstraints: Number(uniques.rows[0]?.count ?? 0),
          indexes: Number(indexes.rows[0]?.count ?? 0),
          hasExistingData: totalRows > 0,
          totalRows,
          nonEmptyTables: Object.fromEntries(Object.entries(rowCounts).filter(([, v]) => v > 0)),
          preflightAssessment: expectedEmpty
            ? "EMPTY_READY_FOR_INITIAL_MIGRATION"
            : matchesTargetSchema
            ? "ALREADY_MIGRATED_SCHEMA_MATCHES"
            : "DISCREPANCY_STOP_AND_REVIEW",
          tableNames: tables.rows.map((r) => r.table_name),
          enumNames: enums.rows.map((r) => r.typname),
        },
        null,
        2
      )
    );
  } catch (err) {
    throw new Error(err instanceof Error ? redactSecret(err.message) : String(err));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Verification blocked/failed:", err instanceof Error ? err.message : String(err));
  process.exit(2);
});
