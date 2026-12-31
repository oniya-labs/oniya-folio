<script>
  import { tick } from "svelte";
  import { oniyaDropzone } from "@oniya-labs/ui/svelte";
  import { extractTextFromFile } from "../lib/parser.js";
  import { scoreProfileAgainstJD } from "../lib/scorer.js";
  import { fetchJobFromUrl } from "../lib/jdFetcher.js";
  import { isHttpUrl } from "../lib/jdHtmlParser.js";
  import { enhanceWithMink, MINK_FLAVORS, scoreWithMink } from "../lib/minkAi.js";

  let {
    jdText = $bindable(""),
    onJdTextChange,
    jdUrl = $bindable(""),
    onJdUrlChange,
    jd,
    beforeScore,
    selectedSkills = $bindable([]),
    onSelectedSkillsChange,
    skillRoleMap = $bindable({}),
    onSkillRoleMapChange,
    experience = [],
    profile = null,
    aiSettings = { tierId: "mink-1.5b", backend: "gpu" },
    extraNotes = $bindable(""),
    onExtraNotesChange,
    targetTitle = $bindable(""),
    onTargetTitleChange,
    tailorResult,
    isTailoring = false,
    onRunTailor,
    onOpenPreview,
  } = $props();

  let isFetchingUrl = $state(false);
  let urlStatus = $state("");
  let isEnhancingHeadline = $state(false);
  let headlineCustomPrompt = $state("");
  let headlineFlavors = $state([]);
  let headlineEnhanceMode = $state("polish");
  let headlineDialogEl = $state(null);
  let headlineInputEl = $state(null);
  let isAiScoring = $state(false);
  let aiScoreResult = $state(null);
  let aiScoreStatus = $state("");

  async function runAiMatchScore() {
    if (isAiScoring || !hasJd || !profile) return;
    isAiScoring = true;
    aiScoreStatus = "Preparing Mink...";
    try {
      const targetProfile = tailorResult?.tailoredProfile || profile;
      const res = await scoreWithMink({
        profile: targetProfile,
        jd,
        baselineScore: activeScore,
        tierId: aiSettings?.tierId || "mink-1.5b",
        backendPref: aiSettings?.backend || "gpu",
        onProgress: (p) => {
          if (p?.label) aiScoreStatus = p.label;
        },
      });
      aiScoreResult = res;
    } catch (err) {
      window.Oniya?.toast(err?.message || "Could not run AI scoring.", { variant: "danger" });
    } finally {
      isAiScoring = false;
      aiScoreStatus = "";
    }
  }

  async function openHeadlineModal() {
    if (isEnhancingHeadline) return;
    if (!headlineDialogEl?.open) headlineDialogEl?.showModal();
    await tick();
    headlineInputEl?.focus();
  }

  function closeHeadlineModal() {
    if (headlineDialogEl?.open) headlineDialogEl.close();
  }

  async function submitHeadlineEnhance() {
    closeHeadlineModal();
    if (isEnhancingHeadline) return;
    isEnhancingHeadline = true;
    try {
      const next = await enhanceWithMink({
        sectionType: "headline",
        sectionData: { headline: targetTitle || jd?.title || "", selectedSkills },
        profile,
        jd,
        customInstruction: headlineCustomPrompt,
        flavor: headlineFlavors,
        completeRewrite: headlineEnhanceMode === "rewrite",
        enhanceMode: headlineEnhanceMode,
        tone: aiSettings?.tone || "executive",
        tierId: aiSettings?.tierId || "mink-1.5b",
        backendPref: aiSettings?.backend || "gpu",
      });
      if (next && typeof next === "string") {
        setTargetTitle(next);
        window.Oniya?.toast("Target role headline updated with Mink.", { variant: "success" });
      }
    } catch (err) {
      window.Oniya?.toast(err?.message || "Could not enhance headline with Mink.", { variant: "danger" });
    } finally {
      isEnhancingHeadline = false;
    }
  }

  function setJdText(val) {
    jdText = val;
    onJdTextChange?.(val);
  }

  function setJdUrl(val) {
    jdUrl = val;
    onJdUrlChange?.(val);
  }

  function setSelectedSkills(val) {
    selectedSkills = val;
    onSelectedSkillsChange?.(val);
  }

  function toggleSkillRole(sk, roleId) {
    const raw = skillRoleMap[sk];
    const current = Array.isArray(raw) ? raw : raw && raw !== "auto" ? [raw] : [];
    let nextList;
    if (roleId === "auto") {
      nextList = [];
    } else if (roleId === "skills-only") {
      nextList = current.includes("skills-only") ? [] : ["skills-only"];
    } else {
      const withoutSpecial = current.filter((id) => id !== "skills-only");
      nextList = withoutSpecial.includes(roleId)
        ? withoutSpecial.filter((id) => id !== roleId)
        : [...withoutSpecial, roleId];
    }
    const next = { ...skillRoleMap, [sk]: nextList };
    skillRoleMap = next;
    onSkillRoleMapChange?.(next);
  }

  function getSkillRoleIds(sk) {
    const raw = skillRoleMap[sk];
    return Array.isArray(raw) ? raw : raw && raw !== "auto" ? [raw] : [];
  }

  function setExtraNotes(val) {
    extraNotes = val;
    onExtraNotesChange?.(val);
  }

  function setTargetTitle(val) {
    targetTitle = val;
    onTargetTitleChange?.(val);
  }

  let hasJd = $derived(Boolean(jd?.rawText?.trim()));
  let liveAfterScore = $derived(
    tailorResult?.tailoredProfile && jd
      ? scoreProfileAgainstJD(tailorResult.tailoredProfile, jd)
      : tailorResult?.afterScore || null
  );
  let activeScore = $derived(liveAfterScore || beforeScore);
  let beforeMatchedSet = $derived(new Set(beforeScore?.matchedSkills || []));
  let addedMatched = $derived(
    tailorResult
      ? (activeScore?.matchedSkills || []).filter((sk) => !beforeMatchedSet.has(sk))
      : []
  );
  let companyMeta = $derived(
    [jd?.company, jd?.location, jd?.workMode, jd?.employmentType].filter(Boolean)
  );
  let experienceSummary = $derived(
    [
      jd?.seniority,
      jd?.minYears ? `${jd.minYears}+ yrs experience` : "",
      jd?.educationReq,
    ]
      .filter(Boolean)
      .join(" · ")
  );

  function dropzone(node, opts) {
    return oniyaDropzone(node, opts);
  }

  async function handleJdFiles(files) {
    const f = files?.[0];
    if (!f) return;
    urlStatus = "";
    setJdText(await extractTextFromFile(f));
  }

  async function handleFetchUrl(targetUrl = jdUrl) {
    const raw = String(targetUrl || "").trim();
    if (!raw) return;
    isFetchingUrl = true;
    urlStatus = "";
    try {
      const res = await fetchJobFromUrl(raw);
      setJdText(res.text);
      if (res.title && !targetTitle.trim()) {
        setTargetTitle(res.title);
      }
      urlStatus = `Loaded JD from ${new URL(res.url).hostname}`;
    } catch (err) {
      urlStatus = err?.message || "Could not load JD from URL.";
    } finally {
      isFetchingUrl = false;
    }
  }

  function toggleSkill(sk) {
    if (selectedSkills.includes(sk)) {
      setSelectedSkills(selectedSkills.filter((x) => x !== sk));
    } else {
      setSelectedSkills([...selectedSkills, sk]);
    }
  }
</script>

<div class="on-grid-2" style="align-items:start;gap:20px">
  <!-- Left: JD Input & Tailoring Controls -->
  <div class="on-stack" style="gap:20px">
    <div class="on-card" style="padding:20px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
        <h2 class="on-card-title">Job Opening Description</h2>
        <label class="on-btn" data-variant="ghost" data-size="sm" style="cursor:pointer;border:1px solid var(--on-border)">
          <i class="on-icon on-icon-upload" style="--on-icon-size:14px" aria-hidden="true"></i>
          <input type="file" accept=".txt,.md,.pdf" style="display:none" onchange={(e) => handleJdFiles(Array.from(e.currentTarget.files || []))} />
          Upload JD
        </label>
      </div>

      <div class="on-field" style="margin-bottom:14px">
        <label class="on-label" for="jd-url">Job Opening Link</label>
        <div style="display:flex;gap:8px;align-items:center;margin-top:4px">
          <input
            id="jd-url"
            class="on-input"
            style="height:38px"
            type="url"
            value={jdUrl}
            oninput={(e) => setJdUrl(e.currentTarget.value)}
            placeholder="https://boards.greenhouse.io/... or any job posting URL"
            onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), handleFetchUrl())}
          />
          <button
            type="button"
            class="on-btn"
            data-variant="primary"
            style="height:38px;padding:0 16px;white-space:nowrap;flex-shrink:0"
            disabled={!jdUrl.trim() || isFetchingUrl}
            onclick={() => handleFetchUrl()}
          >
            <i class="on-icon on-icon-link" style="--on-icon-size:14px" aria-hidden="true"></i>
            {isFetchingUrl ? "Fetching..." : "Fetch JD"}
          </button>
        </div>
        {#if urlStatus}
          <span class="on-card-desc" style="margin-top:6px">{urlStatus}</span>
        {/if}
      </div>

      <div {@attach (el) => { const act = dropzone(el, { onFiles: handleJdFiles }); return () => act?.destroy?.(); }}>
        <textarea
          class="on-textarea"
          rows="7"
          value={jdText}
          oninput={(e) => setJdText(e.currentTarget.value)}
          placeholder="Or paste / drop a job description here (title, requirements, responsibilities)..."
        ></textarea>
        {#if isHttpUrl(jdText.trim()) && !jdText.includes("\n")}
          <div style="display:flex;justify-content:flex-end;margin-top:6px">
            <button
              type="button"
              class="on-btn"
              data-variant="ghost"
              data-size="sm"
              disabled={isFetchingUrl}
              onclick={() => { setJdUrl(jdText.trim()); handleFetchUrl(jdText.trim()); }}
            >
              <i class="on-icon on-icon-globe" style="--on-icon-size:14px" aria-hidden="true"></i>
              Fetch JD from pasted link
            </button>
          </div>
        {/if}
      </div>
    </div>

    <div class="on-card" style="padding:20px">
      <h3 class="on-card-title" style="margin-bottom:14px">Tailor with Skills &amp; Context</h3>

      <div class="on-field" style="margin-bottom:16px">
        <label class="on-label" for="t-role">Target Role Headline (optional)</label>
        <div style="position:relative;display:flex;align-items:center;margin-top:4px">
          <input
            id="t-role"
            class={["on-input", isEnhancingHeadline && "mink-field-active"]}
            style="width:100%;padding-right:38px"
            value={targetTitle}
            oninput={(e) => setTargetTitle(e.currentTarget.value)}
            placeholder={jd?.title || "Target role title"}
          />
          <button
            type="button"
            class="on-btn"
            data-variant="ghost"
            data-size="sm"
            title={isEnhancingHeadline ? "Enhancing..." : "Enhance Target Headline with Mink"}
            aria-label="Enhance Target Headline with Mink"
            disabled={isEnhancingHeadline}
            style="position:absolute;right:4px;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
            onclick={openHeadlineModal}
          >
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <div class="on-field" style="margin-bottom:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span class="on-label">Missing JD Skills to Include ({selectedSkills.length} selected)</span>
          {#if beforeScore?.missingSkills?.length > 2}
            <div class="on-row" style="gap:4px">
              <button
                type="button"
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                style="padding:2px 8px;height:24px;font-size:11.5px"
                onclick={() => setSelectedSkills([...beforeScore.missingSkills])}
              >Select all</button>
              {#if selectedSkills.length > 0}
                <button
                  type="button"
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  style="padding:2px 8px;height:24px;font-size:11.5px"
                  onclick={() => setSelectedSkills([])}
                >Clear</button>
              {/if}
            </div>
          {/if}
        </div>
        {#if beforeScore?.missingSkills?.length}
          <div class="on-row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
            {#each beforeScore.missingSkills as sk}
              <button
                type="button"
                class="on-btn"
                data-variant={selectedSkills.includes(sk) ? "primary" : "ghost"}
                data-size="sm"
                style={selectedSkills.includes(sk) ? "border-radius:999px" : "border-radius:999px;border:1px solid var(--on-border)"}
                onclick={() => toggleSkill(sk)}
              >
                <i class="on-icon {selectedSkills.includes(sk) ? 'on-icon-check' : 'on-icon-plus'}" style="--on-icon-size:13px" aria-hidden="true"></i>
                {sk}
              </button>
            {/each}
          </div>
        {:else}
          <p class="on-card-desc" style="margin-top:6px">
            {hasJd ? "All detected JD skills are already in your profile!" : "Add a JD above to see missing skills."}
          </p>
        {/if}
      </div>

      {#if selectedSkills.length > 0 && experience.length > 0}
        <div class="on-field" style="margin-bottom:16px">
          <span class="on-label">Assign Skills to Experience Roles (select one or more roles, or keep Auto)</span>
          <div class="on-stack" style="gap:10px;margin-top:8px">
            {#each selectedSkills as sk}
              {@const assigned = getSkillRoleIds(sk)}
              <div style="padding:10px 12px;border:1px solid var(--on-border);border-radius:var(--on-radius-md);background:var(--on-surface-muted)">
                <div style="font-size:12.5px;font-weight:600;margin-bottom:6px">{sk}</div>
                <div class="on-row" style="gap:6px;flex-wrap:wrap">
                  <button
                    type="button"
                    class="on-btn"
                    data-variant={assigned.length === 0 ? "primary" : "ghost"}
                    data-size="sm"
                    style={assigned.length === 0 ? "height:26px;font-size:11.5px;border-radius:999px" : "height:26px;font-size:11.5px;border-radius:999px;border:1px solid var(--on-border)"}
                    onclick={() => toggleSkillRole(sk, "auto")}
                  >
                    Auto
                  </button>
                  {#each experience as job}
                    {@const isSel = assigned.includes(job.id)}
                    <button
                      type="button"
                      class="on-btn"
                      data-variant={isSel ? "primary" : "ghost"}
                      data-size="sm"
                      title={`${job.title || "Role"}${job.company ? ` — ${job.company}` : ""}`}
                      style={isSel ? "height:26px;font-size:11.5px;border-radius:999px" : "height:26px;font-size:11.5px;border-radius:999px;border:1px solid var(--on-border)"}
                      onclick={() => toggleSkillRole(sk, job.id)}
                    >
                      <i class="on-icon {isSel ? 'on-icon-check' : 'on-icon-plus'}" style="--on-icon-size:11px" aria-hidden="true"></i>
                      {job.company || job.title || "Role"}
                    </button>
                  {/each}
                  <button
                    type="button"
                    class="on-btn"
                    data-variant={assigned.includes("skills-only") ? "primary" : "ghost"}
                    data-size="sm"
                    style={assigned.includes("skills-only") ? "height:26px;font-size:11.5px;border-radius:999px" : "height:26px;font-size:11.5px;border-radius:999px;border:1px solid var(--on-border)"}
                    onclick={() => toggleSkillRole(sk, "skills-only")}
                  >
                    Skills only
                  </button>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}

      <div class="on-field" style="margin-bottom:16px">
        <label class="on-label" for="t-notes">Extra Context / Notes from Job Opening</label>
        <textarea
          id="t-notes"
          class="on-textarea"
          style="margin-top:4px"
          rows="2"
          value={extraNotes}
          oninput={(e) => setExtraNotes(e.currentTarget.value)}
          placeholder="Add relevant project context or emphasis from the job description..."
        ></textarea>
      </div>

      <div style="display:flex;justify-content:flex-end">
        <button
          type="button"
          class="on-btn"
          data-variant="primary"
          disabled={!hasJd || isTailoring}
          onclick={onRunTailor}
        >
          {isTailoring ? "Generating..." : "Generate Tailored Resume"}
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:15px" aria-hidden="true"></i>
        </button>
      </div>
    </div>
  </div>

  <!-- Right: Match Scoring & Job Insights -->
  <div class="on-stack" style="gap:20px">
    <div class="on-card" style="padding:20px">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:14px;border-bottom:1px solid var(--on-border)">
        <div style="min-width:0;flex:1">
          <h3 class="on-card-title">JD Match Score</h3>
          <span class="on-card-desc">{jd?.title || "Waiting for Job Description"}</span>
        </div>
        <div class="on-row" style="gap:6px;align-items:center">
          <span class="on-badge" style="font-size:13px;padding:4px 10px">Before: {beforeScore?.total ?? 0}%</span>
          {#if liveAfterScore}
            {@const liveDelta = liveAfterScore.total - (beforeScore?.total ?? 0)}
            <span class="on-badge" style="font-size:13px;padding:4px 10px;background:color-mix(in srgb,#10b981 18%,transparent);color:#10b981">
              After: {liveAfterScore.total}% ({liveDelta >= 0 ? "+" : ""}{liveDelta}%)
            </span>
          {/if}
          <button
            type="button"
            class="on-btn"
            data-variant="ghost"
            data-size="sm"
            disabled={!hasJd || !profile || isAiScoring}
            title="Evaluate fit with Mink AI"
            onclick={runAiMatchScore}
          >
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px;color:var(--on-accent)" aria-hidden="true"></i>
            {isAiScoring ? "Scoring..." : "AI Score"}
          </button>
        </div>
      </div>

      {#if isAiScoring && aiScoreStatus}
        <div style="margin-top:12px;padding:10px 12px;border-radius:var(--on-radius-md);background:var(--on-surface-muted);font-size:12.5px;color:var(--on-fg-muted);display:flex;align-items:center;gap:8px">
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px;color:var(--on-accent)" aria-hidden="true"></i>
          <span>{aiScoreStatus}</span>
        </div>
      {:else if aiScoreResult}
        <div style="margin-top:12px;padding:14px 16px;border-radius:var(--on-radius-md);border:1px solid color-mix(in srgb,var(--on-accent) 28%,var(--on-border));background:color-mix(in srgb,var(--on-accent) 5%,transparent)">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px">
            <div style="display:flex;align-items:center;gap:8px">
              <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px;color:var(--on-accent)" aria-hidden="true"></i>
              <strong style="font-size:13px">Mink AI Assessment</strong>
              {#if aiScoreResult.score !== null}
                <span class="on-badge" style="font-size:12px;font-weight:600;background:color-mix(in srgb,var(--on-accent) 14%,transparent);color:var(--on-accent)">{aiScoreResult.score}%</span>
              {/if}
            </div>
            <button
              type="button"
              class="on-btn"
              data-variant="ghost"
              data-size="sm"
              aria-label="Dismiss AI score"
              style="width:24px;height:24px;padding:0;display:inline-flex;align-items:center;justify-content:center"
              onclick={() => (aiScoreResult = null)}
            ><i class="on-icon on-icon-x" style="--on-icon-size:12px" aria-hidden="true"></i></button>
          </div>

          {#if aiScoreResult.breakdown}
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px;margin-bottom:10px">
              <div>
                <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px">
                  <span>Skills Coverage</span>
                  <strong>{aiScoreResult.breakdown.skills}/50</strong>
                </div>
                <div style="height:5px;border-radius:999px;background:var(--on-border);overflow:hidden">
                  <div style={`height:100%;background:var(--on-accent);width:${Math.round((aiScoreResult.breakdown.skills / 50) * 100)}%`}></div>
                </div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px">
                  <span>JD Keywords</span>
                  <strong>{aiScoreResult.breakdown.keywords}/20</strong>
                </div>
                <div style="height:5px;border-radius:999px;background:var(--on-border);overflow:hidden">
                  <div style={`height:100%;background:var(--on-accent);width:${Math.round((aiScoreResult.breakdown.keywords / 20) * 100)}%`}></div>
                </div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px">
                  <span>Experience &amp; Impact</span>
                  <strong>{aiScoreResult.breakdown.experience}/20</strong>
                </div>
                <div style="height:5px;border-radius:999px;background:var(--on-border);overflow:hidden">
                  <div style={`height:100%;background:var(--on-accent);width:${Math.round((aiScoreResult.breakdown.experience / 20) * 100)}%`}></div>
                </div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px">
                  <span>ATS Readiness</span>
                  <strong>{aiScoreResult.breakdown.ats}/10</strong>
                </div>
                <div style="height:5px;border-radius:999px;background:var(--on-border);overflow:hidden">
                  <div style={`height:100%;background:var(--on-accent);width:${Math.round((aiScoreResult.breakdown.ats / 10) * 100)}%`}></div>
                </div>
              </div>
            </div>
          {/if}

          {#if aiScoreResult.strengths}
            <div style="font-size:12.5px;line-height:1.45"><strong>Strengths:</strong> {aiScoreResult.strengths}</div>
          {/if}
          {#if aiScoreResult.gaps}
            <div style="font-size:12.5px;line-height:1.45;margin-top:4px"><strong>Gaps:</strong> {aiScoreResult.gaps}</div>
          {/if}
          {#if aiScoreResult.verdict}
            <div style="font-size:12.5px;line-height:1.45;margin-top:4px;color:var(--on-fg-muted)">{aiScoreResult.verdict}</div>
          {/if}
        </div>
      {/if}

      {#if beforeScore}
        <div class="on-stack" style="margin-top:16px;gap:12px">
          <div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
              <span>Skills Coverage</span>
              <span>
                {beforeScore.breakdown.skills}/50
                {#if liveAfterScore}<strong> → {liveAfterScore.breakdown.skills}/50</strong>{/if}
              </span>
            </div>
            <progress class="on-progress" max="50" value={activeScore.breakdown.skills}></progress>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
              <span>JD Keywords</span>
              <span>
                {beforeScore.breakdown.keywords}/20
                {#if liveAfterScore}<strong> → {liveAfterScore.breakdown.keywords}/20</strong>{/if}
              </span>
            </div>
            <progress class="on-progress" max="20" value={activeScore.breakdown.keywords}></progress>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
              <span>Experience &amp; Impact</span>
              <span>
                {beforeScore.breakdown.experience}/20
                {#if liveAfterScore}<strong> → {liveAfterScore.breakdown.experience}/20</strong>{/if}
              </span>
            </div>
            <progress class="on-progress" max="20" value={activeScore.breakdown.experience}></progress>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
              <span>ATS Readiness</span>
              <span>
                {beforeScore.breakdown.ats}/10
                {#if liveAfterScore}<strong> → {liveAfterScore.breakdown.ats}/10</strong>{/if}
              </span>
            </div>
            <progress class="on-progress" max="10" value={activeScore.breakdown.ats}></progress>
          </div>
        </div>

        {#if hasJd}
          <div class="on-stack" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--on-border);gap:12px">
            <div>
              <div style="font-size:12px;font-weight:600;margin-bottom:6px">
                Matched in Master Profile ({beforeScore.matchedSkills?.length || 0})
              </div>
              {#if beforeScore.matchedSkills?.length}
                <div class="on-row" style="gap:6px;flex-wrap:wrap">
                  {#each beforeScore.matchedSkills as sk}
                    <span class="on-badge">
                      <i class="on-icon on-icon-check" style="--on-icon-size:11px" aria-hidden="true"></i>
                      {sk}
                    </span>
                  {/each}
                </div>
              {:else}
                <div class="on-card-desc">No JD skills matched your Master Profile yet.</div>
              {/if}
            </div>

            {#if addedMatched.length}
              <div>
                <div style="font-size:12px;font-weight:600;margin-bottom:6px">
                  Added &amp; Matched via Tailoring ({addedMatched.length})
                </div>
                <div class="on-row" style="gap:6px;flex-wrap:wrap">
                  {#each addedMatched as sk}
                    <span
                      class="on-badge"
                      style="background:color-mix(in srgb,#10b981 18%,transparent);color:#10b981"
                    >
                      <i class="on-icon on-icon-check" style="--on-icon-size:11px" aria-hidden="true"></i>
                      {sk}
                    </span>
                  {/each}
                </div>
              </div>
            {/if}

            {#if activeScore.matchedKeywords?.length}
              <div>
                <div style="font-size:12px;font-weight:600;margin-bottom:8px">
                  Matched Keywords ({activeScore.matchedKeywords.length})
                </div>
                <div class="on-row" style="gap:6px;flex-wrap:wrap">
                  {#each activeScore.matchedKeywords as kw}
                    <span class="on-badge">
                      <i class="on-icon on-icon-check" style="--on-icon-size:11px" aria-hidden="true"></i>
                      {kw}
                    </span>
                  {/each}
                </div>
              </div>
            {/if}

            {#if activeScore.missingKeywords?.length}
              <div>
                <div style="font-size:12px;font-weight:600;margin-bottom:8px">
                  Missing Keywords ({activeScore.missingKeywords.length})
                </div>
                <div class="on-row" style="gap:6px;flex-wrap:wrap">
                  {#each activeScore.missingKeywords as kw}
                    <span class="on-badge" style="color:var(--on-fg-muted)">{kw}</span>
                  {/each}
                </div>
              </div>
            {/if}
          </div>
        {/if}

        {#if activeScore.notes?.length}
          <div class="on-stack" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--on-border);gap:6px">
            <div style="font-size:12px;font-weight:600">Recommendations</div>
            {#each activeScore.notes as n}
              <div style="font-size:12.5px;color:var(--on-fg-muted);line-height:1.45">• {n}</div>
            {/each}
          </div>
        {/if}
      {/if}

      {#if tailorResult}
        <div class="on-banner" style="margin-top:16px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <span style="font-size:12.5px">
            Generated tailored resume (+{tailorResult.addedSkills.length} skills, {tailorResult.addedBullets.length} new bullets).
          </span>
          <button class="on-btn" data-variant="primary" data-size="sm" type="button" onclick={onOpenPreview}>
            View &amp; Export Resume
            <i class="on-icon on-icon-arrow-right" style="--on-icon-size:14px" aria-hidden="true"></i>
          </button>
        </div>
      {/if}
    </div>

    {#if hasJd}
      <div class="on-card" style="padding:20px">
        <div style="display:flex;align-items:center;gap:8px;padding-bottom:12px;border-bottom:1px solid var(--on-border)">
          <i class="on-icon on-icon-briefcase" style="--on-icon-size:16px;color:var(--on-accent)" aria-hidden="true"></i>
          <h3 class="on-card-title">Parsed Job Insights</h3>
        </div>

        <div class="on-stack" style="gap:14px;margin-top:14px">
          <div>
            <div style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;margin-bottom:6px">
              {#if jd?.companyLogoUrl}
                <img
                  src={jd.companyLogoUrl}
                  alt={jd.company || "Company logo"}
                  width="18"
                  height="18"
                  style="width:18px;height:18px;border-radius:4px;object-fit:contain;flex-shrink:0"
                  onerror={(e) => (e.currentTarget.style.display = "none")}
                />
              {/if}
              <span>Company Profile</span>
            </div>
            {#if companyMeta.length}
              <div class="on-row" style="gap:6px;flex-wrap:wrap">
                {#each companyMeta as item}
                  <span class="on-badge">{item}</span>
                {/each}
              </div>
            {:else}
              <div class="on-card-desc">No company metadata detected.</div>
            {/if}
            {#if jd.companyProfile}
              <p class="on-card-desc" style="margin-top:8px;line-height:1.55">{jd.companyProfile}</p>
            {/if}
          </div>

          <div class="on-grid-2" style="padding-top:12px;border-top:1px solid var(--on-border);gap:14px">
            <div>
              <div style="font-size:12px;font-weight:600;margin-bottom:4px">Compensation</div>
              <div class="on-card-desc">{jd.compensation || "Not specified in JD"}</div>
            </div>
            <div>
              <div style="font-size:12px;font-weight:600;margin-bottom:4px">Experience &amp; Level</div>
              <div class="on-card-desc">{experienceSummary || "Not specified in JD"}</div>
            </div>
          </div>

          {#if jd.benefits?.length}
            <div style="padding-top:12px;border-top:1px solid var(--on-border)">
              <div style="font-size:12px;font-weight:600;margin-bottom:8px">Benefits ({jd.benefits.length})</div>
              <div class="on-row" style="gap:6px;flex-wrap:wrap">
                {#each jd.benefits as b}
                  <span class="on-badge">{b}</span>
                {/each}
              </div>
            </div>
          {/if}

          {#if jd.keywords?.length}
            <div style="padding-top:12px;border-top:1px solid var(--on-border)">
              <div style="font-size:12px;font-weight:600;margin-bottom:8px">Top JD Keywords ({Math.min(jd.keywords.length, 10)})</div>
              <div class="on-row" style="gap:6px;flex-wrap:wrap">
                {#each jd.keywords.slice(0, 10) as kw}
                  <span class="on-badge" style="color:var(--on-fg-muted)">{kw}</span>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>

<dialog
  bind:this={headlineDialogEl}
  class="on-dialog"
  style="width:min(540px,92vw);max-width:92vw;padding:20px 24px 18px;box-sizing:border-box;overflow-x:hidden;outline:none"
  aria-labelledby="tailor-headline-mink-title"
  onclick={(e) => e.target === headlineDialogEl && closeHeadlineModal()}
>
  <form
    onsubmit={(e) => { e.preventDefault(); submitHeadlineEnhance(); }}
    style="display:flex;flex-direction:column;gap:16px;width:100%;box-sizing:border-box"
  >
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:14px;border-bottom:1px solid var(--on-border)">
      <div style="display:flex;align-items:center;gap:12px;min-width:0">
        <div style="width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--on-accent) 12%,transparent);color:var(--on-accent);flex-shrink:0">
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:18px" aria-hidden="true"></i>
        </div>
        <div style="min-width:0">
          <h3 id="tailor-headline-mink-title" class="on-card-title" style="margin:0;font-size:16px">Enhance Target Headline</h3>
          <p class="on-card-desc" style="margin:2px 0 0;font-size:12.5px">Tailor your headline to this job description with Mink.</p>
        </div>
      </div>
      <button
        type="button"
        class="on-btn"
        data-variant="ghost"
        aria-label="Close modal"
        style="width:32px;height:32px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;flex-shrink:0"
        onclick={closeHeadlineModal}
      ><i class="on-icon on-icon-x" style="--on-icon-size:16px" aria-hidden="true"></i></button>
    </div>
    <div class="on-field" style="display:flex;flex-direction:column;gap:8px;padding:4px 0">
      <label class="on-label" for="tailor-headline-prompt" style="margin:0">Custom prompt (optional)</label>
      <textarea
        id="tailor-headline-prompt"
        bind:this={headlineInputEl}
        class="on-textarea"
        rows="3"
        style="min-height:76px;padding:10px 12px;resize:vertical"
        bind:value={headlineCustomPrompt}
        placeholder="e.g. emphasize Staff Engineer, distributed systems..."
      ></textarea>
      <p class="on-card-desc" style="margin:2px 0 0;font-size:12px">Leave blank to tailor automatically from your profile and the JD.</p>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
        {#each MINK_FLAVORS as fl}
          {@const isSelected = headlineFlavors.includes(fl.id)}
          <button
            type="button"
            class="on-btn"
            data-size="sm"
            data-variant={isSelected ? "primary" : "ghost"}
            style="height:26px;padding:0 10px;font-size:12px;border:1px solid {isSelected ? 'var(--on-accent)' : 'var(--on-border)'};border-radius:999px"
            onclick={() => (headlineFlavors = isSelected ? headlineFlavors.filter((id) => id !== fl.id) : [...headlineFlavors, fl.id])}
          >
            {fl.label}
          </button>
        {/each}
      </div>
      <div class="on-stack" style="gap:6px;margin-top:10px">
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="headline-enhance-mode" value="polish" bind:group={headlineEnhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Polish only (improve tone &amp; clarity, keep current headline)</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="headline-enhance-mode" value="grammar" bind:group={headlineEnhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Check grammar only (fix grammar &amp; typos without rewriting)</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="headline-enhance-mode" value="rewrite" bind:group={headlineEnhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Complete rewrite (ignore current headline)</span>
        </label>
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;align-items:center;gap:12px;padding-top:14px;border-top:1px solid var(--on-border)">
      <button type="button" class="on-btn" data-variant="ghost" style="min-width:88px" onclick={closeHeadlineModal}>
        Cancel
      </button>
      <button type="button" class="on-btn" data-variant="primary" style="min-width:140px" onclick={submitHeadlineEnhance}>
        <i class="on-icon on-icon-sparkles" style="--on-icon-size:15px" aria-hidden="true"></i>
        Enhance
      </button>
    </div>
  </form>
</dialog>
