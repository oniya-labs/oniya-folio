import fs from "node:fs";
import zlib from "node:zlib";

const packed = {};
for (const name of ["resume-writer-lora.jsonl", "resume-weave-lora.jsonl", "resume-parser-lora.jsonl"]) {
  packed[name] = zlib.gzipSync(fs.readFileSync(`data/${name}`)).toString("base64");
}

const cell1 = ["!pip install -q torch transformers peft datasets accelerate"];

const cell2 = [
  "import base64, gzip, os\n",
  'os.makedirs("data", exist_ok=True)\n',
  `_PACKED_DATA = ${JSON.stringify(packed)}\n`,
  "for _fname, _b64 in _PACKED_DATA.items():\n",
  '    with open(os.path.join("data", _fname), "wb") as _f:\n',
  "        _f.write(gzip.decompress(base64.b64decode(_b64)))\n",
  'print("Unpacked datasets:", list(_PACKED_DATA.keys()))\n',
];

const py = fs
  .readFileSync("scripts/kaggle-train-mink-lora.py", "utf8")
  .replace(/out_dir = os\.path\.join\("\/kaggle\/working", name\)[^\n]+/, 'out_dir = os.path.join("dist-lora", name)');
const cell3 = py.split("\n").map((l, i, a) => (i < a.length - 1 ? l + "\n" : l));

const cell4 = [
  "import zipfile, glob, os\n",
  "from google.colab import files\n",
  'with zipfile.ZipFile("oniya-folio-mink-3-loras.zip", "w") as zf:\n',
  '    for p in sorted(glob.glob("dist-lora/*.tar.gz")):\n',
  "        zf.write(p, os.path.basename(p))\n",
  '        print("Packaged:", p)\n',
  'files.download("oniya-folio-mink-3-loras.zip")\n',
];

const nb = {
  nbformat: 4,
  nbformat_minor: 0,
  metadata: {
    colab: { provenance: [], gpuType: "T4" },
    kernelspec: { name: "python3", display_name: "Python 3" },
    accelerator: "GPU",
  },
  cells: [
    {
      cell_type: "markdown",
      metadata: {},
      source: [
        "# Oniya Folio — Mink 1.5B 3-LoRA Trainer (T4 GPU)\n",
        "Trains `resume-writer-lora.tar.gz`, `resume-weave-lora.tar.gz`, and `resume-parser-lora.tar.gz` in one run (~10-12 min on T4 GPU).",
      ],
    },
    { cell_type: "code", execution_count: null, metadata: {}, outputs: [], source: cell1 },
    { cell_type: "code", execution_count: null, metadata: {}, outputs: [], source: cell2 },
    { cell_type: "code", execution_count: null, metadata: {}, outputs: [], source: cell3 },
    { cell_type: "code", execution_count: null, metadata: {}, outputs: [], source: cell4 },
  ],
};

fs.writeFileSync("scripts/oniya_folio_mink_3_loras_colab.ipynb", JSON.stringify(nb, null, 2));
console.log("Wrote scripts/oniya_folio_mink_3_loras_colab.ipynb");
