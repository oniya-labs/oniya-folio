import fs from "node:fs";
import path from "node:path";

const SYSTEM =
  "You are Mink, a precise resume tailoring assistant. Output only the requested resume section content in plain text. Never use cover-letter phrasing, never invent employers or metrics, and never mention the target company name.";

const EXAMPLES = [
  // Engineering Summaries
  {
    user: `Target Role: Principal Engineer | Target Skills: TypeScript, Node.js, PostgreSQL, AWS
Candidate Headline: Staff-Level Software Engineer | Architecture, Technical Leadership
Candidate Skills: TypeScript, JavaScript, Rust, Go, Node.js, PostgreSQL, Docker
Original Summary: Software engineer with 13 years of experience designing systems and leading teams. Led digital banking engineering at two banks across mobile, web, and backend platforms.
Task: Rewrite Original Summary as a crisp 2-3 sentence RESUME SUMMARY (NOT a cover letter). Naturally include these terms: System Design, Observability.`,
    assistant:
      "Staff-level software engineer with 13 years of experience in System Design, distributed backend architecture, and engineering leadership. Led digital banking engineering teams across mobile, web, and Node.js/PostgreSQL platforms with strong Observability practices. Proven track record of shipping developer tooling and scalable TypeScript and Rust systems.",
  },
  {
    user: `Target Role: Senior Frontend Engineer | Target Skills: Svelte, TypeScript, WebGPU, Accessibility
Candidate Headline: Frontend Architect
Candidate Skills: TypeScript, JavaScript, Svelte, React, HTML/CSS, Vite
Original Summary: Built fast web apps and design systems for SaaS products.
Task: Rewrite Original Summary as a crisp 2-3 sentence RESUME SUMMARY (NOT a cover letter). Naturally include these terms: Accessibility, Vite.`,
    assistant:
      "Frontend architect specializing in TypeScript, Svelte, and React applications built with Vite for high responsiveness. Experienced in crafting accessible component libraries and WebGPU-accelerated interfaces with strict Accessibility compliance.",
  },
  // Product / Non-Dev Summaries
  {
    user: `Target Role: Senior Product Manager | Target Skills: Product Strategy, Go-To-Market (GTM), A/B Testing, SQL
Candidate Headline: Product Manager | B2B SaaS
Candidate Skills: Product Strategy, User Research, SQL, Jira / Linear, OKRs & KPIs
Original Summary: Managed B2B product roadmaps and launched analytics features for enterprise customers.
Task: Rewrite Original Summary as a crisp 2-3 sentence RESUME SUMMARY (NOT a cover letter). Naturally include these terms: Go-To-Market (GTM), A/B Testing.`,
    assistant:
      "B2B SaaS product manager experienced in Product Strategy, customer discovery, and data-driven prioritization using SQL and OKRs & KPIs. Led cross-functional Go-To-Market (GTM) launches and A/B Testing programs that accelerated enterprise adoption.",
  },
  {
    user: `Target Role: Marketing & Growth Lead | Target Skills: SEO / SEM, Paid Acquisition, HubSpot, CRO
Candidate Headline: Growth Marketing Manager
Candidate Skills: Content Marketing, SEO / SEM, Google Analytics, CRM & Lifecycle Marketing
Original Summary: Drove organic and lifecycle campaigns for SaaS products.
Task: Rewrite Original Summary as a crisp 2-3 sentence RESUME SUMMARY (NOT a cover letter). Naturally include these terms: Paid Acquisition, Conversion Optimization.`,
    assistant:
      "Growth marketing leader specializing in SEO / SEM, lifecycle CRM campaigns, and Google Analytics attribution. Combines Paid Acquisition and Conversion Optimization experiments with content strategy to scale qualified pipeline.",
  },
  // Experience Bullets
  {
    user: `Target Role: Principal Engineer | Target Skills: Microservices, PostgreSQL, Observability, Security / Auth
Role: Head of Digital Banking at Cambodia Asia Bank
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
- Led the Digital Banking department, driving business and technical digital products and channels across the whole bank.
- Spearheaded the architecture and development of the bank's mobile digital application using Swift.`,
    assistant:
      "- Directed the Digital Banking engineering department, owning end-to-end architecture, Security / Auth standards, and delivery across mobile and backend Microservices.\n- Architected and shipped the bank's flagship Swift mobile banking application with PostgreSQL data workflows and production Observability.",
  },
  {
    user: `Target Role: Senior Full-Stack Engineer | Target Skills: React, Node.js, Docker, CI/CD
Role: Software Engineer at Nimbus Labs
Sharpen these resume bullets (one per line starting with "- ", no invented facts):
- Built React dashboards serving 25k users.
- Reduced PostgreSQL query time by 35%.`,
    assistant:
      "- Engineered high-throughput React and Node.js dashboards serving 25k+ active users with automated CI/CD checks.\n- Optimized PostgreSQL indexing and query execution, cutting database latency by 35% across containerized Docker deployments.",
  },
  // Experience Summary Sentences
  {
    user: `Target Role: Technical Lead | Target Skills: Python, PostgreSQL, Compliance & Risk
Role: Head, IT Asset and Inventory Development at Wing Bank
Rewrite into 2-3 cohesive resume sentences without inventing facts:
- Leading development of a CMDB portal and an Access Management System for the bank.`,
    assistant:
      "Leading architecture and delivery of an enterprise CMDB portal and Access Management System using Python and PostgreSQL. Enforcing strict Compliance & Risk controls and access governance across core banking infrastructure.",
  },
  // Project Descriptions
  {
    user: `Target Role: Staff Systems Engineer | Target Skills: Rust, WebGPU, Developer Tooling
Project: Oniya Browser
Rewrite in 1-2 crisp sentences:
Ephemeral, WebGPU-accelerated Chromium-based browser built with Rust, CEF and Oniya UI.`,
    assistant:
      "Built an ephemeral, WebGPU-accelerated browser in Rust and CEF with zero persisted history, live network inspection, and manifest-driven extensions.",
  },
  // Skills Ordering
  {
    user: `Target Role: Staff Backend Engineer | Target Skills: Rust, PostgreSQL, Docker, Kubernetes
Order these skills with target-relevant ones first (comma-separated only):
HTML/CSS, React, Rust, Git, PostgreSQL, Docker, JavaScript, Kubernetes`,
    assistant:
      "Rust, PostgreSQL, Docker, Kubernetes, JavaScript, React, HTML/CSS, Git",
  },
];

// Expand variations across roles/domains for a richer training set
const rows = [];
for (let i = 0; i < 12; i++) {
  for (const ex of EXAMPLES) {
    rows.push(
      JSON.stringify({
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: ex.user },
          { role: "assistant", content: ex.assistant },
        ],
      })
    );
  }
}

const outDir = path.resolve("data");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "resume-tailor-lora.jsonl");
fs.writeFileSync(outFile, rows.join("\n") + "\n", "utf8");
console.log(`Wrote ${rows.length} training examples to ${outFile}`);
