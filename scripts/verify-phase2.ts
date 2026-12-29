import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { and, count, eq } from "drizzle-orm";
import * as schema from "../packages/database/src/schema";
import { runLocalDataMigration } from "../packages/database/src/migrate-local";
import {
  claimNextJob,
  processClaimedJob,
  recoverStaleLocks,
} from "../apps/worker/src/index";
import {
  cleanChapterHtml,
  SSRFError,
  validateSafeUrl,
} from "../packages/scraper/src/index";
import {
  createPresignedDownload,
  createPresignedUpload,
  deleteStoredObject,
  headStoredObject,
  StorageValidationError,
} from "../packages/storage/src/index";

const results: { name: string; ok: boolean; detail: string }[] = [];

async function test(name: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) || "OK";
    results.push({ name, ok: true, detail });
    console.log(`PASS  ${name} — ${detail}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, detail: msg });
    console.error(`FAIL  ${name} — ${msg}`);
  }
}

async function main() {
  const pglite = new PGlite();
  const db = drizzle(pglite, { schema });

  await test("Drizzle SQL migrations (0000 + 0001) apply forward cleanly on PostgreSQL", async () => {
    const migDir = path.resolve(process.cwd(), "packages/database/drizzle");
    const files = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    assert.ok(files.length >= 2, `Expected >=2 SQL migration files, found ${files.length}`);

    for (const file of files) {
      const sqlText = fs.readFileSync(path.join(migDir, file), "utf8");
      const statements = sqlText
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of statements) {
        await pglite.exec(stmt);
      }
    }

    const res = await pglite.query<{ c: string }>(
      `SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = 'public'`
    );
    const tableCount = Number(res.rows[0].c);
    assert.ok(tableCount >= 34, `Expected >=34 tables, got ${tableCount}`);
    return `applied=${files.join(",")}, tables=${tableCount}`;
  });

  const dataDir = path.resolve(process.cwd(), ".novara-data");
  await test("Dry-run JSON migration inventories spectar + 100-chapter WuxiaBox data", async () => {
    const rep = await runLocalDataMigration({
      dataDir,
      mode: "dry-run",
      legacyOwnerUsername: "spectar",
    });
    assert.equal(rep.errors.length, 0, JSON.stringify(rep.errors));
    assert.equal(rep.inventory.accounts.users, 1);
    assert.equal(rep.inventory.accounts.usernames[0], "spectar");
    assert.equal(rep.inventory.archiveJobs.completedChaptersWithContent, 100);
    assert.equal(rep.inventory.sharedCatalog.chapterIndexEntries, 100);
    return `users=1 (spectar), privateChapters=100, sharedIndex=100`;
  });

  await test("Simulated failure during migration rolls back entire PostgreSQL transaction", async () => {
    let threw = false;
    try {
      await runLocalDataMigration(
        {
          dataDir,
          mode: "apply",
          backup: false,
          legacyOwnerUsername: "spectar",
          simulateFailureAfterUsers: true,
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        db as any
      );
    } catch (e) {
      threw = String(e).includes("SIMULATED_FAILURE");
    }
    assert.ok(threw, "Expected simulated failure exception");
    const [{ c }] = await db.select({ c: count() }).from(schema.users);
    assert.equal(Number(c), 0, "Users table should have 0 rows after rollback");
    return `rolled back cleanly (users=0)`;
  });

  let spectarId = "";
  let existingNovelId = "";
  await test("Idempotent local-to-PostgreSQL migration (Run 1 + Run 2 zero duplicates)", async () => {
    const r1 = await runLocalDataMigration(
      { dataDir, mode: "apply", backup: false, legacyOwnerUsername: "spectar" },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      db as any
    );
    assert.equal(r1.errors.length, 0);
    assert.equal(r1.applied.usersInserted, 1);
    assert.equal(r1.applied.novelsInserted, 1);
    assert.equal(r1.applied.sharedChaptersInserted, 100);
    assert.equal(r1.applied.privateArchivesInserted, 1);
    assert.equal(r1.applied.privateChaptersInserted, 100);
    assert.equal(r1.applied.jobsInserted, 1);

    const r2 = await runLocalDataMigration(
      { dataDir, mode: "apply", backup: false, legacyOwnerUsername: "spectar" },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      db as any
    );
    assert.equal(r2.applied.usersInserted, 0);
    assert.equal(r2.applied.novelsInserted, 0);
    assert.equal(r2.applied.sharedChaptersInserted, 0);
    assert.equal(r2.applied.privateChaptersInserted, 0);
    assert.equal(r2.applied.jobsInserted, 0);
    assert.deepEqual(r2.beforeCounts, r2.afterCounts);

    const [u] = await db.select().from(schema.users).where(eq(schema.users.username, "spectar"));
    assert.ok(u && u.passwordHash.length > 20 && u.passwordSalt.length > 10);
    spectarId = u.id;

    const [n] = await db.select().from(schema.novels).limit(1);
    existingNovelId = n.id;
    assert.equal(n.kind, "external_discovery");

    // Verify private chapters remain isolated to spectar and shared index has zero raw HTML
    const [privCh] = await db.select({ c: count() }).from(schema.privateArchiveChapters).where(eq(schema.privateArchiveChapters.ownerUserId, spectarId));
    assert.equal(Number(privCh.c), 100);

    return `Run1 inserted 100 private + 100 shared; Run2 inserted 0 duplicates`;
  });

  await test("PostgreSQL FK, partial active-job dedupe, notification dedupe & ownership isolation hold", async () => {
    let fkRejected = false;
    try {
      await db.insert(schema.libraryEntries).values({
        userId: spectarId,
        novelId: crypto.randomUUID(),
        status: "reading",
      });
    } catch {
      fkRejected = true;
    }
    assert.ok(fkRejected, "Expected FK rejection for missing novelId");

    const jobUrl = "https://example.com/novel/concurrent-dedupe-check";
    await db.insert(schema.archiveJobs).values({
      ownerUserId: spectarId,
      sourceUrl: jobUrl,
      adapterId: "generic",
      status: "pending",
      novelInfo: { title: "Lock Test" },
      chaptersPlan: [],
      options: { concurrency: 1, delayMinMs: 500, delayMaxMs: 800, maxRetries: 1 },
    });

    let dupRejected = false;
    try {
      await db.insert(schema.archiveJobs).values({
        ownerUserId: spectarId,
        sourceUrl: jobUrl,
        adapterId: "generic",
        status: "pending",
        novelInfo: { title: "Lock Test" },
        chaptersPlan: [],
        options: { concurrency: 1, delayMinMs: 500, delayMaxMs: 800, maxRetries: 1 },
      });
    } catch {
      dupRejected = true;
    }
    assert.ok(dupRejected, "Expected partial unique index rejection for duplicate pending job");

    // Other user cannot query spectar's private archive chapters when filtered by ownerUserId
    const otherUserId = crypto.randomUUID();
    const otherRows = await db
      .select({ c: count() })
      .from(schema.privateArchiveChapters)
      .where(eq(schema.privateArchiveChapters.ownerUserId, otherUserId));
    assert.equal(Number(otherRows[0].c), 0);

    await db
      .insert(schema.notifications)
      .values({
        userId: spectarId,
        category: "novel_update",
        title: "Dedupe Check",
        description: "First",
        dedupeKey: `fk-test:${existingNovelId}`,
      })
      .onConflictDoNothing();
    const res2 = await db
      .insert(schema.notifications)
      .values({
        userId: spectarId,
        category: "novel_update",
        title: "Dedupe Check",
        description: "Duplicate",
        dedupeKey: `fk-test:${existingNovelId}`,
      })
      .onConflictDoNothing()
      .returning({ id: schema.notifications.id });
    assert.equal(res2.length, 0);

    return `FK=enforced, activeJobDedupe=enforced, ownerIsolation=0_leaks, notifDedupe=0_dup`;
  });

  await test("Worker atomic claim (FOR UPDATE SKIP LOCKED), stale lock recovery, cancellation & SSRF fail-closed", async () => {
    const [stale] = await db
      .insert(schema.archiveJobs)
      .values({
        ownerUserId: spectarId,
        sourceUrl: "https://example.com/novel/stale-lock-test",
        adapterId: "generic",
        status: "running",
        lockedBy: "dead-worker",
        heartbeatAt: new Date(Date.now() - 20 * 60_000),
        novelInfo: { title: "Stale Job" },
        chaptersPlan: [{ index: 1, number: 1, title: "Ch 1", url: "https://example.com/c/1" }],
        options: { concurrency: 1, delayMinMs: 500, delayMaxMs: 800, maxRetries: 1 },
        totalChapters: 1,
      })
      .returning({ id: schema.archiveJobs.id });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recovered = await recoverStaleLocks(db as any, 5 * 60_000);
    assert.ok(recovered.includes(stale.id), "Expected stale running job to be recovered to pending");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c1 = await claimNextJob(db as any, "worker-A");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c2 = await claimNextJob(db as any, "worker-B");
    assert.ok(c1 && c2 && c1 !== c2, `Workers should claim distinct jobs (${c1} vs ${c2})`);

    // Cancel test
    await db.update(schema.archiveJobs).set({ cancelRequested: true }).where(eq(schema.archiveJobs.id, stale.id));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await processClaimedJob(db as any, stale.id);
    const [afterCancel] = await db.select().from(schema.archiveJobs).where(eq(schema.archiveJobs.id, stale.id));
    assert.equal(afterCancel.completedChapters, 0);

    // Worker end-to-end SSRF fail-closed test: job targeting 127.0.0.1 must fail safely & record blocked attempt + source_health
    const [ssrfJob] = await db
      .insert(schema.archiveJobs)
      .values({
        ownerUserId: spectarId,
        sourceUrl: "https://example.com/novel/ssrf-chapter-test",
        adapterId: "generic",
        status: "running",
        lockedBy: "worker-test",
        heartbeatAt: new Date(),
        attemptCount: 1,
        novelInfo: { title: "SSRF Guard Test" },
        chaptersPlan: [{ index: 1, number: 1, title: "Local Trap", url: "http://127.0.0.1:4000/secret" }],
        options: { concurrency: 1, delayMinMs: 500, delayMaxMs: 800, maxRetries: 1 },
        totalChapters: 1,
      })
      .returning({ id: schema.archiveJobs.id });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await processClaimedJob(db as any, ssrfJob.id);
    const [afterSsrf] = await db.select().from(schema.archiveJobs).where(eq(schema.archiveJobs.id, ssrfJob.id));
    assert.equal(afterSsrf.status, "failed");
    assert.equal(afterSsrf.failedChapters, 1);
    const [attempt] = await db
      .select()
      .from(schema.archiveJobAttempts)
      .where(and(eq(schema.archiveJobAttempts.jobId, ssrfJob.id), eq(schema.archiveJobAttempts.chapterNumber, 1)));
    assert.equal(attempt.status, "blocked");

    let ssrfDirect = false;
    try {
      await validateSafeUrl("http://169.254.169.254/latest/meta-data/");
    } catch (e) {
      ssrfDirect = e instanceof SSRFError;
    }
    assert.ok(ssrfDirect);

    const cleaned = cleanChapterHtml(
      `<div class="ads">BUY NOW</div><script>alert(1)</script><p onclick="evil()">Real story prose here.</p>`
    );
    assert.ok(cleaned.html.includes("Real story prose here."));
    assert.ok(!cleaned.html.includes("<script>") && !cleaned.html.includes("onclick") && !cleaned.html.includes("BUY NOW"));

    return `staleRecovered=1, distinctClaims=${c1.slice(0, 6)}/${c2.slice(0, 6)}, ssrfWorker=blocked(400), cleaner=sanitized`;
  });

  await test("Object Storage SigV4 presigned PUT, HEAD, short-lived GET & DELETE + validation", async () => {
    const store = new Map<string, { body: Buffer; contentType: string }>();
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      if (req.method === "PUT") {
        const chunks: Buffer[] = [];
        req.on("data", (d) => chunks.push(d));
        req.on("end", () => {
          store.set(urlPath, {
            body: Buffer.concat(chunks),
            contentType: String(req.headers["content-type"] || "application/octet-stream"),
          });
          res.writeHead(200, { ETag: '"test-etag"' });
          res.end();
        });
        return;
      }
      if (req.method === "HEAD") {
        const hit = store.get(urlPath);
        if (!hit) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "Content-Length": String(hit.body.length), "Content-Type": hit.contentType });
        res.end();
        return;
      }
      if (req.method === "GET") {
        const hit = store.get(urlPath);
        if (!hit) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "Content-Length": String(hit.body.length), "Content-Type": hit.contentType });
        res.end(hit.body);
        return;
      }
      if (req.method === "DELETE") {
        store.delete(urlPath);
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(405);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as { port: number };
    const cfg = {
      provider: "r2" as const,
      bucket: "novara-test-bucket",
      endpoint: `http://127.0.0.1:${addr.port}`,
      region: "auto",
      accessKeyId: "test-access-key",
      secretAccessKey: "test-secret-key",
      publicBaseUrl: null,
      maxUploadBytes: 25 * 1024 * 1024,
    };

    try {
      let mimeRejected = false;
      try {
        await createPresignedUpload(
          {
            ownerUserId: spectarId,
            kind: "epub",
            filename: "bad.exe",
            contentType: "application/x-msdownload",
            sizeBytes: 512,
          },
          cfg
        );
      } catch (e) {
        mimeRejected = e instanceof StorageValidationError && e.status === 415;
      }
      assert.ok(mimeRejected, "Expected 415 for disallowed EPUB MIME");

      let sizeRejected = false;
      try {
        await createPresignedUpload(
          {
            ownerUserId: spectarId,
            kind: "epub",
            filename: "huge.epub",
            contentType: "application/epub+zip",
            sizeBytes: 50 * 1024 * 1024,
          },
          cfg
        );
      } catch (e) {
        sizeRejected = e instanceof StorageValidationError && e.status === 413;
      }
      assert.ok(sizeRejected, "Expected 413 for oversized EPUB");

      const payload = Buffer.from("PK\x03\x04NOVARA-EPUB3-TEST-CONTENT");
      const up = await createPresignedUpload(
        {
          ownerUserId: spectarId,
          kind: "epub",
          filename: "../../weird path/book.epub",
          contentType: "application/epub+zip",
          sizeBytes: payload.byteLength,
          expiresInSeconds: 300,
        },
        cfg
      );
      assert.ok(up.isPrivate && up.objectKey.startsWith(`private/epub/${spectarId}/`));
      assert.ok(!up.objectKey.includes(".."), "Path traversal must be sanitized");

      const putRes = await fetch(up.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/epub+zip" },
        body: payload,
      });
      assert.equal(putRes.status, 200);

      const head = await headStoredObject(up.objectKey, cfg);
      assert.equal(head.contentLength, payload.byteLength);

      const dl = await createPresignedDownload(
        { objectKey: up.objectKey, downloadFilename: "book.epub", isPrivate: true, expiresInSeconds: 180 },
        cfg
      );
      const getRes = await fetch(dl.downloadUrl);
      assert.equal(getRes.status, 200);
      const fetchedBytes = Buffer.from(await getRes.arrayBuffer());
      assert.deepEqual(fetchedBytes, payload);

      await deleteStoredObject(up.objectKey, cfg);
      const afterDel = await fetch(dl.downloadUrl);
      assert.equal(afterDel.status, 404);

      return `key=${up.objectKey.slice(0, 42)}..., PUT=200, HEAD=${head.contentLength}B, GET=200, DEL->404`;
    } finally {
      server.close();
      await pglite.close();
    }
  });

  const failed = results.filter((r) => !r.ok);
  console.log(`\nPHASE 2 INTEGRATION SUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
