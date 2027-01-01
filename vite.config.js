import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { extractJdFromHtml, formatOracleCloudJobResponse, isHttpUrl, resolveOracleCloudJobApiUrl } from "./src/lib/jdHtmlParser.js";

const LORA_RELEASE_BASE = "https://github.com/oniya-labs/oniya-folio/releases/download/v0.1.0-loras";

function loraProxyPlugin() {
  const handler = async (req, res, next) => {
    const cleanUrl = (req.url || "").split("?")[0];
    if (!cleanUrl.startsWith("/lora/")) return next();
    const file = path.basename(cleanUrl);
    if (!file.endsWith(".tar.gz")) return next();
    const localPath = path.resolve("public/lora", file);
    if (fs.existsSync(localPath)) return next();
    const distLoraPath = path.resolve("dist-lora", file);
    if (fs.existsSync(distLoraPath)) {
      res.setHeader("Content-Type", "application/gzip");
      fs.createReadStream(distLoraPath).pipe(res);
      return;
    }

    try {
      const upstream = await fetch(`${LORA_RELEASE_BASE}/${file}`, {
        redirect: "follow",
        signal: AbortSignal.timeout(30000),
      });
      if (!upstream.ok) {
        res.statusCode = upstream.status;
        return res.end("Failed to fetch LoRA release asset.");
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/gzip");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.end(buf);
    } catch (err) {
      res.statusCode = 502;
      res.end(err?.message || "Failed to fetch LoRA release asset.");
    }
  };
  return {
    name: "oniya-lora-proxy",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

function fetchJdPlugin() {
  const handler = async (req, res, next) => {
    if (!req.url?.startsWith("/api/fetch-jd")) return next();
    const sendJson = (status, payload) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(payload));
    };

    try {
      const parsed = new URL(req.url, "http://localhost");
      const targetUrl = parsed.searchParams.get("url") || "";
      if (!isHttpUrl(targetUrl)) {
        return sendJson(400, { error: "Invalid URL. Only http:// and https:// links are supported." });
      }

      const oracleApiUrl = resolveOracleCloudJobApiUrl(targetUrl);
      const fetchTarget = oracleApiUrl || targetUrl;
      const upstream = await fetch(fetchTarget, {
        redirect: "follow",
        signal: AbortSignal.timeout(12000),
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; OniyaFolio/0.1; +https://github.com/oniya-labs)",
          Accept: oracleApiUrl
            ? "application/json,text/plain;q=0.9,*/*;q=0.8"
            : "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8",
        },
      });

      if (!upstream.ok) {
        return sendJson(502, {
          error: `Target site returned HTTP ${upstream.status}. Some sites block automated fetches — try pasting the JD text.`,
        });
      }

      const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
      const raw = await upstream.text();

      if (oracleApiUrl) {
        try {
          const formatted = formatOracleCloudJobResponse(JSON.parse(raw), targetUrl);
          if (formatted.text) return sendJson(200, formatted);
        } catch {
          // fall through to generic JSON handler
        }
      }

      if (contentType.includes("application/json")) {
        try {
          const json = JSON.parse(raw);
          const title = json.title || json.text || "";
          const text = json.descriptionPlain || json.description || JSON.stringify(json, null, 2);
          return sendJson(200, { title, text, url: targetUrl });
        } catch {
          return sendJson(200, { title: "", text: raw, url: targetUrl });
        }
      }

      if (contentType.includes("text/plain") || contentType.includes("text/markdown")) {
        return sendJson(200, { title: "", text: raw.trim(), url: targetUrl });
      }

      const extracted = extractJdFromHtml(raw, targetUrl);
      if (!extracted.text) {
        return sendJson(422, { error: "No readable text found at that URL (page may require JavaScript login)." });
      }
      return sendJson(200, extracted);
    } catch (err) {
      return sendJson(502, { error: err?.message || "Failed to fetch job posting URL." });
    }
  };

  return {
    name: "oniya-fetch-jd",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

function localModelPlugin() {
  const modelsDir = path.join(os.homedir(), ".nioxs", "models");
  const handler = (req, res, next) => {
    const cleanUrl = (req.url || "").split("?")[0];
    if (!cleanUrl.startsWith("/__local-models/")) return next();
    const file = path.basename(cleanUrl);
    if (!file.endsWith(".gguf")) return next();
    const localPath = path.join(modelsDir, file);
    if (!fs.existsSync(localPath)) {
      res.statusCode = 404;
      return res.end("Local model not found.");
    }
    const stat = fs.statSync(localPath);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(stat.size));
    res.setHeader("Cache-Control", "public, max-age=86400");
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(localPath).pipe(res);
  };
  return {
    name: "oniya-local-models",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

function nioxsHostProxyPlugin() {
  const handler = async (req, res, next) => {
    const rawUrl = req.url || "";
    if (!rawUrl.startsWith("/__nioxs-host/")) return next();
    const targetBase = String(req.headers["x-nioxs-target"] || "http://127.0.0.1:7460").replace(/\/+$/, "");
    if (!isHttpUrl(targetBase)) {
      res.statusCode = 400;
      return res.end("Invalid NioXS host URL");
    }
    const subPath = rawUrl.slice("/__nioxs-host".length);
    const headers = {};
    if (req.headers["content-type"]) headers["Content-Type"] = req.headers["content-type"];
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;

    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const bodyBuf = chunks.length ? Buffer.concat(chunks) : undefined;
      const upstream = await fetch(`${targetBase}${subPath}`, {
        method: req.method || "GET",
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : bodyBuf,
      });
      res.statusCode = upstream.status;
      const ctype = upstream.headers.get("content-type");
      if (ctype) res.setHeader("Content-Type", ctype);
      res.setHeader("Cache-Control", "no-cache");
      if (!upstream.body) return res.end();
      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch (err) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: { message: err?.message || "Failed to reach NioXS Host" } }));
    }
  };
  return {
    name: "oniya-nioxs-host-proxy",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [svelte(), fetchJdPlugin(), loraProxyPlugin(), localModelPlugin(), nioxsHostProxyPlugin()],
  server: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  preview: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  optimizeDeps: {
    exclude: ["@oniya-labs/ui"],
  },
});
