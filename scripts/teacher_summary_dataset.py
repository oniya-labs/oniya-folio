#!/usr/bin/env python3
"""
Teacher-distilled dataset for the Mink `summary` LoRA (same idea as teacher_bullets_dataset.py).

No person, employer, project or acronym is hardcoded. The teacher invents complete fictional
profiles across many industries/functions, and writes the target summary for the *exact* runtime
prompt shape used by src/lib/minkAi.js. Programmatic filters reject outputs that use pronouns,
colons/bullets, invent numbers, ignore omit-flags (no employers / no projects / no skills),
or fall short of the requested minimum sentence count.

Usage: python3 teacher_summary_dataset.py <out.jsonl> [n_rows] [teacher_model]
"""
import json
import random
import re
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "resume-summary-lora.jsonl"
N = int(sys.argv[2]) if len(sys.argv) > 2 else 3000
TEACHER = sys.argv[3] if len(sys.argv) > 3 else "Qwen/Qwen2.5-7B-Instruct"
random.seed(20261231 + 7)

INDUSTRIES = [
    "retail banking", "software product company", "hospital network", "logistics and freight", "e-commerce marketplace",
    "manufacturing", "public sector", "higher education", "digital marketing", "insurance",
    "telecommunications", "renewable energy", "game development", "hospitality", "construction",
    "pharmaceutical research", "management consulting", "media and publishing", "real estate", "nonprofit",
    "aviation", "fintech", "cybersecurity", "agriculture", "automotive", "legal services", "human resources", "design", "data analytics", "healthcare technology",
]
FUNCTIONS = [
    "software engineer", "engineering manager", "product manager", "data analyst", "data engineer", "DevOps engineer",
    "QA engineer", "UX designer", "marketing manager", "sales executive", "customer success manager", "operations manager",
    "finance analyst", "accountant", "HR business partner", "recruiter", "project manager", "business analyst",
    "security analyst", "network administrator", "lecturer", "clinical coordinator", "supply chain planner",
    "mechanical engineer", "civil engineer", "content strategist", "graphic designer", "IT support lead", "solutions architect", "research scientist",
]
TONES = ["executive", "executive", "executive", "technical", "impact", "concise"]
ANGLES = {
    "role-impact": "lead with the role and the impact it creates",
    "years-stack": "lead with years of experience and the main skills",
    "open-source-lead": "lead with the personal/open-source projects they built",
    "architecture-scale": "emphasise architecture, scale and reliability of what they build",
    "executive-strategy": "emphasise strategy, leadership and business outcomes",
    "hands-on-builder": "emphasise hands-on building and shipping",
    "product-delivery": "emphasise product thinking and delivery",
    "career-progression": "tell the story of career progression across roles",
    "concise-pitch": "a tight, punchy pitch",
    "ats-keyword-dense": "keyword-rich for applicant tracking systems",
    "leadership-mentorship": "emphasise leading and mentoring teams",
    "cross-functional": "emphasise cross-functional collaboration",
}
FLAVOR_NOTES = [
    "", "", "", "",
    "Requested Flavors: concise",
    "Requested Flavors: leadership",
    "Requested Flavors: architecture, impact",
    "Requested Flavors: ats",
]
CUSTOM_KINDS = [
    ("", 34),
    ("a short request to focus on one theme (e.g. leadership, reliability, customers, compliance, mentoring, speed)", 14),
    ("a request to mention one specific skill or domain from the profile first", 10),
    ("a request to keep it friendly and plain-spoken", 6),
    ("a request to target a specific next role (invent one)", 8),
    ("a request to avoid buzzwords", 5),
    ("a request to keep it under a given number of words", 5),
    ("a casual, slightly misspelled request about what to highlight", 8),
]

SYS_PROFILE = "You create realistic, varied test data for a resume assistant. Reply with ONE JSON object only, no markdown."


def profile_prompt(industry, function, seed):
    return f"""Invent a fictional professional profile.
Industry: {industry}
Job function: {function}
Variation seed: {seed}

Return JSON with keys:
- "headline_role": current role title, 2-6 words
- "years": integer years of experience (2-25)
- "experience": list of 1-4 objects {{"title": ..., "company": ...}} with INVENTED company names (most recent first)
- "skills": list of 5-8 skills/tools realistic for this person
- "projects": list of 0-3 invented personal/open-source project names (single words or short names; may be empty)
- "custom_instruction": {{CUSTOM}}
- "draft_summary": a mediocre 2-3 sentence draft summary the person wrote themselves (may be first-person, bland or messy)"""


TARGET_SYS = (
    "You write resume summaries. Output ONE plain-text paragraph in third person (no 'I', 'me', 'my', 'we', 'our', 'you', 'your'). "
    "No colons, no bullets, no markdown, no headings, never mention an AI assistant. "
    "Use only facts given in the prompt; never invent employers, numbers, tools or achievements. "
    "Follow the requested Tone, Angle, Custom Instruction and any 'without ...' constraints exactly. "
    "If a minimum sentence count is given, write at least that many complete sentences; otherwise write 3 sentences."
)
SYS_RUNTIME = (
    "Write a 3-sentence third-person resume summary in plain text. Never mention Nio Mink, never use pronouns "
    "(I, me, my, we, our, you, your), never use colons or bullets, and never invent facts."
)

PRONOUN = re.compile(r"\b(I|me|my|mine|we|our|ours|you|your)\b", re.I)
NUM = re.compile(r"\d[\d,.]*\+?%?")


def count_sents(t):
    return len([s for s in re.split(r"(?<=[.!?])\s+", t.strip()) if len(s) > 8])


def build_runtime(p, mode):
    role = p["headline_role"]
    ctx = f"Target Role: {role} | Target Skills: {', '.join(p['skills'][:6])}"
    tone = p["tone"]
    extra = (p["custom_instruction"] or "").strip()
    cos = ", ".join(dict.fromkeys(e["company"] for e in p["experience"]))
    roles = "; ".join(f"{e['title']} at {e['company']}" for e in p["experience"])
    min_note = f" Write at least {p['min_sentences']} complete sentences." if p["min_sentences"] >= 2 else ""
    omit = []
    if p["omit_employers"]:
        omit.append("without listing employer names")
    if p["omit_projects"]:
        omit.append("without mentioning open-source or personal projects")
    if p["omit_skills"]:
        omit.append("without listing individual programming languages")
    omit_note = f" ({', '.join(omit)})" if omit else ""
    if mode == "rewrite":
        angle = p["angle"]
        lines = [
            ctx,
            f"Candidate Role: {role}",
            f"Experience Years: {p['years']}+ years",
            "" if p["omit_employers"] else f"Companies: {cos}",
            "" if p["omit_employers"] else f"Roles: {roles}",
            "" if p["omit_skills"] else f"Skills: {', '.join(p['skills'])}",
            "" if (p["omit_projects"] or not p["projects"]) else f"Projects: {', '.join(p['projects'])}",
            f"Requested Tone: {tone}",
            p["flavor_line"],
            f"Angle: {angle}",
            f"Custom Instruction: {extra}" if extra else "",
            f"Write a cohesive, polished {tone}-toned third-person resume summary from these raw profile facts following the requested Angle{omit_note}.{min_note}",
            "",
            "Resume Summary:",
        ]
        return "\n".join(x for x in lines if x != "" or False).replace("\nResume Summary:", "\n\nResume Summary:")
    keep = "without listing employer names" if p["omit_employers"] else "preserving all company names, role titles, years, and project names"
    return (
        f"{ctx}\nOriginal Summary: {p['draft_summary']}\nRequested Tone: {tone}"
        + (f"\nCustom Instruction: {extra}" if extra else "")
        + f"\nRewrite Original Summary into a polished, {tone}-toned third-person resume paragraph {keep}.{min_note}"
        + (f" Focus: {extra}." if extra else "")
        + "\n\nResume Summary:"
    )


def valid(p, mode, prompt, out):
    t = out.strip()
    if "\n" in t or ":" in t or "**" in t or "•" in t or PRONOUN.search(t) or re.search(r"\bmink\b", t, re.I):
        return False
    need = p["min_sentences"] if p["min_sentences"] >= 2 else 3
    n = count_sents(t)
    if n < need or n > need + 3:
        return False
    if not set(NUM.findall(t)) <= set(NUM.findall(prompt)):
        return False
    low = t.lower()
    if p["omit_employers"] and any(e["company"].lower() in low for e in p["experience"]):
        return False
    if p["omit_projects"] and any(x.lower() in low for x in p["projects"]):
        return False
    if p["omit_skills"] and sum(1 for s in p["skills"] if s.lower() in low) >= 2:
        return False
    if mode == "rewrite" and not p["omit_employers"] and not any(e["company"].lower() in low for e in p["experience"]):
        return False
    return True


def extract_json(s):
    m = re.search(r"\{.*\}", s, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except Exception:
        return None


def main():
    from vllm import LLM, SamplingParams

    llm = LLM(TEACHER, dtype="bfloat16", max_model_len=4096, gpu_memory_utilization=0.9)
    kinds = [(d, w) for d, w in CUSTOM_KINDS]
    pool = [d for d, w in kinds for _ in range(w)]

    specs = []
    for _ in range(int(N * 1.8)):
        kind = random.choice(pool)
        cust = "an empty string" if not kind else f"{kind}; written the way a real user types it in a small box (short, informal)"
        specs.append((random.choice(INDUSTRIES), random.choice(FUNCTIONS), random.randint(1, 10**6), cust))
    msgs = [[{"role": "system", "content": SYS_PROFILE}, {"role": "user", "content": profile_prompt(i, f, s).replace("{CUSTOM}", c)}] for i, f, s, c in specs]
    outs = llm.chat(msgs, SamplingParams(temperature=0.95, top_p=0.95, max_tokens=650))

    profiles = []
    for o in outs:
        j = extract_json(o.outputs[0].text)
        try:
            assert j and 1 <= len(j["experience"]) <= 4 and 4 <= len(j["skills"]) <= 9
            assert all(e.get("title") and e.get("company") for e in j["experience"])
            j["years"] = int(j["years"])
            j["projects"] = [str(x) for x in (j.get("projects") or [])][:3]
            j["custom_instruction"] = str(j.get("custom_instruction") or "")
            j["draft_summary"] = str(j.get("draft_summary") or "")
            assert j["headline_role"]
        except Exception:
            continue
        j["tone"] = random.choice(TONES)
        j["angle"] = random.choice(list(ANGLES))
        j["flavor_line"] = random.choice(FLAVOR_NOTES)
        j["omit_employers"] = random.random() < 0.12
        j["omit_projects"] = random.random() < 0.12 or not j["projects"] and random.random() < 0.5
        j["omit_skills"] = random.random() < 0.08
        j["min_sentences"] = random.choice([0, 0, 0, 0, 3, 4, 5, 6])
        j["mode"] = "polish" if (random.random() < 0.35 and len(j["draft_summary"]) > 40) else "rewrite"
        profiles.append(j)
    print(f"[stage A] profiles: {len(profiles)}")

    tmsgs = []
    for p in profiles:
        p["prompt"] = build_runtime(p, p["mode"])
        hint = ""
        if p["mode"] == "rewrite":
            hint = f"\nAngle meaning: {ANGLES[p['angle']]}."
        tmsgs.append([{"role": "system", "content": TARGET_SYS}, {"role": "user", "content": p["prompt"] + hint}])
    touts = llm.chat(tmsgs, SamplingParams(temperature=0.6, top_p=0.9, max_tokens=420))

    rows, seen, kept, tot = [], set(), {}, {}
    for p, o in zip(profiles, touts):
        tot[p["mode"]] = tot.get(p["mode"], 0) + 1
        out = o.outputs[0].text.strip()
        if not valid(p, p["mode"], p["prompt"], out) or p["prompt"] in seen:
            continue
        seen.add(p["prompt"])
        kept[p["mode"]] = kept.get(p["mode"], 0) + 1
        sysmsg = SYS_RUNTIME.replace("3-sentence", f"{p['min_sentences']}-sentence") if p["min_sentences"] >= 2 else SYS_RUNTIME
        rows.append({"messages": [
            {"role": "system", "content": sysmsg},
            {"role": "user", "content": p["prompt"]},
            {"role": "assistant", "content": out},
        ]})
    random.shuffle(rows)
    rows = rows[:N]
    with open(OUT, "w") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"[stage B] kept {len(rows)} rows -> {OUT}")
    for k in tot:
        print(f"  {k}: kept {kept.get(k, 0)}/{tot[k]}")


if __name__ == "__main__":
    main()
