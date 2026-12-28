import { ACTION_VERBS } from "./skillsDataset.js";

function profileCorpus(profile) {
  const parts = [
    profile.headline,
    profile.summary,
    ...(profile.skills || []),
    ...(profile.experience || []).flatMap((e) => [e.title, e.company, ...(e.bullets || [])]),
    ...(profile.projects || []).flatMap((pr) => [pr.name, pr.description]),
    ...(profile.education || []).flatMap((ed) => [ed.degree, ed.school]),
    ...(profile.certifications || []),
    ...(profile.languages || []),
  ];
  return parts.join(" ").toLowerCase();
}

function hasTerm(corpus, term) {
  const t = String(term || "").trim().toLowerCase();
  if (!t) return false;
  const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9_])${escaped}($|[^a-z0-9_])`, "i").test(corpus);
}

export function scoreProfileAgainstJD(profile, jd) {
  if (!jd || !jd.rawText?.trim()) {
    return {
      total: 0,
      breakdown: { skills: 0, keywords: 0, experience: 0, ats: 0 },
      matchedSkills: [],
      missingSkills: [],
      matchedKeywords: [],
      missingKeywords: [],
      notes: ["Paste a Job Description to compute your match score."],
    };
  }

  const corpus = profileCorpus(profile);
  const profileSkillSet = new Set((profile.skills || []).map((s) => s.toLowerCase()));
  const jdSkills = jd.allSkills?.length ? jd.allSkills : [];

  const matchedSkills = [];
  const missingSkills = [];
  for (const sk of jdSkills) {
    const low = sk.toLowerCase();
    if (profileSkillSet.has(low) || hasTerm(corpus, low)) {
      matchedSkills.push(sk);
    } else {
      missingSkills.push(sk);
    }
  }

  // 1. Skills score (0..50)
  const mustSet = new Set((jd.mustHaveSkills || []).map((s) => s.toLowerCase()));
  let skillPts = 0;
  let skillMax = 0;
  for (const sk of jdSkills) {
    const w = mustSet.has(sk.toLowerCase()) ? 2 : 1;
    skillMax += w;
    if (matchedSkills.includes(sk)) skillPts += w;
  }
  const skillsScore = skillMax > 0 ? Math.round((skillPts / skillMax) * 50) : 35;

  // 2. Keywords score (0..20)
  const jdKws = jd.keywords || [];
  const matchedKeywords = jdKws.filter((k) => hasTerm(corpus, k));
  const missingKeywords = jdKws.filter((k) => !hasTerm(corpus, k));
  const keywordsScore = jdKws.length > 0 ? Math.round((matchedKeywords.length / jdKws.length) * 20) : 14;

  // 3. Experience & Impact score (0..20)
  const bullets = (profile.experience || []).flatMap((e) => e.bullets || []);
  const quantified = bullets.filter((b) => /\d+(?:%|\+|x|ms|s|k|m)?\b/i.test(b)).length;
  const actionLed = bullets.filter((b) => ACTION_VERBS.some((v) => b.toLowerCase().startsWith(v.toLowerCase()))).length;
  let expScore = 0;
  if ((profile.experience || []).length > 0) expScore += 8;
  if (bullets.length >= 3) expScore += 4;
  if (quantified >= 1) expScore += 4;
  if (actionLed >= 2) expScore += 4;

  // 4. ATS Readiness score (0..10)
  let atsScore = 0;
  if (profile.email) atsScore += 3;
  if (profile.summary && profile.summary.length >= 40) atsScore += 3;
  if ((profile.education || []).length > 0) atsScore += 2;
  if ((profile.skills || []).length >= 5) atsScore += 2;

  const total = Math.min(100, skillsScore + keywordsScore + expScore + atsScore);

  const notes = [];
  const mustMissing = missingSkills.filter((s) => mustSet.has(s.toLowerCase()));
  const prioritySkills = mustMissing.length ? mustMissing : missingSkills;
  if (prioritySkills.length > 0) {
    const roleHint = jd.title && jd.title !== "Target Role" ? ` for ${jd.title}` : "";
    notes.push(`Prioritize ${prioritySkills.slice(0, 4).join(", ")} in your skills or bullets${roleHint}.`);
  }
  if (missingKeywords.length > 0 && keywordsScore < 14) {
    notes.push(`Weave JD keywords (${missingKeywords.slice(0, 4).join(", ")}) naturally into your experience bullets.`);
  }
  if ((profile.experience || []).length === 0) {
    notes.push(
      jd.minYears
        ? `Add work experience highlighting ${jd.minYears}+ years of relevant projects and outcomes.`
        : "Add at least one experience or project role with concrete action bullets."
    );
  } else if (quantified === 0 && bullets.length > 0) {
    notes.push(`Add measurable results (%, revenue, latency, or users) to your ${bullets.length} experience bullet${bullets.length > 1 ? "s" : ""}.`);
  } else if (actionLed < Math.min(2, bullets.length)) {
    notes.push("Start experience bullets with strong action verbs (e.g. Built, Led, Designed, Improved).");
  }
  if (!profile.summary || profile.summary.length < 40) {
    const targetRef = jd.company ? `${jd.title} at ${jd.company}` : (jd.title || "this role");
    notes.push(`Write a 2–3 sentence summary tailored specifically to ${targetRef}.`);
  }
  if (!profile.email) {
    notes.push("Add your contact email in Master Profile for ATS completeness.");
  }
  if (notes.length === 0 && total >= 80) {
    notes.push(`Strong match for ${jd.title || "this role"} — review your tailored bullets and export.`);
  }

  return {
    total,
    breakdown: {
      skills: skillsScore,
      keywords: keywordsScore,
      experience: expScore,
      ats: atsScore,
    },
    matchedSkills,
    missingSkills,
    matchedKeywords,
    missingKeywords,
    notes,
  };
}
