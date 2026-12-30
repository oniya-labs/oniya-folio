import test from "node:test";
import assert from "node:assert/strict";
import { parseResumeText, parseJobDescription } from "../src/lib/parser.js";
import { scoreProfileAgainstJD } from "../src/lib/scorer.js";
import { tailorProfile, profileToMarkdown } from "../src/lib/tailor.js";

const SAMPLE_RESUME = `
Jordan Lee
Full-Stack Engineer
jordan@example.com

Summary
Engineer with 4 years building TypeScript and PostgreSQL applications.

Skills
TypeScript, React, Node.js, PostgreSQL, Git

Experience
Software Engineer | Nimbus Labs | Jan 2022 - Present
- Built React dashboards serving 25k users.
- Reduced PostgreSQL query time by 35%.

Education
B.S. Computer Science, Tech University, 2021
`;

const SAMPLE_JD = `
Senior Full-Stack Engineer
Company: Orbital Systems
We are looking for a Senior Engineer with 3+ years experience in TypeScript, Svelte, Rust, Docker, Kubernetes, and PostgreSQL.
- Architect scalable REST APIs and CI/CD pipelines.
Preferred:
- WebGPU or Observability experience.
`;

test("parses resume sections, contact, skills, experience, and education", () => {
  const p = parseResumeText(SAMPLE_RESUME);
  assert.equal(p.name, "Jordan Lee");
  assert.equal(p.email, "jordan@example.com");
  assert.ok(p.skills.includes("TypeScript"));
  assert.ok(p.skills.includes("PostgreSQL"));
  assert.equal(p.experience.length, 1);
  assert.equal(p.experience[0].company, "Nimbus Labs");
  assert.equal(p.education.length, 1);
  assert.equal(p.education[0].period, "2021");
});

test("parses JD and computes deterministic before/after tailoring score delta", async () => {
  const p = parseResumeText(SAMPLE_RESUME);
  const jd = parseJobDescription(SAMPLE_JD);
  assert.equal(jd.title, "Senior Full-Stack Engineer");
  assert.equal(jd.company, "Orbital Systems");
  assert.equal(jd.minYears, 3);
  assert.ok(jd.mustHaveSkills.includes("Rust"));
  assert.ok(jd.mustHaveSkills.includes("Docker"));

  const before = scoreProfileAgainstJD(p, jd);
  assert.ok(before.missingSkills.includes("Rust"));
  assert.ok(before.missingSkills.includes("Docker"));

  const res = await tailorProfile(p, jd, {
    selectedSkills: ["Rust", "Docker", "Svelte"],
    extraNotes: "Led containerized deployments",
    mode: "dataset",
  });

  assert.ok(res.afterScore.total > res.beforeScore.total, `expected ${res.afterScore.total} > ${res.beforeScore.total}`);
  assert.ok(res.delta > 0);
  assert.ok(res.tailoredProfile.skills.includes("Rust"));
  assert.ok(res.tailoredProfile.skills.includes("Docker"));
  assert.ok(profileToMarkdown(res.tailoredProfile).includes("## Experience"));
});

test("skips metadata lines for title and parses compound Location and About company", () => {
  const jd = parseJobDescription(`
Location: Canada State/Province/City: British Columbia City: Vancouver Business Unit: Store Support Centre (SSC) Time Type: Full-time
Staff Software Engineer - Digital Engineering
About Us
lululemon is an innovative performance apparel company for yoga, running, training, and other athletic pursuits.
  `);
  assert.equal(jd.title, "Staff Software Engineer - Digital Engineering");
  assert.equal(jd.location, "Vancouver, British Columbia, Canada");
  assert.equal(jd.company, "Lululemon");
  assert.equal(jd.employmentType, "Full-time");
});

test("skips section headers like Description & Requirements and falls back to sourceUrl slug", () => {
  const jd = parseJobDescription(
    `
Location: Canada State/Province/City: British Columbia City: Vancouver Business Unit: Store Support Centre (SSC) Time Type: Full-time
Description & Requirements
who we are
lululemon is an innovative performance apparel company for yoga, running, training, and other athletic pursuits.
    `,
    "https://careers.lululemon.com/en_US/careers/JobDetail/Staff-Software-Engineer-Digital-Engineering/65847"
  );
  assert.equal(jd.title, "Staff Software Engineer Digital Engineering");
  assert.equal(jd.company, "Lululemon");
  assert.equal(jd.location, "Vancouver, British Columbia, Canada");
});

test("parses markdown-formatted JD from jina reader without leaking **Location:** as title", () => {
  const jd = parseJobDescription(
    `
**Location:** Canada

**State/Province/City:** British Columbia

**City:** Vancouver

**Business Unit:** Store Support Centre (SSC)

### Description & Requirements

**who we are**
lululemon is an innovative performance apparel company for yoga, running, training, and other athletic pursuits.

Select responsibilities include:
- Lead technical architecture
    `,
    "https://careers.lululemon.com/en_US/careers/JobDetail/Staff-Software-Engineer-Digital-Engineering/65847"
  );
  assert.equal(jd.title, "Staff Software Engineer Digital Engineering");
  assert.equal(jd.company, "Lululemon");
  assert.equal(jd.companyLogoUrl, "https://www.google.com/s2/favicons?domain=lululemon.com&sz=64");
  assert.equal(jd.location, "Vancouver, British Columbia, Canada");
  assert.match(jd.companyProfile, /lululemon is an innovative/);
});

test("extracts prose minimum/midpoint/maximum salary range", () => {
  const jd = parseJobDescription(
    "This role has a minimum annual salary of $125,800, a midpoint of $147,900, and a maximum salary of $170,100.",
    "https://jobs.ashbyhq.com/jobber/8cc365d8-ee75-4879-993b-a3077722b47e"
  );
  assert.equal(jd.compensation, "$125,800 - $170,100");
  assert.equal(jd.company, "Jobber");
});

test("extracts Ruby on Rails, Kafka, AWS Lambda, ECS, EC2, React Native, GraphQL, Agentic AI", () => {
  const jd = parseJobDescription(`
    We use Ruby on Rails, React & React Native with TypeScript, and GraphQL in a production environment.
    Kafka knowledge and some basic AWS knowledge (e.g. Lambda, ECS, EC2).
    Daily hands-on experience building with agentic AI tools.
  `);
  for (const expected of ["Ruby on Rails", "React", "React Native", "TypeScript", "GraphQL", "Kafka", "AWS", "AWS Lambda", "AWS ECS", "AWS EC2", "Agentic AI"]) {
    assert.ok(jd.allSkills.includes(expected), `Expected skill ${expected} in ${jd.allSkills.join(", ")}`);
  }
});
