#!/usr/bin/env python3
"""
Teacher-distilled dataset for the Mink `bullets` LoRA.

Nothing about any specific person, employer, project or acronym is hardcoded here.
A larger instruct model (the teacher) invents the scenarios, the messy draft bullets,
the way real users phrase edit instructions, and the correct edited output. Programmatic
filters then reject any teacher output that breaks the resume-voice rules or ignores the
instruction. The taxonomy below only lists generic *kinds* of industries / functions /
edit operations so the data covers a wide range of users.

Usage: python3 teacher_bullets_dataset.py <out.jsonl> [n_rows] [teacher_model]
"""
import json
import random
import re
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "resume-bullets-lora.jsonl"
N = int(sys.argv[2]) if len(sys.argv) > 2 else 3000
TEACHER = sys.argv[3] if len(sys.argv) > 3 else "Qwen/Qwen2.5-7B-Instruct"
random.seed(20261231)

INDUSTRIES = [
    "retail banking", "software product company", "hospital network", "logistics and freight", "e-commerce marketplace",
    "manufacturing plant", "public sector agency", "university", "digital marketing agency", "insurance carrier",
    "telecommunications", "renewable energy utility", "game studio", "restaurant group", "construction firm",
    "pharmaceutical research", "management consulting", "media and publishing", "real estate management", "nonprofit organization",
    "airline operations", "hotel and hospitality", "fintech startup", "cybersecurity vendor", "agriculture supply chain",
    "automotive supplier", "legal services", "human resources outsourcing", "design studio", "data analytics company",
]
FUNCTIONS = [
    "software engineer", "engineering manager", "product manager", "data analyst", "data engineer", "DevOps engineer",
    "QA engineer", "UX designer", "marketing manager", "sales executive", "customer success manager", "operations manager",
    "finance analyst", "accountant", "HR business partner", "recruiter", "project manager", "business analyst",
    "security analyst", "network administrator", "teacher or lecturer", "nurse or clinical coordinator", "supply chain planner",
    "mechanical engineer", "civil engineer", "content writer", "graphic designer", "IT support lead", "solutions architect",
    "research scientist",
]
SENIORITY = ["junior", "mid-level", "senior", "lead", "head or director level"]

# generic edit-operation kinds (not tied to any person); weight = how often it is sampled
OPS = [
    ("add_concept", 14, "ask to add a skill, tool, method or soft-skill concept that is NOT yet in the bullets (e.g. a 1-4 word phrase). Sometimes lower-case, sometimes no full stop, sometimes with a typo."),
    ("add_bullet", 12, "ask to add one brand-new accomplishment, written as a short phrase or a full sentence describing something the person did (new facts supplied by the user)."),
    ("emphasize", 8, "ask to emphasize or focus on one theme already hinted in the bullets (leadership, reliability, customers, compliance, speed...)."),
    ("remove", 8, "ask to remove or leave out one specific topic, tool, or detail that appears in the bullets."),
    ("replace", 6, "ask to replace one term or tool in the bullets with another one."),
    ("shorten", 6, "ask to make the bullets shorter / more concise."),
    ("expand", 5, "ask to make the bullets more detailed, using only facts already present."),
    ("tone", 4, "ask for a specific tone such as more technical, more executive, or more plain-spoken."),
    ("numbered_points", 10, "give 3-5 numbered rough points (1. ... 2. ... 3. ...) with casual wording and a few spelling mistakes, describing what the person did; there are NO draft bullets in this case."),
    ("freeform_facts", 8, "give one short casual paragraph of facts about the job (messy, some typos); there are NO draft bullets in this case."),
    ("none", 19, "no instruction at all (empty) - the bullets only need to be sharpened."),
]
NO_DRAFT_OPS = {"numbered_points", "freeform_facts"}

SCENARIO_SYS = (
    "You create realistic, varied test data for a resume-editing assistant. "
    "Reply with ONE JSON object only, no markdown, no commentary."
)

def scenario_prompt(industry, function, seniority, op_name, op_desc, seed):
    has_draft = op_name not in NO_DRAFT_OPS
    return f"""Invent a fictional resume entry and a realistic user request.

Industry: {industry}
Job function: {function}
Seniority: {seniority}
Variation seed: {seed}

Return JSON with these keys:
- "job_title": a realistic job title (no real company)
- "company": an invented company name
- "target_role": the job title the person is applying for next (can be similar or different)
- "draft_bullets": {"a list of 2 to 4 resume bullets as the user first wrote them (some weak, some first-person like 'I did ...', some plain). Each is a single sentence." if has_draft else "an empty list []"}
- "instruction": the text the user types in a 'custom instruction' box. Kind of request: {op_desc} Write it exactly like a real person types (short, informal, may contain a typo). Never mention JSON or bullets formatting.
- "mentioned_terms": a list of the key terms/tools/concepts the instruction introduces (empty list if none)
- "avoid_terms": a list of terms the output must NOT contain (only for remove/replace requests, else [])

Do not reuse famous brand names. Make the content specific to the industry and function above."""

TARGET_SYS = (
    "You edit resume bullets. Output crisp third-person action-verb resume bullets, one per line, each starting with '- '. "
    "Rules: plain text only, no markdown, no pronouns (I, me, my, we, our, you, your), no commentary. "
    "Strictly follow the user's Custom Instruction (add / remove / replace / emphasize / shorten / expand as asked). "
    "Keep every existing fact that the instruction does not touch. Never invent employers, numbers, percentages or tools that are not in the input or the instruction. "
    "If new facts are given in the instruction, turn them into polished bullets using correct spelling and proper capitalization of tool names. "
    "If there are no draft bullets, write 3-4 bullets from the instruction facts only."
)

SYS_RUNTIME = (
    "Output crisp third-person action-verb resume bullets ('- ...') or 1-2 sentence project descriptions in plain text. "
    "No pronouns (I, me, my, we, our, you, your), no markdown, no invented facts."
)
TAIL = '(one per line starting with "- ", crisp action verbs, third-person resume voice, no invented facts):'


def runtime_prompt(target_role, title, company, instruction, bullets):
    lines = [f"Target Role: {target_role}", f"Role: {title} at {company}"]
    if instruction:
        lines.append(f"Custom Instruction: {instruction}")
    if bullets:
        if instruction:
            lines.append(f"Sharpen these resume bullets and strictly apply Custom Instruction {TAIL}")
        else:
            lines.append(f"Sharpen these resume bullets {TAIL}")
        lines += [f"- {b.lstrip('-• ').strip()}" for b in bullets]
    else:
        lines.append(f"Write 2-4 crisp action-verb resume bullets from scratch based on the Role and Custom Instruction {TAIL}")
    return "\n".join(lines)


PRONOUN = re.compile(r"\b(I|me|my|mine|we|our|ours|us|you|your)\b", re.I)
NUM = re.compile(r"\d[\d,.]*%?")
STOP = set("a an the and or of for to in on with by at as is are was were be using use add include mention also from into that this it its their new more".split())


def words(s):
    return {w for w in re.findall(r"[a-z][a-z0-9+#./-]{2,}", s.lower()) if w not in STOP}


def valid(sc, out):
    lines = [l for l in out.strip().split("\n") if l.strip()]
    if not (1 <= len(lines) <= 7) or not all(l.startswith("- ") for l in lines):
        return False
    body = " ".join(lines)
    if "**" in body or "`" in body or "#" in body or PRONOUN.search(body):
        return False
    if any(len(l) < 25 or len(l) > 260 for l in lines):
        return False
    inp = " ".join(sc["draft_bullets"]) + " " + sc["instruction"]
    if not set(NUM.findall(body)) <= set(NUM.findall(inp)):
        return False  # invented numbers
    for t in sc.get("avoid_terms") or []:
        if t and t.lower() in body.lower():
            return False
    for t in sc.get("mentioned_terms") or []:
        tw = words(t)
        if tw and not (tw & words(body)):
            return False  # instruction term ignored
    if sc["draft_bullets"] and sc["instruction"] and sc["op"] in {"add_concept", "add_bullet", "emphasize", "remove", "replace"}:
        if words(body) == words(" ".join(sc["draft_bullets"])):
            return False
    if sc["op"] == "shorten" and len(body) >= len(" ".join(sc["draft_bullets"])) + 10:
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
    ops_pool = [(n, d) for n, w, d in OPS for _ in range(w)]

    # ---- stage A: scenarios
    specs = []
    for i in range(int(N * 1.9)):
        op_name, op_desc = random.choice(ops_pool)
        specs.append((random.choice(INDUSTRIES), random.choice(FUNCTIONS), random.choice(SENIORITY), op_name, op_desc, random.randint(1, 10**6)))
    msgs = [[{"role": "system", "content": SCENARIO_SYS}, {"role": "user", "content": scenario_prompt(*s)}] for s in specs]
    outs = llm.chat(msgs, SamplingParams(temperature=0.95, top_p=0.95, max_tokens=700))
    scenarios = []
    for s, o in zip(specs, outs):
        j = extract_json(o.outputs[0].text)
        if not j or not all(k in j for k in ("job_title", "company", "target_role", "draft_bullets", "instruction")):
            continue
        if not isinstance(j["draft_bullets"], list) or not isinstance(j["instruction"], str):
            continue
        if s[3] == "none":
            j["instruction"] = ""
            j["mentioned_terms"] = []
            j["avoid_terms"] = []
        if s[3] in NO_DRAFT_OPS:
            j["draft_bullets"] = []
        elif not (2 <= len(j["draft_bullets"]) <= 4):
            continue
        j["draft_bullets"] = [str(b) for b in j["draft_bullets"]]
        j["op"] = s[3]
        scenarios.append(j)
    print(f"[stage A] scenarios: {len(scenarios)}")

    # ---- stage B: teacher edits
    tmsgs = []
    for sc in scenarios:
        up = runtime_prompt(sc["target_role"], sc["job_title"], sc["company"], sc["instruction"].strip(), sc["draft_bullets"])
        sc["user_prompt"] = up
        tmsgs.append([{"role": "system", "content": TARGET_SYS}, {"role": "user", "content": up}])
    touts = llm.chat(tmsgs, SamplingParams(temperature=0.3, top_p=0.9, max_tokens=420))

    rows, seen, kept_by_op, total_by_op = [], set(), {}, {}
    for sc, o in zip(scenarios, touts):
        total_by_op[sc["op"]] = total_by_op.get(sc["op"], 0) + 1
        out = o.outputs[0].text.strip()
        if not valid(sc, out):
            continue
        key = sc["user_prompt"]
        if key in seen:
            continue
        seen.add(key)
        kept_by_op[sc["op"]] = kept_by_op.get(sc["op"], 0) + 1
        rows.append({"messages": [
            {"role": "system", "content": SYS_RUNTIME},
            {"role": "user", "content": sc["user_prompt"]},
            {"role": "assistant", "content": out},
        ]})
    random.shuffle(rows)
    rows = rows[:N]
    with open(OUT, "w") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"[stage B] kept {len(rows)} rows -> {OUT}")
    for k in sorted(total_by_op):
        print(f"  {k}: kept {kept_by_op.get(k, 0)}/{total_by_op[k]}")


if __name__ == "__main__":
    main()
