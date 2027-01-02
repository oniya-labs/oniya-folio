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

import {
  buildOutreachPrompt,
  normalizeNioxsHostUrl,
  setActiveAiConfig,
  isNioxsHostActive,
  minkDisplayName,
} from "../src/lib/minkAi.js";

test("buildOutreachPrompt builds tailored cover letter and recruiter kudos prompts", () => {
  const profile = {
    name: "Jordan Lee",
    headline: "Staff Software Engineer",
    summary: "10+ years building distributed systems.",
    skills: ["Rust", "TypeScript", "PostgreSQL"],
    experience: [{ title: "Lead Engineer", company: "Nimbus", bullets: ["Built Rust APIs."] }],
  };
  const jd = {
    title: "Principal Engineer",
    company: "Acme Corp",
    allSkills: ["Rust", "Kubernetes", "PostgreSQL"],
    requirements: ["Design low-latency distributed services"],
  };

  const cover = buildOutreachPrompt({
    kind: "cover",
    profile,
    jd,
    matchedSkills: ["Rust", "PostgreSQL"],
  });
  assert.match(cover, /Principal Engineer at Acme Corp/);
  assert.match(cover, /Matched Skills: Rust, PostgreSQL/);
  assert.match(cover, /Cover Letter:/);

  const kudos = buildOutreachPrompt({
    kind: "kudos",
    channel: "linkedin",
    profile,
    jd,
    matchedSkills: ["Rust", "PostgreSQL"],
  });
  assert.match(kudos, /Sender \(Candidate\): Jordan Lee/);
  assert.match(kudos, /Recipient: Hiring Team \/ Recruiter at Acme Corp/);
  assert.match(kudos, /Message:/);
});

test("NioXS Host config normalizes URL, toggles active state, and updates display name", () => {
  assert.equal(normalizeNioxsHostUrl("192.168.1.50:7460/"), "http://192.168.1.50:7460");
  assert.equal(normalizeNioxsHostUrl("http://127.0.0.1:7460///"), "http://127.0.0.1:7460");
  assert.equal(normalizeNioxsHostUrl("ws://127.0.0.1:7460/ws/cli"), "http://127.0.0.1:7460");

  setActiveAiConfig({
    provider: "nioxs-host",
    hostUrl: "192.168.1.50:7460",
    hostModel: "rhino-max",
  });
  assert.equal(isNioxsHostActive(), true);
  assert.equal(minkDisplayName("mink-1.5b"), "NioXS Host (rhino-max)");

  setActiveAiConfig({ provider: "web-sdk" });
  assert.equal(isNioxsHostActive(), false);
  assert.equal(minkDisplayName("mink-1.5b"), "Mink S (0.5B)");
});
