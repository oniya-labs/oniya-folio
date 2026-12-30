import { extractJdFromHtml, isHttpUrl } from "./jdHtmlParser.js";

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

  // Fallback to direct fetch when running as static bundle without middleware
  let direct;
  try {
    direct = await fetch(url);
  } catch {
    throw new Error(
      "Could not fetch URL from static hosting (blocked by the site's CORS policy). Paste the job description text below, or run locally with npm run dev."
    );
  }
  if (!direct.ok) {
    throw new Error(`Could not fetch URL (HTTP ${direct.status}). Paste the job text instead.`);
  }
  const body = await direct.text();
  const ct = direct.headers.get("content-type") || "";
  if (ct.includes("text/plain") || ct.includes("text/markdown")) {
    return { title: "", text: body.trim(), url };
  }
  return extractJdFromHtml(body, url);
}
