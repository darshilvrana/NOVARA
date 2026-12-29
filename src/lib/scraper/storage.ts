import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".novara-data");

function ensureDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Read-only filesystem (e.g., some serverless environments)
  }
}

function safePath(filename: string): string {
  const base = path.basename(filename);
  return path.join(DATA_DIR, base);
}

export function readJsonFile<T>(filename: string, fallback: T): T {
  try {
    ensureDir();
    const target = safePath(filename);
    if (!fs.existsSync(target)) return fallback;
    const raw = fs.readFileSync(target, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonFile<T>(filename: string, data: T): boolean {
  try {
    ensureDir();
    const target = safePath(filename);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, target);
    return true;
  } catch {
    return false;
  }
}

export function getDataDirectory(): string {
  return DATA_DIR;
}
