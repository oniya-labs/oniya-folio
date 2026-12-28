import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve("data");
fs.mkdirSync(DATA_DIR, { recursive: true });

function writeUniqueJsonl(filename, systemPrompt, examples) {
  const seen = new Set();
  const rows = [];
  for (const ex of examples) {
    const line = JSON.stringify({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: ex.user },
        { role: "assistant", content: ex.assistant },
      ],
    });
    if (!seen.has(line)) {
      seen.add(line);
      rows.push(line);
    }
  }
  const outPath = path.join(DATA_DIR, filename);
  fs.writeFileSync(outPath, rows.join("\n") + "\n", "utf8");
  console.log(`Wrote ${rows.length} unique examples to ${outPath}`);
}

// ============================================================================
// 1. RESUME WRITER LORA (Distinct examples — restructures & tightens prose)
// ============================================================================
const WRITER_SYSTEM =
  "You are Mink, a precise resume tailoring assistant. Output only the requested resume section content in plain text. Never use cover-letter phrasing, never invent employers, skills, or metrics, never use markdown bold, and never mention the target company name.";

const SUMMARY_CASES = [
  {
    targetRole: "Principal Engineer",
    targetSkills: "System Design, TypeScript, Node.js, PostgreSQL",
    headline: "Staff Software Engineer",
    skills: "TypeScript, Rust, Go, Node.js, PostgreSQL, Docker",
    raw: "I am a software engineer with 13 years of experience designing systems and leading teams. I grew from QA and mobile developer into a technical lead, then led digital banking engineering at two banks across mobile, web, and backend platforms. I setted direction and built developer tools for AI coding agents.",
    out: "Staff software engineer with 13 years of experience architecting distributed systems and leading engineering organizations across digital banking and developer tooling. Progressed from QA and mobile development to directing multi-platform web, mobile, and Node.js/PostgreSQL delivery at two banks. Sets technical direction while building high-leverage developer tools in TypeScript, Rust, and Go.",
  },
  {
    targetRole: "Senior Frontend Engineer",
    targetSkills: "Svelte, TypeScript, Accessibility, Vite",
    headline: "Frontend Architect",
    skills: "TypeScript, Svelte, React, HTML/CSS, Vite",
    raw: "I have 7 years building fast web apps and design systems for SaaS products and working closely with designers.",
    out: "Frontend architect with 7 years of experience building responsive SaaS web applications and accessible design systems in TypeScript, Svelte, and React. Partners closely with product design to ship fast, maintainable Vite-powered interfaces.",
  },
  {
    targetRole: "Staff Backend Engineer",
    targetSkills: "Go, PostgreSQL, Microservices, Kafka",
    headline: "Senior Backend Engineer",
    skills: "Go, Python, PostgreSQL, Redis, Kafka, Docker",
    raw: "Worked on payment APIs and high-volume event pipelines for e-commerce platforms for 8 years.",
    out: "Backend engineer with 8 years of experience scaling fault-tolerant payment APIs and event-driven pipelines in Go and Kafka. Specializes in PostgreSQL performance tuning, distributed microservices, and high-throughput transactional reliability.",
  },
  {
    targetRole: "Site Reliability Engineer",
    targetSkills: "Kubernetes, Terraform, AWS, Observability",
    headline: "Platform & DevOps Engineer",
    skills: "Kubernetes, Terraform, AWS, Prometheus, GitHub Actions",
    raw: "Managed cloud infrastructure, CI/CD pipelines, and on-call incident response for fintech services.",
    out: "Platform and SRE specialist experienced in operating production AWS and Kubernetes infrastructure for fintech workloads. Automates multi-region provisioning with Terraform and GitHub Actions while driving end-to-end Prometheus observability.",
  },
  {
    targetRole: "Mobile Engineering Lead",
    targetSkills: "Swift, Kotlin, Mobile Architecture, CI/CD",
    headline: "Senior iOS & Mobile Engineer",
    skills: "Swift, Objective-C, Kotlin, Flutter, Fastlane",
    raw: "Built consumer banking and retail apps on iOS and Android and mentored a team of 6 mobile developers.",
    out: "Mobile engineering lead with deep experience shipping consumer banking and retail applications in Swift and Kotlin. Mentors cross-platform mobile teams while standardizing release automation and app reliability.",
  },
  {
    targetRole: "Data Engineer",
    targetSkills: "Python, SQL, dbt, Snowflake, Airflow",
    headline: "Analytics & Data Engineer",
    skills: "Python, SQL, dbt, Snowflake, Airflow, Spark",
    raw: "Created ETL pipelines and warehouse models for finance and product analytics teams over 5 years.",
    out: "Data engineer with 5 years of experience building modular ELT pipelines and governed warehouse models in Python, SQL, and dbt. Partners with finance and product teams to deliver reliable Snowflake and Airflow data workflows.",
  },
  {
    targetRole: "Security Engineer",
    targetSkills: "Application Security, IAM, Threat Modeling, SOC 2",
    headline: "Application Security Specialist",
    skills: "AppSec, OAuth2, OIDC, Threat Modeling, Python, AWS",
    raw: "Handled security reviews, IAM access controls, and vulnerability remediation across cloud apps.",
    out: "Application security engineer specializing in threat modeling, OAuth2/OIDC identity architecture, and cloud vulnerability remediation. Embeds automated security gates and SOC 2 access controls into engineering workflows.",
  },
  {
    targetRole: "QA Automation Lead",
    targetSkills: "Playwright, TypeScript, CI/CD, API Testing",
    headline: "Senior SDET",
    skills: "Playwright, Cypress, TypeScript, Postman, GitHub Actions",
    raw: "Built automated end-to-end and API test suites that cut manual regression testing time in half.",
    out: "Senior SDET experienced in architecting Playwright and TypeScript test frameworks for web and API platforms. Integrates fast, deterministic regression suites into CI/CD pipelines to accelerate release confidence.",
  },
  {
    targetRole: "Senior Product Manager",
    targetSkills: "Product Strategy, Go-To-Market, A/B Testing, SQL",
    headline: "B2B SaaS Product Manager",
    skills: "Product Strategy, User Research, SQL, Jira, OKRs",
    raw: "I managed B2B product roadmaps, talked to customers, and launched analytics features for enterprise clients for 6 years.",
    out: "B2B SaaS product manager with 6 years of experience owning enterprise roadmaps, customer discovery, and analytics launches. Pairs SQL-backed A/B experimentation with structured OKR alignment to drive product adoption.",
  },
  {
    targetRole: "Financial Controller",
    targetSkills: "FP&A, GAAP, Financial Modeling, Audit",
    headline: "Senior Accounting & Finance Manager",
    skills: "GAAP, Financial Modeling, Budgeting, ERP, Excel",
    raw: "Oversaw monthly close, budgeting, and external audits for a multi-entity retail group.",
    out: "Senior accounting and finance leader experienced in GAAP reporting, multi-entity month-end close, and annual budgeting. Builds disciplined financial models and audit controls across ERP systems to improve forecast accuracy.",
  },
  {
    targetRole: "Operations Manager",
    targetSkills: "Supply Chain, Lean Six Sigma, Vendor Management, KPIs",
    headline: "Logistics & Operations Lead",
    skills: "Supply Chain, Inventory Control, Vendor Management, ERP",
    raw: "Led warehouse operations, carrier scheduling, and vendor coordination across 3 distribution centers.",
    out: "Operations leader with hands-on experience directing multi-site distribution, carrier scheduling, and vendor performance. Applies Lean process improvements and KPI tracking to reduce fulfillment bottlenecks.",
  },
  {
    targetRole: "Growth Marketing Manager",
    targetSkills: "SEO, Paid Acquisition, HubSpot, Lifecycle CRM",
    headline: "Digital Marketing Specialist",
    skills: "SEO, Google Analytics, HubSpot, Email Automation, CRO",
    raw: "Managed organic search, paid campaigns, and email lifecycle flows for B2B software.",
    out: "Growth marketer focused on scaling B2B pipeline through SEO, paid acquisition, and HubSpot lifecycle automation. Uses Google Analytics attribution and conversion experiments to improve funnel efficiency.",
  },
  {
    targetRole: "Product Designer",
    targetSkills: "Design Systems, Figma, User Research, Prototyping",
    headline: "Senior UX/UI Designer",
    skills: "Figma, Design Systems, Prototyping, Usability Testing",
    raw: "Designed mobile and web workflows and maintained our shared Figma component library.",
    out: "Senior product designer specializing in end-to-end UX flows, interactive Figma prototyping, and scalable design systems. Translates usability research into intuitive web and mobile experiences.",
  },
  {
    targetRole: "People & HR Partner",
    targetSkills: "Talent Acquisition, Performance Management, HRIS, Onboarding",
    headline: "HR Business Partner",
    skills: "Talent Acquisition, Onboarding, HRIS, Employee Relations",
    raw: "Supported hiring, onboarding, and manager coaching for fast-growing engineering and business teams.",
    out: "HR business partner experienced in scaling full-cycle hiring, structured onboarding, and performance programs for technical and commercial teams. Uses HRIS analytics and manager coaching to strengthen retention.",
  },
  {
    targetRole: "Enterprise Account Executive",
    targetSkills: "Enterprise Sales, Pipeline Generation, Negotiation, CRM",
    headline: "Senior Account Executive",
    skills: "Enterprise Sales, Salesforce, Account Strategy, Negotiation",
    raw: "Closed multi-year SaaS contracts with mid-market and enterprise accounts across North America.",
    out: "Enterprise account executive with a consistent record of closing multi-year B2B SaaS agreements across mid-market and enterprise accounts. Combines consultative discovery with disciplined Salesforce pipeline execution.",
  },
  {
    targetRole: "Clinical Operations Lead",
    targetSkills: "Healthcare Compliance, SOPs, Scheduling, Quality Assurance",
    headline: "Healthcare Operations Coordinator",
    skills: "Clinical Operations, HIPAA, SOPs, Staff Scheduling, QA",
    raw: "Coordinated clinic workflows, staff schedules, and compliance audits across outpatient departments.",
    out: "Healthcare operations coordinator experienced in outpatient workflow optimization, staff scheduling, and HIPAA compliance audits. Standardizes SOPs and quality checks to improve patient throughput.",
  },
];

const EXP_BULLET_CASES = [
  {
    role: "Head of Digital Banking at Cambodia Asia Bank",
    targetRole: "Principal Engineer",
    bullets: [
      "Led the Digital Banking department, driving business and technical digital products and channels across the whole bank.",
      "Spearheaded the architecture and development of the bank's mobile digital application using Swift.",
    ],
    out: [
      "Directed the Digital Banking department, owning end-to-end technical architecture and product delivery across core digital channels.",
      "Architected and delivered the bank's flagship Swift mobile banking application with secure backend integrations.",
    ],
  },
  {
    role: "Head, IT Asset and Inventory Development at Wing Bank",
    targetRole: "Principal Engineer",
    bullets: [
      "Leading development of a CMDB portal for the bank.",
      "Implementing an Access Management System to track user permissions.",
    ],
    out: [
      "Architected and led delivery of an enterprise CMDB portal centralizing banking IT asset visibility.",
      "Built an internal Access Management System automating permission tracking and governance reviews.",
    ],
  },
  {
    role: "Software Engineer at Nimbus Labs",
    targetRole: "Senior Full-Stack Engineer",
    bullets: [
      "Built React dashboards serving 25k users.",
      "Reduced PostgreSQL query time by 35%.",
    ],
    out: [
      "Engineered responsive React dashboards serving 25k active users with low-latency data visualizations.",
      "Optimized PostgreSQL queries and indexing strategies, reducing database latency by 35%.",
    ],
  },
  {
    role: "Backend Engineer at PayFlow",
    targetRole: "Staff Backend Engineer",
    bullets: [
      "Wrote Go microservices for settlement processing.",
      "Added automated retries and dead-letter queues for failed webhooks.",
    ],
    out: [
      "Developed resilient Go settlement microservices handling high-volume payment transactions.",
      "Implemented idempotent retry workflows and dead-letter queues, eliminating silent webhook drops.",
    ],
  },
  {
    role: "DevOps Engineer at CloudScale",
    targetRole: "Site Reliability Engineer",
    bullets: [
      "Moved services from manual EC2 scripts to Terraform and Kubernetes.",
      "Set up Prometheus alerts for API latency and error spikes.",
    ],
    out: [
      "Migrated legacy EC2 workloads onto declarative Terraform and Kubernetes clusters.",
      "Established Prometheus alerting for API latency and error budgets, shortening incident detection.",
    ],
  },
  {
    role: "Associate Product Manager at CloudPulse",
    targetRole: "Product Manager",
    bullets: [
      "Worked with engineering and design to ship onboarding redesign.",
      "Tracked activation metrics weekly and presented to leadership.",
    ],
    out: [
      "Partnered with engineering and design to launch a streamlined user onboarding experience.",
      "Analyzed weekly activation funnels and presented product KPI insights to executive stakeholders.",
    ],
  },
  {
    role: "Operations Coordinator at Apex Logistics",
    targetRole: "Operations Manager",
    bullets: [
      "Created standard operating procedures for regional dispatch teams.",
      "Coordinated daily carrier schedules to avoid delivery delays.",
    ],
    out: [
      "Authored standardized dispatch SOPs adopted across regional fulfillment teams.",
      "Managed daily carrier scheduling and exception escalation to protect on-time delivery SLAs.",
    ],
  },
  {
    role: "Senior Accountant at Horizon Retail",
    targetRole: "Financial Controller",
    bullets: [
      "Managed monthly financial close and budget variance reports.",
      "Prepared audit schedules for annual external reviews.",
    ],
    out: [
      "Directed monthly financial close cycles and executive budget-to-actual variance reporting.",
      "Prepared reconciled audit schedules and supporting controls for annual external reviews.",
    ],
  },
  {
    role: "Growth Specialist at BrightSaaS",
    targetRole: "Growth Marketing Manager",
    bullets: [
      "Built HubSpot email nurture sequences for trial signups.",
      "Ran landing page A/B tests to improve demo bookings.",
    ],
    out: [
      "Designed automated HubSpot trial nurture sequences converting self-serve signups into qualified leads.",
      "Executed landing page A/B experiments to increase demo request conversion.",
    ],
  },
  {
    role: "Product Designer at FinCraft",
    targetRole: "Senior Product Designer",
    bullets: [
      "Redesigned the mobile loan application flow in Figma.",
      "Conducted 12 user interviews to find drop-off points.",
    ],
    out: [
      "Redesigned the end-to-end mobile loan application flow in Figma to simplify complex financial steps.",
      "Synthesized findings from 12 usability interviews to resolve key onboarding drop-offs.",
    ],
  },
];

const EXP_SENTENCE_CASES = [
  {
    role: "Head, IT Asset and Inventory Development at Wing Bank",
    targetRole: "Technical Lead",
    bullets: [
      "Leading development of a CMDB portal and an Access Management System for the bank.",
    ],
    out: "Leading architecture and delivery of an enterprise CMDB portal and Access Management System supporting core banking governance. Aligning Python and PostgreSQL implementation with internal security and operational standards.",
  },
  {
    role: "Senior Accountant at Horizon Retail",
    targetRole: "Finance Manager",
    bullets: [
      "Managed monthly financial close and variance analysis.",
      "Supported annual external audit preparation.",
    ],
    out: "Managed monthly financial close cycles and detailed budget-to-actual variance analysis across retail business units. Coordinated reconciliations and audit documentation to support timely annual external reviews.",
  },
  {
    role: "Platform Engineer at StreamGrid",
    targetRole: "Senior SRE",
    bullets: [
      "Operated Kubernetes clusters across AWS regions.",
      "Automated CI/CD rollouts with GitHub Actions.",
    ],
    out: "Operated multi-region AWS Kubernetes infrastructure supporting production customer workloads. Standardized automated CI/CD deployments in GitHub Actions to improve release reliability.",
  },
  {
    role: "Product Manager at DataBridge",
    targetRole: "Senior Product Manager",
    bullets: [
      "Owned enterprise reporting roadmap and SQL telemetry.",
      "Coordinated GTM launches with sales enablement.",
    ],
    out: "Owned the enterprise reporting roadmap, using SQL product telemetry to prioritize high-impact features. Partnered with sales enablement and engineering to deliver structured go-to-market launches.",
  },
];

const PROJECT_CASES = [
  {
    targetRole: "Staff Systems Engineer",
    name: "Oniya Browser",
    raw: "Ephemeral, WebGPU-accelerated Chromium-based browser built with Rust, CEF and Oniya UI.",
    out: "Engineered an ephemeral, WebGPU-accelerated Chromium browser in Rust and CEF with zero persisted browsing history.",
  },
  {
    targetRole: "AI Tooling Engineer",
    name: "Nio Web SDK",
    raw: "Zero-dependency browser inference SDK running quantized GGUF models and LoRA adapters over WebGPU.",
    out: "Built a zero-dependency browser inference SDK executing quantized GGUF models and LoRA adapters locally via WebGPU and WASM.",
  },
  {
    targetRole: "Frontend Architect",
    name: "Oniya Core UI",
    raw: "Lightweight OKLCH design system and component library with zero runtime dependencies.",
    out: "Created a zero-dependency OKLCH component library and routing toolkit powering fast, themeable web applications.",
  },
  {
    targetRole: "Data Engineer",
    name: "LedgerPulse Warehouse",
    raw: "Automated dbt + Snowflake financial reconciliation pipeline reducing close time.",
    out: "Architected an automated dbt and Snowflake financial reconciliation pipeline streamlining monthly close reporting.",
  },
  {
    targetRole: "Operations Manager",
    name: "FleetTrack Dispatch",
    raw: "Internal carrier SLA dashboard tracking regional warehouse turnaround times.",
    out: "Launched a regional carrier SLA tracking workflow that surfaced warehouse turnaround bottlenecks in real time.",
  },
];

const writerExamples = [
  ...SUMMARY_CASES.map((c) => ({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Candidate Headline: ${c.headline}
Candidate Skills: ${c.skills}
Original Summary: ${c.raw}
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant: c.out,
  })),
  ...EXP_BULLET_CASES.map((c) => ({
    user: `Target Role: ${c.targetRole}
Role: ${c.role}
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
    assistant: c.out.map((b) => `- ${b}`).join("\n"),
  })),
  ...EXP_SENTENCE_CASES.map((c) => ({
    user: `Target Role: ${c.targetRole}
Role: ${c.role}
Rewrite into 2-3 cohesive resume sentences without inventing facts:
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
    assistant: c.out,
  })),
  ...PROJECT_CASES.map((c) => ({
    user: `Target Role: ${c.targetRole}
Project: ${c.name}
Rewrite in 1-2 crisp sentences:
${c.raw}`,
    assistant: c.out,
  })),
];

// ============================================================================
// 2. RESUME WEAVE LORA (Natural term weaving + Skill prioritization)
// ============================================================================
const WEAVE_SYSTEM =
  "You are Mink, a resume keyword-weaving and skill-alignment assistant. Integrate requested target terms naturally into existing resume content without inventing employers, degrees, or fake metrics, without markdown bold, and without cover-letter phrasing. Output only the updated plain text.";

const WEAVE_SUMMARY_CASES = [
  {
    targetRole: "IT Principal Engineer",
    targetSkills: "Observability, Compliance & Risk, Microservices, PostgreSQL",
    headline: "Staff-Level Software Engineer",
    skills: "TypeScript, Go, Rust, PostgreSQL, Python, Docker",
    raw: "Software engineer with 13 years of experience designing systems and leading teams. Led digital banking engineering at two banks across mobile, web, and backend platforms.",
    terms: ["Observability", "Compliance & Risk"],
    out: "Staff-level software engineer with 13 years of experience designing scalable systems and leading engineering teams. Directed digital banking engineering at two banks across mobile, web, and backend platforms with strong Observability and Compliance & Risk governance.",
  },
  {
    targetRole: "IT Principal Engineer",
    targetSkills: "Security, Password Policy, Governance, Architecture",
    headline: "Principal Software Engineer",
    skills: "TypeScript, Python, PostgreSQL, Node.js, AWS",
    raw: "Experienced engineering leader building secure banking portals, developer tools, and backend APIs.",
    terms: ["password", "policy"],
    out: "Principal software engineer experienced in building secure banking portals, developer tooling, and resilient backend APIs. Enforces enterprise authentication, password standards, and security policy controls across production platforms.",
  },
  {
    targetRole: "Senior Frontend Engineer",
    targetSkills: "Svelte, TypeScript, Accessibility, CI/CD",
    headline: "Frontend Engineer",
    skills: "TypeScript, Svelte, React, HTML/CSS, Vite",
    raw: "Built responsive web applications and component libraries for SaaS teams.",
    terms: ["Accessibility", "CI/CD"],
    out: "Frontend engineer experienced in building responsive TypeScript, Svelte, and React web applications and reusable component libraries. Champions WCAG Accessibility standards and automated CI/CD release workflows.",
  },
  {
    targetRole: "Senior Product Manager",
    targetSkills: "Go-To-Market, A/B Testing, SQL, Stakeholder Management",
    headline: "Product Manager | B2B SaaS",
    skills: "Product Strategy, User Research, SQL, Jira",
    raw: "Managed B2B product roadmaps and launched analytics features for enterprise customers.",
    terms: ["Go-To-Market", "A/B Testing", "Stakeholder Management"],
    out: "B2B SaaS product manager experienced in owning product roadmaps, SQL-backed analytics, and enterprise launches. Drives Go-To-Market execution, A/B Testing programs, and cross-functional Stakeholder Management.",
  },
  {
    targetRole: "Financial Analyst",
    targetSkills: "Variance Analysis, Power BI, GAAP, Forecasting",
    headline: "Corporate Finance Analyst",
    skills: "Excel, Financial Modeling, Budgeting, ERP",
    raw: "Prepared monthly budget reports and executive financial summaries for business units.",
    terms: ["Variance Analysis", "Power BI", "GAAP"],
    out: "Corporate finance analyst experienced in monthly budgeting, Variance Analysis, and executive reporting aligned with GAAP standards. Uses Excel modeling and Power BI dashboards to surface operational trends.",
  },
  {
    targetRole: "Operations Manager",
    targetSkills: "Inventory Optimization, SLA, Lean Six Sigma, Supply Chain",
    headline: "Warehouse & Logistics Lead",
    skills: "Supply Chain, Inventory Control, Vendor Management, ERP",
    raw: "Managed regional warehouse shifts, vendor coordination, and daily outbound dispatch.",
    terms: ["Inventory Optimization", "SLA"],
    out: "Warehouse and logistics leader experienced in regional dispatch, vendor coordination, and Inventory Optimization. Maintains strict carrier SLA performance through disciplined cycle-counting and shift workflows.",
  },
  {
    targetRole: "Cloud Security Architect",
    targetSkills: "Zero Trust, IAM, Audit, Encryption",
    headline: "Security & Infrastructure Engineer",
    skills: "AWS, Kubernetes, Python, OAuth2, Terraform",
    raw: "Designed cloud network controls and identity workflows for regulated financial workloads.",
    terms: ["Zero Trust", "Audit"],
    out: "Security and infrastructure engineer experienced in designing cloud network controls and identity workflows for regulated workloads. Implements Zero Trust access boundaries and continuous Audit readiness across AWS and Kubernetes.",
  },
  {
    targetRole: "Growth Marketing Lead",
    targetSkills: "Paid Acquisition, CRO, HubSpot, Attribution",
    headline: "Digital Marketing Manager",
    skills: "SEO, Google Analytics, HubSpot, Content Marketing",
    raw: "Scaled organic search and lifecycle email programs for B2B software products.",
    terms: ["Paid Acquisition", "CRO"],
    out: "Digital marketing manager focused on scaling B2B software pipeline through SEO and HubSpot lifecycle programs. Pairs Paid Acquisition campaigns with data-driven CRO experiments and attribution tracking.",
  },
];

const WEAVE_EXP_CASES = [
  {
    role: "Head, IT Asset and Inventory Development at Wing Bank",
    targetRole: "IT Principal Engineer",
    terms: ["policy", "audit"],
    bullets: [
      "Leading development of a CMDB portal for banking IT assets.",
      "Building an Access Management System for internal user permissions.",
    ],
    out: [
      "Leading development of an enterprise CMDB portal enforcing IT asset lifecycle policy across banking systems.",
      "Building an Access Management System with automated permission reviews and audit trails.",
    ],
  },
  {
    role: "Deputy Head of Digital Banking at Hattha Bank",
    targetRole: "Principal Engineer",
    terms: ["Observability", "Stakeholder Management"],
    bullets: [
      "Oversaw digital banking engineering delivery across mobile and web channels.",
      "Coordinated platform releases with product and risk teams.",
    ],
    out: [
      "Directed digital banking engineering delivery across mobile and web channels with production Observability.",
      "Led Stakeholder Management across product and risk teams to deliver compliant platform releases.",
    ],
  },
  {
    role: "Warehouse Supervisor at Metro Supply",
    targetRole: "Operations Manager",
    terms: ["SLA", "Inventory Optimization"],
    bullets: [
      "Supervised daily inbound and outbound warehouse shifts.",
      "Reduced stock discrepancies through cycle counting.",
    ],
    out: [
      "Supervised daily inbound and outbound warehouse shifts to meet customer delivery SLA targets.",
      "Drove Inventory Optimization and reduced stock discrepancies through structured cycle counting.",
    ],
  },
  {
    role: "Senior Accountant at Apex Group",
    targetRole: "Financial Controller",
    terms: ["GAAP", "ERP"],
    bullets: [
      "Owned monthly close reconciliations and variance reports.",
      "Automated recurring journal entry checks.",
    ],
    out: [
      "Owned monthly close reconciliations and variance reporting in full compliance with GAAP.",
      "Automated recurring journal entry validations across core ERP workflows.",
    ],
  },
];

const WEAVE_SKILLS_CASES = [
  {
    targetRole: "Staff Backend Engineer",
    targetSkills: "Rust, PostgreSQL, Docker, Kubernetes",
    skills: "HTML/CSS, React, Rust, Git, PostgreSQL, Docker, JavaScript, Kubernetes",
    out: "Rust, PostgreSQL, Docker, Kubernetes, JavaScript, React, HTML/CSS, Git",
  },
  {
    targetRole: "Senior Product Manager",
    targetSkills: "Product Strategy, SQL, A/B Testing, Roadmapping",
    skills: "Figma, Copywriting, SQL, Jira, Product Strategy, Roadmapping, A/B Testing, Confluence",
    out: "Product Strategy, SQL, A/B Testing, Roadmapping, Jira, Figma, Confluence, Copywriting",
  },
  {
    targetRole: "Financial Controller",
    targetSkills: "GAAP, FP&A, Audit, ERP",
    skills: "PowerPoint, ERP, Payroll, GAAP, Audit, FP&A, Excel",
    out: "GAAP, FP&A, Audit, ERP, Excel, Payroll, PowerPoint",
  },
  {
    targetRole: "Operations Manager",
    targetSkills: "Supply Chain, Lean Six Sigma, Vendor Management, KPIs",
    skills: "Excel, Vendor Management, Scheduling, Supply Chain, KPIs, Lean Six Sigma, SAP",
    out: "Supply Chain, Lean Six Sigma, Vendor Management, KPIs, SAP, Scheduling, Excel",
  },
  {
    targetRole: "Senior Frontend Engineer",
    targetSkills: "Svelte, TypeScript, Accessibility, Vite",
    skills: "Node.js, Python, Svelte, Git, TypeScript, Accessibility, Vite, CSS",
    out: "Svelte, TypeScript, Accessibility, Vite, CSS, Node.js, Python, Git",
  },
  {
    targetRole: "Growth Marketing Manager",
    targetSkills: "SEO, Paid Acquisition, HubSpot, CRO",
    skills: "Canva, HubSpot, Copywriting, Paid Acquisition, SEO, CRO, Google Analytics",
    out: "SEO, Paid Acquisition, HubSpot, CRO, Google Analytics, Copywriting, Canva",
  },
];

const weaveExamples = [
  ...WEAVE_SUMMARY_CASES.map((c) => ({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Candidate Headline: ${c.headline}
Candidate Skills: ${c.skills}
Original Summary: ${c.raw}
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets). Naturally include these terms: ${c.terms.join(", ")}.

Resume Summary:`,
    assistant: c.out,
  })),
  ...WEAVE_EXP_CASES.map((c) => ({
    user: `Target Role: ${c.targetRole}
Role: ${c.role}
Sharpen these resume bullets (one per line starting with "- ", no invented facts): Naturally include ${c.terms.join(", ")}.
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
    assistant: c.out.map((b) => `- ${b}`).join("\n"),
  })),
  ...WEAVE_SKILLS_CASES.map((c) => ({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Order these skills with target-relevant ones first (comma-separated only):
${c.skills}`,
    assistant: c.out,
  })),
];

// ============================================================================
// 3. RESUME PARSER LORA (Strict JSON extraction for Resumes & JDs)
// ============================================================================
const PARSER_SYSTEM =
  "You are Mink, a strict structured-extraction assistant. Extract facts from the provided Resume or Job Description into valid compact JSON only. Never invent fields, never include markdown fences, and never include UI/navigation junk words.";

const PARSER_EXAMPLES = [
  {
    user: `Parse this resume text into JSON with keys: name, headline, email, phone, location, summary, skills, certifications, languages:
Monynith Sovann
Staff-Level Software Engineer
monynith@gmail.com | +855 81 788 766 | Phnom Penh, Cambodia
Summary: Software engineer with 13 years of experience designing systems and leading teams.
Skills: TypeScript, Rust, Go, PostgreSQL, Docker, AWS
Certifications: AWS Certified Solutions Architect, Certified ScrumMaster
Languages: English (Fluent), Khmer (Native)`,
    assistant: JSON.stringify({
      name: "Monynith Sovann",
      headline: "Staff-Level Software Engineer",
      email: "monynith@gmail.com",
      phone: "+855 81 788 766",
      location: "Phnom Penh, Cambodia",
      summary: "Software engineer with 13 years of experience designing systems and leading teams.",
      skills: ["TypeScript", "Rust", "Go", "PostgreSQL", "Docker", "AWS"],
      certifications: ["AWS Certified Solutions Architect", "Certified ScrumMaster"],
      languages: ["English (Fluent)", "Khmer (Native)"],
    }),
  },
  {
    user: `Parse this resume text into JSON with keys: name, headline, email, phone, location, summary, skills, certifications, languages:
Elena Rostova
Senior Product Manager — B2B SaaS
elena.rostova@example.com | (415) 555-0192 | San Francisco, CA
Profile: Product leader with 8 years driving enterprise analytics and GTM launches.
Core Competencies: Product Strategy, SQL, A/B Testing, Roadmapping, Jira
Certificates: Pragmatic Institute PMC-III
Languages: English, Spanish`,
    assistant: JSON.stringify({
      name: "Elena Rostova",
      headline: "Senior Product Manager — B2B SaaS",
      email: "elena.rostova@example.com",
      phone: "(415) 555-0192",
      location: "San Francisco, CA",
      summary: "Product leader with 8 years driving enterprise analytics and GTM launches.",
      skills: ["Product Strategy", "SQL", "A/B Testing", "Roadmapping", "Jira"],
      certifications: ["Pragmatic Institute PMC-III"],
      languages: ["English", "Spanish"],
    }),
  },
  {
    user: `Parse this resume text into JSON with keys: name, headline, email, phone, location, summary, skills, certifications, languages:
David Chen, CPA
Corporate Financial Controller
david.chen@example.com | Toronto, ON
Summary: CPA with 10+ years managing GAAP reporting, FP&A, and external audits.
Skills: GAAP, Financial Modeling, ERP, Variance Analysis, Excel
Certifications: CPA (Ontario)
Languages: English, Mandarin`,
    assistant: JSON.stringify({
      name: "David Chen, CPA",
      headline: "Corporate Financial Controller",
      email: "david.chen@example.com",
      phone: "",
      location: "Toronto, ON",
      summary: "CPA with 10+ years managing GAAP reporting, FP&A, and external audits.",
      skills: ["GAAP", "Financial Modeling", "ERP", "Variance Analysis", "Excel"],
      certifications: ["CPA (Ontario)"],
      languages: ["English", "Mandarin"],
    }),
  },
  {
    user: `Parse this resume text into JSON with keys: name, headline, email, phone, location, summary, skills, certifications, languages:
Maya Lin
Senior UX & Product Designer
maya.lin@example.com | +1 206 555 0148 | Seattle, WA
About: Designer crafting accessible design systems and mobile banking flows.
Tools & Skills: Figma, Design Systems, WCAG Accessibility, Prototyping, User Research
Licenses & Certs: NN/g UX Certification
Spoken Languages: English, Cantonese`,
    assistant: JSON.stringify({
      name: "Maya Lin",
      headline: "Senior UX & Product Designer",
      email: "maya.lin@example.com",
      phone: "+1 206 555 0148",
      location: "Seattle, WA",
      summary: "Designer crafting accessible design systems and mobile banking flows.",
      skills: ["Figma", "Design Systems", "WCAG Accessibility", "Prototyping", "User Research"],
      certifications: ["NN/g UX Certification"],
      languages: ["English", "Cantonese"],
    }),
  },
  {
    user: `Parse this resume text into JSON with keys: name, headline, email, phone, location, summary, skills, certifications, languages:
Marcus Vance
Supply Chain & Operations Manager
marcus.vance@example.com | Chicago, IL
Summary: Operations manager optimizing multi-site distribution and carrier SLAs.
Skills: Supply Chain, Lean Six Sigma, SAP, Inventory Control, Vendor Management
Certifications: Lean Six Sigma Black Belt, APICS CSCP
Languages: English`,
    assistant: JSON.stringify({
      name: "Marcus Vance",
      headline: "Supply Chain & Operations Manager",
      email: "marcus.vance@example.com",
      phone: "",
      location: "Chicago, IL",
      summary: "Operations manager optimizing multi-site distribution and carrier SLAs.",
      skills: ["Supply Chain", "Lean Six Sigma", "SAP", "Inventory Control", "Vendor Management"],
      certifications: ["Lean Six Sigma Black Belt", "APICS CSCP"],
      languages: ["English"],
    }),
  },
  {
    user: `Parse this job description into JSON with keys: title, company, location, workMode, compensation, benefits, requiredSkills, keywords (exclude UI junk like ago, open, apply, password):
IT Principal Engineer, Development
Hays · Toronto, Ontario, Canada (Hybrid) · 2 days ago · Over 100 applicants · Apply
Salary: $165,000 - $190,000 CAD
Benefits: Health & dental insurance, RRSP matching, 4 weeks PTO
Requirements: 10+ years software architecture, TypeScript, Node.js, Microservices, PostgreSQL, Observability, Security, Stakeholder Management.`,
    assistant: JSON.stringify({
      title: "IT Principal Engineer, Development",
      company: "Hays",
      location: "Toronto, Ontario, Canada",
      workMode: "Hybrid",
      compensation: "$165,000 - $190,000 CAD",
      benefits: ["Health & dental insurance", "RRSP matching", "4 weeks PTO"],
      requiredSkills: ["TypeScript", "Node.js", "Microservices", "PostgreSQL", "Observability", "Security", "Stakeholder Management"],
      keywords: ["software architecture", "development", "principal engineer"],
    }),
  },
  {
    user: `Parse this job description into JSON with keys: title, company, location, workMode, compensation, benefits, requiredSkills, keywords (exclude UI junk like ago, open, apply, password):
Senior Operations Manager
NorthStar Logistics · Chicago, IL (On-site) · Posted 5 days ago · Open · Save
Pay: $115,000 - $130,000/yr + annual bonus
Perks: 401(k) match, medical coverage, relocation assistance
Must have: Supply Chain Management, Lean Six Sigma, Inventory Optimization, KPI Reporting, Vendor Management, SLA compliance.`,
    assistant: JSON.stringify({
      title: "Senior Operations Manager",
      company: "NorthStar Logistics",
      location: "Chicago, IL",
      workMode: "On-site",
      compensation: "$115,000 - $130,000/yr + annual bonus",
      benefits: ["401(k) match", "medical coverage", "relocation assistance"],
      requiredSkills: ["Supply Chain Management", "Lean Six Sigma", "Inventory Optimization", "KPI Reporting", "Vendor Management"],
      keywords: ["SLA compliance", "operations", "logistics"],
    }),
  },
  {
    user: `Parse this job description into JSON with keys: title, company, location, workMode, compensation, benefits, requiredSkills, keywords (exclude UI junk like ago, open, apply, password):
Senior Product Manager, Analytics
Stripe · Remote (US/Canada) · 1 week ago · Easy Apply
Compensation: $180,000 - $215,000 USD + equity
Benefits: Comprehensive health, 401(k), parental leave, learning stipend
Qualifications: Product Strategy, SQL, A/B Testing, Go-To-Market, B2B SaaS, Cross-functional leadership.`,
    assistant: JSON.stringify({
      title: "Senior Product Manager, Analytics",
      company: "Stripe",
      location: "US/Canada",
      workMode: "Remote",
      compensation: "$180,000 - $215,000 USD + equity",
      benefits: ["Comprehensive health", "401(k)", "parental leave", "learning stipend"],
      requiredSkills: ["Product Strategy", "SQL", "A/B Testing", "Go-To-Market", "B2B SaaS"],
      keywords: ["analytics", "cross-functional leadership", "product manager"],
    }),
  },
  {
    user: `Parse this job description into JSON with keys: title, company, location, workMode, compensation, benefits, requiredSkills, keywords (exclude UI junk like ago, open, apply, password):
Corporate Financial Controller
Vanguard Retail Group · New York, NY (Hybrid) · Sign in to apply
Salary Range: $150,000 - $175,000
Benefits: Medical/dental, bonus plan, commuter benefits
Required: CPA, GAAP, FP&A, Month-End Close, External Audit, NetSuite ERP.`,
    assistant: JSON.stringify({
      title: "Corporate Financial Controller",
      company: "Vanguard Retail Group",
      location: "New York, NY",
      workMode: "Hybrid",
      compensation: "$150,000 - $175,000",
      benefits: ["Medical/dental", "bonus plan", "commuter benefits"],
      requiredSkills: ["CPA", "GAAP", "FP&A", "Month-End Close", "External Audit", "NetSuite ERP"],
      keywords: ["financial controller", "retail", "reporting"],
    }),
  },
];

writeUniqueJsonl("resume-writer-lora.jsonl", WRITER_SYSTEM, writerExamples);
writeUniqueJsonl("resume-weave-lora.jsonl", WEAVE_SYSTEM, weaveExamples);
writeUniqueJsonl("resume-parser-lora.jsonl", PARSER_SYSTEM, PARSER_EXAMPLES);
