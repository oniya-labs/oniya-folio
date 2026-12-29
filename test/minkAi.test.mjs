import test from "node:test";
import assert from "node:assert/strict";
import { buildEnhancePrompt, cleanMinkOutput } from "../src/lib/minkAi.js";

test("buildEnhancePrompt includes both JD and Candidate Profile context", () => {
  const profile = {
    name: "Jordan Lee",
    headline: "Staff Engineer",
    skills: ["TypeScript", "Rust", "PostgreSQL"],
    experience: [
      { title: "Lead Engineer", company: "Nimbus", bullets: ["Built distributed Rust APIs."] },
    ],
  };
  const jd = {
    title: "Principal Engineer",
    company: "Acme Corp",
    allSkills: ["Rust", "Kubernetes", "PostgreSQL"],
    keywords: ["distributed", "latency", "observability"],
    requirements: ["Design low-latency backend services"],
  };

  const summaryPrompt = buildEnhancePrompt({
    sectionType: "summary",
    sectionData: { summary: "Experienced engineer." },
    profile,
    jd,
  });
  assert.match(summaryPrompt, /Principal Engineer/);
  assert.match(summaryPrompt, /Rust, Kubernetes, PostgreSQL/);
  assert.doesNotMatch(summaryPrompt, /Acme Corp/);

  const expPrompt = buildEnhancePrompt({
    sectionType: "exp",
    sectionData: {
      title: "Lead Engineer",
      company: "Nimbus",
      bullets: ["Built APIs."],
    },
    profile,
    jd,
    experienceFormat: "sentences",
  });
  assert.match(expPrompt, /resume sentences/i);
  assert.match(expPrompt, /Lead Engineer at Nimbus/);
});

test("cleanMinkOutput normalizes bullets and skills cleanly", () => {
  const bullets = cleanMinkOutput("- - Built Rust services.\n• - Tuned PostgreSQL queries.", "exp", "bullets");
  assert.deepEqual(bullets, ["Built Rust services.", "Tuned PostgreSQL queries."]);

  const skills = cleanMinkOutput("Ordered Skills: Rust, PostgreSQL, TypeScript", "skills");
  assert.deepEqual(skills, ["Rust", "PostgreSQL", "TypeScript"]);

  const summary = cleanMinkOutput(
    "- **13+ Years:** Software engineer with 13 years of experience. - **Technical Direction:** Set technical direction, balancing",
    "summary"
  );
  assert.equal(summary, "13+ Years: Software engineer with 13 years of experience.");
});
