import test from "node:test";
import assert from "node:assert/strict";
import { extractJdFromHtml, isHttpUrl } from "../src/lib/jdHtmlParser.js";
import { parseJobDescription } from "../src/lib/parser.js";

test("extracts JobPosting JSON-LD when present in job page HTML", () => {
  const html = `
    <html>
      <head>
        <title>Careers - Acme</title>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "JobPosting",
            "title": "Senior Backend Engineer",
            "hiringOrganization": { "name": "Acme Corp" },
            "jobLocation": { "address": { "addressLocality": "San Francisco", "addressRegion": "CA" } },
            "employmentType": "FULL_TIME",
            "baseSalary": { "currency": "$", "value": { "minValue": 160000, "maxValue": 200000, "unitText": "YEAR" } },
            "jobBenefits": ["Health Insurance", "401(k) Matching"],
            "description": "<p>Build distributed APIs in Rust, TypeScript, and PostgreSQL.</p>",
            "qualifications": "<ul><li>4+ years with Docker and Kubernetes</li></ul>"
          }
        </script>
      </head>
      <body><nav>Menu</nav></body>
    </html>
  `;
  const res = extractJdFromHtml(html, "https://example.com/jobs/1");
  assert.equal(res.title, "Senior Backend Engineer");
  assert.match(res.text, /Acme Corp/);
  assert.match(res.text, /San Francisco, CA/);
  assert.match(res.text, /160,000/);

  const jd = parseJobDescription(res.text);
  assert.equal(jd.company, "Acme Corp");
  assert.equal(jd.location, "San Francisco, CA");
  assert.match(jd.compensation, /160,000/);
  assert.ok(jd.benefits.length >= 2);
  assert.equal(jd.seniority, "Senior");
});

test("falls back to body text extraction and filters noisy skill phrases", () => {
  assert.equal(isHttpUrl("https://boards.greenhouse.io/acme/jobs/123"), true);
  assert.equal(isHttpUrl("javascript:alert(1)"), false);

  const html = `
    <html>
      <head><title>Staff Frontend Engineer</title></head>
      <body>
        <main>
          <h1>Staff Frontend Engineer</h1>
          <p>Work with Svelte, Vite, and WebGPU. Experience with tools like Claude Code when it counts.</p>
        </main>
        <script>console.log("ignore me")</script>
      </body>
    </html>
  `;
  const res = extractJdFromHtml(html, "https://example.com/jobs/2");
  assert.equal(res.title, "Staff Frontend Engineer");
  assert.match(res.text, /Svelte, Vite, and WebGPU/);
  assert.doesNotMatch(res.text, /ignore me/);

  const jd = parseJobDescription(res.text);
  assert.ok(jd.allSkills.includes("Svelte"));
  assert.ok(!jd.allSkills.some((s) => /when it counts|like claude code/i.test(s)));
});

test("recognizes non-developer skills across product, design, finance, and marketing", () => {
  const jdText = `
    Senior Product Marketing Manager
    Company: Northstar Health
    Location: Austin, TX (Hybrid)
    Compensation: $135,000 - $160,000 / year
    Benefits:
    - Health insurance, 401(k) matching, Unlimited PTO
    Requirements:
    - 5+ years of experience in Product Strategy, Go-To-Market (GTM), SEO / SEM, HubSpot, and Salesforce
    - Strong background in Financial Modeling, Excel, and Stakeholder Management
  `;
  const jd = parseJobDescription(jdText);
  assert.equal(jd.company, "Northstar Health");
  assert.equal(jd.workMode, "Hybrid");
  assert.equal(jd.minYears, 5);
  assert.ok(jd.allSkills.includes("Product Strategy"));
  assert.ok(jd.allSkills.includes("Go-To-Market (GTM)"));
  assert.ok(jd.allSkills.includes("SEO / SEM"));
  assert.ok(jd.allSkills.includes("CRM & Lifecycle Marketing"));
  assert.ok(jd.allSkills.includes("Salesforce"));
  assert.ok(jd.allSkills.includes("Financial Modeling"));
  assert.ok(jd.allSkills.includes("Excel / Spreadsheets"));
});

test("extracts company and location from LinkedIn job page HTML", () => {
  const html = `
    <html>
      <head><title>Stripe hiring Staff Engineer in Seattle, WA | LinkedIn</title></head>
      <body>
        <main>
          <a class="topcard__org-name-link">Stripe</a>
          <span class="topcard__flavor topcard__flavor--bullet">Seattle, WA</span>
          <p>Build payment infrastructure with Go, TypeScript, and PostgreSQL.</p>
        </main>
      </body>
    </html>
  `;
  const res = extractJdFromHtml(html, "https://www.linkedin.com/jobs/view/12345");
  assert.equal(res.title, "Staff Engineer");
  const jd = parseJobDescription(res.text);
  assert.equal(jd.company, "Stripe");
  assert.equal(jd.location, "Seattle, WA");
});

test("extracts role, company, and location from LinkedIn Jobs 'at Company — Location | LinkedIn Jobs' title", () => {
  const html = `
    <html>
      <head><title>Fullstack Developer - AI Workflows at AlayaCare — Greater Montreal Metropolitan Area | LinkedIn Jobs</title></head>
      <body><main><p>Build AI workflows with TypeScript and Python.</p></main></body>
    </html>
  `;
  const res = extractJdFromHtml(html, "https://www.linkedin.com/jobs/view/4490830118/");
  assert.equal(res.title, "Fullstack Developer - AI Workflows");
  const jd = parseJobDescription(res.text);
  assert.equal(jd.title, "Fullstack Developer - AI Workflows");
  assert.equal(jd.company, "AlayaCare");
  assert.equal(jd.location, "Greater Montreal Metropolitan Area");
});

test("does not treat unrelated dollar figures like $100,000 in company text as compensation", () => {
  const jd = parseJobDescription("Senior Engineer\nCompany: Yochana\nWe serve $100,000+ enterprise transactions daily with React and Node.js.");
  assert.equal(jd.compensation, "");
  const jdWithPay = parseJobDescription("Senior Engineer\nBase salary: $100,000 / year");
  assert.equal(jdWithPay.compensation, "$100,000 / year");
});
