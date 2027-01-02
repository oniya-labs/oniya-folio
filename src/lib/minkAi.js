import { formatSkillLabel } from "./parser.js";

// Browser-local Mink AI runtime powered by @nio-labs/web-sdk + @wllama/wllama (WebGPU + WASM SIMD)

const _hmr = (globalThis.__oniyaMinkState ??= {
  engine: null,
  enginePref: null,
  loadedTier: null,
  activeLoraKind: null,
  activeBackendKind: null,
  aiConfig: {
    provider: "web-sdk",
    hostUrl: "http://127.0.0.1:7460",
    hostToken: "",
    hostModel: "",
    hostTransport: "ws",
  },
});
let engine = _hmr.engine;
let enginePref = _hmr.enginePref;
let loadedTier = _hmr.loadedTier;

export const DEFAULT_NIOXS_HOST_URL = "http://127.0.0.1:7460";

export function normalizeNioxsHostUrl(url = DEFAULT_NIOXS_HOST_URL) {
  let u = String(url || DEFAULT_NIOXS_HOST_URL).trim();
  if (!u) return DEFAULT_NIOXS_HOST_URL;
  u = u.replace(/^ws:\/\//i, "http://").replace(/^wss:\/\//i, "https://");
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  return u
    .replace(/\/+$/, "")
    .replace(/\/(?:v1\/ws\/cli|ws\/cli|v1\/models|v1\/chat\/completions|v1)$/i, "");
}

export function setActiveAiConfig(cfg = {}) {
  _hmr.aiConfig = {
    provider: cfg?.provider === "nioxs-host" ? "nioxs-host" : "web-sdk",
    hostUrl: normalizeNioxsHostUrl(cfg?.hostUrl || DEFAULT_NIOXS_HOST_URL),
    hostToken: String(cfg?.hostToken || "").trim(),
    hostModel: String(cfg?.hostModel || "").trim(),
    hostTransport: cfg?.hostTransport === "http" ? "http" : "ws",
  };
  return _hmr.aiConfig;
}

export function getActiveAiConfig() {
  return _hmr.aiConfig;
}

export function isNioxsHostActive() {
  return _hmr.aiConfig?.provider === "nioxs-host";
}

export function setNioxsMissingModelHandler(fn) {
  _hmr.onNioxsMissingModel = typeof fn === "function" ? fn : null;
}

async function fetchNioxsEndpoint(baseUrl, path, init = {}) {
  try {
    return await fetch(`${baseUrl}${path}`, init);
  } catch (err) {
    if (typeof window !== "undefined" && !init?.signal?.aborted) {
      const proxyHeaders = new Headers(init.headers || {});
      proxyHeaders.set("X-Nioxs-Target", baseUrl);
      const res = await fetch(`/__nioxs-host${path}`, { ...init, headers: proxyHeaders });
      if (res.status !== 404) return res;
    }
    throw err;
  }
}

export async function fetchNioxsHostModels(hostUrl = DEFAULT_NIOXS_HOST_URL, hostToken = "") {
  const baseUrl = normalizeNioxsHostUrl(hostUrl);
  const headers = {};
  if (String(hostToken || "").trim()) {
    headers.Authorization = `Bearer ${String(hostToken).trim()}`;
  }
  const res = await fetchNioxsEndpoint(baseUrl, "/v1/models", { headers });
  if (!res.ok) {
    throw new Error(`NioXS Host returned HTTP ${res.status} from ${baseUrl}/v1/models`);
  }
  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : [];
  return list
    .map((m) => ({
      id: String(m?.id || "").trim(),
      name: String(m?.name || m?.id || "").trim(),
    }))
    .filter((m) => m.id);
}

async function streamNioxsHostWs(
  { baseUrl, hostToken, model, systemPrompt, userPrompt, maxTokens, signal, onStage },
  onToken
) {
  if (typeof WebSocket === "undefined") {
    throw new Error("WebSocket unavailable");
  }
  const wsBase = baseUrl.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  const qs = hostToken ? `?token=${encodeURIComponent(hostToken)}` : "";
  const wsUrl = `${wsBase}/ws/cli${qs}`;
  onStage?.(`Running NioXS CLI (${model}) via WebSocket...`);

  return new Promise((resolve, reject) => {
    let opened = false;
    let settled = false;
    let full = "";
    const ws = new WebSocket(wsUrl);

    const cleanup = () => {
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "cancel" }));
        }
        ws.close();
      } catch {}
      cleanup();
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });

    ws.onopen = () => {
      opened = true;
      ws.send(
        JSON.stringify({
          model,
          prompt: userPrompt,
          system: systemPrompt || "",
          max_tokens: maxTokens,
        })
      );
    };

    ws.onmessage = (ev) => {
      if (settled) return;
      let msg;
      try {
        msg = JSON.parse(String(ev.data || "{}"));
      } catch {
        return;
      }
      if (msg.type === "chunk" && msg.content) {
        full += msg.content;
        onToken?.(msg.content);
      } else if (msg.type === "status" && msg.message) {
        onStage?.(String(msg.message).trim());
      } else if (msg.type === "error") {
        settled = true;
        cleanup();
        try { ws.close(); } catch {}
        const errMsg = String(msg.message || "NioXS CLI error");
        const pullMatch = errMsg.match(/Run\s+['"]?(nioxs\s+pull\s+([a-z0-9._-]+))['"]?/i);
        if (msg.code === "engine_unavailable" || pullMatch) {
          const missingModel = pullMatch?.[2] || model;
          const pullCommand = pullMatch?.[1] || `nioxs pull ${missingModel}`;
          _hmr.onNioxsMissingModel?.({
            model: missingModel,
            pullCommand,
            message: errMsg,
            hostUrl: baseUrl,
          });
        }
        reject(new Error(errMsg));
      } else if (msg.type === "done") {
        settled = true;
        cleanup();
        try { ws.close(); } catch {}
        if (!full.trim()) {
          reject(new Error(`NioXS CLI (${model}) returned an empty response.`));
        } else {
          resolve(full);
        }
      }
    };

    ws.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const err = new Error(opened ? "NioXS WebSocket stream error" : "WS_CONNECT_FAILED");
      reject(err);
    };

    ws.onclose = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!opened) {
        reject(new Error("WS_CONNECT_FAILED"));
      } else if (!full.trim()) {
        reject(new Error(`NioXS CLI (${model}) closed without output.`));
      } else {
        resolve(full);
      }
    };
  });
}

async function streamNioxsHostChat(
  { systemPrompt, userPrompt, maxTokens, temperature, signal, onStage },
  onToken
) {
  const cfg = getActiveAiConfig();
  const baseUrl = normalizeNioxsHostUrl(cfg.hostUrl);
  const model = cfg.hostModel || "rhino-flash";
  const effectiveSystemPrompt =
    systemPrompt && /^rhino\b/i.test(model) && !/\/no_think/i.test(systemPrompt)
      ? `${systemPrompt}\n/no_think`
      : systemPrompt;

  if (cfg.hostTransport !== "http") {
    try {
      return await streamNioxsHostWs(
        {
          baseUrl,
          hostToken: cfg.hostToken,
          model,
          systemPrompt: effectiveSystemPrompt,
          userPrompt,
          maxTokens,
          signal,
          onStage,
        },
        onToken
      );
    } catch (wsErr) {
      if (wsErr?.name === "AbortError" || wsErr?.message !== "WS_CONNECT_FAILED") {
        throw wsErr;
      }
    }
  }

  onStage?.(`Streaming from NioXS Host (${model})...`);

  const headers = { "Content-Type": "application/json" };
  if (cfg.hostToken) {
    headers.Authorization = `Bearer ${cfg.hostToken}`;
  }

  const res = await fetchNioxsEndpoint(baseUrl, "/v1/chat/completions", {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model,
      messages: [
        ...(effectiveSystemPrompt ? [{ role: "system", content: effectiveSystemPrompt }] : []),
        { role: "user", content: userPrompt },
      ],
      stream: true,
      max_tokens: maxTokens,
      temperature,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    let errMsg = errText.slice(0, 260) || res.statusText;
    let errCode = "";
    try {
      const parsed = JSON.parse(errText);
      errMsg = parsed?.error?.message || errMsg;
      errCode = parsed?.error?.code || "";
    } catch {}

    const pullMatch = errMsg.match(/Run\s+['"]?(nioxs\s+pull\s+([a-z0-9._-]+))['"]?/i);
    if (res.status === 503 || errCode === "engine_unavailable" || pullMatch) {
      const missingModel = pullMatch?.[2] || model;
      const pullCommand = pullMatch?.[1] || `nioxs pull ${missingModel}`;
      _hmr.onNioxsMissingModel?.({
        model: missingModel,
        pullCommand,
        message: errMsg,
        hostUrl: baseUrl,
      });
      throw new Error(`Model '${missingModel}' is not downloaded on NioXS Host. Run '${pullCommand}' in your terminal.`);
    }
    if (res.status === 502 && /failed to reach nioxs host|fetch failed|econnrefused/i.test(errMsg)) {
      throw new Error(`Cannot reach NioXS Host at ${baseUrl} — make sure 'nioxs serve' is running in your terminal.`);
    }
    throw new Error(`NioXS Host HTTP ${res.status}: ${errMsg}`);
  }

  const ctype = res.headers.get("content-type") || "";
  if (ctype.includes("application/json")) {
    const json = await res.json();
    const content = json?.choices?.[0]?.message?.content || "";
    if (content) onToken?.(content);
    return content;
  }

  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") continue;
      try {
        const parsed = JSON.parse(dataStr);
        const delta = parsed?.choices?.[0]?.delta?.content ?? parsed?.choices?.[0]?.message?.content ?? "";
        if (delta) {
          full += delta;
          onToken?.(delta);
        }
      } catch {
        // Ignore non-JSON SSE keepalive/metadata lines
      }
    }
  }
  if (!full.trim()) {
    throw new Error(`NioXS Host (${model}) returned an empty response. Restart 'nioxs serve' or try another model.`);
  }
  return full;
}

export const MINK_TIERS = [
  { id: "mink-1.5b", label: "Mink S (0.5B)", desc: "Local 0.5B model on WebGPU / WASM SIMD" },
];

export const MINK_FLAVORS = [
  { id: "executive", label: "Executive", prompt: "emphasize executive leadership, strategic direction, and cross-functional delivery" },
  { id: "architecture", label: "Architecture", prompt: "emphasize system architecture, scalability, and technical trade-offs" },
  { id: "leadership", label: "Leadership", prompt: "emphasize engineering leadership, team mentoring, and department ownership" },
  { id: "impact", label: "Impact & Metrics", prompt: "emphasize measurable business impact, delivery outcomes, and production scale" },
  { id: "handson", label: "Hands-On Coding", prompt: "emphasize hands-on engineering, code quality, and end-to-end technical execution" },
  { id: "product", label: "Product & Delivery", prompt: "emphasize product thinking, stakeholder alignment, and shipping reliable systems" },
  { id: "opensource", label: "Open Source", prompt: "highlight open-source developer tooling and engineering craft" },
  { id: "ai", label: "AI & Tooling", prompt: "highlight AI systems, agentic tooling, and developer productivity" },
  { id: "concise", label: "Concise", prompt: "keep concise, crisp, and high-signal" },
  { id: "ats", label: "ATS-Friendly", prompt: "optimize with clear, ATS-friendly industry terminology" },
  { id: "no-employers", label: "No Employers", prompt: "without mentioning employer or company names" },
  { id: "no-projects", label: "No Open Source", prompt: "without mentioning open-source or personal projects" },
  { id: "no-skills", label: "No Tech Stack", prompt: "without listing individual programming languages or tools" },
];

export function minkDisplayName(tierId = "mink-1.5b") {
  if (isNioxsHostActive()) {
    const m = getActiveAiConfig().hostModel;
    return m ? `NioXS Host (${m})` : "NioXS Host";
  }
  return MINK_TIERS.find((t) => t.id === tierId)?.label || "Mink S (0.5B)";
}

export async function ensureMinkEngine(backendPref = "gpu") {
  if (isNioxsHostActive()) {
    return { isNioxsHost: true };
  }
  if (engine && enginePref === backendPref) return engine;
  if (engine) {
    try { await engine.unload?.(); } catch {}
    loadedTier = null;
  }

  const sdk = await import("@nio-labs/web-sdk");
  const webGpuRunner = sdk.NioWebGpuRunner ? new sdk.NioWebGpuRunner() : undefined;

  let usingLocalModels = false;
  let localScoutAvailable = false;
  if (import.meta.env?.DEV && typeof window !== "undefined") {
    try {
      const probe = await fetch("/__local-models/mink-scout-0.5b-q4_k_m.gguf", { method: "HEAD" });
      localScoutAvailable = probe.ok;
      usingLocalModels = probe.ok;
    } catch {
      // Fall back to remote catalog
    }
  }
  const catalog = sdk.DEFAULT_WEB_CATALOG.map((entry) => {
    if (entry.id !== "mink-1.5b") return entry;
    // Use the 0.5B Scout model as primary so browser WebGPU + WASM SIMD run reliably.
    const scoutOnly = entry.artifacts.filter((a) => a.id === "mink-scout-0.5b" || a.filename.includes("0.5b"));
    const arts = (scoutOnly.length ? scoutOnly : entry.artifacts).map((a) =>
      localScoutAvailable
        ? { ...a, url: `${window.location.origin}/__local-models/${a.filename}` }
        : a
    );
    return { ...entry, artifacts: arts };
  });

  engine = new sdk.NioWebEngine({
    catalog,
    webGpuRunner,
    wasmOptions: {
      nCtx: 1024,
      nBatch: 256,
      wllamaFactory: async () => {
        const { Wllama } = await import("@wllama/wllama");
        const base = import.meta.env?.BASE_URL || "/";
        return new Wllama({
          default: `${base}wasm/wllama.wasm`,
        });
      },
    },
  });

  _hmr.usingLocalModels = usingLocalModels;
  enginePref = backendPref;
  await engine.init("nio-web-models", backendPref);
  return engine;
}

export async function getMinkStatus(tierId = "mink-1.5b", backendPref = "gpu") {
  if (isNioxsHostActive()) {
    const cfg = getActiveAiConfig();
    try {
      const models = await fetchNioxsHostModels(cfg.hostUrl, cfg.hostToken);
      return {
        installed: true,
        loaded: models.length > 0,
        backend: "NioXS Host",
        modelCount: models.length,
        hostUrl: cfg.hostUrl,
      };
    } catch (err) {
      return {
        installed: false,
        loaded: false,
        backend: "NioXS Host (Offline)",
        error: err?.message || String(err),
      };
    }
  }
  try {
    const eng = await ensureMinkEngine(backendPref);
    const list = await eng.catalog();
    const entry = list.find((m) => m.id === tierId || m.tierId === tierId);
    const caps = await eng.capabilities();
    const usingGpu = backendPref !== "cpu" && caps?.webGpu && Boolean(eng.webGpuRunner);
    return {
      installed: Boolean(entry?.installed),
      loaded: loadedTier === tierId,
      backend: backendPref === "cpu" ? "WASM SIMD" : usingGpu ? "WebGPU" : "WASM SIMD",
      webGpuReason: caps?.webGpuReason || "",
    };
  } catch (err) {
    return {
      installed: false,
      loaded: false,
      backend: "Unavailable",
      error: err?.message || String(err),
    };
  }
}

const LORA_RELEASE_BASE = "https://github.com/oniya-labs/oniya-folio/releases/download/v0.1.0-loras";

const LORA_CONFIGS = {
  summary: { key: "resume-summary-lora-v15.tar.gz", file: "resume-summary-lora.tar.gz" },
  headline: { key: "resume-headline-lora-v4.tar.gz", file: "resume-headline-lora.tar.gz" },
  score: { key: "resume-score-lora-v3.tar.gz", file: "resume-score-lora.tar.gz" },
  bullets: { key: "resume-bullets-lora-v15.tar.gz", file: "resume-bullets-lora.tar.gz" },
  prose: { key: "resume-prose-lora-v6.tar.gz", file: "resume-prose-lora.tar.gz" },
  weave: { key: "resume-weave-lora-v6.tar.gz", file: "resume-weave-lora.tar.gz" },
  skills: { key: "resume-skills-lora-v6.tar.gz", file: "resume-skills-lora.tar.gz" },
  parser: { key: "resume-parser-lora-v5.tar.gz", file: "resume-parser-lora.tar.gz" },
  tone: { key: "resume-tone-lora-v4.tar.gz", file: "resume-tone-lora.tar.gz" },
  verify: { key: "resume-verify-lora-v5.tar.gz", file: "resume-verify-lora.tar.gz" },
};

let activeLoraKind = _hmr.activeLoraKind;
let activeLoraKey = _hmr.activeLoraKey;
let activeBackendKind = _hmr.activeBackendKind;

async function gzipBytes(raw) {
  const cs = new CompressionStream("gzip");
  const abPromise = new Response(cs.readable).arrayBuffer();
  const writer = cs.writable.getWriter();
  await Promise.all([abPromise, writer.write(raw).then(() => writer.close())]);
  return new Uint8Array(await abPromise);
}

function isTarArchive(bytes) {
  if (bytes.byteLength < 512) return false;
  return (
    bytes[257] === 0x75 && // u
    bytes[258] === 0x73 && // s
    bytes[259] === 0x74 && // t
    bytes[260] === 0x61 && // a
    bytes[261] === 0x72    // r
  );
}

async function ensureLoraCached(eng, kind) {
  const cfg = LORA_CONFIGS[kind];
  if (!cfg || !eng?.storage) return undefined;
  try {
    if (!(await eng.storage.has(cfg.key))) {
      const base = import.meta.env?.BASE_URL || "/";
      const ver = encodeURIComponent(cfg.key);
      const urls = [`${base}lora/${cfg.file}?v=${ver}`, `${LORA_RELEASE_BASE}/${cfg.file}?v=${ver}`];
      for (const url of urls) {
        const resp = await fetch(url, { cache: "no-store" }).catch(() => null);
        if (!resp?.ok) continue;
        let bytes = new Uint8Array(await resp.arrayBuffer());
        // Vite serves .tar.gz with `Content-Encoding: gzip`, so fetch() transparently gunzips to raw .tar.
        if (!(bytes.byteLength > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b)) {
          if (isTarArchive(bytes)) {
            bytes = await gzipBytes(bytes);
          } else {
            continue;
          }
        }
        await eng.storage.put(cfg.key, bytes);
        break;
      }
    }
    if (await eng.storage.has(cfg.key)) return cfg.key;
  } catch {
    // Gracefully continue with base Mink when no local LoRA is installed yet
  }
  return undefined;
}

export async function pullAndLoadMink(tierId = "mink-1.5b", backendPref = "gpu", onProgress, loraKind = "summary") {
  if (isNioxsHostActive()) {
    const cfg = getActiveAiConfig();
    return {
      backend: "nioxs-host",
      tierId: cfg.hostModel || tierId,
      loraKind: null,
      hasLora: false,
    };
  }
  const eng = await ensureMinkEngine(backendPref);
  const list = await eng.catalog();
  const entry = list.find((m) => m.id === tierId || m.tierId === tierId);

  let needsPull = !entry?.installed;
  if (entry?.artifacts?.length && eng?.storage?.getFile) {
    for (const art of entry.artifacts) {
      try {
        const f = await eng.storage.getFile(art.filename);
        if (!f || f.size === 0) {
          if (f && f.size === 0) await eng.storage.delete?.(art.filename);
          needsPull = true;
        }
      } catch {}
    }
  }

  if (needsPull) {
    const pullVerb = _hmr.usingLocalModels ? "Caching local" : "Downloading";
    const disp = minkDisplayName(tierId);
    onProgress?.({ stage: "downloading", pct: 0, label: `${pullVerb} ${disp}...` });
    await eng.pull(tierId, (p) => {
      const pct = p.totalBytes ? Math.round((p.downloadedBytes / p.totalBytes) * 100) : 0;
      onProgress?.({ stage: "downloading", pct, label: `${pullVerb} ${disp} (${pct}%)` });
    });
  }

  const effectiveLoraKind = tierId === "mink-1.5b" ? loraKind : "none";
  const desiredLoraKey = effectiveLoraKind === "none" ? undefined : await ensureLoraCached(eng, effectiveLoraKind);
  const desiredLoraKind = desiredLoraKey ? effectiveLoraKind : null;

  if (loadedTier !== tierId || activeLoraKind !== desiredLoraKind || activeLoraKey !== desiredLoraKey) {
    const disp = minkDisplayName(tierId);
    onProgress?.({ stage: "loading", pct: 100, label: desiredLoraKey ? `Loading ${disp} (${loraKind} LoRA)...` : `Loading ${disp}...` });
    let loaded;
    try {
      loaded = await eng.load(tierId, desiredLoraKey);
    } catch (loadErr) {
      const msg = String(loadErr?.message || loadErr || "");
      if (/not downloaded|non-empty Blob/i.test(msg)) {
        for (const art of entry?.artifacts || []) {
          try { await eng.storage?.delete?.(art.filename); } catch {}
        }
        onProgress?.({ stage: "downloading", pct: 0, label: `Downloading ${disp}...` });
        await eng.pull(tierId, (p) => {
          const pct = p.totalBytes ? Math.round((p.downloadedBytes / p.totalBytes) * 100) : 0;
          onProgress?.({ stage: "downloading", pct, label: `Downloading ${disp} (${pct}%)` });
        });
        onProgress?.({ stage: "loading", pct: 100, label: `Loading ${disp} (${loraKind} LoRA)...` });
        loaded = await eng.load(tierId, desiredLoraKey);
      } else {
        throw loadErr;
      }
    }
    loadedTier = tierId;
    _hmr.engine = eng;
    _hmr.enginePref = backendPref;
    _hmr.loadedTier = tierId;
    const loraActive = Boolean(loaded?.loraName && !loaded?.loraFallbackReason);
    activeLoraKind = loraActive ? loraKind : null;
    activeLoraKey = loraActive ? desiredLoraKey : null;
    activeBackendKind = loaded?.backend || (backendPref === "cpu" ? "wasm-simd" : "webgpu");
    _hmr.activeLoraKind = activeLoraKind;
    _hmr.activeLoraKey = activeLoraKey;
    _hmr.activeBackendKind = activeBackendKind;
    console.info("[MinkAI] Loaded:", {
      tierId,
      primaryArtifact: loaded?.primaryArtifact,
      backend: loaded?.backend,
      loraName: loaded?.loraName,
      loraFallbackReason: loaded?.loraFallbackReason,
    });
    return {
      backend: loaded?.backend || (backendPref === "cpu" ? "wasm-simd" : "webgpu"),
      tierId,
      loraKind: activeLoraKind,
      hasLora: loraActive,
    };
  }

  return { backend: backendPref, tierId, loraKind: activeLoraKind };
}

export async function unloadMink() {
  if (engine) {
    try { await engine.unload?.(); } catch {}
    loadedTier = null;
    activeLoraKind = null;
  }
}

export async function clearMinkCache() {
  await unloadMink();
  if (navigator.storage?.getDirectory) {
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry("nio-web-models", { recursive: true }); } catch {}
  }
  try { indexedDB.deleteDatabase("nio-web-models"); } catch {}
  engine = null;
}

function buildContextHeader(profile, jd) {
  const rawTitle = jd?.title || profile?.headline || "Target Role";
  const jdTitle = String(rawTitle)
    .split("|")[0]
    .replace(/\s+at\s+.*$/i, "")
    .trim();
  const skillsList = jd?.allSkills?.length ? jd.allSkills : (profile?.skills || []);
  const jdSkills = skillsList.slice(0, 6).join(", ");
  return `Target Role: ${jdTitle}${jdSkills ? ` | Target Skills: ${jdSkills}` : ""}`;
}

function textContainsSkill(textLow, skillLow) {
  if (!textLow || !skillLow) return false;
  const escaped = skillLow.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(textLow);
}

let _rewriteCycle = 0;

export function buildEnhancePrompt({
  sectionType,
  sectionData,
  profile,
  jd,
  experienceFormat = "bullets",
  customInstruction = "",
  flavor = "",
  tone = "executive",
  completeRewrite = false,
  enhanceMode = "polish",
  minSentences = 0,
}) {
  const ctx = buildContextHeader(profile, jd);
  const roleOnlyCtx = ctx.split(" | Target Skills:")[0];
  const effectiveMode = completeRewrite ? "rewrite" : enhanceMode;
  const flavorIds = Array.isArray(flavor) ? flavor : (flavor ? [flavor] : []);
  const flavorPrompts = flavorIds
    .map((id) => MINK_FLAVORS.find((f) => f.id === id)?.prompt)
    .filter(Boolean);
  const combinedExtra = [...flavorPrompts, String(customInstruction || "").trim()].filter(Boolean).join("; ");
  if (effectiveMode === "grammar") {
    const rawExisting =
      sectionType === "headline"
        ? String(sectionData?.headline || profile?.headline || "").trim()
        : sectionType === "summary"
          ? String(sectionData?.masterSummary || sectionData?.summary || profile?.summary || "").trim()
          : sectionType === "exp"
            ? (sectionData?.bullets || []).join("\n")
            : sectionType === "proj"
              ? String(sectionData?.description || "").trim()
              : sectionType === "skills"
                ? (sectionData?.skills || []).join(", ")
                : "";
    if (rawExisting) {
      if (sectionType === "headline") {
        return `Fix capitalization and punctuation only in this resume headline, keeping the exact role and specialties:\n${rawExisting}`;
      }
      return `${rawExisting}\n\nCorrected:`;
    }
  }
  const extra = combinedExtra;
  const toneTag = tone && tone !== "executive" ? `\nRequested Tone: ${tone}` : "";
  const extraLine = `${toneTag}${extra ? `\nCustom Instruction: ${extra}` : ""}`;

  if (sectionType === "headline") {
    const current = String(sectionData?.headline || profile?.headline || "").trim();
    const roles = (profile?.experience || [])
      .slice(0, 3)
      .map((j) => `${j.title || ""}${j.company ? ` at ${j.company}` : ""}`.trim())
      .filter(Boolean);
    const usableCurrent = !completeRewrite && current && !/^seeking\b|candidate for|your team/i.test(current) && current.split(/\s+/).length <= 14
      ? current
      : "";
    const summarySnippet = String(profile?.summary || "").replace(/\s+/g, " ").trim().slice(0, 240);
    const rawSkills = (profile?.skills || []).map(formatSkillLabel).filter(Boolean);
    const allSkills = rawSkills;
    const jdTitle = String(jd?.title || "").trim();
    const jdSkills = (jd?.allSkills || []).slice(0, 8).join(", ");
    const selected = Array.isArray(sectionData?.selectedSkills) ? sectionData.selectedSkills.map(formatSkillLabel).filter(Boolean) : [];
    const jdTextLow = String(jd?.rawText || "").toLowerCase();
    const jdSkillSet = new Set((jd?.allSkills || []).map((s) => s.toLowerCase()));
    const matchingRaw = allSkills.filter(
      (s) => jdSkillSet.has(s.toLowerCase()) || textContainsSkill(jdTextLow, s.toLowerCase())
    );
    const isCodeLang = (s) => /^(?:javascript|typescript|python|java|go|golang|rust|ruby|php|swift|kotlin|c\+\+|c#|sql|html|css|bash|shell|node\.?js|vue\.?js|react(?:\.js)?|angular|next\.?js|nuxt(?:\.js)?|django|flask|fastapi|express(?:\.js)?|spring|laravel|rails)$/i.test(String(s || "").trim());
    const matchingSkills = [
      ...matchingRaw.filter((s) => !isCodeLang(s)),
      ...matchingRaw.filter((s) => isCodeLang(s)),
    ];
    const jdSkillsOrdered = [
      ...(jd?.allSkills || []).filter((s) => !isCodeLang(s)),
      ...(jd?.allSkills || []).filter((s) => isCodeLang(s)),
    ].slice(0, 6).join(", ");
    const topProfileSkills = [
      ...allSkills.filter((s) => !isCodeLang(s)),
      ...allSkills.filter((s) => isCodeLang(s)),
    ].slice(0, 8);
    const userCustom = String(customInstruction || "").trim();
    return [
      "Write ONE concise resume headline line in the format '<Role Title> | <Specialty 1>, <Specialty 2>, <Specialty 3>' (at most 12 words, no sentences, no exclamation marks).",
      jdTitle && jdTitle !== "Target Role" ? `Target Job Title: ${jdTitle}` : "",
      selected.length ? `Selected Skills to Emphasize: ${selected.join(", ")}` : "",
      topProfileSkills.length ? `Main Skills (in priority order): ${topProfileSkills.join(", ")}` : "",
      matchingSkills.length ? `Candidate Skills Matching Job: ${matchingSkills.slice(0, 6).join(", ")}` : "",
      jdSkillsOrdered ? `Target Job Skills: ${jdSkillsOrdered}` : "",
      usableCurrent ? `Current Headline: ${usableCurrent}` : "",
      roles.length ? `Roles: ${roles.join("; ")}` : "",
      userCustom ? `Custom Instruction (follow this closely): ${userCustom}` : "",
      "Headline:",
    ].filter(Boolean).join("\n");
  }

  if (sectionType === "summary") {
    const roleMatches = extra
      ? Array.from(extra.matchAll(/\b((?:staff|principal|senior|lead|chief|head|director|vp|software|backend|frontend|full[\s-]?stack|engineering|technical|solutions|cloud|platform|ai|ml|data)(?:[\s-]+(?:software|of))?\s+(?:engineer|architect|lead|manager|developer|director))\b/gi))
      : [];
    const roleOverride = roleMatches.length
      ? roleMatches[roleMatches.length - 1][1].replace(/\b[a-z]/g, (c) => c.toUpperCase())
      : "";
    const cleanHeadline = (roleOverride || String(profile?.headline || "")
      .split("|")[0]
      .replace(/\s+at\s+.*$/i, "")
      .trim());
    const skills = (profile?.skills || []).slice(0, 8).join(", ");
    const inferRoleTitle = (e) => {
      const direct = String(e?.title || "").trim();
      if (direct) return direct;
      const firstBullet = String(e?.bullets?.[0] || "").trim();
      const m = firstBullet.match(/^([A-Z][A-Za-z0-9 /&,-]{2,48}?)\s*(?:\(|:|\s[-–—]\s)/);
      return m ? m[1].trim() : "";
    };
    const roleCompanies = (profile?.experience || [])
      .slice(0, 4)
      .map((e) => {
        const title = inferRoleTitle(e);
        const comp = String(e?.company || "").trim();
        return comp && title ? `${title} at ${comp}` : title || comp;
      })
      .filter(Boolean);
    const companiesStr = Array.from(
      new Set(
        (profile?.experience || [])
          .slice(0, 4)
          .map((e) => String(e?.company || "").trim())
          .filter(Boolean)
      )
    ).join(", ");
    const expDigest = roleCompanies.join("; ");
    const yearsFromExp = (() => {
      const yrs = (profile?.experience || [])
        .flatMap((e) => String(e.period || "").match(/\b(19|20)\d{2}\b/g) || [])
        .map(Number);
      if (yrs.length >= 1) {
        const span = Math.max(1, new Date().getFullYear() - Math.min(...yrs));
        return `${span}+ years`;
      }
      return "";
    })();
    const yearsFromSummary = (sectionData.masterSummary || sectionData.summary || "").match(/\b(\d+\+?)\s+years?/i)?.[0] || "";
    const yearsText = yearsFromSummary || yearsFromExp;
    const projectNames = (profile?.projects || [])
      .slice(0, 4)
      .map((p) => p.name?.trim())
      .filter(Boolean);
    const omitEmployers =
      flavorIds.includes("no-employers") ||
      /\b(?:no|without|omit|exclude|skip|don'?t\s+(?:mention|include|list))\s+(?:my\s+|any\s+)?(?:employer|employers|company|companies|bank|banks)\b/i.test(extra);
    const omitProjects =
      flavorIds.includes("no-projects") ||
      /\b(?:no|without|omit|exclude|skip|don'?t\s+(?:mention|include|list))\s+(?:my\s+|any\s+)?(?:project|projects|open[\s-]?source|opensource)\b/i.test(extra);
    const omitSkills =
      flavorIds.includes("no-skills") ||
      /\b(?:no|without|omit|exclude|skip|don'?t\s+(?:mention|include|list))\s+(?:my\s+|any\s+)?(?:skill|skills|tech\s*stack|technologies|languages)\b/i.test(extra);
    const summaryTone = `Requested Tone: ${tone || "executive"}`;
    const weave = Array.isArray(sectionData.weaveTerms) && sectionData.weaveTerms.length
      ? ` Naturally include these terms: ${sectionData.weaveTerms.join(", ")}.`
      : "";
    const existingSummary = (sectionData.masterSummary || sectionData.summary || "").trim();

    if (effectiveMode === "rewrite" || !existingSummary) {
      const allAngles = [
        "role-impact",
        "years-stack",
        "open-source-lead",
        "architecture-scale",
        "executive-strategy",
        "hands-on-builder",
        "product-delivery",
        "career-progression",
        "concise-pitch",
        "ats-keyword-dense",
        "leadership-mentorship",
        "cross-functional",
      ];
      let pool = flavorIds.includes("concise")
        ? ["concise-pitch", "years-stack", "role-impact", "hands-on-builder"]
        : allAngles;
      if (omitProjects || projectNames.length === 0) {
        pool = pool.filter((a) => a !== "open-source-lead");
      }
      if (omitSkills) {
        pool = pool.filter((a) => a !== "years-stack" && a !== "ats-keyword-dense");
      }
      if (pool.length === 0) pool = ["role-impact", "executive-strategy"];
      const angleId = pool[_rewriteCycle % pool.length];
      _rewriteCycle += 1;
      const activeFlavorIds = flavorIds.filter((id) => !(omitProjects && id === "opensource"));
      const flavorLine = activeFlavorIds.length ? `Requested Flavors: ${activeFlavorIds.join(", ")}` : "";
      const omitNotes = [
        omitEmployers ? "without listing employer names" : "",
        omitProjects ? "without mentioning open-source or personal projects" : "",
        omitSkills ? "without listing individual programming languages" : "",
      ].filter(Boolean).join(", ");
      const minSentNote = minSentences >= 2 ? ` Write at least ${minSentences} complete sentences.` : "";
      const userLines = [
        ctx,
        `Candidate Role: ${cleanHeadline || "Software Engineer"}`,
        yearsText ? `Experience Years: ${yearsText}` : "",
        !omitEmployers && companiesStr ? `Companies: ${companiesStr}` : "",
        !omitEmployers && expDigest ? `Roles: ${expDigest}` : "",
        !omitSkills && skills ? `Skills: ${skills}` : "",
        !omitProjects && projectNames.length ? `Projects: ${projectNames.join(", ")}` : "",
        summaryTone,
        flavorLine,
        `Angle: ${angleId}`,
        extra ? `Custom Instruction: ${extra}` : "",
        `Write a cohesive, polished ${tone || "executive"}-toned third-person resume summary from these raw profile facts following the requested Angle${omitNotes ? ` (${omitNotes})` : ""}.${minSentNote}${weave}`,
        "",
        "Resume Summary:",
      ].filter((x) => x !== "");
      return userLines.join("\n");
    }

    const minSentNote = minSentences >= 2 ? ` Write at least ${minSentences} complete sentences.` : "";
    return `${ctx}
Original Summary: ${existingSummary}
${summaryTone}${extra ? `\nCustom Instruction: ${extra}` : ""}
Rewrite Original Summary into a polished, ${tone || "executive"}-toned third-person resume paragraph${omitEmployers ? " without listing employer names" : " preserving all company names, role titles, years, and project names"}.${minSentNote}${weave}${extra ? ` Focus: ${extra}.` : ""}

Resume Summary:`;
  }

  if (sectionType === "exp") {
    const roleHeader = `${sectionData.title || "Role"}${sectionData.company ? ` at ${sectionData.company}` : ""}`;
    const existing = completeRewrite ? "" : (sectionData.bullets || []).slice(0, 5).map((b) => `- ${b}`).join("\n");
    const weave = Array.isArray(sectionData.weaveTerms) && sectionData.weaveTerms.length
      ? ` Naturally include ${sectionData.weaveTerms.join(", ")}.`
      : "";
    if (experienceFormat === "sentences") {
      return `${roleOnlyCtx}\nRole: ${roleHeader}${extraLine}\n${existing ? "Rewrite into" : "Write"} 2-3 cohesive third-person resume sentences from scratch without inventing facts:${weave ? ` (${weave.trim()})` : ""}${existing ? `\n${existing}` : ""}`;
    }
    const expDirective = existing
      ? (extra
          ? "Sharpen these resume bullets and strictly apply Custom Instruction"
          : "Sharpen these resume bullets")
      : "Write 2-4 crisp action-verb resume bullets from scratch based on the Role and Custom Instruction";
    return `${roleOnlyCtx}\nRole: ${roleHeader}${extraLine}\n${expDirective} (one per line starting with "- ", crisp action verbs, third-person resume voice, no invented facts):${weave}${existing ? `\n${existing}` : ""}`;
  }

  if (sectionType === "proj") {
    const desc = completeRewrite ? "" : (sectionData.description || "");
    return `${ctx}\nProject: ${sectionData.name || "Project"}${extraLine}\n${desc ? "Rewrite" : "Write"} in 1-2 crisp sentences:${desc ? `\n${desc}` : ""}`;
  }

  if (sectionType === "skills") {
    return `${ctx}${extraLine}\nOrder these skills with target-relevant ones first (comma-separated only):\n${(sectionData.skills || []).join(", ")}`;
  }

  return `${ctx}${extraLine}\nRewrite concisely:\n${JSON.stringify(sectionData)}`;
}

export function cleanMinkOutput(rawText, sectionType, experienceFormat = "bullets") {
  let text = String(rawText || "")
    .replace(/^Loaded\s+[^\n]+\(\d+(?:\.\d+)?s\)\s*\r?\n?/gim, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\|begin_of_thought\|>[\s\S]*?(?:<\|end_of_thought\|>|<\/think>)/gi, "")
    .replace(/<\|end_of_solution\|>|<\/\|end_of_solution\|>/gi, "")
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```$/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\s+#{1,6}\s+/g, ", ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^(?:Certainly|Sure|Of course|Here(?:'s| is| are))[^:\n]{0,200}:\s*/i, "")
    .replace(/^(Rewritten\s+[^:]+:|Ordered\s+Skills:|Headline:|Summary:|Resume\s+Summary:|Corrected:|Executive\s+(?=[A-Z]))\s*/i, "")
    .replace(/^I\s+am\s+(?:Nio\s+)?Mink,?\s+(?:a|an)?[^.\n]*?(?:with\s+|experience[^.\n]*?[.:]\s*)/i, "")
    .replace(/\s*(?:This version maintains|If you need any further|Feel free to ask|Let me know if|These sentences provide|This summary provides|The above sentences)[\s\S]*$/i, "")
    .replace(/\s*This\s+project\s+aligns\b[^.]*\.\s*$/i, "")
    .replace(/^["']([\s\S]+)["']$/, "$1")
    .trim();

  if (sectionType === "summary") {
    text = text
      .replace(/(?:^|\s)\d+\.\s+/g, " ")
      .replace(/\s+\d+\.\s*$/, "")
      // Collapse echoed "across <companies> with <N>+ years of experience across <companies>"
      .replace(/\b(across\s+[^.;]+?)\s+((?:with|bringing)\s+\d+\+?\s+years?\b[^.]*?\b\1)\b/gi, "$2")
      // Collapse "across <companies>, including <roles at companies>" so companies aren't listed twice in Sentence 1
      .replace(/\s+\bacross\s+[^.;]+?,\s+(including\s+[^.;]*?\bat\s+[^.;]+)/gi, ", $1")
      // Collapse identical adjacent "across X, across X" or "at X, at X"
      .replace(/\b(across\s+[^.;]{3,120}),?\s+\1\b/gi, "$1")
      // Smooth awkward third-person "this individual" phrasing from small base models
      .replace(/,\s*this individual has\b/gi, ", bringing")
      .replace(/\bthis individual has\b/gi, "Brings")
      .replace(/\bthis individual\b/gi, "the candidate")
      .replace(/\s{2,}/g, " ")
      .trim();

    // If Sentence 3 says "Prior ... roles include ..." or hallucinated "Partners and customers include ..." repeating Sentence 1 employers, drop it
    const sents = text.split(/(?<=[.!?])\s+/);
    if (sents.length >= 2) {
      const s1Low = sents[0].toLowerCase();
      text = sents
        .map((sent, idx) => {
          if (idx === 0) return sent;
          if (/^Partners(?:\s+and\s+customers)?\s+include\b/i.test(sent)) return "";
          const m = sent.match(/^(Prior\b[^.]*?\binclude\s+)(.+?)(\.?)$/i);
          if (!m) return sent;
          const items = m[2].split(/\s*;\s*|,\s+(?=[^,]*?\bat\s+[A-Z])|\s+and\s+(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);
          const filtered = items.filter((item) => {
            const parts = item.split(/\s+at\s+/i);
            const titlePart = parts[0]?.trim().toLowerCase() || "";
            const companyPart = parts[1]?.trim().toLowerCase() || "";
            if (titlePart && s1Low.includes(titlePart)) return false;
            if (companyPart && s1Low.includes(companyPart)) return false;
            return true;
          });
          if (filtered.length === 0) return "";
          if (filtered.length === items.length) return sent;
          const joined = filtered.length > 1
            ? `${filtered.slice(0, -1).join(", ")}, and ${filtered[filtered.length - 1]}`
            : filtered[0];
          return `${m[1]}${joined}${m[3] || "."}`;
        })
        .filter(Boolean)
        .join(" ")
        .trim();
    }
  }

  if (sectionType === "headline") {
    return (
      text
        .split("\n")
        .map((l) => l.replace(/^[-•*▪◦]+\s*/, "").replace(/^(?:Specialties|Headline|Executive\s+Resume|Title)\s*:\s*/i, "").replace(/^["']|["']$/g, "").replace(/[!.:]+$/g, "").trim())
        .find((l) => l.length > 3 && !/:/.test(l)) || ""
    );
  }

  if (sectionType === "exp" && experienceFormat === "bullets") {
    const stripFirstPerson = (line) =>
      line
        .replace(/^(?:[-•*▪◦]+\s*|\d+[.)]\s*)+/, "")
        .replace(/^Headquartered\s+in\s+[A-Z][A-Za-z\s.-]{1,35},\s*/i, "")
        .replace(/^(?:I\s+(?:am|was)\s+responsible\s+for|My\s+team\s+(?:is|was)\s+tasked\s+with|I\s+worked\s+on|We\s+worked\s+on)\s+/i, "")
        .replace(/^(?:I|We)\s+(?:am|are|was|were)\s+(?:currently\s+)?/i, "")
        .replace(/^(?:I|We)\s+([a-z]+)/i, (_, v) => v.charAt(0).toUpperCase() + v.slice(1))
        .replace(/,\s*(?:I|we)\s+(?:am|was)\s+responsible\s+for\s+/gi, ", ")
        .replace(/\b(?:I|we)\s+(?:am|was)\s+responsible\s+for\s+/gi, "Oversaw ")
        .trim();

    const rawLines = text.split("\n").map(stripFirstPerson).filter((l) => l.length > 4);
    const expanded = rawLines.length === 1 && rawLines[0].includes(". ")
      ? rawLines[0].split(/\.\s+(?=[A-Z])/).map((s) => stripFirstPerson(s.replace(/\.$/, ""))).filter((l) => l.length > 4)
      : rawLines;
    return expanded.map((l) => l.charAt(0).toUpperCase() + l.slice(1));
  }

  if (sectionType === "skills") {
    return Array.from(
      new Set(
        text
          .split(/[,\n•;]+/)
          .map((s) => s.replace(/^[-*]\s*/, "").trim())
          .filter((s) => s.length >= 2 && s.length <= 45)
      )
    );
  }

  // Prose sentence modes (summary, proj, exp sentences): flatten bullets/newlines & trim incomplete trailing fragment
  text = text
    .split("\n")
    .map((l) => l.replace(/^[-•*▪◦]+\s*/, "").trim())
    .filter((l) => l && !/^(?:Candidate\s+)?(?:Headline|Role|Skills|Target\s+Role|Experience\s+Years|Companies|Roles|Projects|Requested\s+(?:Tone|Flavors)|Angle|Custom\s+Instruction)\s*:/i.test(l))
    .join(" ")
    .replace(/\b(?:Key\s+)?(?:Responsibilities|Summary|Overview|Profile|Experience(?:\s+Years)?|Companies|Roles|Projects|Qualifications|Technical\s+Expertise|Team\s+Management|Core\s+Competencies)\s*:\s*/gi, "")
    .replace(/(?:^|(?<=[.!?]\s+))[A-Z][A-Za-z0-9 &/-]{1,35}:\s+/g, "")
    .replace(/\bI\s+am\s+responsible\s+for\s+/gi, "Responsible for ")
    .replace(/\bI\s+sets?\b/gi, "Sets")
    .replace(/\bI\s+(?:lead|manage|build|architect|design|deliver|drive)s?\b/gi, (m) => {
      const verb = m.replace(/^I\s+/i, "").replace(/s$/i, "").toLowerCase();
      return `${verb.charAt(0).toUpperCase()}${verb.slice(1)}s`;
    })
    .replace(/\s+-\s+/g, " ")
    .replace(/\bSetted\b/g, "Set")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (text && (/\.\.\.$/.test(text) || /…$/.test(text) || !/[.!?]$/.test(text))) {
    text = text.replace(/(?:\.\.\.|…)+$/, "").trim();
    const lastStop = Math.max(text.lastIndexOf(". "), text.lastIndexOf("! "), text.lastIndexOf("? "));
    if (lastStop > 40) {
      text = text.slice(0, lastStop + 1).trim();
    }
  }

  return text;
}

async function runMinkChat(eng, { systemPrompt, userPrompt, maxTokens, temperature, repeatPenalty = 1.02, signal, onStage }, onToken) {
  if (isNioxsHostActive() || eng?.isNioxsHost) {
    return streamNioxsHostChat(
      { systemPrompt, userPrompt, maxTokens, temperature, signal, onStage },
      onToken
    );
  }
  if (eng?.activeBackend?.generateStream) {
    const formatted = `<|im_start|>system\n${systemPrompt}<|im_end|>\n<|im_start|>user\n${userPrompt}<|im_end|>\n<|im_start|>assistant\n`;
    return eng.activeBackend.generateStream(
      formatted,
      {
        maxTokens,
        temperature,
        topP: 0.9,
        repeatPenalty,
        signal,
        onStage,
      },
      onToken
    );
  }
  return eng.generateStream(
    userPrompt,
    {
      maxTokens,
      temperature,
      think: false,
      useWeb: false,
      useMemory: false,
      systemPrompt,
      signal,
      onStage,
    },
    onToken
  );
}

export async function enhanceWithMink({
  sectionType,
  sectionData,
  profile,
  jd,
  experienceFormat = "bullets",
  customInstruction = "",
  flavor = "",
  completeRewrite = false,
  enhanceMode = "polish",
  minSentences = 0,
  tone = "executive",
  tierId = "mink-1.5b",
  backendPref = "gpu",
  signal,
  onProgress,
  onToken,
}) {
  const ctx = buildContextHeader(profile, jd);
  const roleOnlyCtx = ctx.split(" | Target Skills:")[0];
  const effectiveMode = completeRewrite ? "rewrite" : enhanceMode;
  const hasWeaveTerms = Array.isArray(sectionData?.weaveTerms) && sectionData.weaveTerms.length > 0;
  const useToneAdapter =
    !hasWeaveTerms &&
    Boolean(tone && tone !== "executive") &&
    sectionType === "exp" &&
    experienceFormat === "sentences";
  const loraKind = effectiveMode === "grammar" && sectionType !== "headline" && sectionType !== "skills"
    ? "verify"
    : sectionType === "headline"
      ? "headline"
      : hasWeaveTerms
        ? "weave"
        : useToneAdapter
          ? "tone"
          : sectionType === "skills"
            ? "skills"
            : sectionType === "exp" && experienceFormat === "sentences"
              ? "prose"
              : sectionType === "exp" || sectionType === "proj"
                ? "bullets"
                : "summary";
  const LORA_SYSTEM_PROMPTS = {
    score:
      "Evaluate resume-to-job fit. Output only plain-text labeled lines: Skills, Keywords, Experience, ATS, Strengths, Gaps, Verdict.",
    headline:
      "Output one resume headline: '<Role Title> | <Specialty 1>, <Specialty 2>, <Specialty 3>' (max 12 words, plain text, no sentences, no exclamation marks).",
    summary:
      "Write a 3-sentence third-person resume summary in plain text. Never mention Nio Mink, never use pronouns (I, me, my, we, our, you, your), never use colons or bullets, and never invent facts.",
    bullets:
      "Output crisp third-person action-verb resume bullets ('- ...') or 1-2 sentence project descriptions in plain text. No pronouns (I, me, my, we, our, you, your), no markdown, no invented facts.",
    prose:
      "Convert resume bullets into 2-3 third-person prose sentences in plain text. No bullets, no pronouns, no markdown, no invented facts.",
    weave:
      "Integrate target terms naturally into the resume text in third-person plain text. No pronouns, no markdown, no invented facts.",
    skills:
      "Output only a comma-separated list of skills with target-relevant skills first.",
    tone:
      "Rewrite resume text in the requested tone using third-person plain text. Preserve all facts; no markdown.",
    verify:
      "Fix grammar, remove pronouns and colon labels, preserve all real facts, and output plain text only.",
  };
  const baseSystemPrompt = LORA_SYSTEM_PROMPTS[loraKind] || LORA_SYSTEM_PROMPTS.summary;
  const systemPrompt = sectionType === "summary" && minSentences >= 2
    ? baseSystemPrompt.replace("3-sentence", `${minSentences}-sentence`)
    : baseSystemPrompt;
  await pullAndLoadMink(tierId, backendPref, onProgress, loraKind);
  const eng = await ensureMinkEngine(backendPref);
  const prompt = buildEnhancePrompt({ sectionType, sectionData, profile, jd, experienceFormat, customInstruction, flavor, tone, completeRewrite, enhanceMode: effectiveMode, minSentences });

  const modeTag = activeLoraKind
    ? ` · ${activeLoraKind} LoRA`
    : activeBackendKind === "wasm-simd"
      ? " · CPU (no LoRA)"
      : "";
  const inputBulletCount = Array.isArray(sectionData?.bullets) ? sectionData.bullets.length : 0;
  const inputChars = String(sectionData?.summary || sectionData?.masterSummary || profile?.summary || "").length;
  const maxTokens =
    sectionType === "headline"
      ? 48
      : effectiveMode === "grammar"
        ? Math.min(480, Math.max(220, Math.ceil(inputChars / 2.5) + 60))
        : sectionType === "exp"
          ? (customInstruction.trim() ? 220 : Math.max(90, Math.min(180, (inputBulletCount || 2) * 55)))
          : sectionType === "proj"
            ? 160
            : sectionType === "summary"
              ? (minSentences >= 3 ? 280 : 220)
              : 120;

  const disp = minkDisplayName(tierId);
  console.info("[MinkAI] Enhance:", {
    sectionType,
    effectiveMode,
    loraKind,
    activeLoraKind,
    activeLoraKey,
    activeBackendKind,
    customInstruction,
    temperature: effectiveMode === "grammar" || sectionType === "exp" ? 0.0 : effectiveMode === "rewrite" ? 0.2 : sectionType === "summary" ? 0.15 : (jd ? 0.12 : 0.25),
    prompt,
  });
  onProgress?.({ stage: "generating", pct: 0, label: `Generating with ${disp}${modeTag}...`, preview: "" });

  if (effectiveMode === "grammar" && sectionType === "summary") {
    const rawSummary = String(sectionData?.summary || sectionData?.masterSummary || profile?.summary || "").trim();
    const sents = rawSummary.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    const outSents = [];
    for (let i = 0; i < sents.length; i++) {
      if (signal?.aborted) break;
      const sent = sents[i];
      let fixed = "";
      onProgress?.({
        stage: "generating",
        pct: Math.round((i / Math.max(1, sents.length)) * 100),
        label: `Checking grammar (${i + 1}/${sents.length}) with ${disp}...`,
        preview: [...outSents, sent].join(" "),
      });
      await runMinkChat(
        eng,
        {
          systemPrompt: "Fix grammar, word-form, spelling, and punctuation errors in the sentence. Preserve all facts, companies, titles, and proper-noun casing. Output ONLY the corrected sentence.",
          userPrompt: `Sentence: ${sent}\nCorrected:`,
          maxTokens: Math.min(160, Math.max(48, Math.ceil(sent.length / 2) + 24)),
          temperature: 0.0,
          repeatPenalty: 1.0,
          signal,
        },
        (tok) => {
          fixed += tok;
        }
      );
      let cleanedSent = cleanMinkOutput(fixed, "summary", experienceFormat);
      // Restore mixed-case proper nouns and exact job titles from the original sentence if grammar-check altered them (e.g. "Head, IT Asset, and Inventory" -> "Head, IT Asset and Inventory")
      if (cleanedSent) {
        const officialTitles = [
          String(profile?.headline || "").split("|")[0].trim(),
          ...(profile?.experience || []).map((e) => String(e?.title || "").trim()),
        ].filter((t) => t.length > 4 && t.includes(","));
        for (const origTitle of officialTitles) {
          if (!sent.includes(origTitle)) continue;
          const escT = origTitle
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
            .replace(/\s+and\s+/gi, ",?\\s+and\\s+");
          cleanedSent = cleanedSent.replace(new RegExp(escT, "gi"), origTitle);
        }
        const mixedCaseWords = sent.match(/\b[A-Za-z]*[a-z][A-Za-z]*[A-Z][A-Za-z]*\b/g) || [];
        for (const origWord of mixedCaseWords) {
          const flexPattern = origWord
            .split("")
            .map((ch, idx) => (idx > 0 && /[A-Z]/.test(ch) ? `-?${ch}` : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
            .join("");
          cleanedSent = cleanedSent.replace(new RegExp(`\\b${flexPattern}\\b`, "gi"), origWord);
        }
      }
      // Guard: if the 0.5B model rewrote/truncated wildly, keep the original sentence
      const keepFixed = cleanedSent && cleanedSent.length >= sent.length * 0.6 && cleanedSent.length <= sent.length * 1.4;
      outSents.push(keepFixed ? cleanedSent : sent);
    }
    return outSents.join(" ").trim();
  }

  let fullText = "";
  let tokenCount = 0;
  await runMinkChat(
    eng,
    {
      systemPrompt,
      userPrompt: prompt,
      maxTokens,
      temperature: effectiveMode === "grammar" || sectionType === "exp" || sectionType === "proj" ? 0.0 : effectiveMode === "rewrite" ? 0.2 : sectionType === "summary" ? 0.15 : (jd ? 0.12 : 0.25),
      repeatPenalty: sectionType === "proj" ? 1.08 : 1.05,
      signal,
      onStage: (stageLabel) => {
        if (tokenCount === 0) {
          onProgress?.({ stage: "generating", pct: 5, label: stageLabel || `Thinking with ${disp}${modeTag}...`, preview: "" });
        }
      },
    },
    (tok) => {
      fullText += tok;
      tokenCount += 1;
      const tailSnippet = fullText
        .replace(/<\|begin_of_thought\|>|<\|end_of_thought\|>|<think>|<\/think>/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(-56);
      const isThinking = /<think>|<\|begin_of_thought\|>/i.test(fullText) && !/<\/think>|<\|end_of_thought\|>/i.test(fullText);
      onProgress?.({
        stage: "generating",
        pct: Math.min(95, Math.round((tokenCount / (sectionType === "exp" ? 220 : 140)) * 100)),
        label: isThinking
          ? `${disp} · Thinking: ${tailSnippet ? `…${tailSnippet}` : `(${tokenCount} tokens)`}`
          : `Generating with ${disp}${modeTag} (${tokenCount} tokens)...`,
        preview: fullText,
      });
      onToken?.(fullText);
    }
  );

  let cleaned = cleanMinkOutput(fullText, sectionType, experienceFormat);
  console.info("[MinkAI] Output:", { sectionType, loraKind, activeLoraKey, fullText, cleaned });

  // General Mink fallback for quantized 0.5B copy-bias: when an explicit "Add/Include/Mention ..."
  // instruction on existing bullets is ignored by the single-pass output, ask the same bullets LoRA
  // in a focused bullet-only call (no existing bullets to distract attention) to draft the new bullet(s).
  if (
    sectionType === "exp" &&
    experienceFormat === "bullets" &&
    Array.isArray(cleaned) &&
    inputBulletCount > 0 &&
    !completeRewrite &&
    effectiveMode !== "grammar" &&
    !signal?.aborted
  ) {
    const rawInstr = String(customInstruction || "").trim();
    const addMatch = rawInstr.match(/^(?:please\s+)?(?:(?:also|and)\s+)?(?:add|include|append|insert|mention)\s+(.+)$/i);
    if (addMatch) {
      const factText = addMatch[1]
        .replace(/^(?:a\s+|an\s+|the\s+)?(?:new\s+)?(?:bullet|point|line|item)(?:\s+(?:about|for|saying|stating|on|with))?\s+/i, "")
        .trim();
      const genericStop = new Set([
        "the", "and", "for", "with", "that", "this", "from", "into", "using", "used",
        "use", "also", "more", "some", "have", "has", "was", "were", "are", "been",
        "our", "your", "their", "about", "over", "under", "across", "within", "through",
        "bullet", "bullets", "point", "points", "line", "mention", "include", "add",
      ]);
      const keyTokens = Array.from(
        new Set(
          (factText.match(/[A-Za-z][A-Za-z0-9+#./-]{1,}/g) || [])
            .map((t) => t.replace(/[.,;:!?]+$/, ""))
            .filter((t) => {
              const low = t.toLowerCase();
              if (genericStop.has(low)) return false;
              return t.length >= 3 || (t.length >= 2 && t === t.toUpperCase());
            })
        )
      );
      if (keyTokens.length > 0) {
        const outLow = cleaned.join(" ").toLowerCase();
        const missing = keyTokens.filter((t) => !textContainsSkill(outLow, t.toLowerCase()));
        if (missing.length / keyTokens.length >= 0.5) {
          const roleHeader = `${sectionData.title || "Role"}${sectionData.company ? ` at ${sectionData.company}` : ""}`;
          const focusedPrompt = `${roleOnlyCtx}\nRole: ${roleHeader}\nCustom Instruction: ${factText}\nWrite 1 crisp action-verb resume bullet from scratch based on the Role and Custom Instruction (one per line starting with "- ", crisp action verbs, third-person resume voice, no invented facts):`;
          let addText = "";
          onProgress?.({
            stage: "generating",
            pct: 92,
            label: `Applying instruction with ${disp}${modeTag}...`,
            preview: fullText,
          });
          await runMinkChat(
            eng,
            {
              systemPrompt,
              userPrompt: focusedPrompt,
              maxTokens: 72,
              temperature: 0.0,
              repeatPenalty: 1.05,
              signal,
            },
            (tok) => {
              addText += tok;
            }
          );
          const addedBullets = cleanMinkOutput(addText, "exp", "bullets");
          console.info("[MinkAI] Add-pass:", { factText, keyTokens, missing, addText, addedBullets });
          if (Array.isArray(addedBullets) && addedBullets.length > 0) {
            const existingLow = new Set(cleaned.map((b) => b.toLowerCase().trim()));
            for (const b of addedBullets.slice(0, 2)) {
              const norm = b.toLowerCase().trim();
              if (norm && !existingLow.has(norm)) {
                cleaned = [...cleaned, b];
                existingLow.add(norm);
              }
            }
          }
        }
      }
    }
  }

  const repairSummaryEntities = (text) => {
    if (!text || typeof text !== "string") return text;
    const exps = (profile?.experience || []).filter((e) => e?.title && e?.company);
    const companies = Array.from(new Set(exps.map((e) => String(e.company).trim()).filter(Boolean)));
    let out = text;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // 1. Fix "<Title> at <Co1>, <Co2>" -> "<Title> across <Co1>, <Co2>"
    if (companies.length >= 2) {
      const compAlt = companies.map(esc).join("|");
      out = out.replace(
        new RegExp(`\\bat\\s+((?:${compAlt})(?:\\s*,\\s*(?:${compAlt}))+)`, "g"),
        "across $1"
      );
    }

    // 2. Fix "<RoleTitle> at <WrongCompany>" when RoleTitle uniquely maps to a different real company
    const titleCounts = new Map();
    for (const e of exps) {
      const k = String(e.title).trim().toLowerCase();
      titleCounts.set(k, (titleCounts.get(k) || 0) + 1);
    }
    for (const e of exps) {
      const title = String(e.title).trim();
      const realCo = String(e.company).trim();
      if (titleCounts.get(title.toLowerCase()) !== 1) continue;
      for (const otherCo of companies) {
        if (otherCo.toLowerCase() === realCo.toLowerCase()) continue;
        const rx = new RegExp(`(${esc(title)}\\s+at\\s+)${esc(otherCo)}\\b`, "gi");
        out = out.replace(rx, `$1${realCo}`);
      }
    }

    // 3. Drop dangling ", <Company>." at end of an "including <role at co>, <OrphanCo>." clause if <OrphanCo> already appeared earlier
    for (const co of companies) {
      const orphanRx = new RegExp(`(\\bincluding\\b[^.]*\\bat\\s+[^.,]+),\\s*${esc(co)}(?=\\.)`, "gi");
      if (orphanRx.test(out)) {
        const beforeOrphan = out.replace(orphanRx, "$1");
        if (beforeOrphan.toLowerCase().includes(co.toLowerCase())) {
          out = beforeOrphan;
        }
      }
    }

    // 4. Drop hallucinated open-source sentence when "No Open Source" is active or when it names a company instead of real projects
    const activeFlavorList = Array.isArray(flavor) ? flavor : [flavor].filter(Boolean);
    const omitProjectsFlag =
      activeFlavorList.includes("no-projects") ||
      /\b(?:no|without|omit|exclude|skip|don'?t\s+(?:mention|include|list))\s+(?:my\s+|any\s+)?(?:project|projects|open[\s-]?source|opensource)\b/i.test(String(customInstruction || ""));
    const realProjectNames = new Set(
      (profile?.projects || []).map((p) => String(p?.name || "").trim().toLowerCase()).filter(Boolean)
    );
    const nonProjectCompanies = companies
      .map((c) => c.replace(/\.+$/, "").trim())
      .filter((c) => c && !realProjectNames.has(c.toLowerCase()));
    if (omitProjectsFlag || nonProjectCompanies.length) {
      out = out
        .split(/(?<=[.!?])\s+/)
        .filter((sent) => {
          if (!/\bopen[\s-]?source\b/i.test(sent)) return true;
          if (omitProjectsFlag) return false;
          return !nonProjectCompanies.some((co) =>
            new RegExp(`(?:^|[^a-z0-9])${esc(co)}(?:$|[^a-z0-9])`, "i").test(sent)
          );
        })
        .join(" ")
        .trim();
    }
    return out.replace(/\s{2,}/g, " ").trim();
  };

  if (sectionType === "summary" && typeof cleaned === "string") {
    const requiredSentences = effectiveMode === "grammar" ? 1 : (minSentences >= 2 ? minSentences : 2);
    const minChars = requiredSentences >= 3 ? 185 : 135;
    const isCutOff = (s) => {
      const t = s.trim();
      if (!t) return true;
      if (/\.\.\.$/.test(t) || /…$/.test(t)) return true;
      if (!/[.!?]$/.test(t)) return true;
      if (effectiveMode !== "grammar") {
        const sentCount = t.split(/[.!?](?:\s+|$)/).filter((x) => x.trim().length > 8).length;
        if (sentCount < requiredSentences || t.length < minChars) return true;
      }
      return false;
    };
    if (isCutOff(cleaned) && !signal?.aborted) {
      let retryText = "";
      let retryTokens = 0;
      onProgress?.({ stage: "generating", pct: 50, label: `Refining with ${disp}${modeTag}...`, preview: cleaned });
      await runMinkChat(
        eng,
        {
          systemPrompt,
          userPrompt: prompt,
          maxTokens: Math.max(250, requiredSentences * 80),
          temperature: 0.35,
          repeatPenalty: 1.08,
          signal,
        },
        (tok) => {
          retryText += tok;
          retryTokens += 1;
          onProgress?.({
            stage: "generating",
            pct: Math.min(95, Math.round((retryTokens / 140) * 100)),
            label: `Refining with ${disp}${modeTag} (${retryTokens} tokens)...`,
            preview: retryText,
          });
          onToken?.(retryText);
        }
      );
      const retryCleaned = cleanMinkOutput(retryText, sectionType, experienceFormat);
      if (retryCleaned && (!isCutOff(retryCleaned) || retryCleaned.length > cleaned.length)) {
        cleaned = retryCleaned;
      }
      // If user explicitly asked for N sentences and the 3-sentence summary LoRA stopped short, expand using the prose LoRA over individual experience roles
      const countSents = (s) => s.split(/[.!?](?:\s+|$)/).filter((x) => x.trim().length > 8).length;
      const expsForCont = (profile?.experience || []).filter((e) => e?.title || e?.company);
      if (effectiveMode !== "grammar" && countSents(cleaned) > 0 && countSents(cleaned) < requiredSentences && expsForCont.length > 0 && !signal?.aborted) {
        const contFlavors = Array.isArray(flavor) ? flavor : [flavor].filter(Boolean);
        const omitEmpCont = contFlavors.includes("no-employers") || /\b(?:no|without|omit|exclude|skip|don'?t\s+(?:mention|include|list))\s+(?:my\s+|any\s+)?(?:employer|employers|company|companies|bank|banks)\b/i.test(customInstruction || "");
        try { await pullAndLoadMink(tierId, backendPref, onProgress, "prose"); } catch {}
        for (let idx = 0; idx < expsForCont.length; idx++) {
          const curCount = countSents(cleaned);
          if (curCount >= requiredSentences || signal?.aborted) break;
          const job = expsForCont[idx];
          const roleHdr = `${job.title || "Role"}${!omitEmpCont && job.company ? ` at ${job.company}` : ""}`;
          const bulletLines = (job.bullets || []).slice(0, 2).map((b) => `- ${b}`).join("\n");
          if (!bulletLines) continue;
          let contText = "";
          await runMinkChat(
            eng,
            {
              systemPrompt: LORA_SYSTEM_PROMPTS.prose,
              userPrompt: `Role: ${roleHdr}\nRewrite into 1-2 cohesive third-person resume sentences:\n${bulletLines}`,
              maxTokens: 110,
              temperature: 0.25,
              repeatPenalty: 1.05,
              signal,
            },
            (tok) => {
              contText += tok;
              onToken?.(`${cleaned} ${contText}`);
            }
          );
          const contCleaned = cleanMinkOutput(contText, sectionType, experienceFormat);
          if (!contCleaned || contCleaned.length <= 15) continue;
          const need = requiredSentences - curCount;
          const newSents = contCleaned
            .split(/(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter((s) => s.length > 15 && !cleaned.toLowerCase().includes(s.toLowerCase().slice(0, 24)));
          if (newSents.length > 0) {
            cleaned = `${cleaned} ${newSents.slice(0, need).join(" ")}`.replace(/\s{2,}/g, " ").trim();
          }
        }
        cleaned = repairSummaryEntities(cleaned);
      }
    }
    if (!/[.!?]$/.test(cleaned)) {
      const lastPeriod = cleaned.lastIndexOf(".");
      if (lastPeriod >= 40) {
        cleaned = cleaned.slice(0, lastPeriod + 1).trim();
      }
    }
    cleaned = repairSummaryEntities(cleaned);
  }
  if (sectionType === "headline" && typeof cleaned === "string") {
    if (cleaned.includes("|")) {
      const [rawRolePart, ...rest] = cleaned.split("|");
      const roleOut = rawRolePart.trim();
      const specs = rest.join("|").split(",").map(formatSkillLabel).filter(Boolean).slice(0, 4).join(", ");
      return specs ? `${roleOut} | ${specs}` : roleOut;
    }
    if (effectiveMode === "grammar") {
      return cleaned || String(sectionData?.headline || profile?.headline || "").trim();
    }
    return cleaned;
  }
  if (sectionType === "exp" && experienceFormat === "bullets" && Array.isArray(cleaned) && inputBulletCount > 0) {
    const cap = customInstruction.trim() ? 6 : Math.max(inputBulletCount, 3);
    return cleaned.slice(0, cap);
  }
  return cleaned;
}

export async function scoreWithMink({
  profile,
  jd,
  baselineScore = null,
  tierId = "mink-1.5b",
  backendPref = "gpu",
  signal,
  onProgress,
}) {
  if (!jd?.rawText?.trim()) throw new Error("Add a job description first.");
  await pullAndLoadMink(tierId, backendPref, onProgress, "score");
  const eng = await ensureMinkEngine(backendPref);
  const roles = (profile?.experience || [])
    .slice(0, 3)
    .map((j) => `${j.title || ""}${j.company ? ` at ${j.company}` : ""}${j.period ? ` (${j.period})` : ""}`.trim())
    .filter(Boolean)
    .join("; ");
  const candSkills = (profile?.skills || []).slice(0, 30).join(", ");
  const matchedList = (baselineScore?.matchedSkills || []).join(", ");
  const missingList = (baselineScore?.missingSkills || []).join(", ");
  const jdSkills = (jd?.allSkills || []).slice(0, 16).join(", ");
  const jdExcerpt = String(jd?.rawText || "").replace(/\s+/g, " ").trim().slice(0, 500);

  const baseBreakdown = baselineScore?.breakdown || { skills: 0, keywords: 0, experience: 0, ats: 0 };
  const baseTotal = baselineScore?.total ?? (baseBreakdown.skills + baseBreakdown.keywords + baseBreakdown.experience + baseBreakdown.ats);

  const userPrompt = [
    `Target Job: ${jd?.title || "Target Role"}${jd?.company ? ` at ${jd.company}` : ""}`,
    jdSkills ? `Job Skills: ${jdSkills}` : "",
    jdExcerpt ? `Job Summary: ${jdExcerpt}` : "",
    "",
    `Candidate Headline: ${profile?.headline || ""}`,
    roles ? `Candidate Roles: ${roles}` : "",
    candSkills ? `Candidate Skills: ${candSkills}` : "",
    matchedList ? `Verified Matched Skills: ${matchedList}` : "",
    `Verified Missing Skills (actual gaps): ${missingList || "None"}`,
    profile?.summary ? `Candidate Summary: ${String(profile.summary).slice(0, 240)}` : "",
    "",
    "Score the candidate independently on each rubric below and give a concise recruiting assessment (plain text only, no markdown, no bullets). Only cite skills from Verified Missing Skills as Gaps:",
    "Skills (0 to 50):",
    "Keywords (0 to 20):",
    "Experience (0 to 20):",
    "ATS (0 to 10):",
    "Strengths:",
    "Gaps:",
    "Verdict:",
  ].filter(Boolean).join("\n");

  const systemPrompt =
    "Score resume-to-job fit using the exact 7 plain-text labels: Skills, Keywords, Experience, ATS, Strengths, Gaps, Verdict. Never list Verified Matched Skills as gaps or missing skills as strengths.";

  let fullText = "";
  onProgress?.({ stage: "generating", label: "Evaluating match with Mink..." });
  await runMinkChat(
    eng,
    {
      systemPrompt,
      userPrompt,
      maxTokens: 200,
      temperature: 0.3,
      signal,
    },
    (tok) => {
      fullText += tok;
      onProgress?.({ stage: "generating", label: "Evaluating match with Mink...", preview: fullText });
    }
  );

  const clean = fullText
    .replace(/<\|im_end\|>/g, "")
    .replace(/\*\*/g, "")
    .trim();

  const pickCategoryScore = (rx, max, fallback) => {
    const m = clean.match(rx);
    if (!m) return fallback;
    const val = Math.round(Number(m[1]));
    return val > 0 && val <= max ? val : fallback;
  };

  const skillsPts = pickCategoryScore(/Skills(?:\s*\([^)]*\))?\s*:\s*(\d{1,2})/i, 50, baseBreakdown.skills);
  const keywordsPts = pickCategoryScore(/Keywords(?:\s*\([^)]*\))?\s*:\s*(\d{1,2})/i, 20, baseBreakdown.keywords);
  const experiencePts = pickCategoryScore(/Experience(?:\s*\([^)]*\))?\s*:\s*(\d{1,2})/i, 20, baseBreakdown.experience);
  const atsPts = pickCategoryScore(/ATS(?:\s*\([^)]*\))?\s*:\s*(\d{1,2})/i, 10, baseBreakdown.ats);
  const score = Math.max(0, Math.min(100, skillsPts + keywordsPts + experiencePts + atsPts));

  const isPlaceholder = (txt) => !txt || /comma-separated|matched strengths|missing skills or gaps|specific skills|0 to \d+|<|>/i.test(txt);
  const strengthsMatch = clean.match(/Strengths\s*:\s*([^\n]+)/i);
  const gapsMatch = clean.match(/Gaps\s*:\s*([^\n]+)/i);
  const verdictMatch = clean.match(/Verdict\s*:\s*([^\n]+)/i);

  const rawStrengths = (strengthsMatch?.[1] || "").replace(/^[-•*]\s+/, "").trim();
  const rawGaps = (gapsMatch?.[1] || "").replace(/^[-•*]\s+/, "").trim();
  const rawVerdict = (verdictMatch?.[1] || "").replace(/^[-•*]\s+/, "").trim();

  const matchedForCheck = (baselineScore?.matchedSkills || []).map((s) => s.toLowerCase());
  const missingForCheck = (baselineScore?.missingSkills || []).map((s) => s.toLowerCase());
  const gapsContradictsMatched = rawGaps && matchedForCheck.some((m) => textContainsSkill(rawGaps.toLowerCase(), m));
  const gapsHasDuplicateWord = /\b([a-z]{3,})\s+(?:and|,)\s+\1\b/i.test(rawGaps);
  const strengthsClaimsMissing = rawStrengths && missingForCheck.some((m) => textContainsSkill(rawStrengths.toLowerCase(), m));
  const verdictContradictsMatched =
    rawVerdict
    && /\b(lack|lacks|missing|gap|gaps|struggle|no\s+direct)\b/i.test(rawVerdict)
    && matchedForCheck.some((m) => textContainsSkill(rawVerdict.toLowerCase(), m));

  const fallbackStrengths = (baselineScore?.matchedSkills || []).slice(0, 5).join(", ") || "Relevant engineering background";
  const missingSkillsText = (baselineScore?.missingSkills || []).slice(0, 5).join(", ");
  const missingKwText = (baselineScore?.missingKeywords || []).slice(0, 4).join(", ");
  const fallbackGaps = missingSkillsText
    ? `${missingSkillsText}${missingKwText ? ` (plus JD keywords: ${missingKwText})` : ""}`
    : (missingKwText ? `JD keywords: ${missingKwText}` : "No major skill gaps detected");
  const fallbackVerdict = score >= 75
    ? "Strong alignment with core role requirements and technical stack."
    : score >= 50
      ? "Solid foundational fit; highlighting missing JD skills will strengthen candidacy."
      : "Partial overlap; tailor skills and experience bullets toward key JD requirements.";

  return {
    score,
    breakdown: {
      skills: skillsPts,
      keywords: keywordsPts,
      experience: experiencePts,
      ats: atsPts,
    },
    strengths: isPlaceholder(rawStrengths) || strengthsClaimsMissing ? fallbackStrengths : rawStrengths,
    gaps: isPlaceholder(rawGaps) || gapsContradictsMatched || gapsHasDuplicateWord ? fallbackGaps : rawGaps,
    verdict: isPlaceholder(rawVerdict) || verdictContradictsMatched ? fallbackVerdict : rawVerdict,
    raw: clean,
  };
}

export function buildOutreachPrompt({
  kind = "cover",
  channel = "linkedin",
  coverLength = "concise",
  profile,
  jd,
  matchedSkills = [],
  tone = "executive",
  flavor = [],
  customInstruction = "",
}) {
  const roleTitle = String(jd?.title || profile?.headline || "Target Role")
    .split("|")[0]
    .trim();
  const company = String(jd?.company || "").trim();
  const targetSkills = (jd?.allSkills || []).slice(0, 6).join(", ");
  const matched = (matchedSkills.length ? matchedSkills : (profile?.skills || [])).slice(0, 6).join(", ");
  const reqs = (jd?.requirements || []).slice(0, 3).map((r) => String(r).slice(0, 120)).join(" | ");
  const expDigest = (profile?.experience || [])
    .slice(0, kind === "kudos" ? 2 : 3)
    .map((e, idx) => {
      if (kind === "kudos") return [e.title, e.company].filter(Boolean).join(" at ");
      const head = [e.company, e.title].filter(Boolean).join(" — ");
      const b = (e.bullets || []).slice(0, 1).join(" ").slice(0, 150);
      return `${idx + 1}. ${head}${b ? `: ${b}` : ""}`;
    })
    .filter(Boolean)
    .join(kind === "kudos" ? ", " : "\n");
  const shortSummary = expDigest ? "" : String(profile?.summary || "").trim().slice(0, 220);

  const flavorList = Array.isArray(flavor) ? flavor : [];
  const flavorHints = flavorList
    .map((id) => MINK_FLAVORS.find((f) => f.id === id)?.prompt)
    .filter(Boolean)
    .join("; ");
  const extra = String(customInstruction || "").trim();
  const extraBlock = `${flavorHints ? `\nStyle: ${flavorHints}` : ""}${extra ? `\nCustom Instruction: ${extra}` : ""}`;

  if (kind === "kudos") {
    const senderName = profile?.name || "Candidate";
    const channelGuide =
      channel === "email"
        ? "a crisp 3-4 sentence email introduction with a short Subject line on line 1"
        : channel === "followup"
          ? "a warm 2-3 sentence post-application follow-up note"
          : "a crisp, warm 2-4 sentence LinkedIn message";
    return `Sender (Candidate): ${senderName} (${String(profile?.headline || "").split("|")[0].trim()})
Recipient: Hiring Team / Recruiter${company ? ` at ${company}` : ""}
Target Role: ${roleTitle}${company ? ` at ${company}` : ""}
Matched Skills: ${matched || "None"}
Target JD Skills: ${targetSkills || "None"}
${expDigest ? `Recent Experience: ${expDigest}\n` : ""}Tone: ${tone || "executive"}${extraBlock}

Task: Write ${channelGuide} FROM ${senderName} TO the hiring team${company ? ` at ${company}` : ""}. Greet the hiring team (e.g. "Hi there,"), introduce ${senderName} in first person, highlight 2-3 concrete matched skills and recent experience for the ${roleTitle} role, and close with a polite call to connect signed ${senderName}. Never invent facts or metrics, and never use bracket placeholders.

Message:`;
  }

  const isFullCover = coverLength === "full";
  const senderName = profile?.name || "the candidate";
  const salutation = company ? `Dear ${company} Hiring Team,` : "Dear Hiring Team,";
  return `Candidate: ${senderName} (${String(profile?.headline || "").split("|")[0].trim()})
Target Role: ${roleTitle}${company ? ` at ${company}` : ""}
Matched Skills: ${matched || "None"}
Target JD Skills: ${targetSkills || "None"}
${reqs ? `Key JD Requirements: ${reqs}\n` : ""}${shortSummary ? `Background: ${shortSummary}\n` : ""}${expDigest ? `Past Employers (each line is a separate job — never combine two companies under one title):\n${expDigest}\n` : ""}Tone: ${tone || "executive"}${extraBlock}

Task: Write a ${isFullCover ? "complete 3-paragraph cover letter (180-230 words)" : "concise 2-paragraph cover letter (120-160 words)"} in flowing plain-text prose only (no bullet points, no headings, no brackets, no invented degrees). Write as an external applicant applying to join ${company || "the company"} (never say "at ${company || "the company"}" as if already employed there, or "our teams"). Mention only 1-2 specific past jobs accurately from Past Employers without combining companies into one title. Open with "${salutation}" and end with:
Sincerely,
${senderName}

Cover Letter:`;
}

export async function generateOutreachWithMink({
  kind = "cover",
  channel = "linkedin",
  coverLength = "concise",
  profile,
  jd,
  matchedSkills = [],
  tone = "executive",
  flavor = [],
  customInstruction = "",
  tierId = "mink-1.5b",
  backendPref = "gpu",
  signal,
  onProgress,
  onToken,
}) {
  await pullAndLoadMink(tierId, backendPref, onProgress, "none");
  const eng = await ensureMinkEngine(backendPref);
  const prompt = buildOutreachPrompt({
    kind,
    channel,
    coverLength,
    profile,
    jd,
    matchedSkills,
    tone,
    flavor,
    customInstruction,
  });

  const systemPrompt =
    kind === "kudos"
      ? "You are writing an outreach note FROM the candidate TO a recruiter or hiring manager. Always greet the hiring team (never greet the candidate's own name), write in first person as the candidate, sign with the candidate's real name, and never invent facts or bracket placeholders."
      : "You are Mink, a precise cover letter writer. Write clear, tailored, plain-text cover letters using ONLY the employers, titles, projects, and skills listed in the prompt. Never mix roles or projects between companies, never invent degrees or metrics, never claim to already work at the target company, and always finish with Sincerely and the candidate's name.";

  const maxTokens = kind === "kudos" ? 200 : coverLength === "full" ? 650 : 380;
  let fullText = "";
  let tokenCount = 0;
  onProgress?.({
    stage: "generating",
    pct: 0,
    label: `Generating ${kind === "kudos" ? "recruiter message" : "cover letter"} with ${minkDisplayName(tierId)}...`,
    preview: "",
  });

  await runMinkChat(
    eng,
    {
      systemPrompt,
      userPrompt: prompt,
      maxTokens,
      temperature: 0.2,
      repeatPenalty: 1.22,
      signal,
      onStage: (stageLabel) => {
        if (tokenCount === 0) {
          onProgress?.({
            stage: "generating",
            pct: 5,
            label: stageLabel || `Thinking with ${minkDisplayName(tierId)}...`,
            preview: "",
          });
        }
      },
    },
    (tok) => {
      fullText += tok;
      tokenCount += 1;
      const tailSnippet = fullText
        .replace(/<\|begin_of_thought\|>|<\|end_of_thought\|>|<think>|<\/think>/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(-56);
      const isThinking = /<think>|<\|begin_of_thought\|>/i.test(fullText) && !/<\/think>|<\|end_of_thought\|>/i.test(fullText);
      onProgress?.({
        stage: "generating",
        pct: Math.min(95, Math.round((tokenCount / maxTokens) * 100)),
        label: isThinking
          ? `Thinking: ${tailSnippet ? `…${tailSnippet}` : `(${tokenCount} tokens)`}`
          : `Generating (${tokenCount} tokens)...`,
        preview: fullText,
      });
      onToken?.(fullText);
    }
  );

  return String(fullText || "")
    .replace(/^Loaded\s+[^\n]+\(\d+(?:\.\d+)?s\)\s*\r?\n?/gim, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\|begin_of_thought\|>[\s\S]*?(?:<\|end_of_thought\|>|<\/think>)/gi, "")
    .replace(/<\|end_of_solution\|>|<\/\|end_of_solution\|>/gi, "")
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```$/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^(?:Cover\s+Letter|Message|Recruiter\s+Message)\s*:\s*/i, "")
    .trim();
}
