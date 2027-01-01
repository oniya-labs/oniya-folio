import { extractSkillsFromText, findSkillEntry } from "./skillsDataset.js";

const SECTION_MAP = [
  { key: "summary", rx: /^(summary|profile|about(\s+me)?|objective|professional\s+summary)\s*:?$/i },
  { key: "strengths", rx: /^(core\s+strengths|strengths|highlights|key\s+strengths)\s*:?$/i },
  { key: "skills", rx: /^(skills|technical\s+skills|core\s+competencies|tech\s+stack|technologies)\s*:?$/i },
  { key: "experience", rx: /^(experience|work\s+experience|employment|career\s+history|professional\s+experience)\s*:?$/i },
  { key: "education", rx: /^(education|academic\s+background|academics)\s*:?$/i },
  { key: "projects", rx: /^(projects|selected\s+projects|key\s+projects|selected\s+client\s+projects).*$/i },
  { key: "certifications", rx: /^(certifications|certificates|licenses)\s*:?$/i },
  { key: "languages", rx: /^(languages)\s*:?$/i },
];

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "will", "your", "you",
  "are", "our", "all", "can", "who", "work", "team", "role", "about", "into", "using",
  "more", "than", "also", "such", "able", "must", "years", "year", "experience",
  "what", "when", "where", "which", "how", "why", "their", "them", "they", "these",
  "those", "there", "here", "without", "within", "between", "through", "during",
  "every", "each", "other", "another", "some", "many", "much", "most", "very",
  "well", "just", "only", "even", "still", "already", "currently", "being", "been",
  "was", "were", "has", "had", "does", "did", "doing", "make", "made", "making",
  "take", "taken", "taking", "give", "given", "get", "getting", "got", "run", "runs",
  "running", "hold", "know", "think", "see", "look", "want", "need", "needs",
  "use", "used", "help", "helping", "build", "built", "building", "join", "joining",
  "including", "across", "around", "under", "over", "after", "before", "while",
  "until", "unless", "because", "since", "both", "either", "neither", "not", "but",
  "one", "two", "three", "first", "new", "same", "good", "great", "best", "high",
  "people", "person", "someone", "anyone", "everyone", "something", "anything",
  "company", "position", "job", "candidates", "candidate", "applicants", "applicant",
  "employment", "equal", "opportunity", "employer", "authorization", "status",
  "united", "states", "u.s.", "usa", "inc", "llc", "corp", "https", "http", "www",
  "com", "org", "etc", "via", "per", "day", "days", "week", "weeks", "month", "months",
  "full", "time", "part", "remote", "hybrid", "location", "compensation", "salary",
  "strong", "good", "well", "including", "across", "within", "build", "building",
  "help", "make", "working", "requirements", "responsibilities", "preferred", "required",
  "ago", "open", "jobs", "apply", "hiring", "posted", "posting", "linkedin", "greenhouse",
  "lever", "click", "view", "save", "share", "report", "today", "hour", "hours",
  "minute", "minutes", "back", "sign", "login", "show", "less", "read", "positions",
  "email", "phone", "contact", "information", "application", "applications", "resume", "please",
]);

export async function extractTextFromFile(file) {
  const name = (file?.name || "").toLowerCase();
  if (name.endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    const workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
    const buf = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: buf }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const lines = [];
      let cur = [];
      let lastY = null;
      for (const it of content.items) {
        const y = it.transform?.[5];
        if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 3) {
          const joined = cur.join(" ").replace(/\s+/g, " ").trim();
          if (joined && !/^\d+\s*\/\s*\d+$/.test(joined)) lines.push(joined);
          cur = [];
        }
        if (it.str) cur.push(it.str);
        if (it.hasEOL) {
          const joined = cur.join(" ").replace(/\s+/g, " ").trim();
          if (joined && !/^\d+\s*\/\s*\d+$/.test(joined)) lines.push(joined);
          cur = [];
          lastY = null;
        } else if (y !== undefined) {
          lastY = y;
        }
      }
      if (cur.length) {
        const joined = cur.join(" ").replace(/\s+/g, " ").trim();
        if (joined && !/^\d+\s*\/\s*\d+$/.test(joined)) lines.push(joined);
      }
      pages.push(lines.join("\n"));
    }
    return pages.join("\n");
  }
  return await file.text();
}

function splitSections(lines) {
  const sections = {
    header: [],
    summary: [],
    strengths: [],
    skills: [],
    experience: [],
    education: [],
    projects: [],
    certifications: [],
    languages: [],
  };
  let cur = "header";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const matched = SECTION_MAP.find((s) => s.rx.test(line));
    if (matched) {
      cur = matched.key;
      if (cur === "projects") {
        sections.projects.push(`__GROUP__:${line}`);
      }
      continue;
    }
    sections[cur].push(line);
  }
  return sections;
}

function parseExperienceLines(lines) {
  const jobs = [];
  const dateRx = /(\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}|\b\d{4})\s*[-–—to]+\s*(present|current|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}|\b\d{4})/i;
  let cur = null;

  for (const line of lines) {
    const isBullet = /^[-•*▪◦]\s+/.test(line);
    const clean = line.replace(/^[-•*▪◦]\s+/, "").trim();
    if (!isBullet && (dateRx.test(line) || /\s[|@—–-]\s/.test(line) || !cur)) {
      const dateMatch = line.match(dateRx);
      const period = dateMatch ? dateMatch[0].trim() : "";
      const withoutDate = dateMatch
        ? line.replace(dateMatch[0], "").replace(/\(\s*\d+\s*yrs?.*?\)/i, "").trim().replace(/[|(),\s]+$/, "").trim()
        : line;
      const parts = withoutDate.split(/\s+[|@—–-]\s+|\s+at\s+/i).map((s) => s.trim()).filter(Boolean);
      cur = {
        id: `exp-${jobs.length + 1}`,
        title: parts[0] || "Role",
        company: parts[1] || "",
        period,
        bullets: [],
      };
      jobs.push(cur);
    } else if (cur && clean) {
      if (!isBullet && cur.bullets.length > 0) {
        cur.bullets[cur.bullets.length - 1] = `${cur.bullets[cur.bullets.length - 1]} ${clean}`.trim();
      } else {
        cur.bullets.push(clean);
      }
    }
  }
  return jobs;
}

function parseEducationLines(lines) {
  const items = [];
  for (const line of lines) {
    const clean = line.replace(/^[-•*▪◦]\s+/, "").trim();
    if (!clean) continue;
    const yearMatch = clean.match(/\b(19|20)\d{2}(?:\s*[-–—]\s*(?:19|20)\d{2})?\b/);
    const period = yearMatch ? yearMatch[0] : "";
    const body = (yearMatch ? clean.replace(yearMatch[0], "") : clean).replace(/[,|()\s]+$/g, "").trim();
    const uniMatch = body.match(/^(.*?)[,|—–-]\s*([^,|—–-]*(?:university|college|institute|school|academy|polytechnic)[^,|—–-]*)$/i);
    let degree = body;
    let school = "";
    if (uniMatch) {
      degree = uniMatch[1].replace(/,\s*$/, "").trim();
      school = uniMatch[2].replace(/,\s*$/, "").trim();
    } else {
      const parts = body.split(/\s+[|—–-]\s+|,\s+/).map((s) => s.trim()).filter(Boolean);
      degree = parts[0] || clean;
      school = parts.slice(1).join(", ");
    }
    items.push({
      id: `edu-${items.length + 1}`,
      degree,
      school,
      period,
    });
  }
  return items;
}

function parseProjectLines(lines) {
  const items = [];
  let currentGroup = "Selected Projects";
  for (const raw of lines) {
    if (raw.startsWith("__GROUP__:")) {
      currentGroup = raw.slice("__GROUP__:".length).replace(/:$/, "").trim() || "Selected Projects";
      continue;
    }
    const isBullet = /^[-•*▪◦]\s+/.test(raw);
    const clean = raw.replace(/^[-•*▪◦]\s+/, "").trim();
    if (!clean) continue;
    if (isBullet) {
      const colonIdx = clean.indexOf(":");
      if (colonIdx > 0 && colonIdx < 130) {
        items.push({
          id: `proj-${items.length + 1}`,
          group: currentGroup,
          name: clean.slice(0, colonIdx).trim(),
          description: clean.slice(colonIdx + 1).trim(),
        });
      } else {
        items.push({
          id: `proj-${items.length + 1}`,
          group: currentGroup,
          name: clean,
          description: "",
        });
      }
    } else if (items.length > 0) {
      const prev = items[items.length - 1];
      if (prev.description) {
        prev.description = `${prev.description} ${clean}`.trim();
      } else {
        prev.name = `${prev.name} ${clean}`.trim();
      }
    }
  }
  return items;
}

export function formatSkillLabel(raw) {
  const s = String(raw || "").replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9+#.]+$/g, "").trim();
  if (!s) return "";
  const entry = findSkillEntry(s);
  if (entry?.name) return entry.name;
  // Title-case words that are all-lowercase while preserving acronyms/mixed-case (PWA, Node.js, OpenAI)
  return s
    .split(/\s+/)
    .map((w, idx) => {
      if (/[A-Z]/.test(w)) return w;
      if (/^(cms|api|ui|ux|qa|ci|cd|ml|ai|db|sql|aws|gcp|sdk|cli|seo|crm|erp|b2b|b2c|saas|llm|pwa|mcp|ssr)$/i.test(w)) {
        return w.toUpperCase();
      }
      if (idx > 0 && /^(and|or|of|the|in|for|with|to)$/i.test(w)) return w.toLowerCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ");
}

export function parseResumeText(rawText) {
  const text = String(rawText || "").replace(/\r\n/g, "\n");
  // If JSON profile dropped, accept directly
  if (text.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object" && ("name" in parsed || "skills" in parsed)) {
        return normalizeProfile(parsed);
      }
    } catch {
      // fall through to text parser
    }
  }

  const lines = text.split("\n");
  const sections = splitSections(lines);
  const fullHeader = sections.header.join(" ");

  const email = (text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/) || [""])[0];
  const phone = (text.match(/(?:\+?\d[\d\s\-()]{7,}\d)/) || [""])[0].trim();
  const links = Array.from(
    new Set(
      (text.match(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in\/|github\.com\/)[a-zA-Z0-9._-]+/gi) || [])
        .map((l) => l.replace(/[.,;]+$/, ""))
    )
  );

  const firstHeaderLine = (sections.header[0] || "").replace(/[|•].*$/, "").trim();
  const name = firstHeaderLine && !firstHeaderLine.includes("@") ? firstHeaderLine : "";
  const headline = (sections.header[1] && !sections.header[1].includes("@") && !/\d{4}/.test(sections.header[1]))
    ? sections.header[1].trim()
    : "";

  const headerMeta = sections.header.slice(headline ? 2 : 1).join(" · ");
  const locCandidate = headerMeta
    .split(/[·|]+/)
    .map((s) => s.trim())
    .find((s) => s && !s.includes("@") && !/github\.com|linkedin\.com/i.test(s) && !/\+?\d[\d\s-]{6,}/.test(s) && s !== headline && /,/.test(s)) || "";
  const location = locCandidate.replace(/\s*\([^)]*\)\s*/g, "").trim();

  // Merge wrapped lines in Technical Skills before splitting on commas
  const mergedSkillLines = [];
  for (const rawLine of sections.skills) {
    const isBulleted = /^[-•*▪◦]\s+/.test(rawLine) || /^[a-zA-Z\s&/]+:\s*/.test(rawLine);
    const cleanedLine = rawLine.replace(/^[-•*▪◦]\s*/, "").replace(/^[a-zA-Z\s&/]+:\s*/, "").trim();
    if (!cleanedLine) continue;
    if (isBulleted || mergedSkillLines.length === 0) {
      mergedSkillLines.push(cleanedLine);
    } else {
      mergedSkillLines[mergedSkillLines.length - 1] = `${mergedSkillLines[mergedSkillLines.length - 1]} ${cleanedLine}`;
    }
  }

  const explicitSkills = mergedSkillLines
    .join(", ")
    .split(/[,|•;/]+/)
    .map(formatSkillLabel)
    .filter((s) => s.length >= 2 && s.length <= 40 && !/^(skills|technical|tools|languages|frameworks|systems|practice|apps|etc)$/i.test(s));
  const detectedSkills = extractSkillsFromText(text);
  const seenSkills = new Set();
  const skills = [];
  for (const sk of [...explicitSkills, ...detectedSkills]) {
    const k = sk.toLowerCase();
    if (!seenSkills.has(k)) {
      seenSkills.add(k);
      skills.push(sk);
    }
  }

  const certifications = sections.certifications
    .map((c) => c.replace(/^[-•*▪◦]\s+/, "").trim())
    .filter(Boolean);

  const languages = sections.languages
    .join(", ")
    .split(/[,|•;/]+/)
    .map((l) => l.replace(/^[-•*▪◦]\s+/, "").trim())
    .filter(Boolean);

  return normalizeProfile({
    name,
    headline,
    email,
    phone,
    location,
    links,
    summary: sections.summary.join(" "),
    skills,
    experience: parseExperienceLines(sections.experience),
    projects: parseProjectLines(sections.projects),
    education: parseEducationLines(sections.education),
    certifications,
    languages,
    rawText: text,
  });
}

export function normalizeProfile(p = {}) {
  return {
    name: String(p.name || ""),
    headline: String(p.headline || ""),
    email: String(p.email || ""),
    phone: String(p.phone || ""),
    location: String(p.location || ""),
    note: String(p.note || ""),
    photo: String(p.photo || ""),
    links: Array.isArray(p.links) ? p.links : [],
    summary: String(p.summary || ""),
    skills: Array.isArray(p.skills) ? Array.from(new Set(p.skills.map((s) => String(s).trim()).filter(Boolean))) : [],
    experience: Array.isArray(p.experience) ? p.experience.map((e, i) => ({
      id: e.id || `exp-${i + 1}`,
      title: String(e.title || "Role"),
      company: String(e.company || ""),
      period: String(e.period || ""),
      bullets: Array.isArray(e.bullets) ? e.bullets.map((b) => String(b).trim()).filter(Boolean) : [],
      note: String(e.note || ""),
    })) : [],
    projects: Array.isArray(p.projects) ? p.projects.map((pr, i) => ({
      id: pr.id || `proj-${i + 1}`,
      group: String(pr.group || "Selected Projects"),
      name: String(pr.name || ""),
      description: String(pr.description || ""),
    })) : [],
    education: Array.isArray(p.education) ? p.education.map((ed, i) => ({
      id: ed.id || `edu-${i + 1}`,
      degree: String(ed.degree || ""),
      school: String(ed.school || ""),
      period: String(ed.period || ""),
    })) : [],
    certifications: Array.isArray(p.certifications) ? p.certifications.map((c) => String(c).trim()).filter(Boolean) : [],
    languages: Array.isArray(p.languages) ? p.languages.map((l) => String(l).trim()).filter(Boolean) : [],
    rawText: String(p.rawText || ""),
  };
}

const KEYWORD_NOISE = new Set([
  "believe", "support", "supportive", "learning", "problems", "problem", "customers", "customer",
  "interview", "interviews", "talent", "mins", "min", "package", "compensation", "salary",
  "salaries", "midpoint", "minimum", "maximum", "annual", "stipends", "benefits", "holiday",
  "holidays", "recruiter", "recruiters", "applying", "apply", "application", "applications",
  "hiring", "scam", "scams", "verified", "employee", "employees", "employer", "equal",
  "opportunity", "diverse", "diversity", "inclusive", "welcome", "committed", "accommodation",
  "people", "person", "future", "lives", "easier", "life", "harmony", "humble", "shit",
  "team", "teams", "company", "role", "roles", "position", "candidate", "candidates",
  "ability", "multiple", "ensure", "real", "small", "help", "drive", "grow", "growing",
  "level", "levels", "range", "part", "well", "high", "strong", "great", "good", "new",
  "including", "across", "within", "through", "every", "other", "such", "both", "also",
  "only", "many", "much", "more", "most", "some", "each", "very", "just", "even", "here",
  "there", "where", "when", "what", "which", "while", "used", "using", "make", "makes",
  "made", "work", "working", "works", "worked", "take", "keep", "come", "comes", "way",
  "time", "times", "year", "years", "day", "daily", "next", "first", "best", "better",
  "own", "self", "world", "entrepreneurs", "businesses", "business", "industry", "billion",
  "january", "december", "happy", "please", "note", "forward", "message", "email", "link",
  "linkedin", "canada", "usa", "toronto", "vancouver", "edmonton", "ontario", "location",
  "hub", "cities", "city", "open", "based", "stage", "process", "expected", "expect",
  "around", "below", "above", "total", "base", "equity", "rewards", "savings", "matching",
  "extended", "health", "premiums", "body", "mind", "coach", "coaching", "programs", "program",
  "career", "careers", "goals", "goal", "unique", "leave", "impact", "group", "questions",
  "information", "ideas", "perspectives", "mindset", "enthusiasm", "initiative", "resources",
  "tutorials", "hackathons", "buddies", "onboarding", "continuous", "dedicated", "manager",
  "managers", "leaders", "leader", "curiosity", "craft", "sense", "need", "needs", "want",
  "out", "off", "back", "successful", "growth", "environment", "opportunities", "opportunity",
  "members", "member", "develop", "developing", "passionate", "passion", "creative", "real-world",
  "bring", "fulfill", "another", "build", "building", "built", "solve", "solving", "million",
  "millions", "facing", "influence", "already", "always", "never", "without", "beyond", "core",
  "several", "enough", "least", "though", "whether", "actually", "really", "especially",
  "typically", "reserved", "broad", "fair", "transparent", "friendly", "healthy", "harmonious",
]);

export function extractTopKeywords(text, limit = 18, excludeWords = []) {
  const counts = new Map();
  const extraExclude = new Set(excludeWords.map((w) => String(w || "").toLowerCase().trim()).filter(Boolean));
  const cleanedText = String(text || "")
    .replace(/\bhttps?:\/\/\S+/gi, " ")
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, " ")
    .replace(/\bwww\.[\w.-]+\.[a-z]{2,}\b/gi, " ")
    .replace(/\n(?:Hiring Process|Compensation|What you can expect|Applying to [^\n]+)\s*:[\s\S]*$/i, "");
  const words = cleanedText.toLowerCase().match(/[a-z][a-z0-9+#-]{2,}/g) || [];
  for (const raw of words) {
    const w = raw.replace(/[.-]+$/, "");
    if (w.length < 3 || STOP_WORDS.has(w) || KEYWORD_NOISE.has(w) || extraExclude.has(w)) continue;
    if (Array.from(extraExclude).some((ex) => ex.length >= 4 && w.includes(ex))) continue;
    if (/^\d+$/.test(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

const NOISE_SKILL_WORDS = new Set([
  "when", "where", "what", "which", "who", "how", "why", "like", "such", "some", "many",
  "much", "very", "most", "more", "other", "another", "their", "them", "they", "these",
  "those", "there", "here", "into", "onto", "upon", "from", "with", "without", "between",
  "among", "about", "after", "before", "during", "while", "until", "unless", "counts",
  "actually", "building", "leaning", "including", "related", "strong", "solid", "good",
  "great", "excellent", "proven", "hands-on", "familiarity", "understanding", "ability",
  "knowledge", "proficiency", "experience", "skills", "tools", "using", "used", "work",
  "working", "team", "teams", "company", "role", "position", "candidate", "ideal",
]);

function isLikelySkillToken(token) {
  if (!token || token.length < 2 || token.length > 28) return false;
  if (STOP_WORDS.has(token.toLowerCase())) return false;
  const words = token.toLowerCase().split(/\s+/);
  if (words.length > 3) return false;
  if (words.some((w) => NOISE_SKILL_WORDS.has(w) || STOP_WORDS.has(w))) return false;
  if (words.length === 1 && /^[a-z]+$/.test(token) && token.length > 16) return false;
  return true;
}

const BENEFIT_CUES = [
  { label: "Health / Medical", rx: /\b(health\s+insurance|medical|dental|vision|healthcare)\b/i },
  { label: "401(k) / Retirement", rx: /\b(401\s*\(?k\)?|retirement\s+plan|pension|matching)\b/i },
  { label: "Equity / Stock", rx: /\b(equity|stock\s+options|rsu|rsus|espp)\b/i },
  { label: "Paid Time Off (PTO)", rx: /\b(unlimited\s+pto|pto|paid\s+time\s+off|vacation|paid\s+holidays)\b/i },
  { label: "Parental Leave", rx: /\b(parental\s+leave|maternity|paternity|family\s+leave)\b/i },
  { label: "Remote / Home Office Stipend", rx: /\b(home\s+office|wfh\s+stipend|equipment\s+stipend|remote\s+stipend)\b/i },
  { label: "Learning & Development", rx: /\b(learning\s+(?:&|and)\s+development|education\s+stipend|tuition|conference\s+budget)\b/i },
  { label: "Wellness / Gym", rx: /\b(wellness\s+stipend|gym|mental\s+health|fitness)\b/i },
  { label: "Bonus / Performance Pay", rx: /\b(annual\s+bonus|performance\s+bonus|sign-on\s+bonus|ote)\b/i },
];

function extractSectionBlock(lines, headerRx, maxLines = 6) {
  const idx = lines.findIndex((l) => headerRx.test(l));
  if (idx < 0) return [];
  const out = [];
  for (let i = idx + 1; i < lines.length && out.length < maxLines; i++) {
    const line = lines[i];
    if (/^(responsibilities|requirements|qualifications|what\s+you|who\s+you|skills|benefits|perks|compensation|salary|about\s+the\s+role|preferred|nice\s+to\s+have)\b[:\s]*$/i.test(line)) {
      break;
    }
    out.push(line);
  }
  return out;
}

function titleFromJobUrl(sourceUrl) {
  if (!sourceUrl) return "";
  try {
    const parsed = new URL(String(sourceUrl).trim());
    const segments = parsed.pathname
      .split("/")
      .map((s) => decodeURIComponent(s).trim())
      .filter(Boolean);
    const IGNORED = /^(jobdetail|jobs?|careers?|positions?|openings?|apply|view|detail|details|en[-_]?us|en|en[-_]?ca|en[-_]?gb|\d+)$/i;
    const candidate = [...segments].reverse().find((seg) => !IGNORED.test(seg) && /[a-zA-Z]{2,}/.test(seg) && /[-_\s]/.test(seg));
    if (!candidate) return "";
    return candidate
      .replace(/\.(html?|php|aspx?)$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  } catch {
    return "";
  }
}

function stripLineMarkdown(line) {
  return String(line || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^\*{2,}|\*{2,}$/g, "")
    .replace(/^_{2,}|_{2,}$/g, "")
    .trim();
}

function companyFromJobUrl(sourceUrl) {
  if (!sourceUrl) return "";
  try {
    const { hostname, pathname } = new URL(String(sourceUrl).trim());
    const host = hostname.toLowerCase();
    const parts = pathname.split("/").filter(Boolean);
    if (/(?:^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com)$/i.test(host) && parts[0]) {
      return parts[0].replace(/[-_]+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
    }
    const labels = host.replace(/^www\./, "").split(".");
    const careerSub = labels[0];
    if (/^(careers?|jobs?|talent|recruiting|apply)$/i.test(careerSub) && labels.length >= 3) {
      return labels[1].replace(/[-_]+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
    }
    return "";
  } catch {
    return "";
  }
}

function companyLogoFromUrlOrName(sourceUrl, company) {
  let domain = "";
  if (sourceUrl) {
    try {
      const host = new URL(String(sourceUrl).trim()).hostname.toLowerCase().replace(/^www\./, "");
      const isAts = /(?:^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|myworkdayjobs\.com|icims\.com|smartrecruiters\.com|jobvite\.com|oraclecloud\.com|taleo\.net)$/i.test(host);
      if (!isAts) {
        const labels = host.split(".");
        domain = (/^(careers?|jobs?|talent|recruiting|apply)$/i.test(labels[0]) && labels.length >= 3)
          ? labels.slice(1).join(".")
          : host;
      } else {
        const atsSlug = companyFromJobUrl(sourceUrl);
        if (atsSlug) domain = `${atsSlug.toLowerCase().replace(/[^a-z0-9]+/g, "")}.com`;
      }
    } catch {
      // ignore invalid URL
    }
  }
  if (!domain && company) {
    const cleaned = String(company)
      .replace(/\b(inc|llc|ltd|corp|corporation|company|co|technologies|group)\.?\b/gi, "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    if (cleaned.length >= 2) domain = `${cleaned}.com`;
  }
  return domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64` : "";
}

export function parseJobDescription(rawText, sourceUrl = "") {
  const text = String(rawText || "").replace(/\r\n/g, "\n");
  const lines = text.split("\n").map(stripLineMarkdown).filter(Boolean);
  const explicitTitleLine = lines.find((l) => /^(job\s+title|role|position|title)\s*:/i.test(l));
  const META_LINE_RX = /^(location|country|state\/province(?:\/city)?|state|province|city|business\s+unit|time\s+type|employment\s+type|work(?:place)?\s+arrangement|department|team|requisition|req\s*id|job\s*id|posted|date|salary|compensation|benefits|hybrid|remote|on-?site|full-?time|part-?time)\b(?:\s*:|$)/i;
  const SECTION_HEADER_RX = /^(description\s*(?:&|and)\s*requirements|job\s+description|who\s+we\s+are|about\s+(?:us|the\s+(?:role|company|team))|responsibilities|key\s+responsibilities|requirements|minimum\s+qualifications|preferred\s+qualifications|qualifications|what\s+you(?:'ll|\s+will)\s+do|what\s+we(?:'re|\s+are)\s+looking\s+for|skills(?:\s*(?:&|and)\s*experience)?|perks(?:\s*(?:&|and)\s*benefits)?|overview|summary|a\s+day\s+in\s+the\s+life|must\s+haves?|nice\s+to\s+haves?|compensation(?:\s*(?:&|and)\s*benefits)?)\s*:?$/i;
  const candidateTitleLine = lines.slice(0, 6).find((l) => (
    !META_LINE_RX.test(l)
    && !SECTION_HEADER_RX.test(l)
    && !/^[•\-*]/.test(l)
    && !/[.!?:]$/.test(l)
    && !/^[a-z]/.test(l)
    && l.length <= 100
  ));
  let title = explicitTitleLine
    ? explicitTitleLine.replace(/^(job\s+title|role|position|title)\s*:\s*/i, "").trim()
    : (candidateTitleLine || titleFromJobUrl(sourceUrl) || "Target Role");

  const companyLine = lines.find((l) => /^(company|organization|employer)\s*:/i.test(l));
  let company = companyLine ? companyLine.replace(/^(company|organization|employer)\s*:\s*/i, "").trim() : "";
  let parsedLocationFromTitle = "";
  if (lines[0]) {
    const hiringMatch = lines[0].match(/^(.+?)\s+hiring\s+(.+?)(?:\s+in\s+([^|]+?))?(?:\s*\|\s*LinkedIn(?:\s+Jobs)?)?$/i);
    const liAtMatch = !hiringMatch
      ? lines[0].match(/^(.+?)\s+at\s+([^—–|\n]+?)(?:\s+[—–]\s+([^|\n]+?))?(?:\s*\|\s*LinkedIn(?:\s+Jobs)?)$/i)
        || lines[0].match(/^(.+?)\s+at\s+([^—–|\n]+?)\s+[—–]\s+([^|\n]+?)$/i)
      : null;
    if (hiringMatch) {
      if (!company) company = hiringMatch[1].trim();
      title = hiringMatch[2].trim();
      if (hiringMatch[3]) parsedLocationFromTitle = hiringMatch[3].trim();
    } else if (liAtMatch) {
      title = liAtMatch[1].trim();
      if (!company) company = liAtMatch[2].trim();
      if (liAtMatch[3]) parsedLocationFromTitle = liAtMatch[3].trim();
    } else if (!company && !META_LINE_RX.test(lines[0])) {
      const atMatch = lines[0].match(/\bat\s+([A-Z][A-Za-z0-9&.\- ]{1,40})$/);
      if (atMatch) company = atMatch[1].trim();
    }
  }
  title = title.replace(/\s*\|\s*LinkedIn(?:\s+Jobs)?\s*$/i, "").trim();

  const locationLine = lines.find((l) => /^location\s*:/i.test(l));
  let location = (locationLine ? locationLine.replace(/^location\s*:\s*/i, "").trim() : "") || parsedLocationFromTitle;
  if (location) {
    const nextKey = "(?=\\s+(?:City|State\\/Province(?:\\/City)?|Country|Business\\s+Unit|Time\\s+Type|Employment\\s+Type|Work(?:place)?\\s+Arrangement|Department|Job\\s*ID)\\s*:|$)";
    const cityM = location.match(new RegExp(`(?:^|\\s)City\\s*:\\s*([^:]+?)${nextKey}`, "i"));
    const provM = location.match(new RegExp(`(?:^|\\s)State\\/Province(?:\\/City)?\\s*:\\s*([^:]+?)${nextKey}`, "i"));
    const countryM = location.match(new RegExp(`^([^:]+?)${nextKey}`, "i"));
    if (cityM || provM) {
      location = [cityM?.[1]?.trim(), provM?.[1]?.trim(), countryM?.[1]?.trim()].filter(Boolean).join(", ");
    } else {
      location = location.replace(/\s+(?:Business Unit|Time Type|Work(?:place)? Arrangement|Job ID|Department)\s*:.*$/i, "").trim();
      const cityLine = lines.find((l) => /^city\s*:/i.test(l));
      const provLine = lines.find((l) => /^state\/province(?:\/city)?\s*:/i.test(l));
      const cityVal = cityLine ? cityLine.replace(/^city\s*:\s*/i, "").trim() : "";
      const provVal = provLine ? provLine.replace(/^state\/province(?:\/city)?\s*:\s*/i, "").trim() : "";
      if (cityVal || provVal) {
        location = [cityVal, provVal, location].filter(Boolean).join(", ");
      }
    }
  }
  if (!location) {
    const locMatch = text.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?,\s*(?:[A-Z]{2}|USA|UK|Canada|Remote))\b/);
    if (locMatch) location = locMatch[1].trim();
  }
  location = location.replace(/\s*,\s*/g, ", ").replace(/\s{2,}/g, " ").trim();

  let workMode = "";
  if (/\bremote\b/i.test(text) && /\bhybrid\b/i.test(text)) workMode = "Hybrid / Remote";
  else if (/\bremote\b/i.test(text)) workMode = "Remote";
  else if (/\bhybrid\b/i.test(text)) workMode = "Hybrid";
  else if (/\b(on-?site|in-?office|in\s+person)\b/i.test(text)) workMode = "On-site";

  const empLine = lines.find((l) => /^employment\s+type\s*:/i.test(l));
  let employmentType = empLine ? empLine.replace(/^employment\s+type\s*:\s*/i, "").trim() : "";
  if (!employmentType) {
    const empMatch = text.match(/\b(full-?time|part-?time|contract|internship|freelance)\b/i);
    if (empMatch) employmentType = empMatch[1];
  }
  if (/^full[\s_-]*time$/i.test(employmentType)) employmentType = "Full-time";
  else if (/^part[\s_-]*time$/i.test(employmentType)) employmentType = "Part-time";

  // Company profile / About summary (trimmed cleanly at sentence/word boundary)
  const aboutLines = extractSectionBlock(
    lines,
    /^(about\s+(?:us|the\s+company|the\s+role|[a-z0-9&.\- ]+)|who\s+we\s+are|company\s+overview)\s*:?$/i,
    4
  );
  let companyProfile = aboutLines.join(" ").trim();
  if (!company && companyProfile) {
    const aboutCo = companyProfile.match(/^([A-Za-z0-9&.\-]{2,30})\s+is\s+(?:an?|the)\b/);
    if (aboutCo && !/^(this|our|the|we|it|there)$/i.test(aboutCo[1])) {
      company = aboutCo[1].replace(/^[a-z]/, (c) => c.toUpperCase());
    }
  }
  if (!company) {
    company = companyFromJobUrl(sourceUrl);
  }
  if (companyProfile.length > 320) {
    const slice = companyProfile.slice(0, 320);
    const lastPeriod = slice.lastIndexOf(". ");
    companyProfile = lastPeriod > 140
      ? slice.slice(0, lastPeriod + 1)
      : slice.replace(/\s+\S*$/, "") + "...";
  }

  // Compensation extraction
  const compLine = lines.find((l) => /^(compensation|salary|pay|ote)\s*:/i.test(l));
  let compensation = compLine ? compLine.replace(/^(compensation|salary|pay|ote)\s*:\s*/i, "").trim() : "";
  if (!compensation) {
    const minMaxRange = text.match(/\bminimum\b[^.\n]{0,40}?([$£€]\s?\d{2,3}(?:,\d{3}|\.\d+)?k?)[^.\n]{0,90}?\bmaximum\b[^.\n]{0,40}?([$£€]?\s?\d{2,3}(?:,\d{3}|\.\d+)?k?)/i);
    const betweenRange = text.match(/\bbetween\s+([$£€]\s?\d{2,3}(?:,\d{3}|\.\d+)?k?)\s+and\s+([$£€]?\s?\d{2,3}(?:,\d{3}|\.\d+)?k?)/i);
    const moneyRange = text.match(/([$£€]\s?\d{2,3}(?:,\d{3}|\.\d+)?k?\s*(?:-|–|to)\s*[$£€]?\s?\d{2,3}(?:,\d{3}|\.\d+)?k?(?:\s*(?:\/|per)\s*(?:year|yr|annum|hour|hr|month))?)/i);
    const singleMoney =
      text.match(/(?:salary|compensation|pay|base|ote|remuneration|hourly|annually|annual|wage|stipend|bonus)\b[^.\n]{0,40}?([$£€]\s?\d{2,3}(?:,\d{3})+k?(?:\s*\+)?(?:\s*(?:\/|per)\s*(?:year|yr|annum|hour|hr|month))?)/i)
      || text.match(/([$£€]\s?\d{2,3}(?:,\d{3})+k?(?:\s*\+)?\s*(?:\/|per)\s*(?:year|yr|annum|hour|hr|month))/i);
    if (minMaxRange) compensation = `${minMaxRange[1].trim()} - ${minMaxRange[2].trim()}`;
    else if (betweenRange) compensation = `${betweenRange[1].trim()} - ${betweenRange[2].trim()}`;
    else if (moneyRange) compensation = moneyRange[1].replace(/\s+/g, " ").trim();
    else if (singleMoney) compensation = singleMoney[1].replace(/\s+/g, " ").trim();
  }

  // Benefits extraction
  const benefitSection = extractSectionBlock(lines, /^(benefits|perks|what\s+we\s+offer|compensation\s*(?:&|and)\s*benefits)\s*:?$/i, 8);
  const benefits = [];
  const seenBenefits = new Set();
  for (const b of benefitSection) {
    const cleaned = b.replace(/^[-•*▪◦]\s+/, "").trim();
    if (cleaned && cleaned.length <= 90 && !seenBenefits.has(cleaned.toLowerCase())) {
      seenBenefits.add(cleaned.toLowerCase());
      benefits.push(cleaned);
    }
  }
  for (const cue of BENEFIT_CUES) {
    if (cue.rx.test(text) && !seenBenefits.has(cue.label.toLowerCase())) {
      seenBenefits.add(cue.label.toLowerCase());
      benefits.push(cue.label);
    }
  }

  // Split nice-to-have / preferred section if present
  const prefIdx = lines.findIndex((l) => /^(preferred|nice\s+to\s+have|bonus|plus)\b/i.test(l));
  const mustText = prefIdx > 0 ? lines.slice(0, prefIdx).join("\n") : text;
  const niceText = prefIdx > 0 ? lines.slice(prefIdx).join("\n") : "";

  const mustHaveSkills = extractSkillsFromText(mustText);
  const niceToHaveSkills = extractSkillsFromText(niceText).filter((s) => !mustHaveSkills.includes(s));

  // Extract structured skill lists from explicit skill/stack cues and normalize via taxonomy
  const listCueRx = /(?:skills|tech\s+stack|technologies|stack|proficiency\s+in)\s*[:\-]\s*([^\n.]+)/gi;
  const seenLow = new Set([...mustHaveSkills, ...niceToHaveSkills].map((s) => s.toLowerCase()));
  let m;
  while ((m = listCueRx.exec(text)) !== null) {
    for (const part of m[1].split(/[,/|•;]+|\band\b|\bor\b/i)) {
      const cleaned = part.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9+#.]+$/g, "").trim();
      const canonical = findSkillEntry(cleaned)?.name || cleaned;
      if (!isLikelySkillToken(canonical)) continue;
      if (!seenLow.has(canonical.toLowerCase())) {
        seenLow.add(canonical.toLowerCase());
        mustHaveSkills.push(canonical);
      }
    }
  }
  const allSkills = Array.from(new Set([...mustHaveSkills, ...niceToHaveSkills]));

  // Experience, seniority & education requirements
  const yrsMatch = text.match(/(?:at\s+least|minimum(?:\s+of)?|requires?)?\s*(\d+)\+?\s*(?:to|-|–)?\s*\d*\s*(?:years?|yrs?)\s+(?:of\s+)?(?:[\w\s]{0,20}\s+)?experience/i);
  const minYears = yrsMatch ? Number(yrsMatch[1]) : 0;

  let seniority = "";
  if (/\b(staff|principal|distinguished)\b/i.test(title)) seniority = "Staff / Principal";
  else if (/\b(lead|manager|head|director)\b/i.test(title)) seniority = "Lead / Management";
  else if (/\b(senior|sr\.?)\b/i.test(title)) seniority = "Senior";
  else if (/\b(junior|jr\.?|entry[\s-]level|associate)\b/i.test(title)) seniority = "Entry / Junior";
  else if (/\b(intern|internship)\b/i.test(title)) seniority = "Intern";
  else if (minYears >= 5) seniority = "Senior";
  else if (minYears >= 2) seniority = "Mid-Level";

  const eduMatch = text.match(/\b((?:bachelor|master|ph\.?d|bs|ms|ba|mba)(?:'s)?\s+(?:degree\s+)?(?:in\s+[a-zA-Z\s,&]{3,40})?)/i);
  const educationReq = eduMatch ? eduMatch[1].replace(/\s+/g, " ").trim() : "";

  const reqLines = extractSectionBlock(lines, /^(requirements|qualifications|what\s+we(?:'re|\s+are)\s+looking\s+for|minimum\s+qualifications)\s*:?$/i, 8);
  const requirements = reqLines
    .map((l) => l.replace(/^[-•*▪◦]\s+/, "").trim())
    .filter(Boolean);

  const responsibilities = lines
    .filter((l) => /^[-•*▪◦]\s+/.test(l))
    .map((l) => l.replace(/^[-•*▪◦]\s+/, "").trim())
    .slice(0, 12);

  return {
    title,
    company,
    companyLogoUrl: companyLogoFromUrlOrName(sourceUrl, company),
    location,
    workMode,
    employmentType,
    companyProfile,
    compensation,
    benefits: benefits.slice(0, 10),
    mustHaveSkills,
    niceToHaveSkills,
    allSkills,
    minYears,
    seniority,
    educationReq,
    requirements,
    keywords: extractTopKeywords(text, 18, company ? company.toLowerCase().split(/\s+/) : []),
    responsibilities,
    rawText: text,
  };
}
