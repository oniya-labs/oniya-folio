import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTursoUrl, pushToTurso } from "../src/lib/tursoSync.js";

test("normalizeTursoUrl converts libsql:// and strips trailing slash", () => {
  assert.equal(normalizeTursoUrl("libsql://my-db.turso.io/"), "https://my-db.turso.io");
  assert.equal(normalizeTursoUrl("my-db.turso.io"), "https://my-db.turso.io");
});

test("pushToTurso rejects when remote updated_at is newer than lastSyncedAt", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        results: [
          { type: "ok" },
          { type: "ok", response: { result: { rows: [[{ value: "2000" }]] } } },
          { type: "ok" },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  try {
    await assert.rejects(
      () => pushToTurso({ url: "https://db.turso.io", token: "tok", lastSyncedAt: 1000 }, { ok: true }),
      (err) => err?.code === "TURSO_CONFLICT" && err?.remoteUpdatedAt === 2000
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
