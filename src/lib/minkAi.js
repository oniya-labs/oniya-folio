// Browser-local Mink AI runtime powered by @nio-labs/web-sdk + @wllama/wllama (WebGPU + WASM SIMD)

const _hmr = (globalThis.__oniyaMinkState ??= {
  engine: null,
  enginePref: null,
  loadedTier: null,
  activeLoraKind: null,
  activeBackendKind: null,
});
let engine = _hmr.engine;
let enginePref = _hmr.enginePref;
let loadedTier = _hmr.loadedTier;

export const MINK_TIERS = [
  { id: "mink-1.5b", label: "Mink 1.5B", desc: "Local 1.5B model on WebGPU / WASM SIMD" },
];

export async function ensureMinkEngine(backendPref = "gpu") {
  if (engine && enginePref === backendPref) return engine;
  if (engine) {
    try { await engine.unload?.(); } catch {}
    loadedTier = null;
  }

  const sdk = await import("@nio-labs/web-sdk");
  const webGpuRunner = sdk.NioWebGpuRunner ? new sdk.NioWebGpuRunner() : undefined;

  engine = new sdk.NioWebEngine({
    catalog: sdk.DEFAULT_WEB_CATALOG,
    webGpuRunner,
    wasmOptions: {
      wllamaFactory: async () => {
        const { Wllama } = await import("@wllama/wllama");
        return new Wllama({
          default: "/wasm/wllama.wasm",
          "single-thread/wllama.wasm": "/wasm/single-thread/wllama.wasm",
          "multi-thread/wllama.wasm": "/wasm/multi-thread/wllama.wasm",
        });
      },
    },
  });

  enginePref = backendPref;
  await engine.init("nio-web-models", backendPref);
  return engine;
}

export async function getMinkStatus(tierId = "mink-1.5b", backendPref = "gpu") {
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

const LORA_CONFIGS = {
  writer: { key: "resume-writer-lora-v2.tar.gz", url: "/lora/resume-writer-lora.tar.gz" },
  weave: { key: "resume-weave-lora-v2.tar.gz", url: "/lora/resume-weave-lora.tar.gz" },
  parser: { key: "resume-parser-lora-v2.tar.gz", url: "/lora/resume-parser-lora.tar.gz" },
};

let activeLoraKind = _hmr.activeLoraKind;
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
      const resp = await fetch(cfg.url);
      if (resp.ok) {
        let bytes = new Uint8Array(await resp.arrayBuffer());
        // Vite serves .tar.gz with `Content-Encoding: gzip`, so fetch() transparently gunzips to raw .tar.
        if (!(bytes.byteLength > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b)) {
          if (isTarArchive(bytes)) {
            bytes = await gzipBytes(bytes);
          } else {
            return undefined;
          }
        }
        await eng.storage.put(cfg.key, bytes);
      }
    }
    if (await eng.storage.has(cfg.key)) return cfg.key;
  } catch {
    // Gracefully continue with base Mink when no local LoRA is installed yet
  }
  return undefined;
}

export async function pullAndLoadMink(tierId = "mink-1.5b", backendPref = "gpu", onProgress, loraKind = "writer") {
  const eng = await ensureMinkEngine(backendPref);
  const list = await eng.catalog();
  const entry = list.find((m) => m.id === tierId || m.tierId === tierId);

  if (!entry?.installed) {
    onProgress?.({ stage: "downloading", pct: 0, label: `Downloading ${tierId}...` });
    await eng.pull(tierId, (p) => {
      const pct = p.totalBytes ? Math.round((p.downloadedBytes / p.totalBytes) * 100) : 0;
      onProgress?.({ stage: "downloading", pct, label: `Downloading ${p.artifactId || tierId} (${pct}%)` });
    });
  }

  const desiredLoraKey = await ensureLoraCached(eng, loraKind);

  if (loadedTier !== tierId || (desiredLoraKey && activeLoraKind !== loraKind)) {
    onProgress?.({ stage: "loading", pct: 100, label: `Loading ${tierId} (${loraKind} LoRA)...` });
    const loaded = await eng.load(tierId, desiredLoraKey);
    loadedTier = tierId;
    _hmr.engine = eng;
    _hmr.enginePref = backendPref;
    _hmr.loadedTier = tierId;
    const loraActive = Boolean(loaded?.loraName && !loaded?.loraFallbackReason);
    activeLoraKind = loraActive ? loraKind : null;
    activeBackendKind = loaded?.backend || (backendPref === "cpu" ? "wasm-simd" : "webgpu");
    _hmr.activeLoraKind = activeLoraKind;
    _hmr.activeBackendKind = activeBackendKind;
    console.info("[MinkAI] Loaded:", {
      tierId,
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
    .replace(/\s*\|\s*LinkedIn.*$/i, "")
    .replace(/\s+at\s+.*$/i, "")
    .trim();
  const skillsList = jd?.allSkills?.length ? jd.allSkills : (profile?.skills || []);
  const jdSkills = skillsList.slice(0, 6).join(", ");
  return `Target Role: ${jdTitle}${jdSkills ? ` | Target Skills: ${jdSkills}` : ""}`;
}

export function buildEnhancePrompt({
  sectionType,
  sectionData,
  profile,
  jd,
  experienceFormat = "bullets",
  customInstruction = "",
}) {
  const ctx = buildContextHeader(profile, jd);
  const roleOnlyCtx = ctx.split(" | Target Skills:")[0];
  const extra = String(customInstruction || "").trim();
  const extraLine = extra ? `\nCustom Instruction: ${extra}` : "";

  if (sectionType === "summary") {
    const cleanHeadline = String(profile?.headline || "")
      .replace(/\s*\|\s*LinkedIn.*$/i, "")
      .replace(/\s+at\s+.*$/i, "")
      .trim();
    const skills = (profile?.skills || []).slice(0, 10).join(", ");
    const expDigest = (profile?.experience || [])
      .slice(0, 3)
      .map((e) => `${e.title || ""}${e.company ? ` at ${e.company}` : ""}`.trim())
      .filter(Boolean)
      .join(", ");
    const source = (sectionData.masterSummary || sectionData.summary || "").trim();
    const weave = Array.isArray(sectionData.weaveTerms) && sectionData.weaveTerms.length
      ? ` Naturally include these terms: ${sectionData.weaveTerms.join(", ")}.`
      : "";
    return `${ctx}
Candidate Headline: ${cleanHeadline}
Candidate Skills: ${skills || "None"}
${expDigest ? `Candidate Experience: ${expDigest}\n` : ""}Source Notes: ${source}${extraLine}
Task: Rewrite Source Notes into a crisp 2-3 sentence third-person executive resume summary aligned with Candidate Experience and Candidate Skills. Open directly with the role title and years of experience, using active executive verbs ("Architect", "Direct", "Scale"). Avoid cover-letter openers and first-person pronouns, no colons or section labels, no bold markdown, no bullets.${weave}${extra ? ` Follow Custom Instruction: ${extra}.` : ""}
Style Example (for tone only): "Backend architect with 8 years of experience scaling payment APIs and distributed systems in Go and Kafka. Directs platform reliability and database performance across high-throughput financial services."

Resume Summary:`;
  }

  if (sectionType === "exp") {
    const roleHeader = `${sectionData.title || "Role"}${sectionData.company ? ` at ${sectionData.company}` : ""}`;
    const existing = (sectionData.bullets || []).slice(0, 5).map((b) => `- ${b}`).join("\n");
    const weave = Array.isArray(sectionData.weaveTerms) && sectionData.weaveTerms.length
      ? ` Naturally include ${sectionData.weaveTerms.join(", ")}.`
      : "";
    if (experienceFormat === "sentences") {
      return `${roleOnlyCtx}\nRole: ${roleHeader}${extraLine}\nRewrite into 2-3 cohesive resume sentences without inventing facts:${weave ? ` (${weave.trim()})` : ""}\n${existing}`;
    }
    return `${roleOnlyCtx}\nRole: ${roleHeader}${extraLine}\nSharpen these resume bullets (one per line starting with "- ", no invented facts):${weave}\n${existing}`;
  }

  if (sectionType === "proj") {
    return `${ctx}\nProject: ${sectionData.name || "Project"}${extraLine}\nRewrite in 1-2 crisp sentences:\n${sectionData.description || ""}`;
  }

  if (sectionType === "skills") {
    return `${ctx}${extraLine}\nOrder these skills with target-relevant ones first (comma-separated only):\n${(sectionData.skills || []).join(", ")}`;
  }

  return `${ctx}${extraLine}\nRewrite concisely:\n${JSON.stringify(sectionData)}`;
}

export function cleanMinkOutput(rawText, sectionType, experienceFormat = "bullets") {
  let text = String(rawText || "")
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```$/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^(Rewritten\s+[^:]+:|Ordered\s+Skills:|Summary:)\s*/i, "")
    .trim();

  if (sectionType === "exp" && experienceFormat === "bullets") {
    return text
      .split("\n")
      .map((l) => l.replace(/^(?:[-•*▪◦]+\s*|\d+[.)]\s*)+/, "").trim())
      .filter((l) => l.length > 4);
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
    .filter((l) => l && !/^(?:Candidate\s+)?(?:Headline|Skills|Target\s+Role)\s*:/i.test(l))
    .join(" ")
    .replace(/\b(?:Key\s+)?(?:Responsibilities|Summary|Overview|Profile|Experience|Qualifications|Technical\s+Expertise|Team\s+Management|Core\s+Competencies)\s*:\s*/gi, "")
    .replace(/\s+-\s+/g, " ")
    .replace(/\bSetted\b/g, "Set")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (text && !/[.!?]$/.test(text)) {
    const lastStop = Math.max(text.lastIndexOf(". "), text.lastIndexOf("! "), text.lastIndexOf("? "));
    if (lastStop > 40) {
      text = text.slice(0, lastStop + 1).trim();
    }
  }

  return text;
}

export async function enhanceWithMink({
  sectionType,
  sectionData,
  profile,
  jd,
  experienceFormat = "bullets",
  customInstruction = "",
  tierId = "mink-1.5b",
  backendPref = "gpu",
  signal,
  onProgress,
  onToken,
}) {
  const needsWeave =
    sectionType === "skills" ||
    (Array.isArray(sectionData?.weaveTerms) && sectionData.weaveTerms.length > 0);
  const loraKind = needsWeave ? "weave" : "writer";
  await pullAndLoadMink(tierId, backendPref, onProgress, loraKind);
  const eng = await ensureMinkEngine(backendPref);
  const prompt = buildEnhancePrompt({ sectionType, sectionData, profile, jd, experienceFormat, customInstruction });

  const modeTag = activeLoraKind
    ? ` · ${activeLoraKind} LoRA`
    : activeBackendKind === "wasm-simd"
      ? " · CPU (no LoRA)"
      : "";
  const inputBulletCount = Array.isArray(sectionData?.bullets) ? sectionData.bullets.length : 0;
  const maxTokens =
    sectionType === "exp"
      ? Math.max(70, Math.min(140, (inputBulletCount || 2) * 45))
      : sectionType === "summary"
        ? 130
        : 110;

  let fullText = "";
  let tokenCount = 0;
  onProgress?.({ stage: "generating", pct: 0, label: `Generating with ${tierId}${modeTag}...`, preview: "" });
  await eng.generateStream(
    prompt,
    {
      maxTokens,
      temperature: jd ? 0.2 : 0.25,
      think: false,
      useWeb: false,
      useMemory: false,
      signal,
      onStage: (stageLabel) => {
        if (tokenCount === 0) {
          onProgress?.({ stage: "generating", pct: 5, label: stageLabel || `Thinking with ${tierId}${modeTag}...`, preview: "" });
        }
      },
    },
    (tok) => {
      fullText += tok;
      tokenCount += 1;
      onProgress?.({
        stage: "generating",
        pct: Math.min(95, Math.round((tokenCount / (sectionType === "exp" ? 220 : 140)) * 100)),
        label: `Generating with ${tierId}${modeTag} (${tokenCount} tokens)...`,
        preview: fullText,
      });
      onToken?.(fullText);
    }
  );

  const cleaned = cleanMinkOutput(fullText, sectionType, experienceFormat);
  if (sectionType === "exp" && experienceFormat === "bullets" && Array.isArray(cleaned) && inputBulletCount > 0) {
    return cleaned.slice(0, Math.max(inputBulletCount, 1));
  }
  return cleaned;
}
