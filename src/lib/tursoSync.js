const TURSO_CONFIG_KEY = "oniya-folio-turso-v1";

export function normalizeTursoUrl(rawUrl) {
  let u = String(rawUrl || "").trim();
  if (!u) return "";
  if (/^libsql:\/\//i.test(u)) u = u.replace(/^libsql:\/\//i, "https://");
  else if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u.replace(/\/+$/, "");
}

export function loadTursoConfig() {
  try {
    const raw = localStorage.getItem(TURSO_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        url: String(parsed?.url || ""),
        token: String(parsed?.token || ""),
        lastSyncedAt: Number(parsed?.lastSyncedAt || 0),
      };
    }
  } catch {}
  return { url: "", token: "", lastSyncedAt: 0 };
}

export function saveTursoConfig(cfg) {
  try {
    localStorage.setItem(
      TURSO_CONFIG_KEY,
      JSON.stringify({
        url: String(cfg?.url || "").trim(),
        token: String(cfg?.token || "").trim(),
        lastSyncedAt: Number(cfg?.lastSyncedAt || 0),
      })
    );
  } catch {}
}

async function tursoPipeline(cfg, requests) {
  const baseUrl = normalizeTursoUrl(cfg?.url);
  const token = String(cfg?.token || "").trim();
  if (!baseUrl || !token) {
    throw new Error("Enter both your Turso Database URL and Auth Token first.");
  }
  const resp = await fetch(`${baseUrl}/v2/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ requests }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Turso HTTP ${resp.status}${txt ? `: ${txt.slice(0, 160)}` : ""}`);
  }
  const json = await resp.json();
  const results = json?.results || [];
  for (const r of results) {
    if (r?.type === "error") {
      throw new Error(r?.error?.message || "Turso query failed.");
    }
  }
  return results;
}

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS folio_sync (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL
)`;

export async function testTursoConnection(cfg) {
  await tursoPipeline(cfg, [
    { type: "execute", stmt: { sql: CREATE_TABLE_SQL } },
    { type: "execute", stmt: { sql: "SELECT 1 AS ok" } },
    { type: "close" },
  ]);
  return true;
}

export async function pushToTurso(cfg, state, { force = false } = {}) {
  if (!force && Number(cfg?.lastSyncedAt || 0) > 0) {
    const check = await tursoPipeline(cfg, [
      { type: "execute", stmt: { sql: CREATE_TABLE_SQL } },
      {
        type: "execute",
        stmt: {
          sql: "SELECT updated_at FROM folio_sync WHERE id = ? LIMIT 1",
          args: [{ type: "text", value: "workspace" }],
        },
      },
      { type: "close" },
    ]);
    const rows = check?.[1]?.response?.result?.rows || [];
    const remoteUpdatedAt = Number(rows[0]?.[0]?.value || 0);
    if (remoteUpdatedAt > Number(cfg.lastSyncedAt)) {
      const err = new Error(
        "Remote Turso workspace is newer than your last sync. Pull latest changes before pushing."
      );
      err.code = "TURSO_CONFLICT";
      err.remoteUpdatedAt = remoteUpdatedAt;
      throw err;
    }
  }

  const now = Date.now();
  const payload = JSON.stringify(state);
  await tursoPipeline(cfg, [
    { type: "execute", stmt: { sql: CREATE_TABLE_SQL } },
    {
      type: "execute",
      stmt: {
        sql: `INSERT INTO folio_sync (id, payload, updated_at)
              VALUES (?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET
                payload = excluded.payload,
                updated_at = excluded.updated_at`,
        args: [
          { type: "text", value: "workspace" },
          { type: "text", value: payload },
          { type: "integer", value: String(now) },
        ],
      },
    },
    { type: "close" },
  ]);
  return now;
}

export async function pullFromTurso(cfg) {
  const results = await tursoPipeline(cfg, [
    { type: "execute", stmt: { sql: CREATE_TABLE_SQL } },
    {
      type: "execute",
      stmt: {
        sql: "SELECT payload, updated_at FROM folio_sync WHERE id = ? LIMIT 1",
        args: [{ type: "text", value: "workspace" }],
      },
    },
    { type: "close" },
  ]);
  const rows = results?.[1]?.response?.result?.rows || [];
  if (!rows.length) return null;
  const rawPayload = rows[0]?.[0]?.value;
  const updatedAt = Number(rows[0]?.[1]?.value || 0);
  if (!rawPayload) return null;
  return {
    data: JSON.parse(rawPayload),
    updatedAt,
  };
}
