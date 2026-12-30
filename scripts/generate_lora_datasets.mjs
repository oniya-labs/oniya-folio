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
      { title: "Head, IT Asset and Inventory Platforms", company: "Kestrel Financial", bullet: "Led architecture and delivery of an enterprise CMDB portal and Access Management System (AMS)." },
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
    acronyms: ["CMDB", "AMS", "MCP", "RBAC"],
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

  // Part B: 1500 Raw Facts -> Highly Varied Freeform Summary (combinatorial structures, zero duplicate employer mentions)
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

  for (let i = 0; i < 1500; i++) {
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
    const isConcise = fl.includes("concise");
    const hasOpenSource = Boolean(projNames) && (fl.includes("opensource") || i % 3 === 0);
    const extra = i % 3 === 0 ? pick(CUSTOM_INSTRUCTIONS) : "";
    const topSkills = candSkills.slice(0, 5).join(", ");
    const focusSkills = candSkills.slice(0, 3).join(", ");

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
      extra ? `Custom Instruction: ${extra}` : "",
      `Write a cohesive, polished executive-toned third-person resume summary from these raw profile facts${omitEmployers ? " without listing employer names" : ""}.`,
      "",
      "Resume Summary:",
    ].filter((x) => x !== "");

    let assistantText = "";
    const variant = i % 10;

    if (omitEmployers) {
      const noEmpOpeners = [
        `${roleTitle} with ${p.years} years of experience leading engineering teams and architecting scalable production systems.`,
        `With ${p.years} years of software engineering and leadership experience, guides teams from architecture through production delivery.`,
        `Seasoned ${roleTitle} bringing ${p.years} years of hands-on delivery across distributed platforms and technical strategy.`,
        `Engineering leader and ${roleTitle} with ${p.years} years of experience turning complex product requirements into resilient software.`,
      ];
      const noEmpMids = [
        `Deep technical expertise spans ${topSkills}.`,
        `Applies ${topSkills} to balance delivery velocity, security, and long-term maintainability.`,
        `Combines hands-on engineering across ${topSkills} with pragmatic architectural standards.`,
      ];
      const noEmpEnds = hasOpenSource
        ? [
            `Creator and maintainer of open-source tools including ${projNames}.`,
            `Active open-source builder behind ${projNames}.`,
          ]
        : [
            `Known for mentoring engineers and aligning technical trade-offs across ${focusSkills} with business outcomes.`,
            `Partners with product and engineering stakeholders to ship durable systems built on ${focusSkills}.`,
          ];
      assistantText = isConcise
        ? `${pick(noEmpOpeners)} ${pick(noEmpMids)}${hasOpenSource ? ` ${pick(noEmpEnds)}` : ""}`
        : `${pick(noEmpOpeners)} ${pick(noEmpMids)} ${pick(noEmpEnds)}`;
    } else if (hasOpenSource && variant < 3) {
      // Lead with open-source + years/role, mention companies ONCE
      const osOpeners = [
        `Creator of open-source developer tooling including ${projNames}, backed by ${p.years} years of engineering leadership as ${roleTitle} across ${companiesStr}.`,
        `Builder behind open-source projects such as ${projNames}, bringing ${p.years} years of experience across ${companiesStr}.`,
        `${roleTitle} and open-source author of ${projNames} with ${p.years} years of experience delivering production platforms at ${companiesStr}.`,
      ];
      const osMids = [
        `Core technical stack spans ${topSkills}.`,
        `Specializes in ${topSkills} to build fast, maintainable systems from prototype to production.`,
        `Pairs hands-on coding in ${topSkills} with clear architectural ownership and team mentorship.`,
      ];
      assistantText = isConcise
        ? `${pick(osOpeners)} ${pick(osMids)}`
        : `${pick(osOpeners)} ${pick(osMids)} Drives pragmatic engineering execution and reliable delivery across ${focusSkills}.`;
    } else if (variant === 3 || variant === 4) {
      // Lead with years + skills, then mention roles/companies ONCE
      const stackOpeners = [
        `Bringing ${p.years} years of experience across ${topSkills}, currently serving as ${rolesWithCompany[0]}.`,
        `With ${p.years} years of hands-on delivery in ${topSkills}, leads technical architecture and execution as ${roleTitle}.`,
      ];
      const stackMids = priorRolesWithCompany.length
        ? `Previous leadership and engineering roles include ${priorRolesWithCompany.join(" and ")}.`
        : `Delivered mission-critical software platforms at ${companiesStr}.`;
      const stackEnds = hasOpenSource
        ? `Also built and maintains open-source tools including ${projNames}.`
        : `Focuses on system reliability, clean architecture, and mentoring engineering teams.`;
      assistantText = isConcise
        ? `${pick(stackOpeners)} ${stackMids}`
        : `${pick(stackOpeners)} ${stackMids} ${stackEnds}`;
    } else if (variant === 5 || variant === 6) {
      // Architecture / Impact opener, mention companies ONCE
      const archOpeners = [
        `Systems-focused ${roleTitle} with ${p.years} years of experience designing scalable architectures across ${companiesStr}.`,
        `Engineering leader and ${roleTitle} with ${p.years} years of experience shipping high-reliability platforms at ${companiesStr}.`,
        `Hands-on ${roleTitle} bringing ${p.years} years of technical delivery across ${companiesStr}.`,
      ];
      const archMids = [
        `Leverages ${topSkills} to accelerate engineering velocity while keeping production systems maintainable.`,
        `Writes production code across ${topSkills} and guides cross-functional teams on architectural trade-offs.`,
        `Applies ${topSkills} to turn ambiguous product goals into resilient, observable services.`,
      ];
      const archEnds = hasOpenSource
        ? `Author of open-source projects including ${projNames}.`
        : `Partners closely with product and business stakeholders to deliver measurable operational impact.`;
      assistantText = isConcise
        ? `${pick(archOpeners)} ${pick(archMids)}`
        : `${pick(archOpeners)} ${pick(archMids)} ${archEnds}`;
    } else {
      // Executive / Leadership opener with prior roles cleanly separated (never repeating Sentence 1's companies)
      const execOpeners = [
        `${roleTitle} with ${p.years} years of progressive engineering leadership and hands-on delivery.`,
        `Strategic ${roleTitle} bringing ${p.years} years of experience scaling engineering teams and production platforms.`,
        `Delivery-focused ${roleTitle} with ${p.years} years of experience bridging technical strategy and execution.`,
      ];
      const execMids = [
        `Track record spans ${rolesWithCompany.slice(0, 3).join(", ")}.`,
        `Led software architecture and delivery across ${companiesStr}.`,
      ];
      const execEnds = hasOpenSource
        ? `Technical depth covers ${topSkills}, alongside creating open-source tooling including ${projNames}.`
        : `Core strengths span ${topSkills}, technical governance, and mentoring high-performing teams.`;
      assistantText = `${pick(execOpeners)} ${pick(execMids)} ${execEnds}`;
    }

    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userLines.join("\n") },
        { role: "assistant", content: assistantText },
      ],
    });
  }

  return rows;
}

// 2. resume-headline-lora.jsonl (650+ examples: Master profile + JD-aligned + custom role override)
function buildHeadlineDataset() {
  const sys =
    "Output one resume headline: '<Role Title> | <Specialty 1>, <Specialty 2>, <Specialty 3>' (max 12 words, plain text, no sentences, no exclamation marks).";
  const rows = [];

  for (let i = 0; i < 650; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const hasJd = i % 3 !== 0;
    const jdTitle = pick(TARGET_ROLES);
    const jdPool = pick(JD_SKILL_POOLS);
    const allSkills = sample(p.skills, Math.min(8, p.skills.length));
    const matched = allSkills.filter((s) => jdPool.includes(s));
    const selected = hasJd && i % 2 === 0 ? sample(jdPool, 3) : [];
    const customOverride = i % 5 === 0 ? `Write it to match ${jdTitle} role.` : "";

    const roleOut = customOverride || hasJd ? jdTitle : p.role;
    const specsOut = Array.from(new Set([...selected, ...matched, ...allSkills])).slice(0, 3);

    const userLines = [
      "Write ONE concise resume headline line in the format '<Role Title> | <Specialty 1>, <Specialty 2>, <Specialty 3>' (at most 12 words, no sentences, no exclamation marks).",
      hasJd ? `Target Job Title: ${jdTitle}` : "",
      selected.length ? `Selected Skills to Emphasize: ${selected.join(", ")}` : "",
      hasJd ? `Target Job Skills: ${jdPool.join(", ")}` : "",
      matched.length ? `Candidate Skills Matching Job: ${matched.join(", ")}` : "",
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

// 4. resume-bullets-lora.jsonl (800+ examples: numbered custom points, acronym preservation, crisp third-person)
function buildBulletsDataset() {
  const sys =
    "Output crisp third-person action-verb resume bullets ('- ...') or 1-2 sentence project descriptions in plain text. No pronouns (I, me, my, we, our, you, your), no markdown, no invented facts.";
  const rows = [];

  const bulletTemplates = [
    {
      role: "Head, IT Asset and Inventory Platforms at Kestrel Financial",
      input: ["- Leading development of a CMDB portal and an Access Management System for the enterprise."],
      custom: "1. Leading a development team to build CMDB project. 2. Using django, python, vue and along with postgress. 3. Alignment with stakeholder on implementation, inventory and compliance. 4. Architect the project end-to-end with E2E and Agentic AI testing.",
      output: [
        "- Led an engineering team to architect and deliver the enterprise CMDB portal and Access Management System (AMS) end-to-end.",
        "- Built full-stack services using Python, Django, Vue.js, and PostgreSQL with automated E2E and Agentic AI testing workflows.",
        "- Aligned with enterprise stakeholders on IT asset inventory governance, access controls, and regulatory compliance standards.",
      ],
    },
    {
      role: "Head of Digital Channels at Pacific Clearing Corp",
      input: ["- Spearheaded the architecture and development of the mobile digital application using Swift."],
      custom: "emphasize serverless AWS Lambda and MongoDB Atlas scalability",
      output: [
        "- Architected and delivered the flagship native Swift and Kotlin mobile application with modern Compose UI and SwiftUI.",
        "- Engineered serverless backend integrations on AWS Lambda and MongoDB Atlas to sustain high transaction throughput.",
        "- Directed the Digital Channels department across mobile, web, and core platform services.",
      ],
    },
    {
      role: "Senior Backend Engineer at Northstar Payments",
      input: ["- Worked on payment APIs and Kafka consumers."],
      custom: "highlight idempotency, SLA reliability, and Ruby on Rails",
      output: [
        "- Engineered idempotent payment settlement APIs in Ruby on Rails and Go backed by Apache Kafka event streams.",
        "- Improved checkout reliability to 99.99% SLA through automated integration testing and dead-letter replay tooling.",
      ],
    },
    {
      role: "Senior Full-Stack Engineer at FieldOps Hub",
      input: ["- Built web and mobile features for field teams."],
      custom: "",
      output: [
        "- Delivered offline-capable React Native and TypeScript scheduling workflows integrated with GraphQL and PostgreSQL.",
        "- Standardized reusable UI components and E2E Playwright test suites, reducing release regressions across web and mobile.",
      ],
    },
    {
      role: "Principal Cloud Architect at Meridian Cloud",
      input: ["- Managed AWS infrastructure and CI/CD pipelines."],
      custom: "emphasize Terraform IaC, Kubernetes, and observability",
      output: [
        "- Architected multi-region AWS and Kubernetes landing zones provisioned with Terraform Infrastructure as Code (IaC).",
        "- Implemented OpenTelemetry observability and automated GitHub Actions CI/CD pipelines, cutting deployment lead time by 45%.",
      ],
    },
  ];

  for (let i = 0; i < 820; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const tpl = bulletTemplates[i % bulletTemplates.length];
    const targetRole = pick(TARGET_ROLES);
    const useTpl = i % 2 === 0;
    const roleHeader = useTpl ? tpl.role : `${p.roles[0].title} at ${p.roles[0].company}`;
    const existing = useTpl ? tpl.input : [`- ${p.roles[0].bullet}`];
    const extra = useTpl ? (i % 4 === 0 ? "" : tpl.custom) : pick(CUSTOM_INSTRUCTIONS);

    const outBullets = useTpl
      ? tpl.output
      : [
          `- ${p.roles[0].bullet.replace(/\.$/, "")}, leveraging ${sample(p.skills, 3).join(", ")}.`,
          `- Partnered with engineering and product stakeholders to maintain security, scalability, and delivery velocity.`,
        ];

    const userText = [
      `Target Role: ${targetRole}`,
      `Role: ${roleHeader}`,
      extra ? `Custom Instruction: ${extra}` : "",
      `Sharpen these resume bullets (one per line starting with "- ", crisp action verbs, third-person resume voice, no invented facts):`,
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

// 5. Diverse verify, skills, prose, weave, tone (300+ unique rows each)
function buildVerifyDataset() {
  const sys = "Fix grammar, remove pronouns and colon labels, preserve all real facts, and output plain text only.";
  const intros = [
    (p, r, sk) => `I am a ${p.role.toLowerCase()} with ${p.years} years of experience. I worked as ${r.title} at ${r.company} and my skills include ${sk}.`,
    (p, r, sk) => `Certainly! Here is the rewritten summary: As ${r.title} at ${r.company}, I led projects using ${sk} for ${p.years} years.`,
    (p, r, sk) => `Summary: I have ${p.years} years experience in ${p.domain}. We used ${sk} at ${r.company} where I served as ${r.title}.`,
    (p, r, sk) => `Sure, here's your text: My name is Alex and I am responsible for ${r.title} duties at ${r.company} using ${sk}.`,
  ];
  const outputs = [
    (p, r, sk) => `${p.role} with ${p.years} years of experience, including serving as ${r.title} at ${r.company} with expertise in ${sk}.`,
    (p, r, sk) => `Directed ${r.title} initiatives at ${r.company} over ${p.years} years, applying ${sk} across production systems.`,
    (p, r, sk) => `${r.title} at ${r.company} bringing ${p.years} years of experience in ${p.domain} and ${sk}.`,
    (p, r, sk) => `Led ${r.title} execution at ${r.company}, leveraging ${sk} to deliver reliable production software.`,
  ];
  const rows = [];
  for (let i = 0; i < 360; i++) {
    const p = PERSONAS[i % PERSONAS.length];
    const r = pick(p.roles);
    const sk = sample(p.skills, 4).join(", ");
    const injected = intros[i % intros.length](p, r, sk);
    const fixed = outputs[i % outputs.length](p, r, sk);
    rows.push({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: `${injected}\n\nCorrected:` },
        { role: "assistant", content: fixed },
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
