import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve("data");
fs.mkdirSync(DATA_DIR, { recursive: true });

function writeJsonl(filename, systemPrompt, examples, repeat = 10) {
  const rows = [];
  for (let i = 0; i < repeat; i++) {
    for (const ex of examples) {
      rows.push(
        JSON.stringify({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: ex.user },
            { role: "assistant", content: ex.assistant },
          ],
        })
      );
    }
  }
  const outPath = path.join(DATA_DIR, filename);
  fs.writeFileSync(outPath, rows.join("\n") + "\n", "utf8");
  console.log(`Wrote ${rows.length} examples to ${outPath}`);
}

// ============================================================================
// 1. RESUME WRITER LORA (Summary, Experience Bullets/Sentences, Projects)
// ============================================================================
const WRITER_SYSTEM =
  "You are Mink, a precise resume tailoring assistant. Output only the requested resume section content in plain text. Never use cover-letter phrasing, never invent employers or metrics, never use markdown bold, and never mention the target company name.";

const WRITER_EXAMPLES = [
  // Tech Summaries
  {
    user: `Target Role: Principal Engineer | Target Skills: TypeScript, Node.js, PostgreSQL, AWS
Candidate Headline: Staff-Level Software Engineer | Architecture, Technical Leadership
Candidate Skills: TypeScript, JavaScript, Rust, Go, Node.js, PostgreSQL, Docker
Original Summary: Software engineer with 13 years of experience designing systems and leading teams. Led digital banking engineering at two banks across mobile, web, and backend platforms.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant:
      "Staff-level software engineer with 13 years of experience designing distributed systems and leading engineering teams. Led digital banking engineering at two banks across mobile, web, and Node.js/PostgreSQL platforms. Proven track record of setting technical direction and shipping scalable TypeScript, Rust, and Go tooling.",
  },
  {
    user: `Target Role: Senior Frontend Engineer | Target Skills: Svelte, TypeScript, WebGPU, Accessibility
Candidate Headline: Frontend Architect
Candidate Skills: TypeScript, JavaScript, Svelte, React, HTML/CSS, Vite
Original Summary: Built fast web apps and design systems for SaaS products over 7 years.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant:
      "Frontend architect with 7 years of experience building high-performance web applications and design systems in TypeScript, Svelte, and React. Focused on responsive Vite architectures, accessible UI components, and modern browser rendering.",
  },
  {
    user: `Target Role: Platform & DevOps Engineer | Target Skills: Kubernetes, Terraform, CI/CD, Observability
Candidate Headline: Senior Site Reliability Engineer
Candidate Skills: Kubernetes, Docker, Terraform, AWS, Linux, Prometheus, GitHub Actions
Original Summary: Managed cloud infrastructure and deployment pipelines for fintech services.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant:
      "Senior site reliability engineer experienced in operating resilient cloud infrastructure for fintech services on AWS and Kubernetes. Automated multi-environment provisioning with Terraform and GitHub Actions while establishing end-to-end observability.",
  },
  // Non-Tech Summaries
  {
    user: `Target Role: Senior Product Manager | Target Skills: Product Strategy, Go-To-Market, A/B Testing, SQL
Candidate Headline: Product Manager | B2B SaaS
Candidate Skills: Product Strategy, User Research, SQL, Jira, OKRs
Original Summary: Managed B2B product roadmaps and launched analytics features for enterprise customers over 6 years.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant:
      "B2B SaaS product manager with 6 years of experience owning product roadmaps, customer discovery, and enterprise analytics launches. Combines SQL-driven experimentation with structured OKR execution to align engineering and commercial teams.",
  },
  {
    user: `Target Role: Financial Controller | Target Skills: FP&A, GAAP, Financial Modeling, Audit
Candidate Headline: Senior Accounting & Finance Manager
Candidate Skills: GAAP, Financial Modeling, Budgeting, ERP, Month-End Close, Excel
Original Summary: Oversaw monthly close, budgeting, and external audits for a regional retail group.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant:
      "Senior accounting and finance manager experienced in GAAP compliance, month-end close governance, and multi-entity budgeting. Built financial models and audit controls across ERP systems to improve forecasting accuracy and reporting speed.",
  },
  {
    user: `Target Role: Operations Manager | Target Skills: Supply Chain, Lean Six Sigma, Vendor Management, KPIs
Candidate Headline: Logistics & Operations Lead
Candidate Skills: Supply Chain, Inventory Control, Process Improvement, Vendor Management, ERP
Original Summary: Led warehouse operations and vendor coordination across 3 distribution centers.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant:
      "Operations leader with hands-on experience directing multi-site distribution, inventory control, and vendor performance. Applied structured process improvements and KPI tracking to streamline fulfillment workflows and reduce operating bottlenecks.",
  },
  {
    user: `Target Role: Growth Marketing Manager | Target Skills: SEO, Paid Acquisition, HubSpot, Lifecycle CRM
Candidate Headline: Digital Marketing Specialist
Candidate Skills: Content Marketing, SEO, Google Analytics, HubSpot, Email Automation
Original Summary: Managed organic search and email campaigns for B2B software.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets).

Resume Summary:`,
    assistant:
      "Digital marketing specialist focused on B2B pipeline growth through SEO, HubSpot lifecycle automation, and Google Analytics attribution. Designs targeted content and email programs that improve lead conversion across the funnel.",
  },
  // Experience Bullets
  {
    user: `Target Role: Principal Engineer | Target Skills: Microservices, PostgreSQL, Observability, Security
Role: Head of Digital Banking at Cambodia Asia Bank
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
- Led the Digital Banking department, driving business and technical digital products and channels across the whole bank.
- Spearheaded the architecture and development of the bank's mobile digital application using Swift.`,
    assistant:
      "- Directed the Digital Banking department, owning end-to-end technical architecture and product delivery across core digital channels.\n- Architected and delivered the bank's flagship mobile banking application in Swift with secure backend integrations.",
  },
  {
    user: `Target Role: Senior Full-Stack Engineer | Target Skills: React, Node.js, Docker, CI/CD
Role: Software Engineer at Nimbus Labs
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
- Built React dashboards serving 25k users.
- Reduced PostgreSQL query time by 35%.`,
    assistant:
      "- Engineered responsive React and Node.js dashboards serving 25k active users.\n- Tuned PostgreSQL queries and indexing strategies, cutting query latency by 35%.",
  },
  {
    user: `Target Role: Product Manager | Target Skills: Roadmapping, Stakeholder Alignment, Analytics
Role: Associate Product Manager at CloudPulse
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
- Worked with engineering and design to ship onboarding redesign.
- Tracked activation metrics weekly and presented to leadership.`,
    assistant:
      "- Partnered with engineering and design to deliver a streamlined user onboarding flow.\n- Monitored weekly activation metrics and presented product performance insights to executive stakeholders.",
  },
  {
    user: `Target Role: Operations Lead | Target Skills: SOPs, Cost Reduction, Cross-Functional
Role: Operations Coordinator at Apex Logistics
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
- Created standard operating procedures for regional dispatch teams.
- Coordinated daily carrier schedules to avoid delivery delays.`,
    assistant:
      "- Authored standardized operating procedures adopted across regional dispatch teams.\n- Coordinated daily carrier scheduling and exception handling to maintain on-time delivery.",
  },
  // Experience Summary Sentences
  {
    user: `Target Role: Technical Lead | Target Skills: Python, PostgreSQL, Compliance
Role: Head, IT Asset and Inventory Development at Wing Bank
Rewrite into 2-3 cohesive resume sentences without inventing facts:
- Leading development of a CMDB portal and an Access Management System for the bank.`,
    assistant:
      "Leading the design and delivery of an enterprise CMDB portal and Access Management System for core banking operations. Driving reliable Python and PostgreSQL implementation aligned with internal governance and compliance standards.",
  },
  {
    user: `Target Role: Finance Manager | Target Skills: Forecasting, Audit, ERP
Role: Senior Accountant at Horizon Retail
Rewrite into 2-3 cohesive resume sentences without inventing facts:
- Managed monthly financial close and variance analysis.
- Supported annual external audit preparation.`,
    assistant:
      "Managed monthly financial close cycles and detailed budget-to-actual variance analysis across business units. Coordinated documentation and reconciliations to support timely annual external audits.",
  },
  // Projects
  {
    user: `Target Role: Staff Systems Engineer | Target Skills: Rust, WebGPU, Developer Tooling
Project: Oniya Browser
Rewrite in 1-2 crisp sentences:
Ephemeral, WebGPU-accelerated Chromium-based browser built with Rust, CEF and Oniya UI.`,
    assistant:
      "Built an ephemeral, WebGPU-accelerated Chromium browser using Rust, CEF, and Oniya UI with zero persisted browsing history.",
  },
  {
    user: `Target Role: AI Tooling Engineer | Target Skills: TypeScript, WebGPU, GGUF
Project: Nio Web SDK
Rewrite in 1-2 crisp sentences:
Zero-dependency browser inference SDK running quantized GGUF models and LoRA adapters over WebGPU.`,
    assistant:
      "Engineered a zero-dependency browser inference SDK executing quantized GGUF models and LoRA adapters directly on WebGPU.",
  },
];

// ============================================================================
// 2. RESUME WEAVE LORA (Missing JD Keyword Weaving & Skill Prioritization)
// ============================================================================
const WEAVE_SYSTEM =
  "You are Mink, a resume keyword-weaving and skill-alignment assistant. Integrate requested target terms naturally into existing resume content without inventing employers, degrees, or fake metrics, and without cover-letter phrasing. Output only the updated plain text.";

const WEAVE_EXAMPLES = [
  {
    user: `Target Role: IT Principal Engineer | Target Skills: System Design, Observability, Compliance & Risk, Microservices
Candidate Headline: Staff-Level Software Engineer
Candidate Skills: TypeScript, Go, Rust, PostgreSQL, Python, Docker
Original Summary: Software engineer with 13 years of experience designing systems and leading teams. Led digital banking engineering at two banks across mobile, web, and backend platforms.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets). Naturally include these terms: Observability, Compliance & Risk, Microservices.

Resume Summary:`,
    assistant:
      "Staff-level software engineer with 13 years of experience designing resilient Microservices and leading engineering teams. Led digital banking engineering at two banks across mobile, web, and backend platforms with strong Observability and Compliance & Risk controls. Proven ability to set technical direction and ship scalable developer tooling.",
  },
  {
    user: `Target Role: Senior Frontend Engineer | Target Skills: Svelte, TypeScript, Accessibility, CI/CD, Performance
Candidate Headline: Frontend Engineer
Candidate Skills: TypeScript, Svelte, React, HTML/CSS, Vite
Original Summary: Built responsive web applications and component libraries for SaaS teams.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets). Naturally include these terms: Accessibility, CI/CD.

Resume Summary:`,
    assistant:
      "Frontend engineer experienced in building responsive TypeScript, Svelte, and React web applications and reusable component libraries. Committed to WCAG Accessibility standards and automated CI/CD workflows that keep SaaS releases fast and reliable.",
  },
  {
    user: `Target Role: Product Manager | Target Skills: Go-To-Market, A/B Testing, SQL, Stakeholder Management
Candidate Headline: Product Manager | B2B SaaS
Candidate Skills: Product Strategy, User Research, SQL, Jira
Original Summary: Managed B2B product roadmaps and launched analytics features for enterprise customers.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets). Naturally include these terms: Go-To-Market, A/B Testing, Stakeholder Management.

Resume Summary:`,
    assistant:
      "B2B SaaS product manager experienced in owning product roadmaps, SQL-backed analytics, and enterprise feature launches. Skilled in Go-To-Market execution, A/B Testing, and cross-functional Stakeholder Management to drive adoption.",
  },
  {
    user: `Target Role: Financial Analyst | Target Skills: Variance Analysis, Forecasting, Power BI, GAAP
Candidate Headline: Corporate Finance Analyst
Candidate Skills: Excel, Financial Modeling, Budgeting, ERP
Original Summary: Prepared monthly budget reports and executive financial summaries for business units.
Task: Rewrite Original Summary as a cohesive 2-3 sentence resume summary (NOT a cover letter, no "Responsibilities:", no colons or section labels, no bold markdown, no bullets). Naturally include these terms: Variance Analysis, Power BI, GAAP.

Resume Summary:`,
    assistant:
      "Corporate finance analyst experienced in monthly budgeting, Variance Analysis, and executive reporting aligned with GAAP standards. Leverages Excel financial modeling and Power BI dashboards to surface actionable performance trends.",
  },
  {
    user: `Target Role: Principal Engineer | Target Skills: Observability, Security, Agile, Stakeholder Management
Role: Deputy Head of Digital Banking at Hattha Bank
Sharpen these resume bullets and naturally include Observability, Stakeholder Management (one per line starting with "- ", no invented facts):
- Oversaw digital banking engineering delivery and architecture across core channels.
- Partnered with product and risk teams on banking platform releases.`,
    assistant:
      "- Oversaw digital banking engineering delivery and architecture across core channels, embedding production Observability.\n- Led cross-functional Stakeholder Management with product and risk teams to ensure compliant platform releases.",
  },
  {
    user: `Target Role: Operations Manager | Target Skills: Lean Six Sigma, Inventory Optimization, SLA
Role: Warehouse Supervisor at Metro Supply
Sharpen these resume bullets and naturally include Inventory Optimization, SLA (one per line starting with "- ", no invented facts):
- Supervised daily inbound and outbound warehouse shifts.
- Reduced stock discrepancies through cycle counting.`,
    assistant:
      "- Supervised daily inbound and outbound warehouse shifts to consistently meet customer delivery SLA targets.\n- Drove Inventory Optimization and reduced stock discrepancies through disciplined cycle-counting workflows.",
  },
  {
    user: `Target Role: Staff Backend Engineer | Target Skills: Rust, PostgreSQL, Docker, Kubernetes
Order these skills with target-relevant ones first (comma-separated only):
HTML/CSS, React, Rust, Git, PostgreSQL, Docker, JavaScript, Kubernetes`,
    assistant:
      "Rust, PostgreSQL, Docker, Kubernetes, JavaScript, React, HTML/CSS, Git",
  },
  {
    user: `Target Role: Senior Product Manager | Target Skills: Product Strategy, SQL, A/B Testing, Roadmapping
Order these skills with target-relevant ones first (comma-separated only):
Figma, Copywriting, SQL, Jira, Product Strategy, Roadmapping, A/B Testing, Confluence`,
    assistant:
      "Product Strategy, SQL, A/B Testing, Roadmapping, Jira, Figma, Confluence, Copywriting",
  },
  {
    user: `Target Role: Financial Controller | Target Skills: GAAP, FP&A, Audit, ERP
Order these skills with target-relevant ones first (comma-separated only):
PowerPoint, ERP, Payroll, GAAP, Audit, FP&A, Excel`,
    assistant:
      "GAAP, FP&A, Audit, ERP, Excel, Payroll, PowerPoint",
  },
];

// ============================================================================
// 3. RESUME PARSER LORA (Structured JSON Extraction for Resumes & JDs)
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
];

writeJsonl("resume-writer-lora.jsonl", WRITER_SYSTEM, WRITER_EXAMPLES, 10);
writeJsonl("resume-weave-lora.jsonl", WEAVE_SYSTEM, WEAVE_EXAMPLES, 12);
writeJsonl("resume-parser-lora.jsonl", PARSER_SYSTEM, PARSER_EXAMPLES, 16);
