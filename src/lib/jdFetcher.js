import { extractJdFromHtml, formatOracleCloudJobResponse, isHttpUrl, resolveOracleCloudJobApiUrl } from "./jdHtmlParser.js";

export function normalizeJobUrl(raw = "") {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

export async function fetchJobFromUrl(rawUrl) {
  const url = normalizeJobUrl(rawUrl);
  if (!isHttpUrl(url)) {
    throw new Error("Please enter a valid http:// or https:// job posting URL.");
  }

  const endpoint = import.meta.env?.VITE_FETCH_JD_URL || "/api/fetch-jd";
  // Prefer proxy / Vite middleware to avoid browser CORS blocks on job boards
  try {
    const res = await fetch(`${endpoint}?url=${encodeURIComponent(url)}`);
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Failed to fetch JD (${res.status}).`);
      }
      if (!data?.text?.trim()) {
        throw new Error("Fetched page had no readable job description text.");
      }
      return data;
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes("Failed to fetch")) {
      throw err;
    }
  }

  // Fallback 1: direct fetch when running as static bundle without middleware
  const oracleApiUrl = resolveOracleCloudJobApiUrl(url);
  if (oracleApiUrl) {
    for (const candidate of [oracleApiUrl, `https://r.jina.ai/${oracleApiUrl}`]) {
      try {
        const res = await fetch(candidate);
        if (!res.ok) continue;
        const raw = await res.text();
        const jsonText = raw.includes("{") ? raw.slice(raw.indexOf("{")) : raw;
        const formatted = formatOracleCloudJobResponse(JSON.parse(jsonText), url);
        if (formatted?.text?.trim()) return formatted;
      } catch {
        // Try next candidate
      }
    }
  }

  try {
    const direct = await fetch(url);
    if (direct.ok) {
      const body = await direct.text();
      const ct = direct.headers.get("content-type") || "";
      if (ct.includes("text/plain") || ct.includes("text/markdown")) {
        return { title: "", text: body.trim(), url };
      }
      const extracted = extractJdFromHtml(body, url);
      if (extracted?.text?.trim()) return extracted;
    }
  } catch {
    // Blocked by CORS — fall through to CORS-enabled reader fallback
  }

  // Fallback 2: CORS-enabled reader fallback for static hosting (e.g. GitHub Pages)
  try {
    const readerRes = await fetch(`https://r.jina.ai/${url}`);
    if (readerRes.ok) {
      const raw = await readerRes.text();
      const titleMatch = raw.match(/^Title:\s*(.+)$/m);
      const mdIdx = raw.indexOf("Markdown Content:");
      const text = (mdIdx >= 0 ? raw.slice(mdIdx + "Markdown Content:".length) : raw).trim();
      if (text) {
        return { title: titleMatch?.[1]?.trim() || "", text, url };
      }
    }
  } catch {
    // Ignore and surface clear guidance below
  }

  throw new Error(
    "Could not fetch URL from static hosting (blocked by site or network). Paste the job description text below, or run locally with npm run dev."
  );
}
