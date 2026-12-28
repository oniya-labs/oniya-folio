import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { extractJdFromHtml, isHttpUrl } from "./src/lib/jdHtmlParser.js";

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

      const upstream = await fetch(targetUrl, {
        redirect: "follow",
        signal: AbortSignal.timeout(12000),
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; OniyaFolio/0.1; +https://github.com/oniya-labs)",
          Accept: "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8",
        },
      });

      if (!upstream.ok) {
        return sendJson(502, {
          error: `Target site returned HTTP ${upstream.status}. Some sites block automated fetches — try pasting the JD text.`,
        });
      }

      const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
      const raw = await upstream.text();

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

export default defineConfig({
  plugins: [svelte(), fetchJdPlugin()],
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
