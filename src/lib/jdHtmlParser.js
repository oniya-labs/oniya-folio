const ENTITY_MAP = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&ndash;": "-",
  "&mdash;": "—",
  "&bull;": "•",
};

export function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp|ndash|mdash|bull);/gi, (m) => ENTITY_MAP[m.toLowerCase()] ?? m);
}

export function stripHtmlToText(html = "") {
  const cleaned = String(html)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ");

  return decodeHtmlEntities(cleaned)
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findJobPosting(node) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findJobPosting(item);
      if (hit) return hit;
    }
    return null;
  }
  const typeVal = node["@type"];
  const types = Array.isArray(typeVal) ? typeVal : [typeVal];
  if (types.some((t) => String(t).toLowerCase() === "jobposting")) {
    return node;
  }
  if (node["@graph"]) return findJobPosting(node["@graph"]);
  return null;
}

export function isHttpUrl(value = "") {
  try {
    const u = new URL(String(value).trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractJdFromHtml(html = "", sourceUrl = "") {
  const raw = String(html || "");
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitleMatch = raw.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["'][^>]*>/i);
  let title = titleMatch ? stripHtmlToText(titleMatch[1]) : (ogTitleMatch ? stripHtmlToText(ogTitleMatch[1]) : "");
  let detectedCompany = "";
  let detectedLocation = "";

  // LinkedIn public job title patterns:
  // 1) "Company hiring Role in Location | LinkedIn"
  // 2) "Role at Company — Location | LinkedIn Jobs"
  const liHiring = title.match(/^(.+?)\s+hiring\s+(.+?)(?:\s+in\s+([^|]+?))?(?:\s*\|\s*LinkedIn(?:\s+Jobs)?)?$/i);
  const liAtRole = !liHiring
    ? title.match(/^(.+?)\s+at\s+([^—–|\n]+?)(?:\s+[—–]\s+([^|\n]+?))?(?:\s*\|\s*LinkedIn(?:\s+Jobs)?)$/i)
      || title.match(/^(.+?)\s+at\s+([^—–|\n]+?)\s+[—–]\s+([^|\n]+?)$/i)
    : null;
  if (liHiring) {
    detectedCompany = liHiring[1].trim();
    title = liHiring[2].trim();
    if (liHiring[3]) detectedLocation = liHiring[3].trim();
  } else if (liAtRole) {
    title = liAtRole[1].trim();
    detectedCompany = liAtRole[2].trim();
    if (liAtRole[3]) detectedLocation = liAtRole[3].trim();
  } else {
    title = title.replace(/\s*\|\s*LinkedIn(?:\s+Jobs)?\s*$/i, "").trim();
  }

  // LinkedIn HTML org & location selectors fallback
  if (!detectedCompany) {
    const liOrgMatch = raw.match(/class=["'][^"']*topcard__org-name-link[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)
      || raw.match(/class=["'][^"']*company-name[^"']*["'][^>]*>([\s\S]*?)<\//i);
    if (liOrgMatch) detectedCompany = stripHtmlToText(liOrgMatch[1]);
  }
  if (!detectedLocation) {
    const liLocMatch = raw.match(/class=["'][^"']*topcard__flavor--bullet[^"']*["'][^>]*>([\s\S]*?)<\//i);
    if (liLocMatch) detectedLocation = stripHtmlToText(liLocMatch[1]);
  }

  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = ldRegex.exec(raw)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const jp = findJobPosting(parsed);
      if (jp) {
        const jobTitle = stripHtmlToText(jp.title || title);
        const company = jp.hiringOrganization?.name ? stripHtmlToText(jp.hiringOrganization.name) : "";
        const rawLoc = Array.isArray(jp.jobLocation) ? jp.jobLocation[0] : jp.jobLocation;
        const addr = rawLoc?.address;
        const location = addr
          ? [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean).join(", ")
          : stripHtmlToText(rawLoc?.name || jp.jobLocationType || "");
        const empType = Array.isArray(jp.employmentType) ? jp.employmentType.join(", ") : stripHtmlToText(jp.employmentType || "");
        const salVal = jp.baseSalary?.value;
        const currency = jp.baseSalary?.currency || "$";
        let salary = "";
        if (salVal && (salVal.minValue || salVal.maxValue || salVal.value)) {
          const min = salVal.minValue ? `${currency}${Number(salVal.minValue).toLocaleString()}` : "";
          const max = salVal.maxValue ? `${currency}${Number(salVal.maxValue).toLocaleString()}` : "";
          const unit = salVal.unitText ? ` / ${String(salVal.unitText).toLowerCase()}` : "";
          salary = min && max ? `${min} - ${max}${unit}` : `${min || max || `${currency}${salVal.value}`}${unit}`;
        }
        const benefits = Array.isArray(jp.jobBenefits)
          ? jp.jobBenefits.map((b) => stripHtmlToText(b)).filter(Boolean).join(", ")
          : stripHtmlToText(jp.jobBenefits || "");
        const desc = stripHtmlToText(jp.description || "");
        const quals = stripHtmlToText(jp.qualifications || "");
        const resps = stripHtmlToText(jp.responsibilities || "");
        const skills = Array.isArray(jp.skills)
          ? jp.skills.map((s) => stripHtmlToText(typeof s === "string" ? s : s?.name || "")).filter(Boolean).join(", ")
          : stripHtmlToText(jp.skills || "");

        const parts = [
          jobTitle,
          company ? `Company: ${company}` : "",
          location ? `Location: ${location}` : "",
          empType ? `Employment Type: ${empType}` : "",
          salary ? `Compensation: ${salary}` : "",
          benefits ? `Benefits:\n${benefits}` : "",
          desc,
          resps ? `Responsibilities:\n${resps}` : "",
          quals ? `Qualifications:\n${quals}` : "",
          skills ? `Skills: ${skills}` : "",
        ].filter(Boolean);

        if (parts.join("\n").length > 80) {
          return {
            title: jobTitle || title,
            text: parts.join("\n\n"),
            url: sourceUrl,
          };
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  const mainMatch =
    raw.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) ||
    raw.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    raw.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

  const bodyText = stripHtmlToText(mainMatch ? mainMatch[1] : raw);
  const headerLines = [
    title && !bodyText.startsWith(title) ? title : "",
    detectedCompany ? `Company: ${detectedCompany}` : "",
    detectedLocation ? `Location: ${detectedLocation}` : "",
  ].filter(Boolean);
  const text = headerLines.length ? `${headerLines.join("\n")}\n\n${bodyText}` : bodyText;

  return {
    title,
    text,
    url: sourceUrl,
  };
}

export function resolveOracleCloudJobApiUrl(targetUrl) {
  try {
    const parsed = new URL(String(targetUrl || "").trim());
    if (!/\.oraclecloud\.com$/i.test(parsed.hostname)) return "";
    const m = parsed.pathname.match(/\/hcmUI\/CandidateExperience\/[^/]+\/sites\/([^/]+)\/(?:job|requisitions\/preview)\/(\d+)/i);
    if (!m) return "";
    const site = encodeURIComponent(m[1]);
    const id = encodeURIComponent(m[2]);
    return `${parsed.origin}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${id}%22,siteNumber=${site}`;
  } catch {
    return "";
  }
}

export function formatOracleCloudJobResponse(payload, sourceUrl = "") {
  const item = Array.isArray(payload?.items) ? payload.items[0] : payload;
  if (!item || typeof item !== "object") return { title: "", text: "", url: sourceUrl };
  const title = stripHtmlToText(item.Title || "");
  const location = stripHtmlToText(item.PrimaryLocation || "");
  const workplace = stripHtmlToText(item.WorkplaceType || "");
  const company = stripHtmlToText(item.OrganizationName || "");
  const desc = stripHtmlToText(item.ExternalDescriptionStr || "");
  const resps = stripHtmlToText(item.ExternalResponsibilitiesStr || "");
  const quals = stripHtmlToText(item.ExternalQualificationsStr || "");
  const corp = stripHtmlToText(item.CorporateDescriptionStr || "");

  const parts = [
    title,
    company ? `Company: ${company}` : "",
    location ? `Location: ${location}` : "",
    workplace ? `Workplace Arrangement: ${workplace}` : "",
    desc,
    resps ? `Responsibilities:\n${resps}` : "",
    quals ? `Qualifications:\n${quals}` : "",
    corp ? `About Us:\n${corp}` : "",
  ].filter(Boolean);

  return {
    title,
    text: parts.join("\n\n").trim(),
    url: sourceUrl,
  };
}
