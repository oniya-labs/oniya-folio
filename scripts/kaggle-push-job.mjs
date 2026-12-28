import fs from "node:fs";
import zlib from "node:zlib";

const TOKEN = process.env.KAGGLE_TOKEN;
if (!TOKEN) {
  console.error("Missing KAGGLE_TOKEN environment variable.");
  process.exit(1);
}
const OWNER = "sovannmonynith";
const KERNEL_SLUG = "oniya-folio-mink-1-5b-3-lora-trainer";

const DATA_FILES = [
  "resume-writer-lora.jsonl",
  "resume-weave-lora.jsonl",
  "resume-parser-lora.jsonl",
];

async function api(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { ok: res.ok, status: res.status, text, json };
}

function buildSelfContainedScript() {
  const packed = {};
  for (const name of DATA_FILES) {
    const raw = fs.readFileSync(`data/${name}`);
    packed[name] = zlib.gzipSync(raw).toString("base64");
  }

  const header = `import base64, gzip, os
os.makedirs("data", exist_ok=True)
_PACKED_DATA = ${JSON.stringify(packed)}
for _fname, _b64 in _PACKED_DATA.items():
    with open(os.path.join("data", _fname), "wb") as _f:
        _f.write(gzip.decompress(base64.b64decode(_b64)))
print("[Oniya Folio] Unpacked", list(_PACKED_DATA.keys()))
`;

  const baseScript = fs.readFileSync("scripts/kaggle-train-mink-lora.py", "utf8");
  return header + "\n" + baseScript;
}

async function main() {
  const scriptText = buildSelfContainedScript();
  console.log(`Built self-contained Kaggle script (${scriptText.length} chars)`);

  const payload = {
    slug: `${OWNER}/${KERNEL_SLUG}`,
    newTitle: "Oniya Folio Mink 1.5B 3-LoRA Trainer",
    text: scriptText,
    language: "python",
    kernelType: "script",
    isPrivate: true,
    enableGpu: true,
    enableTpu: false,
    enableInternet: true,
    datasetDataSources: [],
    competitionDataSources: [],
    kernelDataSources: [],
  };

  const push = await api("https://www.kaggle.com/api/v1/kernels/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!push.ok || push.json?.hasError) {
    throw new Error(`kernel push failed: ${push.status} ${push.text}`);
  }
  console.log("Kernel pushed:", push.text);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
