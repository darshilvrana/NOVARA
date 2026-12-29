import dns from "node:dns/promises";
import net from "node:net";

export class SSRFError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SSRFError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.aws.internal",
]);

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true;
  }
  if (normalized.startsWith("ff")) return true;
  const v4Match = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Match) return isPrivateIPv4(v4Match[1]);
  return false;
}

export function isPrivateIP(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIPv4(ip);
  if (version === 6) return isPrivateIPv6(ip);
  return true;
}

export async function validateSafeUrl(rawUrl: string): Promise<URL> {
  if (!rawUrl || typeof rawUrl !== "string") throw new SSRFError("URL is required");
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2048) throw new SSRFError("URL exceeds maximum length");

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SSRFError("Invalid URL syntax");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SSRFError(`Unsupported URL protocol "${parsed.protocol}" — only http and https are allowed`);
  }
  if (parsed.username || parsed.password) {
    throw new SSRFError("URLs containing embedded credentials are not allowed");
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) throw new SSRFError("URL hostname is empty");

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new SSRFError("Access to internal or loopback hosts is blocked");
  }

  if (net.isIP(host)) {
    if (isPrivateIP(host)) {
      throw new SSRFError("Access to private, loopback, or reserved IP ranges is blocked");
    }
    return parsed;
  }

  let records: { address: string; family: number }[];
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new SSRFError(`Could not resolve hostname "${host}"`);
  }
  if (!records || records.length === 0) {
    throw new SSRFError(`No DNS records found for "${host}"`);
  }
  for (const rec of records) {
    if (isPrivateIP(rec.address)) {
      throw new SSRFError(`Hostname "${host}" resolves to a private or restricted IP address`);
    }
  }
  return parsed;
}
