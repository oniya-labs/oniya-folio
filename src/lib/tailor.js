import { generateGuidedBullet, groupSkillsByCategory } from "./skillsDataset.js";
import { normalizeProfile } from "./parser.js";
import { scoreProfileAgainstJD } from "./scorer.js";

/**
 * Tailors a master profile for a specific Job Description without fabricating fake roles or degrees.
 * Supports deterministic dataset/template tailoring or an optional Mink 0.5B + LoRA bullet/summary polisher.
 */
export async function tailorProfile(masterProfile, jd, options = {}) {
  const {
    selectedSkills = [],
    skillRoleMap = {},
    extraNotes = "",
    targetTitle = "",
    mode = "dataset",
    rewriteBulletFn = null,
    rewriteSummaryFn = null,
  } = options;

  const base = normalizeProfile(masterProfile);
  const beforeScore = scoreProfileAgainstJD(base, jd);

  // 1. Merge selected JD skills and prioritize JD-matched skills first
  const jdSet = new Set((jd?.allSkills || []).map((s) => s.toLowerCase()));
  const mergedSkills = Array.from(new Set([...base.skills, ...selectedSkills]));
  const prioritizedSkills = [
    ...mergedSkills.filter((s) => jdSet.has(s.toLowerCase())),
    ...mergedSkills.filter((s) => !jdSet.has(s.toLowerCase())),
  ];

  // 2. Reorder bullets in each job by JD keyword/skill relevance and weave in newly selected skills
  const jdTerms = Array.from(new Set([
    ...(jd?.allSkills || []).map((s) => s.toLowerCase()),
    ...(jd?.keywords || []).map((k) => k.toLowerCase()),
  ]));

  const relevance = (text) => {
    const low = text.toLowerCase();
    return jdTerms.reduce((acc, term) => acc + (low.includes(term) ? 1 : 0), 0);
  };

  const ROLE_LEAD_VERBS = ["Applied", "Leveraged", "Utilized", "Delivered with"];
  const formatSkillList = (items) => {
    if (items.length <= 1) return items[0] || "";
    if (items.length === 2) return `${items[0]} and ${items[1]}`;
    return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
  };

  const addedBullets = [];
  const tailoredExp = base.experience.map((job) => ({
    ...job,
    bullets: [...job.bullets].sort((a, b) => relevance(b) - relevance(a)),
  }));

  if (tailoredExp.length > 0 && selectedSkills.length > 0) {
    const roleSkillBuckets = new Map();
    let autoIdx = 0;

    for (const sk of selectedSkills) {
      const rawPref = skillRoleMap[sk];
      const prefList = Array.isArray(rawPref)
        ? rawPref
        : rawPref && rawPref !== "auto"
          ? [rawPref]
          : [];

      if (prefList.includes("skills-only")) continue;

      let targetJobs = prefList.length
        ? tailoredExp.filter((j) => prefList.includes(j.id))
        : [];

      if (targetJobs.length === 0) {
        targetJobs = [tailoredExp[autoIdx % tailoredExp.length]];
        autoIdx++;
      }

      for (const targetJob of targetJobs) {
        const existingJoined = targetJob.bullets.join(" ").toLowerCase();
        if (!existingJoined.includes(sk.toLowerCase())) {
          if (!roleSkillBuckets.has(targetJob.id)) roleSkillBuckets.set(targetJob.id, []);
          const bucket = roleSkillBuckets.get(targetJob.id);
          if (!bucket.includes(sk)) bucket.push(sk);
        }
      }
    }

    tailoredExp.forEach((job, idx) => {
      const skillsForRole = roleSkillBuckets.get(job.id);
      if (!skillsForRole?.length) return;
      const verb = ROLE_LEAD_VERBS[idx % ROLE_LEAD_VERBS.length];
      const roleContext = job.company
        ? `at ${job.company}`
        : job.title
          ? `as ${job.title}`
          : "in production delivery";
      const noteSuffix = extraNotes.trim() ? ` (${extraNotes.trim().replace(/\.$/, "")})` : "";
      const sentence = `${verb} ${formatSkillList(skillsForRole)} ${roleContext}${noteSuffix}.`;
      job.bullets.push(sentence);
      addedBullets.push({ skill: skillsForRole.join(", "), roleId: job.id, bullet: sentence });
    });
  }

  let summary = base.summary;
  const roleLabel = targetTitle.trim() || jd?.title || base.headline;
  const focusSkills = selectedSkills.length
    ? selectedSkills
    : prioritizedSkills.filter((s) => jdSet.has(s.toLowerCase())).slice(0, 5);

  if (mode === "mink-lora" && typeof rewriteSummaryFn === "function") {
    try {
      const polished = await rewriteSummaryFn({ summary: base.summary, roleLabel, skills: prioritizedSkills.slice(0, 6), extraNotes });
      if (polished && polished.trim().length > 20) summary = polished.trim();
    } catch {
      // deterministic fallback below
    }
  }
  if (!summary || summary === base.summary) {
    const notePart = extraNotes.trim() ? ` ${extraNotes.trim().replace(/\.?$/, ".")}` : "";
    const skillPart = focusSkills.length ? ` Key strengths for this role include ${focusSkills.join(", ")}.` : "";
    if (base.summary) {
      summary = `${base.summary.replace(/\.?$/, ".")}${skillPart}${notePart}`.trim();
    } else if (focusSkills.length || extraNotes.trim()) {
      summary = `${roleLabel || "Candidate"}${focusSkills.length ? ` with experience in ${focusSkills.join(", ")}` : ""}.${notePart}`.trim();
    }
  }

  if (mode === "mink-lora" && typeof rewriteBulletFn === "function" && tailoredExp[0]?.bullets?.length) {
    const updated = [];
    for (const b of tailoredExp[0].bullets.slice(0, 4)) {
      try {
        const next = await rewriteBulletFn({ bullet: b, roleLabel, skills: selectedSkills });
        updated.push(next && next.trim().length > 12 ? next.trim() : b);
      } catch {
        updated.push(b);
      }
    }
    tailoredExp[0].bullets = [...updated, ...tailoredExp[0].bullets.slice(4)];
  }

  const cleanRoleTitle = (t) =>
    String(t || "")
      .replace(/\s*\|\s*LinkedIn.*$/i, "")
      .replace(/\s+at\s+.*$/i, "")
      .trim();

  const rawTarget = cleanRoleTitle(targetTitle.trim());
  const rawBaseRole = cleanRoleTitle((base.headline || "").split("|")[0]) || cleanRoleTitle(jd?.title);
  const headlineRole = rawTarget || rawBaseRole;
  const headlineSpecs = Array.from(new Set([...selectedSkills, ...focusSkills])).slice(0, 3);
  const tailoredHeadline = rawTarget.includes("|")
    ? rawTarget
    : (headlineRole && headlineSpecs.length ? `${headlineRole} | ${headlineSpecs.join(", ")}` : (headlineRole || base.headline));

  const tailoredProfile = normalizeProfile({
    ...base,
    headline: tailoredHeadline,
    summary,
    skills: prioritizedSkills,
    experience: tailoredExp,
  });

  const afterScore = scoreProfileAgainstJD(tailoredProfile, jd);

  return {
    tailoredProfile,
    beforeScore,
    afterScore,
    delta: afterScore.total - beforeScore.total,
    addedSkills: selectedSkills.filter((s) => !base.skills.some((b) => b.toLowerCase() === s.toLowerCase())),
    addedBullets,
  };
}

export function bulletsToSentences(bullets = []) {
  return (bullets || [])
    .map((b) => String(b || "").trim())
    .filter(Boolean)
    .map((b) => (/[.!?]$/.test(b) ? b : `${b}.`))
    .join(" ");
}

export function profileToMarkdown(p, { experienceFormat = "bullets" } = {}) {
  const lines = [`# ${p.name}`];
  if (p.headline) lines.push(`**${p.headline}**`);
  const contact = [p.email, p.phone, p.location, ...(p.links || [])].filter(Boolean).join(" · ");
  if (contact) lines.push(contact);
  if (p.summary) lines.push("", "## Summary", p.summary);
  if (p.skills?.length) {
    lines.push("", "## Skills");
    for (const grp of groupSkillsByCategory(p.skills)) {
      lines.push(`- **${grp.category}:** ${grp.items.join(", ")}`);
    }
  }
  if (p.experience?.length) {
    lines.push("", "## Experience");
    for (const job of p.experience) {
      lines.push(`### ${job.title}${job.company ? ` — ${job.company}` : ""}${job.period ? ` (${job.period})` : ""}`);
      if (experienceFormat === "sentences") {
        const para = bulletsToSentences(job.bullets);
        if (para) lines.push(para);
      } else {
        for (const b of job.bullets) lines.push(`- ${b}`);
      }
    }
  }
  if (p.projects?.length) {
    const groups = Array.from(new Set(p.projects.map((pr) => pr.group || "Selected Projects")));
    for (const grp of groups) {
      lines.push("", `## ${grp}`);
      for (const pr of p.projects.filter((x) => (x.group || "Selected Projects") === grp)) {
        lines.push(`- **${pr.name}**${pr.description ? `: ${pr.description}` : ""}`);
      }
    }
  }
  if (p.education?.length) {
    lines.push("", "## Education");
    for (const ed of p.education) {
      lines.push(`- **${ed.degree}**${ed.school ? `, ${ed.school}` : ""}${ed.period ? ` (${ed.period})` : ""}`);
    }
  }
  if (p.certifications?.length) {
    lines.push("", "## Certifications");
    for (const c of p.certifications) lines.push(`- ${c}`);
  }
  if (p.languages?.length) {
    lines.push("", "## Languages", p.languages.join(" · "));
  }
  return lines.join("\n");
}
