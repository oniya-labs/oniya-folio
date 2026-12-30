// Multi-Discipline Skills Taxonomy (canonical name, category, aliases) + Action Verb & Bullet Templates

export const SKILLS_TAXONOMY = [
  // Software: Languages
  { name: "TypeScript", category: "Languages", aliases: ["ts", "typescript"] },
  { name: "JavaScript", category: "Languages", aliases: ["js", "es6", "ecmascript", "javascript"] },
  { name: "Python", category: "Languages", aliases: ["py", "python3", "python"] },
  { name: "Rust", category: "Languages", aliases: ["rust", "rustlang", "cargo"] },
  { name: "Go", category: "Languages", aliases: ["golang", "go"] },
  { name: "Java", category: "Languages", aliases: ["java", "jvm"] },
  { name: "C#", category: "Languages", aliases: ["c#", "csharp", ".net", "dotnet"] },
  { name: "C++", category: "Languages", aliases: ["c++", "cpp"] },
  { name: "Ruby", category: "Languages", aliases: ["ruby"] },
  { name: "Swift", category: "Languages", aliases: ["swift", "swiftui"] },
  { name: "Kotlin", category: "Languages", aliases: ["kotlin"] },
  { name: "SQL", category: "Data & Analytics", aliases: ["sql", "tsql", "pl/sql"] },
  { name: "HTML/CSS", category: "Frontend", aliases: ["html", "html5", "css", "css3", "scss", "sass"] },

  // Software: Frontend
  { name: "Svelte", category: "Frontend", aliases: ["svelte", "sveltekit"] },
  { name: "React", category: "Frontend", aliases: ["react", "reactjs", "react.js"] },
  { name: "React Native", category: "Frontend", aliases: ["react native", "react-native"] },
  { name: "Flutter", category: "Frontend", aliases: ["flutter", "dart"] },
  { name: "Next.js", category: "Frontend", aliases: ["next.js", "nextjs"] },
  { name: "Vue.js", category: "Frontend", aliases: ["vue", "vue 3", "vue3", "vuejs", "vue.js", "nuxt"] },
  { name: "Tailwind CSS", category: "Frontend", aliases: ["tailwind", "tailwindcss", "tailwind css"] },
  { name: "Vite", category: "Frontend", aliases: ["vite", "vitejs"] },
  { name: "WebGPU", category: "Frontend", aliases: ["webgpu", "wgsl"] },
  { name: "Accessibility (a11y)", category: "Frontend", aliases: ["a11y", "accessibility", "wcag", "aria"] },

  // Software: Backend & APIs
  { name: "Node.js", category: "Backend", aliases: ["node", "nodejs", "node.js"] },
  { name: "Express", category: "Backend", aliases: ["express", "expressjs"] },
  { name: "FastAPI", category: "Backend", aliases: ["fastapi"] },
  { name: "Django", category: "Backend", aliases: ["django"] },
  { name: "Ruby on Rails", category: "Backend", aliases: ["ruby on rails", "rails", "ror"] },
  { name: "Kafka", category: "Backend", aliases: ["kafka", "apache kafka"] },
  { name: "REST APIs", category: "Backend", aliases: ["rest", "restful", "rest api", "rest apis"] },
  { name: "GraphQL", category: "Backend", aliases: ["graphql", "apollo"] },
  { name: "gRPC", category: "Backend", aliases: ["grpc", "protobuf"] },
  { name: "WebSockets", category: "Backend", aliases: ["websocket", "websockets", "ws"] },
  { name: "Microservices", category: "Backend", aliases: ["microservice", "microservices"] },

  // Software: Databases
  { name: "PostgreSQL", category: "Databases", aliases: ["postgres", "postgresql", "psql"] },
  { name: "MySQL", category: "Databases", aliases: ["mysql", "mariadb"] },
  { name: "SQLite", category: "Databases", aliases: ["sqlite", "sqlite3"] },
  { name: "Redis", category: "Databases", aliases: ["redis"] },
  { name: "MongoDB", category: "Databases", aliases: ["mongo", "mongodb"] },
  { name: "Elasticsearch", category: "Databases", aliases: ["elasticsearch", "opensearch"] },

  // Software: Cloud & DevOps
  { name: "Docker", category: "Cloud & DevOps", aliases: ["docker", "dockerfile", "containers"] },
  { name: "Kubernetes", category: "Cloud & DevOps", aliases: ["k8s", "kubernetes", "helm"] },
  { name: "AWS", category: "Cloud & DevOps", aliases: ["aws", "amazon web services", "s3"] },
  { name: "AWS Lambda", category: "Cloud & DevOps", aliases: ["aws lambda", "lambda"] },
  { name: "AWS ECS", category: "Cloud & DevOps", aliases: ["aws ecs", "ecs"] },
  { name: "AWS EC2", category: "Cloud & DevOps", aliases: ["aws ec2", "ec2"] },
  { name: "GCP", category: "Cloud & DevOps", aliases: ["gcp", "google cloud"] },
  { name: "Azure", category: "Cloud & DevOps", aliases: ["azure", "microsoft azure"] },
  { name: "Terraform", category: "Cloud & DevOps", aliases: ["terraform", "iac"] },
  { name: "CI/CD", category: "Cloud & DevOps", aliases: ["ci/cd", "cicd", "github actions", "gitlab ci", "jenkins"] },
  { name: "Linux", category: "Cloud & DevOps", aliases: ["linux", "ubuntu", "debian", "bash"] },
  { name: "Git", category: "Cloud & DevOps", aliases: ["git", "github", "gitlab"] },

  // AI & Data Science
  { name: "LLM Integration", category: "AI & Data", aliases: ["llm", "llms", "rag", "prompt engineering", "fine-tuning", "lora"] },
  { name: "Agentic AI", category: "AI & Data", aliases: ["agentic ai", "ai agents", "ai coding agents", "mcp", "mcp servers"] },
  { name: "PyTorch", category: "AI & Data", aliases: ["pytorch", "torch"] },
  { name: "NLP", category: "AI & Data", aliases: ["nlp", "natural language processing", "embeddings"] },
  { name: "Machine Learning", category: "AI & Data", aliases: ["machine learning", "ml", "scikit-learn"] },

  // Testing & Engineering Practices
  { name: "Automated Testing", category: "Testing & Quality", aliases: ["unit testing", "integration testing", "jest", "vitest", "playwright", "cypress", "pytest"] },
  { name: "System Design", category: "Practices", aliases: ["system design", "architecture", "scalability", "distributed systems"] },
  { name: "Technical Leadership", category: "Practices", aliases: ["technical leadership", "tech leadership", "tech lead", "technical mentorship"] },
  { name: "Agile / Scrum", category: "Product & Delivery", aliases: ["agile", "scrum", "kanban"] },
  { name: "Security / Auth", category: "Practices", aliases: ["oauth", "oauth2", "jwt", "rbac", "owasp", "tls", "security"] },
  { name: "Observability", category: "Practices", aliases: ["observability", "prometheus", "grafana", "opentelemetry", "structured logging", "datadog", "sentry"] },

  // Product & Project Management
  { name: "Product Strategy", category: "Product & Delivery", aliases: ["product strategy", "product vision", "product management", "roadmap", "roadmapping"] },
  { name: "User Research", category: "Product & Delivery", aliases: ["user research", "customer discovery", "usability testing", "user interviews"] },
  { name: "A/B Testing", category: "Product & Delivery", aliases: ["a/b testing", "ab testing", "experimentation", "split testing"] },
  { name: "Go-To-Market (GTM)", category: "Product & Delivery", aliases: ["gtm", "go-to-market", "product launch", "launch strategy"] },
  { name: "Stakeholder Management", category: "Product & Delivery", aliases: ["stakeholder management", "stakeholder alignment", "cross-functional"] },
  { name: "OKRs & KPIs", category: "Product & Delivery", aliases: ["okr", "okrs", "kpi", "kpis", "product metrics", "success metrics"] },
  { name: "Jira / Linear", category: "Product & Delivery", aliases: ["jira", "linear", "asana", "monday.com", "trello", "notion"] },

  // Design & Creative
  { name: "Figma", category: "Design & Creative", aliases: ["figma", "figjam"] },
  { name: "UI/UX Design", category: "Design & Creative", aliases: ["ui/ux", "ux design", "ui design", "product design", "interaction design"] },
  { name: "Design Systems", category: "Design & Creative", aliases: ["design system", "design systems", "component library"] },
  { name: "Wireframing & Prototyping", category: "Design & Creative", aliases: ["wireframing", "wireframes", "prototyping", "prototype"] },
  { name: "Adobe Creative Suite", category: "Design & Creative", aliases: ["photoshop", "illustrator", "indesign", "premiere", "after effects", "adobe creative suite"] },
  { name: "Brand Identity", category: "Design & Creative", aliases: ["brand identity", "branding", "visual design", "typography"] },

  // Data, Analytics & BI
  { name: "Excel / Spreadsheets", category: "Data & Analytics", aliases: ["excel", "microsoft excel", "google sheets", "spreadsheets", "pivot tables", "vlookup"] },
  { name: "Tableau", category: "Data & Analytics", aliases: ["tableau"] },
  { name: "Power BI", category: "Data & Analytics", aliases: ["power bi", "powerbi", "dax"] },
  { name: "Looker", category: "Data & Analytics", aliases: ["looker", "lookml"] },
  { name: "Google Analytics", category: "Data & Analytics", aliases: ["google analytics", "ga4", "mixpanel", "amplitude"] },
  { name: "Data Modeling", category: "Data & Analytics", aliases: ["data modeling", "data warehouse", "snowflake", "bigquery", "redshift", "etl"] },
  { name: "Statistical Analysis", category: "Data & Analytics", aliases: ["statistical analysis", "statistics", "regression", "forecasting"] },

  // Marketing & Growth
  { name: "SEO / SEM", category: "Marketing & Growth", aliases: ["seo", "sem", "search engine optimization", "google ads", "ppc"] },
  { name: "Content Marketing", category: "Marketing & Growth", aliases: ["content marketing", "content strategy", "copywriting", "editorial"] },
  { name: "Paid Acquisition", category: "Marketing & Growth", aliases: ["paid acquisition", "paid social", "meta ads", "performance marketing", "demand generation"] },
  { name: "CRM & Lifecycle Marketing", category: "Marketing & Growth", aliases: ["hubspot", "marketo", "klaviyo", "email marketing", "lifecycle marketing", "mailchimp"] },
  { name: "Conversion Optimization (CRO)", category: "Marketing & Growth", aliases: ["cro", "conversion rate optimization", "funnel optimization"] },
  { name: "Social Media Strategy", category: "Marketing & Growth", aliases: ["social media", "community management", "influencer marketing"] },

  // Sales & Customer Success
  { name: "Salesforce", category: "Sales & Customer Success", aliases: ["salesforce", "sfdc", "crm"] },
  { name: "Enterprise Sales", category: "Sales & Customer Success", aliases: ["enterprise sales", "b2b sales", "saas sales", "outbound sales", "account executive"] },
  { name: "Account Management", category: "Sales & Customer Success", aliases: ["account management", "client relationships", "customer success", "account retention", "renewals"] },
  { name: "Pipeline & Forecasting", category: "Sales & Customer Success", aliases: ["pipeline management", "sales forecasting", "quota attainment", "lead generation"] },
  { name: "Negotiation & Contracting", category: "Sales & Customer Success", aliases: ["contract negotiation", "deal negotiation", "closing deals", "pricing strategy", "redlining"] },

  // Finance & Operations
  { name: "Financial Modeling", category: "Finance & Operations", aliases: ["financial modeling", "fp&a", "valuation", "p&l", "financial analysis"] },
  { name: "Budgeting & Forecasting", category: "Finance & Operations", aliases: ["budgeting", "forecasting", "variance analysis", "cost optimization"] },
  { name: "Accounting / ERP", category: "Finance & Operations", aliases: ["quickbooks", "netsuite", "sap", "gaap", "bookkeeping", "accounts payable", "accounts receivable"] },
  { name: "Process Improvement", category: "Finance & Operations", aliases: ["process improvement", "lean", "six sigma", "operations management", "sop"] },
  { name: "Supply Chain & Logistics", category: "Finance & Operations", aliases: ["supply chain", "logistics", "procurement", "inventory management", "vendor management"] },
  { name: "Compliance & Risk", category: "Finance & Operations", aliases: ["compliance", "risk management", "audit", "soc2", "gdpr", "hipaa"] },

  // People, HR & Recruiting
  { name: "Talent Acquisition", category: "People & HR", aliases: ["talent acquisition", "full-cycle recruiting", "technical recruiting", "candidate sourcing", "greenhouse ats", "lever ats"] },
  { name: "Onboarding & Enablement", category: "People & HR", aliases: ["employee onboarding", "sales enablement", "learning and development", "training programs"] },
  { name: "HRIS & People Ops", category: "People & HR", aliases: ["hris", "workday", "bamboohr", "people operations", "payroll", "employee relations"] },
  { name: "Performance Management", category: "People & HR", aliases: ["performance management", "performance reviews", "compensation planning", "benefits administration"] },

  // Communication & Leadership
  { name: "Executive Communication", category: "Leadership", aliases: ["executive communication", "executive presentations", "public speaking"] },
  { name: "Technical & Business Writing", category: "Leadership", aliases: ["technical writing", "business writing", "rfp", "grant writing"] },
  { name: "Team Leadership & Mentoring", category: "Leadership", aliases: ["team mentoring", "engineering management", "team leadership", "people management"] },
];

export const ACTION_VERBS = [
  "Architected", "Built", "Designed", "Delivered", "Engineered",
  "Implemented", "Improved", "Led", "Optimized", "Reduced",
  "Scaled", "Shipped", "Streamlined", "Automated", "Drove",
  "Launched", "Managed", "Negotiated", "Spearheaded",
];

const CATEGORY_TEMPLATES = {
  Languages: (skill) => `Developed production modules in ${skill} with strict type safety, clean interfaces, and automated test coverage.`,
  Frontend: (skill) => `Built responsive, accessible UI workflows using ${skill}, improving page responsiveness and user experience.`,
  Backend: (skill) => `Designed and shipped reliable service endpoints with ${skill}, maintaining low latency and clear error handling.`,
  Databases: (skill) => `Modeled schemas and tuned queries in ${skill} to eliminate bottlenecks and support reliable data persistence.`,
  "Cloud & DevOps": (skill) => `Automated build, deployment, and runtime operations using ${skill} to improve release consistency and uptime.`,
  "AI & Data": (skill) => `Integrated ${skill} pipelines with structured validation and deterministic fallbacks for predictable output quality.`,
  "Testing & Quality": (skill) => `Expanded ${skill} suites across critical user flows, catching regressions before release.`,
  Practices: (skill) => `Applied ${skill} best practices across planning, reviews, and operational reliability.`,
  "Product & Delivery": (skill) => `Drove cross-functional execution using ${skill}, aligning roadmap priorities with measurable customer and business outcomes.`,
  "Design & Creative": (skill) => `Crafted intuitive, user-centered experiences with ${skill}, balancing visual clarity, accessibility, and brand consistency.`,
  "Data & Analytics": (skill) => `Analyzed datasets and built actionable reporting using ${skill} to guide strategic decisions and track KPIs.`,
  "Marketing & Growth": (skill) => `Executed targeted campaigns and funnel experiments with ${skill} to drive qualified traffic, engagement, and conversion.`,
  "Sales & Customer Success": (skill) => `Managed client relationships and revenue workflows using ${skill}, improving retention, expansion, and pipeline velocity.`,
  "Finance & Operations": (skill) => `Streamlined operational and financial workflows with ${skill} to improve accuracy, compliance, and cost efficiency.`,
  "People & HR": (skill) => `Led people programs and talent workflows using ${skill} to strengthen hiring velocity, onboarding, and team engagement.`,
  Leadership: (skill) => `Applied ${skill} to align stakeholders, unblock teams, and deliver high-impact cross-functional initiatives.`,
};

export function findSkillEntry(nameOrAlias) {
  const norm = String(nameOrAlias || "").trim().toLowerCase();
  if (!norm) return null;
  return SKILLS_TAXONOMY.find(
    (s) => s.name.toLowerCase() === norm || s.aliases.includes(norm)
  ) || null;
}

const HIGH_LEVEL_GROUP_MAP = {
  Languages: "Languages",
  Frontend: "Frameworks & Platforms",
  Backend: "Frameworks & Platforms",
  "AI & Data": "Frameworks & Platforms",
  "Design & Creative": "Frameworks & Platforms",
  Databases: "Cloud, Data & Infrastructure",
  "Cloud & DevOps": "Cloud, Data & Infrastructure",
  "Data & Analytics": "Cloud, Data & Infrastructure",
  Practices: "Architecture, Leadership & Delivery",
  "Testing & Quality": "Architecture, Leadership & Delivery",
  "Product & Delivery": "Architecture, Leadership & Delivery",
  Leadership: "Architecture, Leadership & Delivery",
  "Finance & Operations": "Business, Operations & Growth",
  "Marketing & Growth": "Business, Operations & Growth",
  "Sales & Customer Success": "Business, Operations & Growth",
  "People & HR": "Business, Operations & Growth",
};

const GROUP_ORDER = [
  "Languages",
  "Frameworks & Platforms",
  "Cloud, Data & Infrastructure",
  "Architecture, Leadership & Delivery",
  "Business, Operations & Growth",
  "Additional",
];

export function groupSkillsByCategory(skills = []) {
  const groups = new Map();
  for (const raw of skills) {
    const sk = String(raw || "").trim();
    if (!sk) continue;
    const entry = findSkillEntry(sk);
    const cat = (entry?.category && HIGH_LEVEL_GROUP_MAP[entry.category]) || "Additional";
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(sk);
  }
  return Array.from(groups.entries())
    .sort((a, b) => {
      const ia = GROUP_ORDER.indexOf(a[0]);
      const ib = GROUP_ORDER.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(([category, items]) => ({ category, items }));
}

export function extractSkillsFromText(text) {
  const src = String(text || "");
  if (!src.trim()) return [];
  const lower = src.toLowerCase();
  const found = [];
  const seen = new Set();

  for (const entry of SKILLS_TAXONOMY) {
    for (const alias of entry.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`(^|[^a-z0-9_])${escaped}($|[^a-z0-9_])`, "i");
      if (rx.test(lower)) {
        if (!seen.has(entry.name)) {
          seen.add(entry.name);
          found.push(entry.name);
        }
        break;
      }
    }
  }
  return found;
}

export function generateGuidedBullet(skill, contextNote = "") {
  const entry = findSkillEntry(skill);
  const base = entry && CATEGORY_TEMPLATES[entry.category]
    ? CATEGORY_TEMPLATES[entry.category](entry.name)
    : `Applied ${skill} in day-to-day workflows to deliver measurable quality, efficiency, and stakeholder impact.`;
  if (contextNote && contextNote.trim()) {
    return `${base.replace(/\.$/, "")} (${contextNote.trim()}).`;
  }
  return base;
}
