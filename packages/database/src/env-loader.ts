import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type DbEnvTarget = "production" | "backup";

export interface LoadedDbEnv {
  target: DbEnvTarget;
  label: string;
  envFileName: ".env.local" | ".env.backup";
  envFilePath: string;
  databaseUrl: string;
  directUrl: string;
}

export interface SanitizedEndpoint {
  host: string;
  database: string;
  isPooler: boolean;
  sslMode: string;
}

const TARGET_MAP: Record<DbEnvTarget, { envFileName: ".env.local" | ".env.backup"; label: string }> = {
  production: {
    envFileName: ".env.local",
    label: "OFFICIAL PRODUCTION (Neon production branch)",
  },
  backup: {
    envFileName: ".env.backup",
    label: "MIGRATED BACKUP / RECOVERY (Neon backup branch)",
  },
};

const DB_ENV_KEYS = ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "DIRECT_URL"] as const;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "../../..");

export function parseEnvTargetArg(argv: string[] = process.argv.slice(2)): DbEnvTarget {
  const arg = argv.find((a) => a.startsWith("--env="));
  const value = arg?.slice("--env=".length).trim().toLowerCase();
  if (value === "production" || value === "backup") {
    return value;
  }
  throw new Error(
    'Explicit environment target required. Pass "--env=production" (.env.local) or "--env=backup" (.env.backup).'
  );
}

function parseDotEnvContent(content: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const withoutExport = trimmed.startsWith("export ") ? trimmed.slice(7).trim() : trimmed;
    const eqIdx = withoutExport.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = withoutExport.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = withoutExport.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      }
    }
    parsed[key] = value;
  }
  return parsed;
}

export function sanitizeEndpoint(raw: string): SanitizedEndpoint {
  const u = new URL(raw);
  return {
    host: u.hostname,
    database: u.pathname.replace(/^\/+/, "") || "(default)",
    isPooler: /-pooler\./i.test(u.hostname),
    sslMode: u.searchParams.get("sslmode") || "(unspecified)",
  };
}

export function loadExplicitDbEnv(options?: {
  target?: DbEnvTarget;
  requireDirect?: boolean;
  requirePooled?: boolean;
}): LoadedDbEnv {
  const target = options?.target ?? parseEnvTargetArg();
  const meta = TARGET_MAP[target];
  const envFilePath = path.join(REPO_ROOT, meta.envFileName);

  if (!fs.existsSync(envFilePath)) {
    throw new Error(
      `BLOCKED: Required env file "${meta.envFileName}" does not exist at repo root (${envFilePath}). ` +
        `Create it locally with the ${meta.label} credentials before running this script.`
    );
  }

  const rawContent = fs.readFileSync(envFilePath, "utf8");
  const values = parseDotEnvContent(rawContent);

  // Deterministically reset DB env keys so ambient shell variables CANNOT silently override the chosen branch!
  for (const key of DB_ENV_KEYS) {
    delete process.env[key];
  }
  for (const [key, value] of Object.entries(values)) {
    if (key.startsWith("DATABASE_") || key === "DIRECT_URL") {
      process.env[key] = value;
    }
  }

  const databaseUrl = (values.DATABASE_URL || "").trim();
  const directUrl = (values.DATABASE_URL_UNPOOLED || "").trim();

  if (options?.requirePooled !== false && !databaseUrl) {
    throw new Error(
      `BLOCKED: DATABASE_URL is blank or missing in "${meta.envFileName}". Populate the pooled URL locally first.`
    );
  }
  if (options?.requireDirect !== false && !directUrl) {
    throw new Error(
      `BLOCKED: DATABASE_URL_UNPOOLED is blank or missing in "${meta.envFileName}". Populate the direct (unpooled) URL locally first.`
    );
  }

  return {
    target,
    label: meta.label,
    envFileName: meta.envFileName,
    envFilePath,
    databaseUrl,
    directUrl,
  };
}

export function printEnvPreflight(loaded: LoadedDbEnv): void {
  const runtimeInfo = loaded.databaseUrl ? sanitizeEndpoint(loaded.databaseUrl) : null;
  const directInfo = loaded.directUrl ? sanitizeEndpoint(loaded.directUrl) : null;

  console.log("=== NOVARA DATABASE ENVIRONMENT (CREDENTIALS REDACTED) ===");
  console.log(
    JSON.stringify(
      {
        target: loaded.target,
        label: loaded.label,
        envFile: loaded.envFileName,
        runtimeEndpoint: runtimeInfo,
        directEndpoint: directInfo,
      },
      null,
      2
    )
  );
}
