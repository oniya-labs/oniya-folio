#!/usr/bin/env node
/**
 * Production-grade multi-LoRA JSONL dataset generator for Mink 1.5B (Oniya Folio).
 * Generates diverse, non-duplicate training pairs matching src/lib/minkAi.js prompts.
 */
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve("data");
fs.mkdirSync(DATA_DIR, { recursive: true });

// Deterministic PRNG for reproducible, diverse combinations
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261230);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const sample = (arr, n) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
};

const PERSONAS = [
  {
    role: "Staff Software Engineer",
    domain: "distributed systems and developer tooling",
    years: "13+",
    skills: ["TypeScript", "Rust", "Go", "Node.js", "PostgreSQL", "System Design", "Technical Leadership", "Docker", "Kubernetes", "REST APIs"],
    roles: [
      { title: "Head, IT Asset and Inventory Platforms", company: "Kestrel Financial", bullet: "Led architecture and delivery of an enterprise asset inventory portal and identity governance platform." },
      { title: "Head of Digital Channels", company: "Pacific Clearing Corp", bullet: "Spearheaded native Swift mobile banking architecture and core digital channels." },
      { title: "Deputy Head of Digital Engineering", company: "MetroPay Systems", bullet: "Directed digital transformation initiatives across mobile and web platforms." },
      { title: "Senior Technical Project Manager", company: "Apex Digital Solutions", bullet: "Delivered cross-border mobile and web payment integrations at scale." },
    ],
    projects: [
      { name: "TaskGrid", desc: "Open-source Rust AI gateway routing tasks through specialist roles and MCP servers" },
      { name: "ShellDock", desc: "Multi-pane terminal workspace built with Rust, Vue 3, and Tauri" },
      { name: "AgentKit", desc: "Polyglot agent-native UI framework with a Go CLI and validation server" },
      { name: "RenderBox", desc: "WebGPU-accelerated headless browser runtime built with Rust" },
    ],
    acronyms: ["IAM", "SSO", "MCP", "RBAC"],
  },
  {
    role: "Senior Backend Engineer",
    domain: "high-throughput payment and event-driven platforms",
    years: "8+",
    skills: ["Ruby on Rails", "Go", "Kafka", "PostgreSQL", "Redis", "AWS Lambda", "AWS ECS", "GraphQL", "Microservices", "CI/CD"],
    roles: [
      { title: "Senior Backend Engineer", company: "Northstar Payments", bullet: "Designed idempotent ledger APIs processing 12M daily settlement events via Kafka." },
      { title: "Software Engineer", company: "Harbor Commerce", bullet: "Migrated monolith checkout workflows to Rails microservices and AWS ECS." },
    ],
    projects: [
      { name: "LedgerFlow", desc: "Idempotent double-entry settlement engine in Go and PostgreSQL" },
      { name: "StreamGuard", desc: "Dead-letter replay CLI for Apache Kafka clusters" },
    ],
    acronyms: ["PCI-DSS", "SLA", "API"],
  },
  {
    role: "Principal Cloud Architect",
    domain: "multi-region cloud infrastructure and platform engineering",
    years: "12+",
    skills: ["AWS", "Kubernetes", "Terraform", "Go", "Python", "Observability", "Security / Auth", "CI/CD", "Linux", "System Design"],
    roles: [
      { title: "Principal Cloud Architect", company: "Meridian Cloud", bullet: "Standardized multi-region Kubernetes landing zones across 40 product squads using Terraform." },
      { title: "Staff SRE", company: "Vanguard Telemetry", bullet: "Reduced p99 incident recovery time by 52% via OpenTelemetry and automated runbooks." },
    ],
    projects: [
      { name: "TerraGuard", desc: "Policy-as-code drift detector for Terraform state on AWS" },
      { name: "MeshPulse", desc: "Lightweight eBPF latency exporter for Kubernetes pods" },
    ],
    acronyms: ["IaC", "SLO", "RBAC", "IAM"],
  },
  {
    role: "Senior Full-Stack Engineer",
    domain: "product engineering and real-time web applications",
    years: "7+",
    skills: ["TypeScript", "React", "React Native", "Node.js", "GraphQL", "PostgreSQL", "Automated Testing", "Design Systems", "Docker", "AWS"],
    roles: [
      { title: "Senior Full-Stack Engineer", company: "FieldOps Hub", bullet: "Built offline-capable React Native scheduling workflows synced with GraphQL APIs." },
      { title: "Full-Stack Developer", company: "BrightCart", bullet: "Launched merchant analytics dashboards in React and TypeScript with Playwright test coverage." },
    ],
    projects: [
      { name: "SyncKit", desc: "Optimistic offline mutation queue for React Native and SQLite" },
      { name: "FormForge", desc: "Accessible schema-driven form builder in TypeScript" },
    ],
    acronyms: ["E2E", "WCAG", "SSR"],
  },
  {
    role: "Lead Mobile Engineer",
    domain: "native iOS, Android, and cross-platform consumer apps",
    years: "9+",
    skills: ["Swift", "Kotlin", "Flutter", "React Native", "TypeScript", "CI/CD", "Security / Auth", "Automated Testing", "REST APIs", "Observability"],
    roles: [
      { title: "Lead Mobile Engineer", company: "FinPulse Mobile", bullet: "Architected biometric authentication and offline-first Swift/Kotlin banking modules." },
      { title: "Senior iOS Engineer", company: "WaveTransit", bullet: "Cut cold app launch latency by 38% and automated App Store releases via Fastlane." },
    ],
    projects: [
      { name: "BioVault", desc: "Hardware-backed keychain wrapper for Swift and Kotlin" },
    ],
    acronyms: ["TLS", "JWT", "SDK"],
  },
  {
    role: "AI & ML Platform Engineer",
    domain: "LLM inference, agentic workflows, and evaluation pipelines",
    years: "6+",
    skills: ["Python", "PyTorch", "LLM Integration", "Agentic AI", "Rust", "FastAPI", "Docker", "Kubernetes", "NLP", "PostgreSQL"],
    roles: [
      { title: "Senior AI Platform Engineer", company: "VectorForge", bullet: "Built hybrid RAG and tool-calling evaluation harnesses for domain-tuned 1.5B models." },
      { title: "ML Engineer", company: "SignalLabs", bullet: "Deployed quantized LoRA serving pipelines with sub-120ms first-token latency." },
    ],
    projects: [
      { name: "EvalLoop", desc: "Deterministic regression harness for local LoRA adapters" },
      { name: "ChunkSmith", desc: "Semantic markdown splitter for technical documentation RAG" },
    ],
    acronyms: ["RAG", "LoRA", "MCP", "LLM"],
  },
  {
    role: "Engineering Manager",
    domain: "scaling product engineering teams and delivery governance",
    years: "11+",
    skills: ["Technical Leadership", "Stakeholder Management", "System Design", "Agile / Scrum", "OKRs & KPIs", "CI/CD", "TypeScript", "Go", "Observability"],
    roles: [
      { title: "Engineering Manager", company: "Atlas Retail Tech", bullet: "Grew and mentored 3 cross-functional squads delivering checkout and inventory APIs." },
      { title: "Tech Lead", company: "Cobalt Systems", bullet: "Established RFC architecture reviews and reduced production incidents by 40%." },
    ],
    projects: [],
    acronyms: ["RFC", "KPI", "SLA"],
  },
  {
    role: "Senior Product Manager",
    domain: "B2B SaaS growth, experimentation, and platform strategy",
    years: "8+",
    skills: ["Product Strategy", "User Research", "A/B Testing", "Go-To-Market (GTM)", "Stakeholder Management", "OKRs & KPIs", "SQL", "Jira / Linear"],
    roles: [
      { title: "Senior Product Manager", company: "CloudLedger SaaS", bullet: "Drove 28% activation lift through self-serve onboarding and pricing experiments." },
      { title: "Product Manager", company: "MetricFlow", bullet: "Aligned engineering, design, and GTM teams on multi-quarter analytics roadmaps." },
    ],
    projects: [],
    acronyms: ["GTM", "OKR", "B2B", "SaaS"],
  },
  {
    role: "Staff Product Designer",
    domain: "design systems, UX architecture, and accessible interfaces",
    years: "9+",
    skills: ["Figma", "UI/UX Design", "Design Systems", "Wireframing & Prototyping", "Accessibility (a11y)", "User Research", "HTML/CSS", "Stakeholder Management"],
    roles: [
      { title: "Staff Product Designer", company: "CanvasWork", bullet: "Unified 6 product surfaces under a WCAG AA tokenized component library in Figma." },
      { title: "Senior UX Designer", company: "Lumen Health", bullet: "Redesigned patient intake flows, cutting drop-off by 34% across mobile viewports." },
    ],
    projects: [],
    acronyms: ["WCAG", "UI/UX", "Design Systems"],
  },
  {
    role: "Senior Data & Analytics Engineer",
    domain: "modern data warehousing, dbt modeling, and BI governance",
    years: "7+",
    skills: ["SQL", "Python", "PostgreSQL", "Elasticsearch", "AWS", "CI/CD", "Machine Learning", "Docker", "Automated Testing"],
    roles: [
      { title: "Senior Data Engineer", company: "Beacon Analytics", bullet: "Built incremental SQL transformation pipelines reducing warehouse compute spend by 32%." },
      { title: "Analytics Engineer", company: "RetailPulse", bullet: "Standardized executive revenue and cohort metrics across Finance and Product." },
    ],
    projects: [],
    acronyms: ["ETL", "ELT", "KPI"],
  },
];

const TARGET_ROLES = [
  "Staff Software Engineer",
  "Principal Software Engineer",
  "Senior Software Engineer",
  "Engineering Manager",
  "Lead Platform Architect",
  "Senior Full-Stack Engineer",
  "Staff Backend Engineer",
  "Head of Engineering",
  "Senior Product Manager",
  "Staff Product Designer",
];

const JD_SKILL_POOLS = [
  ["Microservices", "CI/CD", "System Design", "Security / Auth", "Observability", "Stakeholder Management", "Design Systems"],
  ["Ruby on Rails", "React", "React Native", "TypeScript", "GraphQL", "Kafka", "AWS Lambda", "AWS ECS", "Agentic AI"],
  ["Kubernetes", "Terraform", "AWS", "Go", "PostgreSQL", "Observability", "CI/CD"],
  ["Python", "PyTorch", "LLM Integration", "Agentic AI", "Rust", "Docker", "FastAPI"],
  ["Product Strategy", "User Research", "A/B Testing", "OKRs & KPIs", "SQL", "Stakeholder Management"],
  ["Figma", "Design Systems", "UI/UX Design", "Accessibility (a11y)", "User Research"],
];

const CUSTOM_INSTRUCTIONS = [
  "",
  "emphasize architecture and technical leadership",
  "highlight measurable business impact and scalability",
  "align with distributed systems and cloud reliability",
  "keep concise, executive, and ATS-friendly",
  "highlight open-source AI tooling and developer productivity",
  "emphasize cross-functional stakeholder alignment and security compliance",
];

function writeJsonl(filename, rows) {
  const outPath = path.join(DATA_DIR, filename);
  const seen = new Set();
  const unique = [];
  for (const r of rows) {
    const key = JSON.stringify(r.messages);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(JSON.stringify(r));
    }
  }
  fs.writeFileSync(outPath, unique.join("\n") + "\n", "utf8");
  console.log(`Wrote ${unique.length} unique rows -> data/${filename}`);
}

// 1. resume-summary-lora.jsonl (1200 examples: polish + Raw Facts Complete rewrite, strictly grounded in prompt facts)
function buildSummaryDataset() {
  const sys =
    "Write a 3-sentence third-person resume summary in plain text. Never mention Nio Mink, never use pronouns (I, me, my, we, our, you, your), never use colons or bullets, and never invent facts.";
  const rows = [];
  const roleVariants = (p) => {
    const base = [p.role];
    if (p.role.includes("Staff")) base.push("Head, Platform & Core Systems");
    if (p.role.includes("Principal")) base.push("Director, Cloud & Infrastructure");
    if (p.role.includes("Manager")) base.push("VP, Engineering & Delivery");
    if (p.role.includes("Senior")) base.push("Lead, Product Engineering");
    return base;
  };
  const s1Openers = [
    (role, years, rolesStr, companiesStr) =>
      `${role} with ${years} years of experience across ${companiesStr}, including ${rolesStr}.`,
    (role, years, rolesStr, companiesStr) =>
      `${role} with ${years} years of experience across engineering and leadership roles at ${companiesStr}.`,
    (role, years, rolesStr, companiesStr) =>
      `Seasoned ${role} bringing ${years} years of delivery across ${companiesStr}.`,
    (role, years, rolesStr, companiesStr) =>
      `Results-driven ${role} with ${years} years of experience spanning ${rolesStr}.`,
  ];
  const s2Openers = [
    (skills) => `Core technical expertise spans ${skills}.`,
    (skills) => `Brings hands-on proficiency across ${skills}.`,
    (skills) => `Technical background encompasses ${skills}, with a focus on scalable systems and clean architecture.`,
    (skills) => `Specializes in ${skills} to deliver reliable production platforms.`,
  ];
  const s3Projects = [
    (projs) => `Creator and builder of open-source projects including ${projs}.`,
    (projs) => `Author of open-source developer tools such as ${projs}.`,
    (projs) => `Built and maintains open-source tooling including ${projs}.`,
  ];
  const s3Domain = [
    (skills) => `Focuses on ${skills}, mentoring engineers, and shipping maintainable production systems.`,
    (skills) => `Aligns technical architecture and ${skills} with long-term product reliability and business goals.`,
    (skills) => `Combines pragmatic technical trade-offs with hands-on leadership across ${skills}.`,
  ];

  // Part A: 300 Original Summary -> Polished Summary
  for (let i = 0; i < 300; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const roleTitle = pick(roleVariants(p));
    const targetRole = pick(TARGET_ROLES);
    const jdSkills = pick(JD_SKILL_POOLS);
    const candSkills = sample(p.skills, Math.min(8, p.skills.length));
    const rolesWithCompany = p.roles.map((r) => `${r.title} at ${r.company}`);
    const rolesStr = rolesWithCompany.join(", ");
    const companiesStr = p.roles.map((r) => r.company).join(", ");
    const projList = p.projects.map((x) => x.name).join(", ");
    const extra = pick(CUSTOM_INSTRUCTIONS);

    const rawOriginal = `I am a ${roleTitle} with ${p.years} years of experience, having worked as ${rolesStr}. My core skills include ${candSkills.join(", ")}.${projList ? ` I created open-source projects including ${projList}.` : ""}`;

    const userParts = [
      `Target Role: ${targetRole} | Target Skills: ${jdSkills.slice(0, 4).join(", ")}`,
      `Original Summary: ${rawOriginal}`,
      extra ? `Custom Instruction: ${extra}` : "",
      `Rewrite Original Summary into a polished, executive-toned third-person resume paragraph preserving all company names, role titles, years, and project names.${extra ? ` Focus: ${extra}.` : ""}`,
      "",
      "Resume Summary:",
    ].filter((x) => x !== "");

    const s1 = s1Openers[i % s1Openers.length](roleTitle, p.years, rolesStr, companiesStr);
    const s2 = s2Openers[(i + 1) % s2Openers.length](candSkills.slice(0, 6).join(", "));
    const s3 = projList
      ? s3Projects[i % s3Projects.length](projList)
      : s3Domain[i % s3Domain.length](candSkills.slice(0, 3).join(", "));

    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userParts.join("\n") },
        { role: "assistant", content: `${s1} ${s2} ${s3}` },
      ],
    });
  }

  // Part B: 1800 Raw Facts -> 12 Distinct Conditioned Angle Structures (no duplicate employer mentions)
  const allAngles = [
    "role-impact",
    "years-stack",
    "open-source-lead",
    "architecture-scale",
    "executive-strategy",
    "hands-on-builder",
    "product-delivery",
    "career-progression",
    "concise-pitch",
    "ats-keyword-dense",
    "leadership-mentorship",
    "cross-functional",
  ];
  const flavorSets = [
    ["executive", "leadership"],
    ["architecture", "handson"],
    ["opensource", "ai"],
    ["opensource", "leadership"],
    ["opensource", "executive", "architecture"],
    ["impact", "product"],
    ["concise", "ats"],
    ["no-employers", "architecture"],
    ["no-employers", "leadership", "concise"],
    ["no-employers", "opensource", "handson"],
    ["executive", "architecture", "opensource"],
    ["leadership", "product", "impact"],
    ["handson", "ai", "opensource"],
    ["ats", "impact", "leadership"],
  ];

  for (let i = 0; i < 1800; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const roleTitle = pick(roleVariants(p));
    const targetRole = pick(TARGET_ROLES);
    const jdSkills = pick(JD_SKILL_POOLS);
    const candSkills = sample(p.skills, Math.min(8, p.skills.length));
    const rolesWithCompany = p.roles.map((r) => `${r.title} at ${r.company}`);
    const priorRolesWithCompany = rolesWithCompany.slice(1, 3);
    const rolesStr = rolesWithCompany.join("; ");
    const companiesStr = p.roles.map((r) => r.company).join(", ");
    const projNames = p.projects.map((x) => x.name).join(", ");
    const fl = flavorSets[i % flavorSets.length];
    const omitEmployers = fl.includes("no-employers");
    const extra = i % 3 === 0 ? pick(CUSTOM_INSTRUCTIONS) : "";
    const topSkills = candSkills.slice(0, 5).join(", ");
    const focusSkills = candSkills.slice(0, 3).join(", ");
    const anglePool = projNames ? allAngles : allAngles.filter((a) => a !== "open-source-lead");
    const angleId = anglePool[i % anglePool.length];
    const orgScope = omitEmployers ? "enterprise and high-growth environments" : companiesStr;
    const projClause = projNames ? ` Creator of open-source tooling including ${projNames}.` : "";

    const userLines = [
      `Target Role: ${targetRole} | Target Skills: ${jdSkills.slice(0, 4).join(", ")}`,
      `Candidate Role: ${roleTitle}`,
      `Experience Years: ${p.years}`,
      !omitEmployers ? `Companies: ${companiesStr}` : "",
      !omitEmployers ? `Roles: ${rolesStr}` : "",
      `Skills: ${candSkills.join(", ")}`,
      projNames ? `Projects: ${projNames}` : "",
      `Requested Tone: executive`,
      `Requested Flavors: ${fl.join(", ")}`,
      `Angle: ${angleId}`,
      extra ? `Custom Instruction: ${extra}` : "",
      `Write a cohesive, polished executive-toned third-person resume summary from these raw profile facts following the requested Angle${omitEmployers ? " without listing employer names" : ""}.`,
      "",
      "Resume Summary:",
    ].filter((x) => x !== "");

    let assistantText = "";
    switch (angleId) {
      case "role-impact":
        assistantText = pick([
          `Results-driven ${roleTitle} with ${p.years} years of experience delivering reliable software platforms across ${orgScope}. Applies ${topSkills} to accelerate engineering velocity and improve operational resilience.${projClause || ` Focuses on measurable delivery outcomes across ${focusSkills}.`}`,
          `Accomplished ${roleTitle} bringing ${p.years} years of high-impact delivery across ${orgScope}. Turns complex business requirements into scalable production systems using ${topSkills}.${projClause || ` Known for high reliability and pragmatic execution.`}`,
        ]);
        break;
      case "years-stack":
        assistantText = pick([
          `With ${p.years} years of engineering experience in ${topSkills}, ${omitEmployers ? `serves as a ${roleTitle} building resilient production platforms.` : `currently serves as ${rolesWithCompany[0]}.`} ${!omitEmployers && priorRolesWithCompany.length ? `Earlier roles include ${priorRolesWithCompany.join(" and ")}.` : `Specializes in clean architecture and maintainable delivery.`}${projClause}`,
          `Brings ${p.years} years of hands-on mastery across ${topSkills}, guiding technical execution as ${roleTitle}${omitEmployers ? "" : ` across ${companiesStr}`}. Balances rapid iteration with long-term system stability.${projClause || ` Mentors teams on engineering standards across ${focusSkills}.`}`,
        ]);
        break;
      case "open-source-lead":
        assistantText = pick([
          `Creator and maintainer of open-source projects including ${projNames}, backed by ${p.years} years of experience as ${roleTitle}${omitEmployers ? "" : ` across ${companiesStr}`}. Specializes in ${topSkills} to ship fast, durable production software. Bridges hands-on tooling with technical leadership.`,
          `Builder behind ${projNames}, bringing ${p.years} years of software engineering and leadership${omitEmployers ? "" : ` at ${companiesStr}`}. Combines deep proficiency in ${topSkills} with end-to-end ownership of production platforms.`,
        ]);
        break;
      case "architecture-scale":
        assistantText = pick([
          `Systems-focused ${roleTitle} with ${p.years} years of experience designing fault-tolerant, scalable architectures${omitEmployers ? "" : ` across ${companiesStr}`}. Uses ${topSkills} to simplify complex infrastructure and keep systems maintainable at scale.${projClause || ` Guides high-stakes technical trade-offs across ${focusSkills}.`}`,
          `Architects resilient, high-throughput platforms as a ${roleTitle} with ${p.years} years of experience${omitEmployers ? "" : ` across ${companiesStr}`}. Core engineering depth spans ${topSkills}.${projClause || ` Ensures long-term platform durability and observability.`}`,
        ]);
        break;
      case "executive-strategy":
        assistantText = pick([
          `Strategic ${roleTitle} with ${p.years} years of executive technical leadership${omitEmployers ? "" : ` across ${companiesStr}`}. Aligns engineering roadmaps, governance, and ${topSkills} with long-term organizational goals.${projClause || ` Builds high-performing teams focused on durable delivery.`}`,
          `Executive engineering leader and ${roleTitle} bringing ${p.years} years of experience scaling platforms and teams${omitEmployers ? "" : ` at ${companiesStr}`}. Combines strategic vision with technical fluency in ${topSkills}.${projClause}`,
        ]);
        break;
      case "hands-on-builder":
        assistantText = pick([
          `Hands-on ${roleTitle} with ${p.years} years of experience writing production code and shipping systems${omitEmployers ? "" : ` across ${companiesStr}`}. Works directly across ${topSkills} while setting practical engineering standards.${projClause || ` Turns ambiguous problems into clean, tested software.`}`,
          `Builder-first ${roleTitle} bringing ${p.years} years of software craftsmanship in ${topSkills}${omitEmployers ? "" : ` across ${companiesStr}`}. Stays close to the codebase to unblock teams and deliver reliable releases.${projClause}`,
        ]);
        break;
      case "product-delivery":
        assistantText = pick([
          `Product-minded ${roleTitle} with ${p.years} years of experience shipping customer-facing platforms${omitEmployers ? "" : ` across ${companiesStr}`}. Pairs ${topSkills} with iterative delivery to turn product strategy into production reality.${projClause || ` Champions user-centric engineering and fast feedback loops.`}`,
          `Delivers end-to-end digital products as a ${roleTitle} with ${p.years} years of experience${omitEmployers ? "" : ` at ${companiesStr}`}. Leverages ${topSkills} to bridge product goals with dependable engineering execution.${projClause}`,
        ]);
        break;
      case "career-progression":
        assistantText = omitEmployers
          ? `Progressed through senior engineering and leadership roles over ${p.years} years, serving as ${roleTitle}. Deep technical foundation spans ${topSkills}.${projClause || ` Consistently elevated architecture and delivery standards.`}`
          : `Progressed through key technical leadership roles including ${rolesWithCompany.slice(0, 3).join(", ")} over ${p.years} years. Core technical expertise spans ${topSkills}.${projClause || ` Consistently delivered mission-critical platforms at scale.`}`;
        break;
      case "concise-pitch":
        assistantText = pick([
          `${roleTitle} with ${p.years} years of experience${omitEmployers ? "" : ` across ${companiesStr}`}, specializing in ${topSkills}.${projClause || ` Focused on scalable architecture and reliable delivery.`}`,
          `${p.years} years of engineering leadership and hands-on delivery as ${roleTitle}${omitEmployers ? "" : ` at ${companiesStr}`}, grounded in ${topSkills}.${projClause}`,
        ]);
        break;
      case "ats-keyword-dense":
        assistantText = `${roleTitle} bringing ${p.years} years of experience in ${candSkills.slice(0, 6).join(", ")}${omitEmployers ? "" : ` across ${companiesStr}`}. Proven track record delivering ${focusSkills} solutions with strong focus on architecture, reliability, and team execution.${projClause}`;
        break;
      case "leadership-mentorship":
        assistantText = pick([
          `People-first ${roleTitle} with ${p.years} years of experience mentoring engineers and scaling delivery teams${omitEmployers ? "" : ` across ${companiesStr}`}. Establishes clear architectural standards across ${topSkills} while fostering engineering ownership.${projClause}`,
          `Leads and grows engineering teams as a ${roleTitle} with ${p.years} years of experience${omitEmployers ? "" : ` at ${companiesStr}`}. Combines technical depth in ${topSkills} with hands-on coaching and delivery governance.${projClause}`,
        ]);
        break;
      case "cross-functional":
      default:
        assistantText = pick([
          `Collaborative ${roleTitle} with ${p.years} years of experience partnering across engineering, product, and business teams${omitEmployers ? "" : ` at ${companiesStr}`}. Translates stakeholder priorities into maintainable systems built with ${topSkills}.${projClause}`,
          `Bridges technical architecture and stakeholder alignment as a ${roleTitle} with ${p.years} years of experience${omitEmployers ? "" : ` across ${companiesStr}`}. Applies ${topSkills} to ship dependable platforms on schedule.${projClause}`,
        ]);
        break;
    }

    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userLines.join("\n") },
        { role: "assistant", content: assistantText.trim() },
      ],
    });
  }

  return rows;
}

// 2. resume-headline-lora.jsonl (900 examples: Master profile + JD-aligned + comma-containing titles + Current Headline)
function buildHeadlineDataset() {
  const sys =
    "Output one resume headline: '<Role Title> | <Specialty 1>, <Specialty 2>, <Specialty 3>' (max 12 words, plain text, no sentences, no exclamation marks).";
  const rows = [];
  const roleVariants = (p) => {
    const base = [p.role];
    if (p.role.includes("Staff")) base.push("Head, Platform & Core Systems", "Head, IT Asset & Inventory Systems");
    if (p.role.includes("Principal")) base.push("Director, Cloud & Infrastructure");
    if (p.role.includes("Manager")) base.push("VP, Engineering & Delivery");
    if (p.role.includes("Senior")) base.push("Lead, Product Engineering");
    return base;
  };

  for (let i = 0; i < 900; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const candRole = pick(roleVariants(p));
    const hasJd = i % 3 !== 0;
    const jdTitle = pick(TARGET_ROLES);
    const jdPool = pick(JD_SKILL_POOLS);
    const allSkills = sample(p.skills, Math.min(8, p.skills.length));
    const matched = allSkills.filter((s) => jdPool.includes(s));
    const selected = hasJd && i % 2 === 0 ? sample(jdPool, 3) : [];
    const customOverride = i % 5 === 0 ? `Write it to match ${jdTitle} role.` : "";
    const curHead = i % 2 === 0 ? `${candRole} | ${allSkills.slice(0, 3).join(", ")}` : "";

    const roleOut = customOverride ? jdTitle : (hasJd && i % 4 === 0 ? jdTitle : candRole);
    const specsOut = Array.from(new Set([...selected, ...matched, ...allSkills]))
      .filter((s) => s.toLowerCase() !== roleOut.toLowerCase())
      .slice(0, 3);

    const userLines = [
      "Write ONE concise resume headline line in the format '<Role Title> | <Specialty 1>, <Specialty 2>, <Specialty 3>' (at most 12 words, no sentences, no exclamation marks).",
      hasJd ? `Target Job Title: ${jdTitle}` : "",
      selected.length ? `Selected Skills to Emphasize: ${selected.join(", ")}` : "",
      hasJd ? `Target Job Skills: ${jdPool.join(", ")}` : "",
      matched.length ? `Candidate Skills Matching Job: ${matched.join(", ")}` : "",
      curHead ? `Current Headline: ${curHead}` : "",
      `Roles: ${p.roles.map((r) => `${r.title} at ${r.company}`).join("; ")}`,
      `Skills: ${allSkills.join(", ")}`,
      customOverride ? `Custom Instruction (follow this closely): ${customOverride}` : "",
      "Headline:",
    ].filter(Boolean).join("\n");

    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userLines },
        { role: "assistant", content: `${roleOut} | ${specsOut.join(", ")}` },
      ],
    });
  }
  return rows;
}

// 3. resume-score-lora.jsonl (650+ examples: independent 4-rubric scoring + factual Strengths/Gaps/Verdict)
function buildScoreDataset() {
  const sys =
    "Score resume-to-job fit using the exact 7 plain-text labels: Skills, Keywords, Experience, ATS, Strengths, Gaps, Verdict. Never list Verified Matched Skills as gaps or missing skills as strengths.";
  const rows = [];

  for (let i = 0; i < 650; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const jdTitle = pick(TARGET_ROLES);
    const jdSkills = pick(JD_SKILL_POOLS);
    const matched = p.skills.filter((s) => jdSkills.includes(s));
    const missing = jdSkills.filter((s) => !p.skills.includes(s));
    const matchRatio = jdSkills.length ? matched.length / jdSkills.length : 0.5;

    const skillsPts = Math.max(12, Math.min(48, Math.round(14 + matchRatio * 34 + (rng() * 4 - 2))));
    const kwPts = Math.max(6, Math.min(19, Math.round(7 + matchRatio * 11)));
    const expPts = p.years.startsWith("1") || p.years.startsWith("9") || p.years.startsWith("8") ? 19 : 16;
    const atsPts = 9 + (i % 2);

    const strengths = (matched.length ? matched : p.skills.slice(0, 4)).slice(0, 5).join(", ");
    const gaps = missing.length ? missing.slice(0, 4).join(", ") : "Domain-specific JD keywords";
    const verdict =
      skillsPts >= 36
        ? `Strong alignment for ${jdTitle} with proven delivery across ${matched.slice(0, 3).join(", ") || p.skills.slice(0, 2).join(", ")}.`
        : `Solid ${p.role} foundation; highlighting ${missing.slice(0, 2).join(" and ") || "target keywords"} will strengthen candidacy.`;

    const userLines = [
      `Target Job: ${jdTitle}`,
      `Job Skills: ${jdSkills.join(", ")}`,
      `Candidate Headline: ${p.role}`,
      `Candidate Roles: ${p.roles.map((r) => `${r.title} at ${r.company}`).join("; ")}`,
      `Candidate Skills: ${p.skills.join(", ")}`,
      `Verified Matched Skills: ${matched.join(", ") || "None"}`,
      `Verified Missing Skills (actual gaps): ${missing.join(", ") || "None"}`,
      "Score the candidate independently on each rubric below and give a concise recruiting assessment (plain text only, no markdown, no bullets). Only cite skills from Verified Missing Skills as Gaps:",
      "Skills (0 to 50):",
      "Keywords (0 to 20):",
      "Experience (0 to 20):",
      "ATS (0 to 10):",
      "Strengths:",
      "Gaps:",
      "Verdict:",
    ].join("\n");

    const assistantLines = [
      `Skills: ${skillsPts}`,
      `Keywords: ${kwPts}`,
      `Experience: ${expPts}`,
      `ATS: ${atsPts}`,
      `Strengths: ${strengths}`,
      `Gaps: ${gaps}`,
      `Verdict: ${verdict}`,
    ].join("\n");

    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userLines },
        { role: "assistant", content: assistantLines },
      ],
    });
  }
  return rows;
}

// 4. resume-bullets-lora.jsonl (900+ combinatorial examples: strictly grounded in prompt entities, numbered custom points, acronym preservation, crisp third-person)
function buildBulletsDataset() {
  const sys =
    "Output crisp third-person action-verb resume bullets ('- ...') or 1-2 sentence project descriptions in plain text. No pronouns (I, me, my, we, our, you, your), no markdown, no invented facts.";
  const rows = [];

  const projectNouns = [
    "billing reconciliation service",
    "customer onboarding portal",
    "telemetry ingestion pipeline",
    "inventory tracking platform",
    "checkout microservice",
    "self-serve analytics dashboard",
    "identity federation gateway",
    "notification dispatch engine",
    "warehouse sync worker",
    "search indexing service",
    "component design system",
    "deployment automation CLI",
    "fraud scoring API",
    "document workflow engine",
    "partner integration hub",
    "observability alerting platform",
  ];

  const stakeholderGoals = [
    "security and audit readiness",
    "latency reduction and SLA reliability",
    "regulatory compliance and governance",
    "cost optimization and scalability",
    "stakeholder alignment and delivery velocity",
    "zero-downtime releases and fault tolerance",
    "data accuracy and schema governance",
    "cross-functional product alignment",
  ];

  const testingPractices = [
    "automated E2E and unit testing",
    "integration and contract testing",
    "load and fault-injection testing",
    "automated regression suites",
    "canary verification and smoke testing",
    "CI/CD quality gates",
  ];

  const typoForms = [
    ["PostgreSQL", "postgress"],
    ["stakeholders", "stackholders"],
    ["implementation", "implemention"],
    ["architecture", "architecure"],
    ["management", "managment"],
    ["development", "developement"],
  ];

  const injectNaturalTypos = (text, idx) => {
    let out = text;
    if (idx % 5 === 0) {
      for (const [clean, typo] of typoForms) {
        out = out.replace(new RegExp(`\\b${clean}\\b`, "i"), typo);
      }
    }
    return out;
  };

  const leadVerbs = ["Led", "Directed", "Spearheaded", "Managed"];
  const buildVerbs = ["Built", "Engineered", "Architected", "Developed", "Implemented", "Delivered"];
  const alignVerbs = ["Aligned", "Partnered", "Collaborated", "Coordinated"];

  for (let i = 0; i < 900; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const targetRole = pick(TARGET_ROLES);
    const roleObj = pick(p.roles);
    const roleHeader = `${roleObj.title} at ${roleObj.company}`;
    const isFromScratch = i % 2 === 1;
    const stack = sample(p.skills, 3 + (i % 2));
    const proj = pick(projectNouns);
    const goal = pick(stakeholderGoals);
    const testing = pick(testingPractices);
    const acronym = pick(p.acronyms || ["API", "CI/CD", "SLA"]);

    let extra = "";
    let existing = [];
    let outBullets = [];

    if (isFromScratch) {
      const style = i % 3;
      if (style === 0) {
        // Numbered multi-point custom prompt (like user's 1. ... 2. ... 3. ... 4. ...)
        const rawPrompt = [
          `1. Lead a team to build ${proj}.`,
          `2. Use ${stack.join(", ")}.`,
          `3. Align with stakeholders on implementation, ${goal}, and ${acronym}.`,
          `4. Architect end-to-end with ${testing}.`,
        ].join(" ");
        extra = injectNaturalTypos(rawPrompt, i);
        outBullets = [
          `- ${pick(leadVerbs)} an engineering team to architect and deliver the ${proj} end-to-end.`,
          `- ${pick(buildVerbs)} core services using ${stack.join(", ")} with ${testing}.`,
          `- ${pick(alignVerbs)} with stakeholders on implementation, ${goal}, and ${acronym} standards.`,
        ];
      } else if (style === 1) {
        // Concise directive + stack + goal
        extra = `Build ${proj} with ${stack.slice(0, 3).join(", ")}; focus on ${goal} and ${acronym}`;
        outBullets = [
          `- ${pick(buildVerbs)} the ${proj} using ${stack.slice(0, 3).join(", ")} to support ${acronym} workflows.`,
          `- Delivered measurable improvements in ${goal} through ${testing}.`,
        ];
      } else {
        // Role bullet + stack expansion
        const cleanBase = roleObj.bullet.replace(/\.$/, "");
        extra = `${cleanBase}. Stack: ${stack.slice(0, 3).join(", ")}. Focus on ${goal}.`;
        outBullets = [
          `- ${cleanBase}, leveraging ${stack.slice(0, 3).join(", ")}.`,
          `- ${pick(alignVerbs)} with engineering and product stakeholders to drive ${goal}.`,
        ];
      }
    } else {
      // Sharpen existing bullets (messy first-person or plain draft -> crisp third-person)
      const cleanBase = roleObj.bullet.replace(/\.$/, "");
      const addTools = [
        "Playwright",
        "Redis",
        "Docker",
        "Terraform",
        "Kafka",
        "GraphQL",
        "OpenTelemetry",
        "Kubernetes",
        "Pytest",
        "Vitest",
        "gRPC",
        "Snowflake",
      ];
      const draftStyle = i % 5;
      if (draftStyle === 0) {
        existing = [
          `- I led a team to build ${proj} using ${stack.slice(0, 3).join(", ")}.`,
          `- We worked with stakeholders on ${goal}.`,
        ];
        extra = i % 4 === 0 ? "" : `highlight ${acronym} and ${testing}`;
        outBullets = [
          `- ${pick(leadVerbs)} a team to deliver the ${proj} using ${stack.slice(0, 3).join(", ")}${extra ? ` with ${testing}` : ""}.`,
          `- ${pick(alignVerbs)} with stakeholders on ${goal}${extra ? ` and ${acronym} compliance` : ""}.`,
        ];
      } else if (draftStyle === 1) {
        existing = [`- I was responsible for ${cleanBase.charAt(0).toLowerCase() + cleanBase.slice(1)}.`];
        extra = i % 6 === 0 ? `emphasize ${stack.slice(0, 2).join(", ")} and ${acronym}` : "";
        outBullets = [
          `- ${cleanBase}${extra ? `, applying ${stack.slice(0, 2).join(", ")} and ${acronym} standards` : ""}.`,
          `- ${pick(alignVerbs)} with cross-functional stakeholders to maintain reliability and delivery velocity.`,
        ];
      } else if (draftStyle === 2) {
        existing = [
          `- Built ${proj} in ${stack[0]} and ${stack[1]}.`,
          `- Added ${testing} for production releases.`,
        ];
        extra = "";
        outBullets = [
          `- ${pick(buildVerbs)} the ${proj} in ${stack[0]} and ${stack[1]}, improving production stability.`,
          `- Implemented ${testing} to reduce release regressions across deployments.`,
        ];
      } else {
        // 40% of Sharpen rows: 2-4 existing bullets + general edit Custom Instruction:
        // (a) concept/skill/tool addition ("Add project management", "Add Playwright.", "Include stakeholder alignment")
        // (b) new-bullet addition ("Add Architected the X using Y.")
        // (c) emphasis / focus ("Emphasize leadership and mentoring")
        const addConcepts = [
          "project management",
          "stakeholder communication",
          "agile delivery",
          "technical mentoring",
          "incident response",
          "cost optimization",
          "capacity planning",
          "cross-functional leadership",
          "Playwright",
          "Redis",
          "Docker",
          "Terraform",
          "Kafka",
          "GraphQL",
          "OpenTelemetry",
          "Kubernetes",
          "Snowflake",
        ];
        const addConcept = addConcepts[i % addConcepts.length];
        const b1 = `${pick(leadVerbs)} an engineering team to architect and deliver the ${proj} end-to-end with ${testing}.`;
        const b2 = `${pick(buildVerbs)} core services using ${stack.slice(0, 3).join(", ")}.`;
        const b3 = `${pick(alignVerbs)} with stakeholders on ${goal}.`;
        const b4 = `${pick(buildVerbs)} ${acronym} workflows to support production governance.`;
        existing = i % 8 === 7 ? [`- ${b1}`, `- ${b2}`, `- ${b3}`, `- ${b4}`] : [`- ${b1}`, `- ${b2}`, `- ${b3}`];

        if (draftStyle === 3) {
          const addVerb = pick(["Add", "Include", "Mention"]);
          const endDot = i % 2 === 0 ? "." : "";
          const promptTerm = i % 3 === 0 ? addConcept.toLowerCase() : addConcept;
          extra = `${addVerb} ${promptTerm}${endDot}`;
          if (i % 4 === 0) {
            // Weave into leadership/alignment bullet when it's a management/process concept, or tech bullet
            outBullets = [
              `- ${b1}`,
              `- ${b2}`,
              `- ${b3.replace(/\.$/, "")}, driving ${addConcept}.`,
              ...(existing.length === 4 ? [`- ${b4}`] : []),
            ];
          } else {
            outBullets = [
              `- ${b1}`,
              `- ${b2.replace(/\.$/, "")}, integrating ${addConcept}.`,
              `- ${b3}`,
              ...(existing.length === 4 ? [`- ${b4}`] : []),
            ];
          }
        } else {
          const extraProj = projectNouns[(i + 5) % projectNouns.length];
          const extraStack = sample(p.skills, 2);
          const extraAcronym = pick(p.acronyms || ["RBAC", "ABAC", "SSO"]);
          const newClause = `${pick(buildVerbs)} the ${extraProj} using ${extraStack.join(" and ")} with ${extraAcronym}`;
          const prefix = pick(["Add", "Add bullet:", "Also add", "Include"]);
          extra = `${prefix} ${newClause}${i % 2 === 0 ? "." : ""}`;
          outBullets = [
            ...existing,
            `- ${newClause}.`,
          ];
        }
      }
    }

    const directive = isFromScratch
      ? `Write 2-4 crisp action-verb resume bullets from scratch based on the Role and Custom Instruction (one per line starting with "- ", crisp action verbs, third-person resume voice, no invented facts):`
      : (extra
          ? `Sharpen these resume bullets and strictly apply Custom Instruction (one per line starting with "- ", crisp action verbs, third-person resume voice, no invented facts):`
          : `Sharpen these resume bullets (one per line starting with "- ", crisp action verbs, third-person resume voice, no invented facts):`);

    const userText = [
      `Target Role: ${targetRole}`,
      `Role: ${roleHeader}`,
      extra ? `Custom Instruction: ${extra}` : "",
      directive,
      ...existing,
    ].filter(Boolean).join("\n");

    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userText },
        { role: "assistant", content: outBullets.join("\n") },
      ],
    });
  }
  return rows;
}

// 5. Diverse sentence-level grammar, word-form, spelling, punctuation & proper-noun preservation (650+ unique rows)
function buildVerifyDataset() {
  const sys = "Fix grammar, word-form, spelling, and punctuation errors in the sentence. Preserve all facts, companies, titles, and proper-noun casing. Output ONLY the corrected sentence.";
  const rows = [];
  const typoPairs = [
    (p, r, sk, proj) => [
      `Creating of open-source tooling including ${proj}.`,
      `Creator of open-source tooling including ${proj}.`,
    ],
    (p, r, sk, proj) => [
      `Specializing in ${sk} to deliver reliable production platform.`,
      `Specializes in ${sk} to deliver reliable production platforms.`,
    ],
    (p, r, sk, proj) => [
      `${p.role} bringing ${p.years} years experiance across ${r.company}.`,
      `${p.role} bringing ${p.years} years of experience across ${r.company}.`,
    ],
    (p, r, sk, proj) => [
      `Served as ${r.title} at ${r.company}, where led the developement of core platforms.`,
      `Served as ${r.title} at ${r.company}, leading the development of core platforms.`,
    ],
    (p, r, sk, proj) => [
      `Responsible for build and managment of scalable ${sk} services at ${r.company}.`,
      `Responsible for building and managing scalable ${sk} services at ${r.company}.`,
    ],
    (p, r, sk, proj) => [
      `Proven track record in system architecure, ${sk} and cross-functional delivery`,
      `Proven track record in system architecture, ${sk}, and cross-functional delivery.`,
    ],
    (p, r, sk, proj) => [
      `Author of developer tools such as ${proj}, focusing on performance and maintainablity.`,
      `Author of developer tools such as ${proj}, focusing on performance and maintainability.`,
    ],
    (p, r, sk, proj) => [
      `Worked closely with product team to ship ${sk} features on time`,
      `Worked closely with the product team to ship ${sk} features on time.`,
    ],
    // Identity / already-correct sentences so the LoRA learns NOT to rewrite clean sentences
    (p, r, sk, proj) => [
      `${p.role} with ${p.years} years of experience across ${r.company}.`,
      `${p.role} with ${p.years} years of experience across ${r.company}.`,
    ],
    (p, r, sk, proj) => [
      `Creator of open-source tooling including ${proj}.`,
      `Creator of open-source tooling including ${proj}.`,
    ],
  ];

  for (let i = 0; i < 650; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const r = pick(p.roles);
    const sk = sample(p.skills, 3).join(", ");
    const proj = p.projects.length ? p.projects.map((x) => x.name).join(", ") : `${r.company} Core`;
    const [bad, good] = typoPairs[i % typoPairs.length](p, r, sk, proj);
    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `Sentence: ${bad}\nCorrected:` },
        { role: "assistant", content: good },
      ],
    });
  }
  return rows;
}

function buildSkillsDataset() {
  const sys = "Output only a comma-separated list of skills with target-relevant skills first.";
  const rows = [];
  for (let i = 0; i < 320; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const jdPool = pick(JD_SKILL_POOLS);
    const jdSet = new Set(jdPool.map((s) => s.toLowerCase()));
    const mixed = sample(p.skills, p.skills.length);
    const ordered = [
      ...mixed.filter((s) => jdSet.has(s.toLowerCase())),
      ...mixed.filter((s) => !jdSet.has(s.toLowerCase())),
    ];
    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `Target Role: ${pick(TARGET_ROLES)} | Target Skills: ${jdPool.join(", ")}\nOrder these skills with target-relevant ones first (comma-separated only):\n${mixed.join(", ")}` },
        { role: "assistant", content: ordered.join(", ") },
      ],
    });
  }
  return rows;
}

function buildProseAndWeaveAndTone() {
  const proseSys = "Convert resume bullets into 2-3 third-person prose sentences in plain text. No bullets, no pronouns, no markdown, no invented facts.";
  const weaveSys = "Integrate target terms naturally into the resume text in third-person plain text. No pronouns, no markdown, no invented facts.";
  const toneSys = "Rewrite resume text in the requested tone using third-person plain text. Preserve all facts; no markdown.";

  const proseRows = [];
  const weaveRows = [];
  const toneRows = [];

  const proseOpeners = [
    (r, sk) => `Served as ${r.title} at ${r.company}, where ${r.bullet.replace(/^[A-Z]/, (c) => c.toLowerCase())} Partnered with cross-functional teams using ${sk} to ensure scalable and maintainable delivery.`,
    (r, sk) => `In the role of ${r.title} at ${r.company}, ${r.bullet.replace(/^[A-Z]/, (c) => c.toLowerCase())} Applied ${sk} to strengthen system reliability and engineering velocity.`,
    (r, sk) => `As ${r.title} at ${r.company}, ${r.bullet.replace(/^[A-Z]/, (c) => c.toLowerCase())} Leveraged ${sk} to align technical architecture with production goals.`,
  ];

  const toneOutputs = {
    executive: (r, sk) => `${r.bullet} Directed cross-functional alignment across ${sk} to deliver durable business and platform outcomes.`,
    technical: (r, sk) => `${r.bullet} Engineered production workflows with ${sk}, emphasizing low latency, fault tolerance, and clean architecture.`,
    impact: (r, sk) => `${r.bullet} Applied ${sk} to accelerate release velocity, improve system reliability, and drive measurable operational impact.`,
    concise: (r, sk) => `${r.bullet} Delivered with ${sk} in production.`,
  };

  for (let i = 0; i < 360; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const r = pick(p.roles);
    const sk = sample(p.skills, 3).join(", ");
    const weaveTerms = sample(pick(JD_SKILL_POOLS), 2);
    const tone = pick(["executive", "technical", "impact", "concise"]);

    proseRows.push({
      messages: [
        { role: "system", content: proseSys },
        { role: "user", content: `Role: ${r.title} at ${r.company}\nRewrite into 2-3 cohesive third-person resume sentences:\n- ${r.bullet}\n- Collaborated across engineering and product teams using ${sk}.` },
        { role: "assistant", content: proseOpeners[i % proseOpeners.length](r, sk) },
      ],
    });

    weaveRows.push({
      messages: [
        { role: "system", content: weaveSys },
        { role: "user", content: `Role: ${r.title} at ${r.company}\nSharpen and naturally include ${weaveTerms.join(", ")}:\n- ${r.bullet}` },
        { role: "assistant", content: `- ${r.bullet.replace(/\.$/, "")}, integrating ${weaveTerms.join(" and ")} for production reliability.` },
      ],
    });

    toneRows.push({
      messages: [
        { role: "system", content: toneSys },
        { role: "user", content: `Role: ${r.title} at ${r.company}\nRequested Tone: ${tone}\nRewrite concisely:\n- ${r.bullet}` },
        { role: "assistant", content: toneOutputs[tone](r, sk) },
      ],
    });
  }

  return { proseRows, weaveRows, toneRows };
}

writeJsonl("resume-summary-lora.jsonl", buildSummaryDataset());
writeJsonl("resume-headline-lora.jsonl", buildHeadlineDataset());
writeJsonl("resume-score-lora.jsonl", buildScoreDataset());
writeJsonl("resume-bullets-lora.jsonl", buildBulletsDataset());
writeJsonl("resume-verify-lora.jsonl", buildVerifyDataset());
writeJsonl("resume-skills-lora.jsonl", buildSkillsDataset());
const { proseRows, weaveRows, toneRows } = buildProseAndWeaveAndTone();
writeJsonl("resume-prose-lora.jsonl", proseRows);
writeJsonl("resume-weave-lora.jsonl", weaveRows);
writeJsonl("resume-tone-lora.jsonl", toneRows);
