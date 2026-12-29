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
  return rows.length;
}

// ============================================================================
// 1. RESUME SUMMARY LORA (Executive 3rd-person summary synthesis)
// ============================================================================
const SUMMARY_SYSTEM =
  "You are Mink, a precise resume tailoring assistant. Always write in crisp third-person executive resume voice without first-person pronouns. Output only 2-3 flowing prose sentences in plain text. Never use cover-letter phrasing, never use pipe separators or colon labels, never invent employers, skills, or metrics, and never use markdown bold.";

const SUMMARY_BASE_CASES = [
  {
    targetRole: "Principal Engineer",
    targetSkills: "System Design, TypeScript, Node.js, PostgreSQL",
    headline: "Staff Software Engineer",
    skills: "TypeScript, Rust, Go, Node.js, PostgreSQL, Docker",
    roles: "Head of Digital Banking at Cambodia Asia Bank, Deputy Head of Digital Banking at Hattha Bank",
    raw: "I am a software engineer with 13 years of experience designing systems and leading teams. I grew from QA and mobile developer into a technical lead, then led digital banking engineering at two banks across mobile, web, and backend platforms. I set technical direction and built developer tools for AI coding agents.",
    out: "Staff software engineer with 13 years of experience architecting distributed systems and leading engineering organizations across digital banking and developer tooling. Progressed from QA and mobile development into technical leadership, ultimately directing multi-platform web, mobile, and backend delivery at two major banks. Owns end-to-end system architecture, balancing rapid product iteration with long-term operational maintainability and security. Guides cross-functional squads through technical direction, design reviews, and pragmatic architectural trade-offs. Deeply proficient across TypeScript, Rust, Go, Node.js, PostgreSQL, and Docker for high-reliability enterprise workloads. Actively builds open-source developer tools and AI coding agent workflows that elevate engineering velocity and code quality.",
  },
  {
    targetRole: "Staff Software Engineer",
    targetSkills: "Rust, Go, TypeScript, Architecture",
    headline: "Staff-Level Software Engineer",
    skills: "TypeScript, JavaScript, Rust, Go, Swift, SQL, Node.js, Vue.js, Tauri",
    roles: "Head of IT Asset Development at Wing Bank, Head of Digital Banking at Cambodia Asia Bank",
    raw: "As an experienced Staff-Level Software Engineer with over 13 years of experience in system design, leadership, and development, I have transformed from a QA and mobile developer to a technical lead overseeing digital banking initiatives. I have crafted developer tools that enhance efficiency for other engineers.",
    out: "Staff-level software engineer with over 13 years of experience designing scalable systems and leading cross-functional engineering teams. Advanced from QA engineering and native mobile development to directing enterprise digital banking platforms and IT asset governance systems. At Wing Bank, leads architecture and delivery for the CMDB portal and Access Management System across core infrastructure. Previously directed digital banking channels and Swift mobile delivery at Cambodia Asia Bank, aligning business strategy with resilient backend platforms. Combines executive technical leadership with hands-on systems engineering in TypeScript, JavaScript, Rust, Go, Swift, SQL, Node.js, and Tauri. Crafts open-source AI coding agent tooling and developer automation that measurably improve team efficiency and maintainability.",
  },
  {
    targetRole: "Senior Frontend Engineer",
    targetSkills: "Svelte, TypeScript, Accessibility, Vite",
    headline: "Frontend Architect",
    skills: "TypeScript, Svelte, React, HTML/CSS, Vite",
    roles: "Lead Frontend Engineer at CloudPulse, UI Engineer at PixelGrid",
    raw: "I have 7 years building fast web apps and design systems for SaaS products and working closely with designers.",
    out: "Frontend architect with 7 years of experience building responsive SaaS web applications and accessible design systems in TypeScript, Svelte, and React. Partners closely with product design to ship fast, maintainable Vite-powered interfaces.",
  },
  {
    targetRole: "Staff Backend Engineer",
    targetSkills: "Go, PostgreSQL, Microservices, Kafka",
    headline: "Senior Backend Engineer",
    skills: "Go, Python, PostgreSQL, Redis, Kafka, Docker",
    roles: "Staff Backend Engineer at PayStream, Backend Developer at ShopCore",
    raw: "I worked on payment APIs and high-volume event pipelines for e-commerce platforms for 8 years.",
    out: "Backend engineer with 8 years of experience scaling fault-tolerant payment APIs and event-driven pipelines in Go and Kafka. Specializes in PostgreSQL performance tuning, distributed microservices, and high-throughput transactional reliability.",
  },
  {
    targetRole: "Site Reliability Engineer",
    targetSkills: "Kubernetes, Terraform, AWS, Observability",
    headline: "Platform & DevOps Engineer",
    skills: "Kubernetes, Terraform, AWS, Prometheus, GitHub Actions",
    roles: "Senior SRE at FinVault, Cloud Engineer at DataDock",
    raw: "Managed cloud infrastructure, CI/CD pipelines, and on-call incident response for fintech services.",
    out: "Platform and SRE specialist experienced in operating production AWS and Kubernetes infrastructure for fintech workloads. Automates multi-region provisioning with Terraform and GitHub Actions while driving end-to-end Prometheus observability.",
  },
  {
    targetRole: "Mobile Engineering Lead",
    targetSkills: "Swift, Kotlin, Mobile Architecture, CI/CD",
    headline: "Senior iOS & Mobile Engineer",
    skills: "Swift, Kotlin, Flutter, GraphQL, Fastlane",
    roles: "Mobile Lead at NeoBank, iOS Engineer at TravelMate",
    raw: "I built consumer banking apps on iOS and Android and mentored mobile developers over 9 years.",
    out: "Mobile engineering lead with 9 years of experience delivering high-reliability consumer banking applications in Swift and Kotlin. Mentors cross-platform teams while standardizing modular architecture and automated Fastlane release pipelines.",
  },
  {
    targetRole: "AI Platform Engineer",
    targetSkills: "Python, PyTorch, LLM Inference, Vector Search",
    headline: "Machine Learning Engineer",
    skills: "Python, PyTorch, CUDA, FastAPI, Docker",
    roles: "ML Engineer at VectorLabs, Data Scientist at InsightCo",
    raw: "Deployed NLP models and retrieval pipelines into production APIs for enterprise search.",
    out: "Machine learning engineer focused on deploying production LLM inference services and semantic retrieval pipelines in Python and PyTorch. Builds low-latency FastAPI model endpoints backed by containerized GPU workflows.",
  },
  {
    targetRole: "Engineering Manager",
    targetSkills: "Engineering Leadership, Delivery, Architecture, Hiring",
    headline: "Technical Lead & Engineering Manager",
    skills: "Agile Delivery, System Architecture, TypeScript, Go, Mentoring",
    roles: "Engineering Manager at ScaleOps, Tech Lead at BrightPay",
    raw: "I managed 3 product squads, ran hiring loops, and aligned technical roadmaps with product leadership.",
    out: "Engineering manager experienced in scaling multi-squad product teams, technical hiring, and cross-functional roadmap execution. Balances architectural rigor with predictable delivery across TypeScript and Go services.",
  },
  {
    targetRole: "Data Platform Engineer",
    targetSkills: "SQL, dbt, Snowflake, Apache Spark, Python",
    headline: "Senior Data Engineer",
    skills: "Python, SQL, Snowflake, dbt, Airflow, Spark",
    roles: "Lead Data Engineer at MetricFlow, BI Developer at RetailIQ",
    raw: "I built warehouse pipelines, dbt models, and Airflow DAGs for analytics and finance teams.",
    out: "Data engineer specializing in reliable analytics warehouses, dbt transformation layers, and Apache Spark pipelines. Partners with finance and product stakeholders to deliver governed, SLA-backed datasets in Snowflake.",
  },
  {
    targetRole: "Security Engineer",
    targetSkills: "Application Security, IAM, Cloud Security, Threat Modeling",
    headline: "Senior Application Security Engineer",
    skills: "Threat Modeling, OAuth2, AWS IAM, SAST, Kubernetes",
    roles: "AppSec Lead at TrustBank, Security Analyst at CyberShield",
    raw: "Ran security reviews, hardened OAuth/IAM flows, and automated vulnerability scanning in CI.",
    out: "Application security engineer experienced in threat modeling, OAuth2/IAM hardening, and automated DevSecOps pipelines. Embeds SAST/DAST guardrails and cloud security controls across regulated banking and Kubernetes environments.",
  },
  {
    targetRole: "Product Manager",
    targetSkills: "Product Strategy, Roadmapping, SQL, Experimentation",
    headline: "Senior Product Manager",
    skills: "Product Strategy, OKRs, SQL, A/B Testing, Jira",
    roles: "Senior PM at FlowCRM, Product Analyst at GrowthHub",
    raw: "I owned B2B SaaS roadmaps, customer discovery, and analytics-driven feature launches for 6 years.",
    out: "B2B SaaS product manager with 6 years of experience owning enterprise roadmaps, customer discovery, and analytics launches. Pairs SQL-backed A/B experimentation with structured OKR alignment to drive product adoption.",
  },
  {
    targetRole: "Financial Controller",
    targetSkills: "FP&A, GAAP, Financial Modeling, Audit",
    headline: "Senior Accounting & Finance Manager",
    skills: "GAAP, Financial Modeling, Budgeting, ERP, Excel",
    roles: "Finance Manager at CrestRetail, Senior Accountant at AuditPro",
    raw: "I oversaw monthly close, budgeting, and external audits for a multi-entity retail group.",
    out: "Senior accounting and finance leader experienced in GAAP reporting, multi-entity month-end close, and annual budgeting. Builds disciplined financial models and audit controls across ERP systems to improve forecast accuracy.",
  },
  {
    targetRole: "Operations Manager",
    targetSkills: "Supply Chain, Lean Six Sigma, Vendor Management, KPIs",
    headline: "Logistics & Operations Lead",
    skills: "Supply Chain, Inventory Control, Vendor Management, ERP",
    roles: "Operations Lead at SwiftFreight, Warehouse Supervisor at CargoNet",
    raw: "Led warehouse operations, carrier scheduling, and vendor coordination across 3 distribution centers.",
    out: "Operations leader with hands-on experience directing multi-site distribution, carrier scheduling, and vendor performance. Applies Lean process improvements and KPI tracking to reduce fulfillment bottlenecks.",
  },
  {
    targetRole: "Growth Marketing Manager",
    targetSkills: "SEO, Paid Acquisition, HubSpot, Lifecycle CRM",
    headline: "Digital Marketing Specialist",
    skills: "SEO, Google Analytics, HubSpot, Email Automation, CRO",
    roles: "Growth Marketer at BrightSaaS, Demand Gen Specialist at AdPulse",
    raw: "I managed organic search, paid campaigns, and email lifecycle flows for B2B software.",
    out: "Growth marketer focused on scaling B2B pipeline through SEO, paid acquisition, and HubSpot lifecycle automation. Uses Google Analytics attribution and conversion experiments to improve funnel efficiency.",
  },
  {
    targetRole: "Product Designer",
    targetSkills: "Design Systems, Figma, User Research, Prototyping",
    headline: "Senior UX/UI Designer",
    skills: "Figma, Design Systems, Prototyping, Usability Testing",
    roles: "Senior Designer at FinCraft, UI/UX Designer at StudioNine",
    raw: "I designed mobile and web workflows and maintained our shared Figma component library.",
    out: "Senior product designer specializing in end-to-end UX flows, interactive Figma prototyping, and scalable design systems. Translates usability research into intuitive web and mobile experiences.",
  },
  {
    targetRole: "People & HR Partner",
    targetSkills: "Talent Acquisition, Performance Management, HRIS, Onboarding",
    headline: "HR Business Partner",
    skills: "Talent Acquisition, Onboarding, HRIS, Employee Relations",
    roles: "HRBP at CloudScale, Talent Specialist at PeopleFirst",
    raw: "Supported hiring, onboarding, and manager coaching for fast-growing engineering and business teams.",
    out: "HR business partner experienced in scaling full-cycle hiring, structured onboarding, and performance programs for technical and commercial teams. Uses HRIS analytics and manager coaching to strengthen retention.",
  },
  {
    targetRole: "Enterprise Account Executive",
    targetSkills: "Enterprise Sales, Pipeline Generation, Negotiation, CRM",
    headline: "Senior Account Executive",
    skills: "Enterprise Sales, Salesforce, Account Strategy, Negotiation",
    roles: "Enterprise AE at DealDesk, Account Manager at CloudForce",
    raw: "I closed multi-year SaaS contracts with mid-market and enterprise accounts across North America.",
    out: "Enterprise account executive with a consistent record of closing multi-year B2B SaaS agreements across mid-market and enterprise accounts. Combines consultative discovery with disciplined Salesforce pipeline execution.",
  },
  {
    targetRole: "Clinical Operations Lead",
    targetSkills: "Healthcare Compliance, SOPs, Scheduling, Quality Assurance",
    headline: "Healthcare Operations Coordinator",
    skills: "Clinical Operations, HIPAA, SOPs, Staff Scheduling, QA",
    roles: "Clinic Coordinator at CarePlus, Operations Specialist at MedLink",
    raw: "Coordinated clinic workflows, staff schedules, and compliance audits across outpatient departments.",
    out: "Healthcare operations coordinator experienced in outpatient workflow optimization, staff scheduling, and HIPAA compliance audits. Standardizes SOPs and quality checks to improve patient throughput.",
  },
  {
    targetRole: "Solutions Architect",
    targetSkills: "Cloud Architecture, APIs, Enterprise Integration, AWS",
    headline: "Principal Solutions Architect",
    skills: "AWS, Microservices, REST/GraphQL, Terraform, Security",
    roles: "Solutions Architect at FinGrid, Technical Consultant at NetBridge",
    raw: "My role involves designing cloud architectures and guiding enterprise customers through API integrations.",
    out: "Solutions architect experienced in designing resilient AWS cloud architectures and enterprise API integration blueprints. Guides technical stakeholders from discovery through production cutover with security-first patterns.",
  },
  {
    targetRole: "QA & Test Automation Lead",
    targetSkills: "Playwright, CI/CD, Test Strategy, API Testing",
    headline: "Lead QA Automation Engineer",
    skills: "Playwright, TypeScript, Cypress, Postman, GitHub Actions",
    roles: "QA Lead at BankCore, SDET at AppVerify",
    raw: "I built end-to-end test frameworks in Playwright and reduced regression cycles before releases.",
    out: "QA automation lead specializing in Playwright end-to-end test architectures, API contract verification, and CI release gates. Partners with engineering squads to catch regressions early and accelerate deployment confidence.",
  },
  {
    targetRole: "Technical Writer & DevRel",
    targetSkills: "API Documentation, SDK Guides, Developer Experience, Markdown",
    headline: "Staff Developer Advocate",
    skills: "OpenAPI, TypeScript, Technical Writing, Docs-as-Code, CLI Tooling",
    roles: "Developer Advocate at DevKit, Technical Writer at ApiHub",
    raw: "I write SDK guides, OpenAPI references, and sample apps to help developers adopt our platform.",
    out: "Developer advocate and technical writer focused on API documentation, interactive SDK guides, and developer onboarding experiences. Bridges product engineering and external developers through clear docs-as-code workflows.",
  },
  {
    targetRole: "Full-Stack Tech Lead",
    targetSkills: "TypeScript, Node.js, React, PostgreSQL, Docker",
    headline: "Full-Stack Engineering Lead",
    skills: "TypeScript, React, Node.js, PostgreSQL, Redis, Docker",
    roles: "Tech Lead at LedgerApp, Senior Full-Stack Developer at WebForge",
    raw: "I have 10 years building full-stack web platforms from database schema to frontend UI and leading small teams.",
    out: "Full-stack engineering lead with 10 years of experience architecting TypeScript, React, and Node.js applications backed by PostgreSQL. Guides small, high-ownership teams from database modeling through production UI delivery.",
  },
];

const summaryExamples = [];
for (const c of SUMMARY_BASE_CASES) {
  // Variant A: Standard rewrite with Recent Roles
  summaryExamples.push({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Candidate Headline: ${c.headline}
Candidate Skills: ${c.skills}
Recent Roles: ${c.roles}
Original Summary: ${c.raw}
Task: Rewrite and elevate Original Summary into 2-3 fresh, high-impact third-person executive resume sentences (do not copy Original Summary verbatim; convert any first-person phrasing into active third-person verbs; complete prose sentences only, no pipe separators, no semicolon lists, no headings, no colons, no markdown, no bullets) incorporating Recent Roles and Candidate Skills.

Resume Summary:`,
    assistant: c.out,
  });

  // Variant B: With custom instruction emphasizing leadership & architecture/impact
  summaryExamples.push({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Candidate Headline: ${c.headline}
Candidate Skills: ${c.skills}
Recent Roles: ${c.roles}
Original Summary: ${c.raw}
Custom Instruction: emphasize leadership and measurable business impact
Task: Rewrite and elevate Original Summary into 2-3 fresh, high-impact third-person executive resume sentences (do not copy Original Summary verbatim; convert any first-person phrasing into active third-person verbs; complete prose sentences only, no pipe separators, no semicolon lists, no headings, no colons, no markdown, no bullets) incorporating Recent Roles and Candidate Skills. Follow Custom Instruction: emphasize leadership and measurable business impact.

Resume Summary:`,
    assistant: c.out,
  });

  // Variant C: Minimal/headline-only or empty Original Summary synthesis
  summaryExamples.push({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Candidate Headline: ${c.headline}
Candidate Skills: ${c.skills}
Recent Roles: ${c.roles}
Original Summary: ${c.headline}
Task: Rewrite and elevate Original Summary into 2-3 fresh, high-impact third-person executive resume sentences (do not copy Original Summary verbatim; convert any first-person phrasing into active third-person verbs; complete prose sentences only, no pipe separators, no semicolon lists, no headings, no colons, no markdown, no bullets) incorporating Recent Roles and Candidate Skills.

Resume Summary:`,
    assistant: c.out,
  });
}

// ============================================================================
// 2. RESUME BULLETS LORA (Experience bullets + Project descriptions)
// ============================================================================
const BULLETS_SYSTEM =
  "You are Mink, a precise resume bullet and project editor. Output only crisp action-verb bullets (starting with '- ') or 1-2 sentence project descriptions in plain text. Never invent employers, degrees, or metrics, never use markdown bold, and never include preamble.";

const BULLET_CASES = [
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
      "Leading the CMDB portal and Access Management System for the bank.",
      "Collaborated with infrastructure and security teams to track hardware and software assets.",
    ],
    out: [
      "Directed engineering of the enterprise CMDB portal and Access Management System to centralize IT asset governance.",
      "Partnered with infrastructure and security teams to automate asset lifecycle visibility and access compliance controls.",
    ],
  },
  {
    role: "Deputy Head of Digital Banking at Hattha Bank",
    targetRole: "Engineering Manager",
    bullets: [
      "Managed mobile and web banking teams and oversaw new feature releases.",
      "Worked with vendors and internal stakeholders to modernize core banking APIs.",
    ],
    out: [
      "Led cross-functional mobile and web banking squads, governing release quality and platform reliability.",
      "Aligned external vendors and internal engineering teams to modernize core banking API integrations.",
    ],
  },
  {
    role: "Senior Frontend Engineer at CloudPulse",
    targetRole: "Staff Frontend Engineer",
    bullets: [
      "Built dashboard components in Svelte and TypeScript.",
      "Improved page load speed and fixed accessibility issues across forms.",
    ],
    out: [
      "Architected modular dashboard components in Svelte and TypeScript for high-density enterprise workflows.",
      "Optimized bundle delivery and resolved WCAG accessibility gaps across core form interfaces.",
    ],
  },
  {
    role: "Backend Engineer at PayStream",
    targetRole: "Staff Backend Engineer",
    bullets: [
      "Developed Go microservices for card settlement and webhook processing.",
      "Tuned PostgreSQL queries and added Redis caching for reporting endpoints.",
    ],
    out: [
      "Engineered fault-tolerant Go microservices handling card settlement and asynchronous webhook delivery.",
      "Reduced reporting endpoint latency through PostgreSQL query optimization and Redis caching layers.",
    ],
  },
  {
    role: "Platform Engineer at FinVault",
    targetRole: "Site Reliability Engineer",
    bullets: [
      "Maintained Kubernetes clusters on AWS using Terraform.",
      "Set up Prometheus alerts and GitHub Actions deployment workflows.",
    ],
    out: [
      "Operated multi-AZ AWS Kubernetes clusters provisioned via modular Terraform infrastructure-as-code.",
      "Implemented Prometheus alerting and automated GitHub Actions CI/CD pipelines to standardize safe rollouts.",
    ],
  },
  {
    role: "Mobile Engineer at TravelMate",
    targetRole: "Mobile Engineering Lead",
    bullets: [
      "Built offline booking sync in Swift and Kotlin.",
      "Reduced crash rates and automated App Store builds with Fastlane.",
    ],
    out: [
      "Designed resilient offline booking synchronization across Swift iOS and Kotlin Android clients.",
      "Eliminated critical runtime crashes and automated mobile release distribution via Fastlane CI.",
    ],
  },
  {
    role: "Data Engineer at MetricFlow",
    targetRole: "Senior Data Engineer",
    bullets: [
      "Created dbt models in Snowflake for revenue and churn dashboards.",
      "Monitored nightly Airflow pipelines and fixed schema drift issues.",
    ],
    out: [
      "Built tested dbt transformation models in Snowflake powering executive revenue and retention reporting.",
      "Hardened nightly Airflow orchestration with automated schema validation and SLA alerting.",
    ],
  },
  {
    role: "Product Manager at FlowCRM",
    targetRole: "Senior Product Manager",
    bullets: [
      "Owned the enterprise onboarding roadmap and prioritized customer requests.",
      "Used SQL funnels to track activation and run A/B experiments.",
    ],
    out: [
      "Owned the enterprise onboarding roadmap, translating customer discovery into prioritized quarterly milestones.",
      "Analyzed SQL activation funnels and executed A/B experiments to remove self-serve adoption friction.",
    ],
  },
  {
    role: "Operations Lead at SwiftFreight",
    targetRole: "Operations Manager",
    bullets: [
      "Created standard SOPs for warehouse dispatch teams.",
      "Coordinated daily carrier schedules and resolved delivery delays.",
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
  {
    role: "HR Business Partner at CloudScale",
    targetRole: "People & HR Partner",
    bullets: [
      "Partnered with engineering managers on hiring plans and onboarding.",
      "Ran quarterly engagement surveys and manager coaching sessions.",
    ],
    out: [
      "Partnered with engineering leadership on headcount planning, structured interviews, and 90-day onboarding.",
      "Analyzed quarterly engagement surveys and coached managers on retention and performance calibration.",
    ],
  },
  {
    role: "Enterprise Account Executive at DealDesk",
    targetRole: "Enterprise Account Executive",
    bullets: [
      "Managed full-cycle enterprise deals in Salesforce from discovery to close.",
      "Collaborated with legal and security teams to complete procurement reviews.",
    ],
    out: [
      "Executed full-cycle enterprise SaaS deals in Salesforce from executive discovery through multi-year close.",
      "Coordinated legal, infosec, and procurement stakeholders to streamline enterprise contract execution.",
    ],
  },
];

const PROJECT_CASES = [
  {
    targetRole: "Principal Engineer",
    name: "Oniya Folio",
    raw: "Local-first resume tailoring studio built with Svelte 5 and in-browser Mink AI inference.",
    out: "Architected a local-first resume tailoring studio in Svelte 5 featuring browser-native Mink AI inference, deterministic JD scoring, and print-ready PDF export.",
  },
  {
    targetRole: "Staff Software Engineer",
    name: "AI Coding Agent CLI",
    raw: "Open-source CLI in Rust and TypeScript that automates code review and refactoring workflows.",
    out: "Built an open-source developer CLI in Rust and TypeScript that streamlines automated code review, context retrieval, and multi-file refactoring.",
  },
  {
    targetRole: "Data Platform Engineer",
    name: "Warehouse Cost Monitor",
    raw: "Python and SQL tool tracking Snowflake query spend and flagging unindexed tables.",
    out: "Developed a Python and SQL observability tool that monitors Snowflake compute spend and flags inefficient warehouse queries.",
  },
  {
    targetRole: "Product Designer",
    name: "Core Design Tokens",
    raw: "Shared Figma and CSS token library supporting light/dark themes across 6 web apps.",
    out: "Created a unified Figma and CSS design-token system enabling accessible light/dark theming across six production web applications.",
  },
  {
    targetRole: "Site Reliability Engineer",
    name: "Zero-Downtime Cluster Migrator",
    raw: "Terraform and Go utility automating blue/green Kubernetes node pool upgrades.",
    out: "Engineered a Terraform and Go automation utility enabling zero-downtime blue/green Kubernetes node pool upgrades.",
  },
  {
    targetRole: "Mobile Engineering Lead",
    name: "Biometric Auth SDK",
    raw: "Lightweight Swift and Kotlin module standardizing FaceID and keystore authentication.",
    out: "Designed a reusable Swift and Kotlin biometric authentication module standardizing FaceID and hardware-backed keystore security.",
  },
];

const bulletsExamples = [];
for (const c of BULLET_CASES) {
  bulletsExamples.push({
    user: `Target Role: ${c.targetRole}
Role: ${c.role}
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
    assistant: c.out.map((b) => `- ${b}`).join("\n"),
  });
  bulletsExamples.push({
    user: `Target Role: ${c.targetRole}
Role: ${c.role}
Custom Instruction: emphasize ownership and technical depth
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
    assistant: c.out.map((b) => `- ${b}`).join("\n"),
  });
}
for (const p of PROJECT_CASES) {
  bulletsExamples.push({
    user: `Target Role: ${p.targetRole}
Project: ${p.name}
Rewrite in 1-2 crisp sentences:
${p.raw}`,
    assistant: p.out,
  });
  bulletsExamples.push({
    user: `Target Role: ${p.targetRole}
Project: ${p.name}
Custom Instruction: highlight architecture and impact
Rewrite in 1-2 crisp sentences:
${p.raw}`,
    assistant: p.out,
  });
}

// ============================================================================
// 3. RESUME PROSE LORA (Experience bullets -> 2-3 cohesive prose sentences)
// ============================================================================
const PROSE_SYSTEM =
  "You are Mink, a precise resume prose writer. Convert experience bullets into 2-3 cohesive third-person resume sentences in plain text. Never use bullets, colons, first-person pronouns, or markdown bold, and never invent facts.";

const PROSE_CASES = [
  {
    role: "Head of Digital Banking at Cambodia Asia Bank",
    targetRole: "Principal Engineer",
    bullets: [
      "Led the Digital Banking department across business and technical channels.",
      "Architected and delivered the bank's mobile banking app using Swift.",
    ],
    out: "Directed the Digital Banking department, aligning product strategy and technical architecture across all digital banking channels. Architected and delivered the bank's flagship Swift mobile banking application with secure core integrations.",
  },
  {
    role: "Head, IT Asset and Inventory Development at Wing Bank",
    targetRole: "Principal Engineer",
    bullets: [
      "Leading the CMDB portal and Access Management System for the bank.",
      "Collaborated with security and infrastructure teams on asset tracking.",
    ],
    out: "Leads engineering of the bank's enterprise CMDB portal and Access Management System. Partners with infrastructure and security teams to centralize asset visibility and access governance.",
  },
  {
    role: "Senior Backend Engineer at PayStream",
    targetRole: "Staff Backend Engineer",
    bullets: [
      "Built Go payment settlement services and Kafka consumers.",
      "Tuned PostgreSQL indexes and Redis caching for high throughput.",
    ],
    out: "Engineered fault-tolerant Go payment settlement services and Kafka event consumers for high-volume transactions. Improved API latency and database resilience through targeted PostgreSQL indexing and Redis caching.",
  },
  {
    role: "Frontend Architect at CloudPulse",
    targetRole: "Staff Frontend Engineer",
    bullets: [
      "Led the Svelte and TypeScript migration for enterprise analytics.",
      "Built an accessible shared UI component library.",
    ],
    out: "Spearheaded the migration of enterprise analytics workflows to Svelte and TypeScript, establishing a shared accessible UI component library that accelerated cross-team feature delivery.",
  },
  {
    role: "Platform Engineer at FinVault",
    targetRole: "Site Reliability Engineer",
    bullets: [
      "Managed AWS Kubernetes clusters with Terraform.",
      "Automated CI/CD pipelines and Prometheus alerting.",
    ],
    out: "Operated production AWS Kubernetes infrastructure using modular Terraform configurations. Automated CI/CD deployment pipelines and Prometheus observability to strengthen service reliability.",
  },
  {
    role: "Mobile Lead at NeoBank",
    targetRole: "Mobile Engineering Lead",
    bullets: [
      "Owned iOS and Android banking architecture in Swift and Kotlin.",
      "Standardized Fastlane releases and mentored 6 mobile engineers.",
    ],
    out: "Owned cross-platform iOS and Android banking architecture in Swift and Kotlin across high-traffic consumer releases. Mentored six mobile engineers while standardizing automated Fastlane CI/CD pipelines.",
  },
  {
    role: "Senior Product Manager at FlowCRM",
    targetRole: "Product Manager",
    bullets: [
      "Defined B2B onboarding roadmap and quarterly OKRs.",
      "Ran SQL funnel analysis and A/B experiments.",
    ],
    out: "Owned the B2B enterprise onboarding roadmap and quarterly OKR alignment across product and engineering squads. Used SQL funnel diagnostics and controlled A/B experiments to improve user activation.",
  },
  {
    role: "Senior Accounting Manager at CrestRetail",
    targetRole: "Financial Controller",
    bullets: [
      "Directed multi-entity GAAP month-end close and annual budgeting.",
      "Prepared audit schedules and ERP internal controls.",
    ],
    out: "Directed multi-entity GAAP month-end close cycles and annual operating budgets. Strengthened ERP internal controls and delivered reconciled audit schedules for external reviews.",
  },
  {
    role: "Operations Lead at SwiftFreight",
    targetRole: "Operations Manager",
    bullets: [
      "Standardized dispatch SOPs across 3 regional distribution hubs.",
      "Managed carrier scheduling and SLA exception resolution.",
    ],
    out: "Standardized dispatch SOPs across three regional distribution hubs to streamline fulfillment workflows. Managed daily carrier scheduling and exception escalation to maintain on-time delivery SLAs.",
  },
  {
    role: "Senior UX Designer at FinCraft",
    targetRole: "Product Designer",
    bullets: [
      "Redesigned mobile loan onboarding in Figma.",
      "Conducted usability interviews and maintained design tokens.",
    ],
    out: "Redesigned the mobile loan onboarding experience in Figma based on structured usability interviews. Maintained shared design tokens and component specifications across web and mobile teams.",
  },
];

const proseExamples = [];
for (const c of PROSE_CASES) {
  proseExamples.push({
    user: `Target Role: ${c.targetRole}
Role: ${c.role}
Rewrite into 2-3 cohesive resume sentences without inventing facts:
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
    assistant: c.out,
  });
  proseExamples.push({
    user: `Target Role: ${c.targetRole}
Role: ${c.role}
Custom Instruction: focus on measurable delivery and cross-team alignment
Rewrite into 2-3 cohesive resume sentences without inventing facts:
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
    assistant: c.out,
  });
}

// ============================================================================
// 4. RESUME WEAVE LORA (Natural keyword weaving into summary & bullets)
// ============================================================================
const WEAVE_SYSTEM =
  "You are Mink, a resume keyword-weaving assistant. Write in third-person resume voice without first-person pronouns. Integrate requested target terms naturally into existing resume content without inventing employers, degrees, or fake metrics, without markdown bold, and without cover-letter phrasing. Output only the updated plain text.";

const WEAVE_CASES = [
  {
    kind: "summary",
    targetRole: "Principal Software Engineer",
    targetSkills: "Distributed Systems, Rust, Kubernetes, Observability",
    headline: "Staff Software Engineer",
    skills: "TypeScript, Rust, Go, Node.js, PostgreSQL",
    terms: ["Distributed Systems", "Observability"],
    raw: "Staff software engineer with 13 years of experience architecting banking platforms and developer tooling in TypeScript, Rust, and Go.",
    out: "Staff software engineer with 13 years of experience architecting distributed systems, banking platforms, and developer tooling in TypeScript, Rust, and Go. Drives platform reliability and end-to-end observability across high-throughput web, mobile, and backend services.",
  },
  {
    kind: "summary",
    targetRole: "Senior Frontend Architect",
    targetSkills: "Svelte, Accessibility, Design Systems, Performance",
    headline: "Frontend Lead",
    skills: "TypeScript, Svelte, React, CSS",
    terms: ["Accessibility", "Design Systems"],
    raw: "Frontend lead with 7 years of experience building fast SaaS web applications in TypeScript and Svelte.",
    out: "Frontend lead with 7 years of experience building fast SaaS web applications and scalable design systems in TypeScript and Svelte. Champions WCAG accessibility and clean component architecture across product engineering teams.",
  },
  {
    kind: "summary",
    targetRole: "Staff Backend Engineer",
    targetSkills: "Go, PostgreSQL, Event-Driven Architecture, Idempotency",
    headline: "Senior Backend Engineer",
    skills: "Go, PostgreSQL, Kafka, Redis",
    terms: ["Event-Driven Architecture", "Idempotency"],
    raw: "Backend engineer with 8 years of experience scaling payment APIs in Go and PostgreSQL.",
    out: "Backend engineer with 8 years of experience scaling payment APIs and event-driven architecture in Go and PostgreSQL. Enforces strict idempotency, fault tolerance, and low-latency transactional reliability.",
  },
  {
    kind: "summary",
    targetRole: "Engineering Manager",
    targetSkills: "Cross-Functional Leadership, Architecture Reviews, Mentoring",
    headline: "Technical Lead",
    skills: "TypeScript, Go, System Design, Delivery",
    terms: ["Architecture Reviews", "Mentoring"],
    raw: "Technical lead experienced in guiding product engineering squads and shipping backend and web platforms.",
    out: "Technical lead experienced in guiding cross-functional product squads, running structured architecture reviews, and mentoring senior engineers across backend and web platforms.",
  },
  {
    kind: "summary",
    targetRole: "Product Manager",
    targetSkills: "OKRs, Customer Discovery, Experimentation, Roadmapping",
    headline: "Senior Product Manager",
    skills: "Product Strategy, SQL, Jira, Analytics",
    terms: ["Customer Discovery", "OKRs"],
    raw: "Product manager with 6 years of experience launching B2B SaaS features backed by SQL analytics.",
    out: "Product manager with 6 years of experience leading customer discovery, OKRs, and data-backed B2B SaaS launches. Translates SQL analytics and user feedback into high-impact product roadmaps.",
  },
  {
    kind: "summary",
    targetRole: "Financial Controller",
    targetSkills: "GAAP, Month-End Close, Internal Controls, Forecasting",
    headline: "Accounting & Finance Lead",
    skills: "GAAP, ERP, Budgeting, Excel",
    terms: ["Internal Controls", "Forecasting"],
    raw: "Finance leader experienced in multi-entity GAAP reporting, month-end close, and annual budgeting.",
    out: "Finance leader experienced in multi-entity GAAP reporting, disciplined month-end close, and rolling financial forecasting. Strengthens ERP internal controls and audit readiness across operating entities.",
  },
  {
    kind: "exp",
    role: "Head of Digital Banking at Cambodia Asia Bank",
    targetRole: "Principal Engineer",
    terms: ["System Architecture", "API Gateway"],
    bullets: [
      "Directed the Digital Banking department across mobile and web channels.",
      "Delivered the Swift mobile banking application.",
    ],
    outBullets: [
      "Directed Digital Banking system architecture across mobile, web, and API gateway channels.",
      "Delivered the Swift mobile banking application integrated with core banking APIs.",
    ],
  },
  {
    kind: "exp",
    role: "Backend Engineer at PayStream",
    targetRole: "Staff Backend Engineer",
    terms: ["Idempotency", "Observability"],
    bullets: [
      "Developed Go microservices for payment settlement.",
      "Tuned PostgreSQL queries for reporting endpoints.",
    ],
    outBullets: [
      "Developed Go payment settlement microservices with strict idempotency and structured observability.",
      "Tuned PostgreSQL queries and indexing to accelerate high-volume reporting endpoints.",
    ],
  },
  {
    kind: "exp",
    role: "Platform Engineer at FinVault",
    targetRole: "Site Reliability Engineer",
    terms: ["Disaster Recovery", "SLO"],
    bullets: [
      "Managed AWS Kubernetes clusters with Terraform.",
      "Built Prometheus alerting for production services.",
    ],
    outBullets: [
      "Managed multi-region AWS Kubernetes clusters with Terraform and automated disaster recovery drills.",
      "Built Prometheus SLO dashboards and alerting to protect production uptime.",
    ],
  },
  {
    kind: "exp",
    role: "Product Manager at FlowCRM",
    targetRole: "Senior Product Manager",
    terms: ["Product-Led Growth", "Cohort Analysis"],
    bullets: [
      "Owned the enterprise onboarding roadmap.",
      "Tracked trial activation using SQL funnels.",
    ],
    outBullets: [
      "Owned the enterprise onboarding and product-led growth roadmap across self-serve tiers.",
      "Tracked trial activation and retention via SQL funnels and cohort analysis.",
    ],
  },
  {
    kind: "exp",
    role: "Operations Lead at SwiftFreight",
    targetRole: "Operations Manager",
    terms: ["Root Cause Analysis", "Throughput"],
    bullets: [
      "Managed daily carrier scheduling across 3 hubs.",
      "Standardized dispatch SOPs for fulfillment teams.",
    ],
    outBullets: [
      "Managed daily carrier scheduling across three hubs, applying root cause analysis to protect SLA adherence.",
      "Standardized dispatch SOPs to improve warehouse turnaround and daily fulfillment throughput.",
    ],
  },
];

const weaveExamples = [];
for (const c of WEAVE_CASES) {
  if (c.kind === "summary") {
    weaveExamples.push({
      user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Candidate Headline: ${c.headline}
Candidate Skills: ${c.skills}
Original Summary: ${c.raw}
Task: Rewrite and elevate Original Summary into 2-3 fresh, high-impact third-person executive resume sentences (do not copy Original Summary verbatim; convert any first-person phrasing into active third-person verbs; complete prose sentences only, no pipe separators, no semicolon lists, no headings, no colons, no markdown, no bullets) incorporating Recent Roles and Candidate Skills. Naturally include these terms: ${c.terms.join(", ")}.

Resume Summary:`,
      assistant: c.out,
    });
    weaveExamples.push({
      user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Candidate Headline: ${c.headline}
Candidate Skills: ${c.skills}
Original Summary: ${c.raw}
Custom Instruction: weave missing keywords smoothly without sounding repetitive
Task: Rewrite Original Summary incorporating ${c.terms.join(", ")}.

Resume Summary:`,
      assistant: c.out,
    });
  } else {
    weaveExamples.push({
      user: `Target Role: ${c.targetRole}
Role: ${c.role}
Sharpen these resume bullets (one per line starting with "- ", no invented facts): Naturally include ${c.terms.join(", ")}.
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
      assistant: c.outBullets.map((b) => `- ${b}`).join("\n"),
    });
    weaveExamples.push({
      user: `Target Role: ${c.targetRole}
Role: ${c.role}
Rewrite into 2-3 cohesive resume sentences without inventing facts: (Naturally include ${c.terms.join(", ")}.)
${c.bullets.map((b) => `- ${b}`).join("\n")}`,
      assistant: c.outBullets.join(" "),
    });
  }
}

// ============================================================================
// 5. RESUME SKILLS LORA (JD-aligned skill prioritization)
// ============================================================================
const SKILLS_SYSTEM =
  "You are Mink, a resume skills prioritizer. Output only a comma-separated list of skills with target-relevant skills first. Never invent new skills and never add explanations.";

const SKILLS_CASES = [
  {
    targetRole: "Staff Backend Engineer",
    targetSkills: "Rust, Go, PostgreSQL, Docker",
    skills: ["HTML/CSS", "Vue.js", "PostgreSQL", "TypeScript", "Go", "Docker", "Rust", "Figma"],
    out: "Rust, Go, PostgreSQL, Docker, TypeScript, Vue.js, HTML/CSS, Figma",
  },
  {
    targetRole: "Senior Frontend Engineer",
    targetSkills: "Svelte, TypeScript, Vite, CSS",
    skills: ["Python", "Docker", "CSS", "TypeScript", "SQL", "Svelte", "Vite"],
    out: "Svelte, TypeScript, Vite, CSS, SQL, Python, Docker",
  },
  {
    targetRole: "Mobile Engineering Lead",
    targetSkills: "Swift, Kotlin, Fastlane, GraphQL",
    skills: ["React", "GraphQL", "PostgreSQL", "Swift", "Fastlane", "Kotlin", "Node.js"],
    out: "Swift, Kotlin, Fastlane, GraphQL, Node.js, React, PostgreSQL",
  },
  {
    targetRole: "Site Reliability Engineer",
    targetSkills: "Kubernetes, Terraform, AWS, Prometheus",
    skills: ["JavaScript", "Prometheus", "AWS", "React", "Terraform", "Kubernetes", "Git"],
    out: "Kubernetes, Terraform, AWS, Prometheus, Git, JavaScript, React",
  },
  {
    targetRole: "Data Platform Engineer",
    targetSkills: "Snowflake, dbt, SQL, Apache Spark, Python",
    skills: ["Excel", "Python", "Airflow", "SQL", "Snowflake", "dbt", "Apache Spark"],
    out: "Snowflake, dbt, SQL, Apache Spark, Python, Airflow, Excel",
  },
  {
    targetRole: "Product Manager",
    targetSkills: "Product Strategy, OKRs, SQL, A/B Testing",
    skills: ["Figma", "A/B Testing", "Jira", "SQL", "OKRs", "Product Strategy", "Notion"],
    out: "Product Strategy, OKRs, SQL, A/B Testing, Jira, Figma, Notion",
  },
  {
    targetRole: "Financial Controller",
    targetSkills: "GAAP, Financial Modeling, Budgeting, ERP",
    skills: ["PowerPoint", "ERP", "Budgeting", "GAAP", "SQL", "Financial Modeling", "Excel"],
    out: "GAAP, Financial Modeling, Budgeting, ERP, Excel, SQL, PowerPoint",
  },
  {
    targetRole: "Growth Marketing Manager",
    targetSkills: "SEO, HubSpot, Paid Acquisition, CRO",
    skills: ["Canva", "CRO", "HubSpot", "SEO", "Copywriting", "Paid Acquisition", "Google Analytics"],
    out: "SEO, HubSpot, Paid Acquisition, CRO, Google Analytics, Copywriting, Canva",
  },
  {
    targetRole: "Product Designer",
    targetSkills: "Figma, Design Systems, Prototyping, Usability Testing",
    skills: ["HTML/CSS", "Usability Testing", "Prototyping", "Figma", "Notion", "Design Systems"],
    out: "Figma, Design Systems, Prototyping, Usability Testing, HTML/CSS, Notion",
  },
  {
    targetRole: "Operations Manager",
    targetSkills: "Supply Chain, Lean Six Sigma, Vendor Management, KPIs",
    skills: ["Excel", "KPIs", "ERP", "Vendor Management", "Supply Chain", "Lean Six Sigma"],
    out: "Supply Chain, Lean Six Sigma, Vendor Management, KPIs, ERP, Excel",
  },
  {
    targetRole: "QA Automation Lead",
    targetSkills: "Playwright, TypeScript, API Testing, CI/CD",
    skills: ["Jira", "CI/CD", "Postman", "TypeScript", "Playwright", "API Testing", "SQL"],
    out: "Playwright, TypeScript, API Testing, CI/CD, Postman, SQL, Jira",
  },
  {
    targetRole: "AI Platform Engineer",
    targetSkills: "Python, PyTorch, LLM Inference, FastAPI",
    skills: ["Docker", "FastAPI", "SQL", "PyTorch", "Python", "LLM Inference", "Redis"],
    out: "Python, PyTorch, LLM Inference, FastAPI, Docker, Redis, SQL",
  },
];

const skillsExamples = [];
for (const c of SKILLS_CASES) {
  skillsExamples.push({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Order these skills with target-relevant ones first (comma-separated only):
${c.skills.join(", ")}`,
    assistant: c.out,
  });
  skillsExamples.push({
    user: `Target Role: ${c.targetRole} | Target Skills: ${c.targetSkills}
Custom Instruction: prioritize core role skills first
Order these skills with target-relevant ones first (comma-separated only):
${c.skills.join(", ")}`,
    assistant: c.out,
  });
}

// ============================================================================
// 6. RESUME PARSER LORA (Unstructured CV / JD text -> Clean JSON)
// ============================================================================
const PARSER_SYSTEM =
  "You are Mink, a structured resume and job-description parser. Output valid JSON only with no markdown fences and no extra commentary.";

const PARSER_EXAMPLES = [
  {
    user: `Extract structured resume JSON with keys (name, headline, email, phone, location, summary, skills, experience, education):
Jordan Lee
Staff Software Engineer | San Francisco, CA
jordan@example.com | +1 415-555-0192
Summary: Distributed systems engineer with 10 years building backend services.
Skills: Rust, Go, PostgreSQL, Docker
Experience:
Lead Engineer — Nimbus Cloud (2021 - Present)
- Built high-throughput Rust APIs and Kafka pipelines.
Education:
B.S. Computer Science, UC Berkeley (2015)`,
    assistant: JSON.stringify({
      name: "Jordan Lee",
      headline: "Staff Software Engineer",
      email: "jordan@example.com",
      phone: "+1 415-555-0192",
      location: "San Francisco, CA",
      summary: "Distributed systems engineer with 10 years building backend services.",
      skills: ["Rust", "Go", "PostgreSQL", "Docker"],
      experience: [
        {
          title: "Lead Engineer",
          company: "Nimbus Cloud",
          period: "2021 - Present",
          bullets: ["Built high-throughput Rust APIs and Kafka pipelines."],
        },
      ],
      education: [{ degree: "B.S. Computer Science", school: "UC Berkeley", period: "2015" }],
    }),
  },
  {
    user: `Extract structured resume JSON with keys (name, headline, email, phone, location, summary, skills, experience, education):
Elena Rostova | Senior Financial Controller
elena.r@finance.io | (212) 555-0148 | New York, NY
CPA with 9 years leading GAAP close, FP&A, and external audits.
Core Skills: GAAP, FP&A, NetSuite, Financial Modeling, Excel
Work History:
Financial Controller | Horizon Retail | 2020 - Present
• Directed month-end close across 4 subsidiaries.
• Automated budget variance reporting in NetSuite.
Education: MBA Finance, NYU Stern, 2016`,
    assistant: JSON.stringify({
      name: "Elena Rostova",
      headline: "Senior Financial Controller",
      email: "elena.r@finance.io",
      phone: "(212) 555-0148",
      location: "New York, NY",
      summary: "CPA with 9 years leading GAAP close, FP&A, and external audits.",
      skills: ["GAAP", "FP&A", "NetSuite", "Financial Modeling", "Excel"],
      experience: [
        {
          title: "Financial Controller",
          company: "Horizon Retail",
          period: "2020 - Present",
          bullets: [
            "Directed month-end close across 4 subsidiaries.",
            "Automated budget variance reporting in NetSuite.",
          ],
        },
      ],
      education: [{ degree: "MBA Finance", school: "NYU Stern", period: "2016" }],
    }),
  },
  {
    user: `Extract structured resume JSON with keys (name, headline, email, phone, location, summary, skills, experience, education):
Maya Lin - Product Designer
Seattle, WA | maya@design.co
Profile: Designing accessible B2B SaaS workflows and Figma design systems.
Tools: Figma, Design Systems, Prototyping, User Research
Experience:
Senior Product Designer at FinCraft (2022 - Present)
- Redesigned mobile onboarding flow and cut drop-off.
Education: BFA Interaction Design, University of Washington (2018)`,
    assistant: JSON.stringify({
      name: "Maya Lin",
      headline: "Product Designer",
      email: "maya@design.co",
      phone: "",
      location: "Seattle, WA",
      summary: "Designing accessible B2B SaaS workflows and Figma design systems.",
      skills: ["Figma", "Design Systems", "Prototyping", "User Research"],
      experience: [
        {
          title: "Senior Product Designer",
          company: "FinCraft",
          period: "2022 - Present",
          bullets: ["Redesigned mobile onboarding flow and cut drop-off."],
        },
      ],
      education: [{ degree: "BFA Interaction Design", school: "University of Washington", period: "2018" }],
    }),
  },
  {
    user: `Extract structured resume JSON with keys (name, headline, email, phone, location, summary, skills, experience, education):
Monynith So | Staff-Level Software Engineer
Phnom Penh | monynith@gmail.com | +855 81 788 766
Summary: Software engineer with 13 years of experience in digital banking and developer tooling.
Skills: TypeScript, Rust, Go, Swift, Node.js, SQL
Experience:
Head, IT Asset and Inventory Development - Wing Bank (Jul 2026 - Present)
- Leading CMDB portal and Access Management System.
Head of Digital Banking - Cambodia Asia Bank (2023 - 2026)
- Spearheaded Swift mobile banking application.
Education: B.Sc. Computer Science`,
    assistant: JSON.stringify({
      name: "Monynith So",
      headline: "Staff-Level Software Engineer",
      email: "monynith@gmail.com",
      phone: "+855 81 788 766",
      location: "Phnom Penh",
      summary: "Software engineer with 13 years of experience in digital banking and developer tooling.",
      skills: ["TypeScript", "Rust", "Go", "Swift", "Node.js", "SQL"],
      experience: [
        {
          title: "Head, IT Asset and Inventory Development",
          company: "Wing Bank",
          period: "Jul 2026 - Present",
          bullets: ["Leading CMDB portal and Access Management System."],
        },
        {
          title: "Head of Digital Banking",
          company: "Cambodia Asia Bank",
          period: "2023 - 2026",
          bullets: ["Spearheaded Swift mobile banking application."],
        },
      ],
      education: [{ degree: "B.Sc. Computer Science", school: "", period: "" }],
    }),
  },
  {
    user: `Extract structured resume JSON with keys (name, headline, email, phone, location, summary, skills, experience, education):
David Kim | Growth Marketing Manager
Austin, TX | david.kim@growth.co
Summary: B2B SaaS marketer scaling organic and lifecycle acquisition.
Skills: SEO, HubSpot, Google Analytics, CRO
Experience:
Growth Lead - BrightSaaS (2021 - Present)
- Built HubSpot trial nurture workflows.
Education: B.A. Marketing, UT Austin (2017)`,
    assistant: JSON.stringify({
      name: "David Kim",
      headline: "Growth Marketing Manager",
      email: "david.kim@growth.co",
      phone: "",
      location: "Austin, TX",
      summary: "B2B SaaS marketer scaling organic and lifecycle acquisition.",
      skills: ["SEO", "HubSpot", "Google Analytics", "CRO"],
      experience: [
        {
          title: "Growth Lead",
          company: "BrightSaaS",
          period: "2021 - Present",
          bullets: ["Built HubSpot trial nurture workflows."],
        },
      ],
      education: [{ degree: "B.A. Marketing", school: "UT Austin", period: "2017" }],
    }),
  },
  {
    user: `Extract structured resume JSON with keys (name, headline, email, phone, location, summary, skills, experience, education):
Priya Patel | Operations Manager
Chicago, IL | priya@ops.net
Summary: Multi-site logistics and supply chain leader.
Skills: Supply Chain, Lean Six Sigma, ERP, KPIs
Experience:
Operations Lead - SwiftFreight (2019 - Present)
- Standardized dispatch SOPs across 3 regional hubs.
Education: B.S. Industrial Engineering, UIUC (2016)`,
    assistant: JSON.stringify({
      name: "Priya Patel",
      headline: "Operations Manager",
      email: "priya@ops.net",
      phone: "",
      location: "Chicago, IL",
      summary: "Multi-site logistics and supply chain leader.",
      skills: ["Supply Chain", "Lean Six Sigma", "ERP", "KPIs"],
      experience: [
        {
          title: "Operations Lead",
          company: "SwiftFreight",
          period: "2019 - Present",
          bullets: ["Standardized dispatch SOPs across 3 regional hubs."],
        },
      ],
      education: [{ degree: "B.S. Industrial Engineering", school: "UIUC", period: "2016" }],
    }),
  },
];

const c1 = writeUniqueJsonl("resume-summary-lora.jsonl", SUMMARY_SYSTEM, summaryExamples);
const c2 = writeUniqueJsonl("resume-bullets-lora.jsonl", BULLETS_SYSTEM, bulletsExamples);
const c3 = writeUniqueJsonl("resume-prose-lora.jsonl", PROSE_SYSTEM, proseExamples);
const c4 = writeUniqueJsonl("resume-weave-lora.jsonl", WEAVE_SYSTEM, weaveExamples);
const c5 = writeUniqueJsonl("resume-skills-lora.jsonl", SKILLS_SYSTEM, skillsExamples);
const c6 = writeUniqueJsonl("resume-parser-lora.jsonl", PARSER_SYSTEM, PARSER_EXAMPLES);
console.log(`Total unique examples across 6 LoRAs: ${c1 + c2 + c3 + c4 + c5 + c6}`);

// ============================================================================
// 7. RESUME TONE LORA (Executive / Technical / Impact / Concise voice shifts)
// ============================================================================
const TONE_SYSTEM =
  "You are Mink, a resume tone specialist. Rewrite the provided resume content in the requested tone (executive, technical, impact, or concise) using crisp third-person voice. Preserve all facts, employers, and technologies without inventing anything, and output only plain text.";

const TONE_BASE = [
  {
    role: "Staff Software Engineer",
    raw: "Software engineer with 13 years of experience across QA, mobile, and digital banking. Led banking platforms at two banks and built AI coding agent tools in Rust, Go, and TypeScript.",
    executive:
      "Staff-level software engineer with 13 years of experience directing enterprise architecture and multi-squad delivery across digital banking and developer tooling. Progressed from QA and mobile development to executive banking leadership, setting long-term technical strategy across web, mobile, and backend platforms. Pairs organizational leadership with hands-on systems engineering in Rust, Go, and TypeScript.",
    technical:
      "Staff-level software engineer with 13 years of experience architecting high-reliability systems in TypeScript, Rust, Go, Swift, and Node.js. Evolved from QA and native mobile engineering to owning distributed digital banking platforms, API integrations, and backend infrastructure. Builds open-source AI coding agent tooling and developer automation focused on maintainability and execution speed.",
    impact:
      "Staff-level software engineer with 13 years of experience delivering mission-critical digital banking platforms and high-leverage developer tools. Accelerated engineering velocity across two banks by aligning mobile, web, and backend delivery under unified architectural standards. Ships open-source AI coding agent tooling in Rust, Go, and TypeScript that directly boosts team productivity.",
    concise:
      "Staff-level software engineer with 13 years of experience leading digital banking architecture and developer tooling in Rust, Go, TypeScript, and Swift. Progressed from QA and mobile to directing multi-platform banking delivery and open-source AI coding agents.",
  },
  {
    role: "Senior Backend Engineer",
    raw: "Backend engineer with 8 years scaling payment APIs and Kafka pipelines in Go and PostgreSQL.",
    executive:
      "Senior backend engineer with 8 years of experience governing mission-critical payment infrastructure and high-volume event pipelines. Aligns service reliability, PostgreSQL architecture, and distributed Go microservices with core business SLAs.",
    technical:
      "Backend systems engineer with 8 years of experience building fault-tolerant Go microservices, Kafka event streams, and tuned PostgreSQL/Redis storage layers. Specializes in idempotent payment processing, query optimization, and low-latency API design.",
    impact:
      "Backend engineer with 8 years of experience scaling high-throughput payment APIs and event-driven pipelines that protect transactional reliability. Eliminates latency bottlenecks across Go, Kafka, and PostgreSQL workloads.",
    concise:
      "Backend engineer with 8 years of experience scaling fault-tolerant Go payment APIs, Kafka pipelines, and PostgreSQL systems.",
  },
  {
    role: "Senior Product Manager",
    raw: "Product manager with 6 years owning B2B SaaS roadmaps, customer discovery, and SQL A/B testing.",
    executive:
      "Product leader with 6 years of experience setting B2B SaaS roadmap strategy, OKR governance, and cross-functional execution. Partners with engineering and leadership to translate customer discovery into durable market growth.",
    technical:
      "Technical product manager with 6 years of experience owning B2B SaaS workflows, SQL funnel instrumentation, and controlled A/B experimentation. Bridges customer requirements and engineering architecture to ship reliable platform capabilities.",
    impact:
      "Product manager with 6 years of experience driving B2B SaaS adoption through disciplined customer discovery and SQL-backed experimentation. Delivers measurable activation and retention gains across enterprise onboarding flows.",
    concise:
      "B2B SaaS product manager with 6 years of experience owning enterprise roadmaps, customer discovery, and SQL A/B experimentation.",
  },
  {
    role: "Financial Controller",
    raw: "Finance leader overseeing GAAP close, annual budgeting, ERP controls, and external audits.",
    executive:
      "Senior finance leader experienced in governing multi-entity GAAP reporting, executive budgeting, and audit readiness. Establishes disciplined ERP controls and forecasting rigor across complex operating groups.",
    technical:
      "Accounting and finance specialist experienced in multi-entity GAAP consolidation, ERP control architecture, and structured financial modeling. Streamlines month-end close workflows and reconciled audit schedules.",
    impact:
      "Financial controller experienced in tightening month-end close cycles, strengthening audit compliance, and improving forecast accuracy across multi-entity retail operations.",
    concise:
      "Financial controller experienced in multi-entity GAAP close, budgeting, ERP controls, and external audit management.",
  },
];

const toneExamples = [];
for (const c of TONE_BASE) {
  for (const tone of ["executive", "technical", "impact", "concise"]) {
    toneExamples.push({
      user: `Target Role: ${c.role}
Requested Tone: ${tone}
Content: ${c.raw}
Task: Rewrite Content in ${tone} third-person resume tone (3-4 cohesive sentences when appropriate, no first-person pronouns, no colon labels).`,
      assistant: c[tone],
    });
  }
}

// ============================================================================
// 8. RESUME VERIFY LORA (Grammar, 3rd-person audit & fact-preserving polish)
// ============================================================================
const VERIFY_SYSTEM =
  "You are Mink, a strict resume grammar and quality auditor. Fix grammar errors, eliminate first-person pronouns and cover-letter openers, remove colon section labels, and preserve every real employer, role, and skill without inventing facts. Output only the corrected plain text.";

const VERIFY_CASES = [
  {
    draft:
      "As a Staff-Level Software Engineer with 13 years of experience, I have honed my skills in TypeScript, Rust, and Go. I setted technical direction and I've led digital banking engineering at two banks.",
    fixed:
      "Staff-level software engineer with 13 years of experience in TypeScript, Rust, and Go. Sets technical direction and has led digital banking engineering across two banks.",
  },
  {
    draft:
      "Software Engineer with 13 Years of Experience QA and Mobile Developer: Gained extensive experience in QA testing and mobile development. Digital Banking Engineering: Led digital banking engineering at two banks. Developer Tools: Built open-source tools in Rust and Go.",
    fixed:
      "Software engineer with 13 years of experience spanning QA testing, mobile development, and digital banking engineering across two banks. Designs and delivers open-source developer tools in Rust and Go.",
  },
  {
    draft:
      "My role included leading the CMDB portal at Wing Bank and I also worked on Swift mobile banking at Cambodia Asia Bank. I am passionate about clean code.",
    fixed:
      "Directed engineering of the CMDB portal at Wing Bank and delivered Swift mobile banking solutions at Cambodia Asia Bank, maintaining high standards for clean, maintainable architecture.",
  },
  {
    draft:
      "- I led the Digital Banking department and speerheaded the Swift mobile app.\n- Collaborated with teams to deliver robust systems.",
    fixed:
      "- Directed the Digital Banking department and spearheaded delivery of the Swift mobile application.\n- Partnered with cross-functional teams to ship resilient production systems.",
  },
  {
    draft:
      "I have 7 years building fast web apps in Svelte and TypeScript. My journey has been marked by growth and expertise in frontend architecture.",
    fixed:
      "Frontend engineer with 7 years of experience building fast web applications and scalable UI architecture in Svelte and TypeScript.",
  },
  {
    draft:
      "Backend Engineer: Developed Go microservices for payment settlement. Database Tuning: Tuned PostgreSQL queries and added Redis caching.",
    fixed:
      "Backend engineer experienced in developing Go payment settlement microservices, tuning PostgreSQL queries, and implementing Redis caching layers.",
  },
  {
    draft:
      "As an experienced Product Manager, I owned B2B roadmaps and I ran SQL A/B tests to improve onboarding.",
    fixed:
      "Product manager experienced in owning B2B roadmaps and executing SQL-backed A/B experiments to improve user onboarding.",
  },
  {
    draft:
      "Financial Controller: Managed monthly close and budgets. Audit: Prepared audit schedules for external reviews.",
    fixed:
      "Financial controller experienced in directing monthly close cycles, managing operating budgets, and preparing reconciled schedules for external audits.",
  },
];

const verifyExamples = [];
for (const v of VERIFY_CASES) {
  verifyExamples.push({
    user: `Audit and polish this resume text for grammar, third-person voice, and clean formatting without inventing facts:\n${v.draft}`,
    assistant: v.fixed,
  });
}

const c7 = writeUniqueJsonl("resume-tone-lora.jsonl", TONE_SYSTEM, toneExamples);
const c8 = writeUniqueJsonl("resume-verify-lora.jsonl", VERIFY_SYSTEM, verifyExamples);
console.log(`Added 2 new LoRAs: tone=${c7}, verify=${c8}`);
