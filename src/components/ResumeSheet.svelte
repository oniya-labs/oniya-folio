<script>
  import { bulletsToSentences, profileToMarkdown } from "../lib/tailor.js";
  import { groupSkillsByCategory } from "../lib/skillsDataset.js";
  import { scoreProfileAgainstJD } from "../lib/scorer.js";
  import { tick } from "svelte";
  import { formatSkillLabel } from "../lib/parser.js";
  import { enhanceWithMink, MINK_FLAVORS } from "../lib/minkAi.js";

  let {
    profile,
    tailorResult,
    application = null,
    jd = null,
    aiSettings = { tierId: "mink-1.5b", backend: "gpu" },
    experienceFormat = $bindable("bullets"),
    onExperienceFormatChange,
    onProfileEdit,
  } = $props();

  let activeProfile = $derived.by(() => {
    const base = tailorResult?.tailoredProfile || profile;
    const customHeadline = application?.targetTitle?.trim();
    return customHeadline ? { ...base, headline: customHeadline } : base;
  });
  let liveScore = $derived(jd?.rawText?.trim() ? scoreProfileAgainstJD(activeProfile, jd) : null);
  let copyMsg = $state("");
  let editingSection = $state(null);
  let draft = $state({});
  let aiBusyKey = $state(null);
  let aiStatus = $state(null);
  let aiElapsed = $state(0);
  let customInstruction = $state("");
  let enhanceFlavors = $state([]);
  let enhanceMode = $state("polish");
  let selectedMissing = $state([]);
  let aiAbort = null;
  let aiTimer = null;
  let rerenderDialogEl = $state(null);
  let rerenderInputEl = $state(null);

  async function openRerenderModal() {
    if (aiBusyKey) return;
    if (!rerenderDialogEl?.open) rerenderDialogEl?.showModal();
    await tick();
    rerenderInputEl?.focus();
  }

  function closeRerenderModal() {
    if (rerenderDialogEl?.open) rerenderDialogEl.close();
  }

  function submitRerenderModal() {
    closeRerenderModal();
    rerenderWithMink();
  }

  function toggleMissingItem(item) {
    if (selectedMissing.includes(item)) {
      selectedMissing = selectedMissing.filter((x) => x !== item);
    } else {
      selectedMissing = [...selectedMissing, item];
    }
  }

  async function applyMissingWithMink() {
    if (!selectedMissing.length || aiBusyKey) return;
    const missingSkillSet = new Set((liveScore?.missingSkills || []).map((s) => s.toLowerCase()));
    const skillsToAdd = selectedMissing.filter((item) => missingSkillSet.has(item.toLowerCase()));
    const keywordsToWeave = selectedMissing.filter((item) => !missingSkillSet.has(item.toLowerCase()));

    if (skillsToAdd.length) {
      const existing = activeProfile.skills || [];
      const merged = Array.from(new Set([...existing, ...skillsToAdd]));
      commitProfile({ skills: merged });
    }

    const termsToWeave = keywordsToWeave.length ? keywordsToWeave : skillsToAdd;
    if (!termsToWeave.length) {
      selectedMissing = [];
      return;
    }

    const expList = activeProfile.experience || [];
    const hasExp = expList.length > 0;
    const sumTerms = hasExp ? termsToWeave.slice(0, Math.ceil(termsToWeave.length / 2)) : termsToWeave;
    const expTerms = hasExp ? termsToWeave.slice(Math.ceil(termsToWeave.length / 2)) : [];

    // Weave first half into Summary and commit directly
    if (sumTerms.length) {
      await handleEnhance(
        "summary",
        "summary",
        {
          summary: activeProfile.summary,
          masterSummary: profile.summary,
          weaveTerms: sumTerms,
          autoCommit: true,
        }
      );
    }

    // Weave remaining terms into the latest Experience role and commit directly
    if (expTerms.length && hasExp) {
      const topRole = expList[0];
      await handleEnhance(
        "exp",
        `exp:${topRole.id || 0}`,
        {
          ...topRole,
          expIndex: 0,
          weaveTerms: expTerms,
          autoCommit: true,
        }
      );
    }
    selectedMissing = [];
  }

  function stopAiTimer() {
    if (aiTimer) {
      clearInterval(aiTimer);
      aiTimer = null;
    }
  }

  function cancelEnhance() {
    stopAiTimer();
    aiAbort?.abort();
    aiAbort = null;
    aiBusyKey = null;
    aiStatus = null;
    aiElapsed = 0;
  }

  async function handleEnhance(sectionType, sectionKey, sectionData) {
    if (aiBusyKey) return;
    aiBusyKey = sectionKey;
    aiAbort = new AbortController();
    aiElapsed = 0;
    stopAiTimer();
    aiTimer = setInterval(() => { aiElapsed += 1; }, 1000);
    aiStatus = { stage: "loading", pct: 0, label: "Preparing Mink S (0.5B)...", preview: "" };
    try {
      const enhanced = await enhanceWithMink({
        sectionType,
        sectionData,
        profile: activeProfile,
        jd,
        experienceFormat,
        customInstruction,
        flavor: enhanceFlavors,
        completeRewrite: enhanceMode === "rewrite",
        enhanceMode,
        tone: aiSettings?.tone || "executive",
        tierId: aiSettings.tierId || "mink-1.5b",
        backendPref: aiSettings.backend || "gpu",
        signal: aiAbort.signal,
        onProgress: (p) => {
          aiStatus = p;
        },
      });

      if (sectionType === "summary") {
        const nextText = String(enhanced || sectionData.summary || "").trim();
        if (sectionData.autoCommit) {
          commitProfile({ summary: nextText });
        } else {
          startEdit("summary", { summary: nextText });
        }
      } else if (sectionType === "skills") {
        const list = Array.isArray(enhanced) && enhanced.length ? enhanced : sectionData.skills;
        if (sectionData.autoCommit) {
          commitProfile({ skills: list });
        } else {
          startEdit("skills", { skillsText: list.join(", ") });
        }
      } else if (sectionType === "exp") {
        const bulletsArr = Array.isArray(enhanced)
          ? enhanced
          : String(enhanced || (sectionData.bullets || []).join("\n"))
              .split("\n")
              .map((s) => s.replace(/^[-•*]\s*/, "").trim())
              .filter(Boolean);
        if (sectionData.autoCommit) {
          commitProfile({
            experience: (activeProfile.experience || []).map((e, i) =>
              (sectionData.id && e.id === sectionData.id) || (typeof sectionData.expIndex === "number" && i === sectionData.expIndex)
                ? { ...e, bullets: bulletsArr }
                : e
            ),
          });
        } else {
          startEdit(`exp:${sectionData.id}`, {
            title: sectionData.title || "",
            company: sectionData.company || "",
            period: sectionData.period || "",
            bulletsText: bulletsArr.join("\n"),
          });
        }
      } else if (sectionType === "proj") {
        startEdit(`proj:${sectionData.id}`, {
          name: sectionData.name || "",
          group: sectionData.group || "Selected Projects",
          description: String(enhanced || sectionData.description || ""),
        });
      }
      aiStatus = null;
    } catch (err) {
      if (err?.name === "AbortError" || aiAbort?.signal?.aborted) {
        aiStatus = null;
      } else {
        aiStatus = { pct: 0, label: `Mink error: ${err?.message || err}`, error: true };
      }
    } finally {
      stopAiTimer();
      aiAbort = null;
      aiBusyKey = null;
    }
  }

  function setExperienceFormat(fmt) {
    experienceFormat = fmt;
    onExperienceFormatChange?.(fmt);
  }

  function startEdit(section, initialDraft) {
    editingSection = section;
    draft = initialDraft;
  }

  function cancelEdit() {
    editingSection = null;
    draft = {};
  }

  function commitProfile(patch) {
    const base = structuredClone($state.snapshot(activeProfile));
    onProfileEdit?.({ ...base, ...patch });
    editingSection = null;
    draft = {};
  }

  function addMissingSkill(sk) {
    const existing = activeProfile.skills || [];
    if (existing.some((s) => s.toLowerCase() === sk.toLowerCase())) return;
    commitProfile({ skills: [...existing, sk] });
  }

  function addMissingKeyword(kw) {
    const cur = (activeProfile.summary || "").trim();
    if (new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\b`, "i").test(cur)) return;
    let nextSummary;
    if (!cur) {
      nextSummary = `Core focus areas include ${kw}.`;
    } else if (/Core focus areas include [^.]+\.?$/i.test(cur)) {
      nextSummary = cur.replace(/\.$/, "") + `, ${kw}.`;
    } else {
      nextSummary = `${cur.replace(/\.$/, "")}. Core focus areas include ${kw}.`;
    }
    commitProfile({ summary: nextSummary });
  }

  function resetToDefault() {
    if (aiBusyKey) return;
    selectedMissing = [];
    editingSection = null;
    draft = {};
    onProfileEdit?.(structuredClone($state.snapshot(profile)));
    copyMsg = "Reset to master profile.";
    setTimeout(() => (copyMsg = ""), 2500);
  }

  function syncSectionFromProfile(section, id = null) {
    if (aiBusyKey) return;
    if (section === "summary") {
      commitProfile({ summary: profile.summary || "" });
    } else if (section === "skills") {
      commitProfile({ skills: structuredClone($state.snapshot(profile.skills || [])) });
    } else if (section === "exp" && id) {
      const src = (profile.experience || []).find((e) => e.id === id);
      if (!src) return;
      const nextExp = (activeProfile.experience || []).map((e) =>
        e.id === id ? structuredClone($state.snapshot(src)) : e
      );
      commitProfile({ experience: nextExp });
    } else if (section === "proj" && id) {
      const src = (profile.projects || []).find((p) => p.id === id);
      if (!src) return;
      const nextProj = (activeProfile.projects || []).map((p) =>
        p.id === id ? structuredClone($state.snapshot(src)) : p
      );
      commitProfile({ projects: nextProj });
    }
    window.Oniya?.toast("Updated section from Master Profile.", { variant: "success" });
  }

  async function rerenderWithMink() {
    if (aiBusyKey) return;
    await handleEnhance("summary", "summary", {
      summary: profile.summary || activeProfile.summary,
      masterSummary: profile.summary,
      autoCommit: true,
    });
    if ((activeProfile.skills || []).length) {
      await handleEnhance("skills", "skills", {
        skills: activeProfile.skills,
        autoCommit: true,
      });
    }
    const expList = activeProfile.experience || [];
    if (expList.length) {
      const topRole = expList[0];
      await handleEnhance("exp", `exp:${topRole.id || 0}`, {
        ...topRole,
        expIndex: 0,
        autoCommit: true,
      });
    }
  }

  async function copyMarkdown() {
    await navigator.clipboard.writeText(profileToMarkdown(activeProfile, { experienceFormat }));
    copyMsg = "Copied Markdown to clipboard.";
    setTimeout(() => (copyMsg = ""), 2500);
  }

  function downloadJson() {
    const blob = new Blob([JSON.stringify(activeProfile, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(activeProfile.name || "resume").toLowerCase().replace(/\s+/g, "-")}-tailored.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
</script>

<div class="on-stack">
  <div class="on-card no-print">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div>
        <h2 class="on-card-title">Tailored Resume Preview &amp; Export</h2>
        <span class="on-card-desc">
          {#if application}
            Linked to: {application.targetTitle || application.title || "Application"}{application.company ? ` at ${application.company}` : ""} ·
          {/if}
          {tailorResult ? `Tailored Score: ${tailorResult.afterScore.total}% (was ${tailorResult.beforeScore.total}%)` : "Showing Master Profile"} · Double-click any section to edit
        </span>
      </div>
      <div class="on-row" style="align-items:center;flex-wrap:wrap;gap:8px">
        {#if copyMsg}<span style="font-size:12px;color:var(--on-accent)">{copyMsg}</span>{/if}
        <div class="on-row" style="gap:4px;padding:2px;border:1px solid var(--on-border);border-radius:var(--on-radius-md)">
          <button
            class="on-btn"
            data-variant={experienceFormat === "bullets" ? "primary" : "ghost"}
            data-size="sm"
            type="button"
            onclick={() => setExperienceFormat("bullets")}
          >
            <i class="on-icon on-icon-list" style="--on-icon-size:14px" aria-hidden="true"></i>
            Bullets
          </button>
          <button
            class="on-btn"
            data-variant={experienceFormat === "sentences" ? "primary" : "ghost"}
            data-size="sm"
            type="button"
            onclick={() => setExperienceFormat("sentences")}
          >
            <i class="on-icon on-icon-align-left" style="--on-icon-size:14px" aria-hidden="true"></i>
            Summary Sentences
          </button>
        </div>
        <button
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          type="button"
          disabled={Boolean(aiBusyKey)}
          onclick={resetToDefault}
          title="Reset tailored resume back to your master profile"
        >
          <i class="on-icon on-icon-rotate-ccw" style="--on-icon-size:14px" aria-hidden="true"></i>
          Reset to Default
        </button>
        <button
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          type="button"
          disabled={Boolean(aiBusyKey)}
          onclick={openRerenderModal}
          title="Re-render Summary, Skills, and top Experience role with Mink"
        >
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
          Re-render with Mink
        </button>
        <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={copyMarkdown}>
          <i class="on-icon on-icon-copy" style="--on-icon-size:14px" aria-hidden="true"></i>
          Copy Markdown
        </button>
        <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={downloadJson}>
          <i class="on-icon on-icon-download" style="--on-icon-size:14px" aria-hidden="true"></i>
          Export JSON
        </button>
        <button class="on-btn" data-variant="primary" data-size="sm" type="button" onclick={() => window.print()}>
          <i class="on-icon on-icon-printer" style="--on-icon-size:14px" aria-hidden="true"></i>
          Print / Save PDF
        </button>
      </div>
    </div>

    {#if liveScore}
      <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--on-border);display:flex;flex-direction:column;gap:8px">
        <div class="on-row" style="align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
          <div class="on-row" style="align-items:center;gap:8px;flex-wrap:wrap">
            <span
              class="on-badge"
              style="font-size:12.5px;padding:3px 10px;background:color-mix(in srgb,#10b981 18%,transparent);color:#10b981"
            >
              Live JD Match: {liveScore.total}%
            </span>
            <span class="on-card-desc">
              Skills {liveScore.breakdown.skills}/50 · Keywords {liveScore.breakdown.keywords}/20 · Experience {liveScore.breakdown.experience}/20 · ATS {liveScore.breakdown.ats}/10
            </span>
          </div>
          {#if !liveScore.missingSkills.length && !liveScore.missingKeywords.length}
            <span style="font-size:12px;color:#10b981;font-weight:500">All detected JD skills &amp; keywords covered</span>
          {/if}
        </div>

        {#if liveScore.missingSkills.length || liveScore.missingKeywords.length}
          <div class="on-row" style="align-items:center;gap:6px;flex-wrap:wrap">
            <span style="font-size:12px;font-weight:600;color:var(--on-fg-muted)">Select missing:</span>
            {#each liveScore.missingSkills as sk}
              {@const isSel = selectedMissing.includes(sk)}
              <button
                type="button"
                class="on-btn"
                data-variant={isSel ? "primary" : "ghost"}
                data-size="sm"
                title={`Select missing skill ${sk}`}
                style={isSel ? "height:24px;padding:0 9px;font-size:11.5px;border-radius:999px" : "height:24px;padding:0 9px;font-size:11.5px;border-radius:999px;border:1px solid var(--on-border)"}
                onclick={() => toggleMissingItem(sk)}
              >
                <i class="on-icon {isSel ? 'on-icon-check' : 'on-icon-plus'}" style="--on-icon-size:11px" aria-hidden="true"></i>
                {formatSkillLabel(sk)}
              </button>
            {/each}
            {#each liveScore.missingKeywords as kw}
              {@const isSel = selectedMissing.includes(kw)}
              <button
                type="button"
                class="on-btn"
                data-variant={isSel ? "primary" : "ghost"}
                data-size="sm"
                title={`Select missing keyword ${formatSkillLabel(kw)}`}
                style={isSel ? "height:24px;padding:0 9px;font-size:11.5px;border-radius:999px" : "height:24px;padding:0 9px;font-size:11.5px;border-radius:999px;border:1px dashed var(--on-border);color:var(--on-fg-muted)"}
                onclick={() => toggleMissingItem(kw)}
              >
                <i class="on-icon {isSel ? 'on-icon-check' : 'on-icon-plus'}" style="--on-icon-size:11px" aria-hidden="true"></i>
                {formatSkillLabel(kw)}
              </button>
            {/each}
            {#if selectedMissing.length > 0}
              <button
                type="button"
                class="on-btn"
                data-variant="primary"
                data-size="sm"
                disabled={Boolean(aiBusyKey)}
                style="height:26px;padding:0 11px;font-size:11.5px;border-radius:999px"
                onclick={applyMissingWithMink}
              >
                <i class="on-icon on-icon-sparkles" style="--on-icon-size:12px" aria-hidden="true"></i>
                {aiBusyKey ? "Enhancing..." : `Weave ${selectedMissing.length} with Mink`}
              </button>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </div>

  <article class="on-card resume-sheet" style="padding:28px 32px;width:100%">
    <!-- Header -->
    {#if editingSection === "header"}
      <div class="on-stack no-print" style="gap:8px;padding-bottom:14px;margin-bottom:16px;border-bottom:1px solid var(--on-border)">
        <div class="on-grid-2">
          <input class="on-input" placeholder="Full Name" bind:value={draft.name} />
          <input class="on-input" placeholder="Headline" bind:value={draft.headline} />
          <input class="on-input" placeholder="Email" bind:value={draft.email} />
          <input class="on-input" placeholder="Phone" bind:value={draft.phone} />
          <input class="on-input" placeholder="Location" bind:value={draft.location} />
          <input class="on-input" placeholder="Links (comma-separated)" bind:value={draft.linksText} />
        </div>
        <div class="on-row" style="justify-content:flex-end;gap:6px">
          <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
          <button
            type="button"
            class="on-btn"
            data-variant="primary"
            data-size="sm"
            onclick={() =>
              commitProfile({
                name: draft.name,
                headline: draft.headline,
                email: draft.email,
                phone: draft.phone,
                location: draft.location,
                links: String(draft.linksText || "").split(",").map((s) => s.trim()).filter(Boolean),
              })}
          >Save</button>
        </div>
      </div>
    {:else}
      <header
        class="resume-editable"
        title="Double-click to edit header"
        style="border-bottom:1px solid var(--on-border);padding-bottom:14px;margin-bottom:16px"
        ondblclick={() =>
          startEdit("header", {
            name: activeProfile.name || "",
            headline: activeProfile.headline || "",
            email: activeProfile.email || "",
            phone: activeProfile.phone || "",
            location: activeProfile.location || "",
            linksText: (activeProfile.links || []).join(", "),
          })}
      >
        <h1 style="margin:0;font-size:24px;letter-spacing:-0.01em">{activeProfile.name || "Your Name"}</h1>
        {#if activeProfile.headline}
          <div style="font-size:14px;font-weight:500;color:var(--on-accent);margin-top:4px">{activeProfile.headline}</div>
        {/if}
        <div style="font-size:12.5px;color:var(--on-fg-muted);margin-top:6px">
          {[activeProfile.email, activeProfile.phone, activeProfile.location, ...(activeProfile.links || [])].filter(Boolean).join("  ·  ")}
        </div>
      </header>
    {/if}

    <!-- Summary -->
    {#if editingSection === "summary"}
      <section style="margin-bottom:16px">
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 6px">Summary</h2>
        <textarea class="on-textarea" rows="4" bind:value={draft.summary}></textarea>
        <div class="on-row" style="justify-content:space-between;gap:6px;margin-top:8px">
          <div>
            {#if profile?.summary && draft.summary !== profile.summary}
              <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={() => (draft.summary = profile.summary)}>
                Restore Master Summary
              </button>
            {/if}
          </div>
          <div class="on-row" style="gap:6px">
            <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
            <button type="button" class="on-btn" data-variant="primary" data-size="sm" onclick={() => commitProfile({ summary: draft.summary })}>Save</button>
          </div>
        </div>
      </section>
    {:else if activeProfile.summary}
      <section
        class="resume-editable"
        title="Double-click to edit summary"
        style="margin-bottom:16px"
        ondblclick={() => startEdit("summary", { summary: activeProfile.summary || "" })}
      >
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
          <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0">Summary</h2>
          <div class="on-row no-print" style="gap:4px">
            <button
              type="button"
              class="on-btn resume-ai-btn"
              data-variant="ghost"
              data-size="sm"
              title="Use Summary from Master Profile"
              aria-label="Use Summary from Master Profile"
              style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-fg-muted)"
              disabled={Boolean(aiBusyKey)}
              onclick={(e) => { e.stopPropagation(); syncSectionFromProfile("summary"); }}
            >
              <i class="on-icon on-icon-user" style="--on-icon-size:13px" aria-hidden="true"></i>
            </button>
            <button
              type="button"
              class="on-btn resume-ai-btn"
              data-variant="ghost"
              data-size="sm"
              title={aiBusyKey === "summary" ? "Enhancing..." : "Enhance Summary with Mink"}
              aria-label="Enhance Summary with Mink"
              style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
              disabled={Boolean(aiBusyKey)}
              onclick={(e) => { e.stopPropagation(); handleEnhance("summary", "summary", { summary: activeProfile.summary, masterSummary: profile.summary }); }}
            >
              <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
            </button>
          </div>
        </div>
        <p style="margin:0;font-size:13.5px;line-height:1.55">{activeProfile.summary}</p>
      </section>
    {/if}

    <!-- Skills -->
    {#if editingSection === "skills"}
      <section style="margin-bottom:16px">
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 6px">Skills (comma-separated)</h2>
        <textarea class="on-textarea" rows="3" bind:value={draft.skillsText}></textarea>
        <div class="on-row" style="justify-content:flex-end;gap:6px;margin-top:8px">
          <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
          <button
            type="button"
            class="on-btn"
            data-variant="primary"
            data-size="sm"
            onclick={() =>
              commitProfile({
                skills: Array.from(new Set(String(draft.skillsText || "").split(",").map((s) => s.trim()).filter(Boolean))),
              })}
          >Save</button>
        </div>
      </section>
    {:else if activeProfile.skills?.length}
      <section
        class="resume-editable"
        title="Double-click to edit skills"
        style="margin-bottom:16px"
        ondblclick={() => startEdit("skills", { skillsText: (activeProfile.skills || []).join(", ") })}
      >
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
          <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0">Skills</h2>
          <div class="on-row no-print" style="gap:4px">
            <button
              type="button"
              class="on-btn resume-ai-btn"
              data-variant="ghost"
              data-size="sm"
              title="Use Skills from Master Profile"
              aria-label="Use Skills from Master Profile"
              style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-fg-muted)"
              disabled={Boolean(aiBusyKey)}
              onclick={(e) => { e.stopPropagation(); syncSectionFromProfile("skills"); }}
            >
              <i class="on-icon on-icon-user" style="--on-icon-size:13px" aria-hidden="true"></i>
            </button>
            <button
              type="button"
              class="on-btn resume-ai-btn"
              data-variant="ghost"
              data-size="sm"
              title={aiBusyKey === "skills" ? "Enhancing..." : "Enhance Skills with Mink"}
              aria-label="Enhance Skills with Mink"
              style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
              disabled={Boolean(aiBusyKey)}
              onclick={(e) => { e.stopPropagation(); handleEnhance("skills", "skills", { skills: activeProfile.skills }); }}
            >
              <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
            </button>
          </div>
        </div>
        <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.5">
          {#each groupSkillsByCategory(activeProfile.skills) as grp}
            <li style="margin-bottom:3px">
              <strong>{grp.category}:</strong> {grp.items.join(", ")}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <!-- Experience -->
    {#if activeProfile.experience?.length}
      <section style="margin-bottom:16px">
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 10px">Experience</h2>
        <div class="on-stack">
          {#each activeProfile.experience as job}
            {#if editingSection === `exp:${job.id}`}
              <div class="on-card" style="padding:12px">
                <div style="display:grid;grid-template-columns:1fr 1fr 160px;gap:8px;margin-bottom:8px">
                  <input class="on-input" placeholder="Role Title" bind:value={draft.title} />
                  <input class="on-input" placeholder="Company" bind:value={draft.company} />
                  <input class="on-input" placeholder="Period" bind:value={draft.period} />
                </div>
                <textarea class="on-textarea" rows="4" placeholder="Bullets (one per line)" bind:value={draft.bulletsText}></textarea>
                <div class="on-row" style="justify-content:flex-end;gap:6px;margin-top:8px">
                  <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
                  <button
                    type="button"
                    class="on-btn"
                    data-variant="primary"
                    data-size="sm"
                    onclick={() =>
                      commitProfile({
                        experience: activeProfile.experience.map((e) =>
                          e.id === job.id
                            ? {
                                ...e,
                                title: draft.title,
                                company: draft.company,
                                period: draft.period,
                                bullets: String(draft.bulletsText || "").split("\n").map((s) => s.trim()).filter(Boolean),
                              }
                            : e
                        ),
                      })}
                  >Save</button>
                </div>
              </div>
            {:else}
              <div
                class="resume-editable"
                title="Double-click to edit role"
                ondblclick={() =>
                  startEdit(`exp:${job.id}`, {
                    title: job.title || "",
                    company: job.company || "",
                    period: job.period || "",
                    bulletsText: (job.bullets || []).join("\n"),
                  })}
              >
                <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap">
                  <strong style="font-size:14px">{job.title}{job.company ? ` — ${job.company}` : ""}</strong>
                  <div class="on-row" style="align-items:center;gap:8px">
                    {#if job.period}<span style="font-size:12px;color:var(--on-fg-muted)">{job.period}</span>{/if}
                    <div class="on-row no-print" style="gap:4px">
                      <button
                        type="button"
                        class="on-btn resume-ai-btn"
                        data-variant="ghost"
                        data-size="sm"
                        title="Use Role from Master Profile"
                        aria-label="Use Role from Master Profile"
                        style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-fg-muted)"
                        disabled={Boolean(aiBusyKey)}
                        onclick={(e) => { e.stopPropagation(); syncSectionFromProfile("exp", job.id); }}
                      >
                        <i class="on-icon on-icon-user" style="--on-icon-size:13px" aria-hidden="true"></i>
                      </button>
                      <button
                        type="button"
                        class="on-btn resume-ai-btn"
                        data-variant="ghost"
                        data-size="sm"
                        title={aiBusyKey === `exp:${job.id}` ? "Enhancing..." : "Enhance Role with Mink"}
                        aria-label="Enhance Role with Mink"
                        style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
                        disabled={Boolean(aiBusyKey)}
                        onclick={(e) => { e.stopPropagation(); handleEnhance("exp", `exp:${job.id}`, job); }}
                      >
                        <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
                      </button>
                    </div>
                  </div>
                </div>
                {#if job.bullets?.length}
                  {#if experienceFormat === "sentences"}
                    <p style="margin:6px 0 0;font-size:13px;line-height:1.55">{bulletsToSentences(job.bullets)}</p>
                  {:else}
                    <ul style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.5">
                      {#each job.bullets as b}
                        <li style="margin-bottom:3px">{b}</li>
                      {/each}
                    </ul>
                  {/if}
                {/if}
              </div>
            {/if}
          {/each}
        </div>
      </section>
    {/if}

    <!-- Selected Projects -->
    {#if activeProfile.projects?.length}
      {#each Array.from(new Set(activeProfile.projects.map((pr) => pr.group || "Selected Projects"))) as grp}
        <section style="margin-bottom:16px">
          <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 8px">{grp}</h2>
          <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.5">
            {#each activeProfile.projects.filter((pr) => (pr.group || "Selected Projects") === grp) as proj}
              {#if editingSection === `proj:${proj.id}`}
                <li style="list-style:none;margin-left:-18px;margin-bottom:8px">
                  <div class="on-card" style="padding:10px">
                    <div class="on-grid-2" style="margin-bottom:8px">
                      <input class="on-input" placeholder="Project Name" bind:value={draft.name} />
                      <input class="on-input" placeholder="Section / Group" bind:value={draft.group} />
                    </div>
                    <textarea class="on-textarea" rows="2" placeholder="Description" bind:value={draft.description}></textarea>
                    <div class="on-row" style="justify-content:flex-end;gap:6px;margin-top:8px">
                      <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
                      <button
                        type="button"
                        class="on-btn"
                        data-variant="primary"
                        data-size="sm"
                        onclick={() =>
                          commitProfile({
                            projects: activeProfile.projects.map((pr) =>
                              pr.id === proj.id
                                ? { ...pr, name: draft.name, group: draft.group, description: draft.description }
                                : pr
                            ),
                          })}
                      >Save</button>
                    </div>
                  </div>
                </li>
              {:else}
                <li
                  class="resume-editable"
                  title="Double-click to edit project"
                  style="margin-bottom:6px"
                  ondblclick={() =>
                    startEdit(`proj:${proj.id}`, {
                      name: proj.name || "",
                      group: proj.group || "Selected Projects",
                      description: proj.description || "",
                    })}
                >
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                    <div style="flex:1">
                      {#if proj.description}
                        <strong>{proj.name}</strong>: {proj.description}
                      {:else}
                        {proj.name}
                      {/if}
                    </div>
                    <div class="on-row no-print" style="gap:4px;flex-shrink:0">
                      <button
                        type="button"
                        class="on-btn resume-ai-btn"
                        data-variant="ghost"
                        data-size="sm"
                        title="Use Project from Master Profile"
                        aria-label="Use Project from Master Profile"
                        style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-fg-muted)"
                        disabled={Boolean(aiBusyKey)}
                        onclick={(e) => { e.stopPropagation(); syncSectionFromProfile("proj", proj.id); }}
                      >
                        <i class="on-icon on-icon-user" style="--on-icon-size:13px" aria-hidden="true"></i>
                      </button>
                      <button
                        type="button"
                        class="on-btn resume-ai-btn"
                        data-variant="ghost"
                        data-size="sm"
                        title={aiBusyKey === `proj:${proj.id}` ? "Enhancing..." : "Enhance Project with Mink"}
                        aria-label="Enhance Project with Mink"
                        style="width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
                        disabled={Boolean(aiBusyKey)}
                        onclick={(e) => { e.stopPropagation(); handleEnhance("proj", `proj:${proj.id}`, proj); }}
                      >
                        <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
                      </button>
                    </div>
                  </div>
                </li>
              {/if}
            {/each}
          </ul>
        </section>
      {/each}
    {/if}

    <!-- Education -->
    {#if activeProfile.education?.length}
      <section style="margin-bottom:16px">
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 8px">Education</h2>
        <div class="on-stack" style="gap:6px">
          {#each activeProfile.education as ed}
            {#if editingSection === `edu:${ed.id}`}
              <div class="on-card" style="padding:10px">
                <div style="display:grid;grid-template-columns:1.2fr 1fr 120px;gap:8px">
                  <input class="on-input" placeholder="Degree" bind:value={draft.degree} />
                  <input class="on-input" placeholder="School" bind:value={draft.school} />
                  <input class="on-input" placeholder="Year" bind:value={draft.period} />
                </div>
                <div class="on-row" style="justify-content:flex-end;gap:6px;margin-top:8px">
                  <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
                  <button
                    type="button"
                    class="on-btn"
                    data-variant="primary"
                    data-size="sm"
                    onclick={() =>
                      commitProfile({
                        education: activeProfile.education.map((item) =>
                          item.id === ed.id
                            ? { ...item, degree: draft.degree, school: draft.school, period: draft.period }
                            : item
                        ),
                      })}
                  >Save</button>
                </div>
              </div>
            {:else}
              <div
                class="resume-editable"
                title="Double-click to edit education"
                style="display:flex;justify-content:space-between;font-size:13px"
                ondblclick={() =>
                  startEdit(`edu:${ed.id}`, {
                    degree: ed.degree || "",
                    school: ed.school || "",
                    period: ed.period || "",
                  })}
              >
                <span><strong>{ed.degree}</strong>{ed.school ? `, ${ed.school}` : ""}</span>
                {#if ed.period}<span style="color:var(--on-fg-muted)">{ed.period}</span>{/if}
              </div>
            {/if}
          {/each}
        </div>
      </section>
    {/if}

    <!-- Certifications -->
    {#if editingSection === "certifications"}
      <section style="margin-bottom:16px">
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 6px">Certifications (one per line)</h2>
        <textarea class="on-textarea" rows="3" bind:value={draft.certsText}></textarea>
        <div class="on-row" style="justify-content:flex-end;gap:6px;margin-top:8px">
          <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
          <button
            type="button"
            class="on-btn"
            data-variant="primary"
            data-size="sm"
            onclick={() =>
              commitProfile({
                certifications: String(draft.certsText || "").split("\n").map((s) => s.trim()).filter(Boolean),
              })}
          >Save</button>
        </div>
      </section>
    {:else if activeProfile.certifications?.length}
      <section
        class="resume-editable"
        title="Double-click to edit certifications"
        style="margin-bottom:16px"
        ondblclick={() => startEdit("certifications", { certsText: (activeProfile.certifications || []).join("\n") })}
      >
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 6px">Certifications</h2>
        <div style="font-size:13px;line-height:1.5">{activeProfile.certifications.join("  ·  ")}</div>
      </section>
    {/if}

    <!-- Languages -->
    {#if editingSection === "languages"}
      <section>
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 6px">Languages (comma-separated)</h2>
        <input class="on-input" bind:value={draft.langsText} />
        <div class="on-row" style="justify-content:flex-end;gap:6px;margin-top:8px">
          <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
          <button
            type="button"
            class="on-btn"
            data-variant="primary"
            data-size="sm"
            onclick={() =>
              commitProfile({
                languages: String(draft.langsText || "").split(",").map((s) => s.trim()).filter(Boolean),
              })}
          >Save</button>
        </div>
      </section>
    {:else if activeProfile.languages?.length}
      <section
        class="resume-editable"
        title="Double-click to edit languages"
        ondblclick={() => startEdit("languages", { langsText: (activeProfile.languages || []).join(", ") })}
      >
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 6px">Languages</h2>
        <div style="font-size:13px;line-height:1.5">{activeProfile.languages.join("  ·  ")}</div>
      </section>
    {/if}
  </article>
</div>

{#if aiStatus}
  <div class="mink-pill-float no-print" role="status" aria-live="polite">
    <div class="mink-pill-row">
      <span class="mink-pulse" class:is-error={aiStatus.error}></span>
      <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px;color:var(--on-accent)" aria-hidden="true"></i>
      <span style="font-size:12.5px;font-weight:500;color:{aiStatus.error ? 'var(--on-danger)' : 'var(--on-fg)'}">
        {aiStatus.stage === "generating" && !aiStatus.preview
          ? `Mink S (0.5B) · Thinking... (${aiElapsed}s)`
          : aiStatus.label}
      </span>
      {#if !aiStatus.error && aiStatus.stage === "downloading"}
        <span class="on-badge" style="font-size:11px;padding:2px 7px">{aiStatus.pct ?? 0}%</span>
      {/if}
      {#if aiBusyKey}
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          style="height:24px;padding:0 10px;font-size:11.5px;border-radius:999px;border:1px solid var(--on-border)"
          onclick={cancelEnhance}
        >
          Cancel
        </button>
      {:else if aiStatus.error}
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          style="height:24px;padding:0 8px;font-size:11.5px;border-radius:999px"
          onclick={() => (aiStatus = null)}
        >
          Dismiss
        </button>
      {/if}
    </div>
    {#if aiStatus.preview}
      <div class="mink-pill-preview">{aiStatus.preview}</div>
    {/if}
  </div>
{/if}

<dialog
  bind:this={rerenderDialogEl}
  class="on-dialog no-print"
  style="width:min(540px,92vw);max-width:92vw;padding:20px 24px 18px;box-sizing:border-box;overflow-x:hidden;outline:none"
  aria-labelledby="rerender-mink-title"
  onclick={(e) => e.target === rerenderDialogEl && closeRerenderModal()}
>
  <form
    onsubmit={(e) => { e.preventDefault(); submitRerenderModal(); }}
    style="display:flex;flex-direction:column;gap:16px;width:100%;box-sizing:border-box"
  >
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:14px;border-bottom:1px solid var(--on-border)">
      <div style="display:flex;align-items:center;gap:12px;min-width:0">
        <div style="width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--on-accent) 12%,transparent);color:var(--on-accent);flex-shrink:0">
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:18px" aria-hidden="true"></i>
        </div>
        <div style="min-width:0">
          <h3 id="rerender-mink-title" class="on-card-title" style="margin:0;font-size:16px">Re-render with Mink</h3>
          <p class="on-card-desc" style="margin:2px 0 0;font-size:12.5px">Re-render Summary, Skills, and top Experience role with an optional prompt.</p>
        </div>
      </div>
      <button
        type="button"
        class="on-btn"
        data-variant="ghost"
        aria-label="Close modal"
        style="width:32px;height:32px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;flex-shrink:0"
        onclick={closeRerenderModal}
      ><i class="on-icon on-icon-x" style="--on-icon-size:16px" aria-hidden="true"></i></button>
    </div>
    <div class="on-field" style="display:flex;flex-direction:column;gap:8px;padding:4px 0">
      <label class="on-label" for="rerender-custom-prompt" style="margin:0">Custom Mink prompt (optional)</label>
      <input
        id="rerender-custom-prompt"
        bind:this={rerenderInputEl}
        class="on-input"
        style="height:40px;padding:0 12px"
        bind:value={customInstruction}
        placeholder="e.g. emphasize Ruby on Rails, distributed systems, leadership..."
      />
      <p class="on-card-desc" style="margin:2px 0 0;font-size:12px">Leave blank to re-render using the active job description.</p>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
        {#each MINK_FLAVORS as fl}
          {@const isSelected = enhanceFlavors.includes(fl.id)}
          <button
            type="button"
            class="on-btn"
            data-size="sm"
            data-variant={isSelected ? "primary" : "ghost"}
            style="height:26px;padding:0 10px;font-size:12px;border:1px solid {isSelected ? 'var(--on-accent)' : 'var(--on-border)'};border-radius:999px"
            onclick={() => (enhanceFlavors = isSelected ? enhanceFlavors.filter((id) => id !== fl.id) : [...enhanceFlavors, fl.id])}
          >
            {fl.label}
          </button>
        {/each}
      </div>
      <div class="on-stack" style="gap:6px;margin-top:10px">
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="sheet-enhance-mode" value="polish" bind:group={enhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Polish only (improve tone &amp; clarity, keep current text)</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="sheet-enhance-mode" value="grammar" bind:group={enhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Check grammar only (fix grammar &amp; typos without rewriting)</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="sheet-enhance-mode" value="rewrite" bind:group={enhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Complete rewrite (ignore current text)</span>
        </label>
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;align-items:center;gap:12px;padding-top:14px;border-top:1px solid var(--on-border)">
      <button type="button" class="on-btn" data-variant="ghost" style="min-width:88px" onclick={closeRerenderModal}>
        Cancel
      </button>
      <button type="button" class="on-btn" data-variant="primary" style="min-width:150px" onclick={submitRerenderModal}>
        <i class="on-icon on-icon-sparkles" style="--on-icon-size:15px" aria-hidden="true"></i>
        Re-render
      </button>
    </div>
  </form>
</dialog>

<style>
  .resume-editable {
    cursor: text;
    border-radius: 6px;
    transition: outline-color 120ms ease;
  }
  .resume-editable:hover {
    outline: 1px dashed var(--on-border);
    outline-offset: 4px;
  }
  .resume-ai-btn {
    height: 24px;
    padding: 0 8px;
    font-size: 11.5px;
    border: 1px solid var(--on-border);
    flex-shrink: 0;
  }
  .mink-pill-float {
    position: fixed;
    right: 24px;
    bottom: 22px;
    z-index: 80;
    max-width: min(440px, calc(100vw - 32px));
    background: var(--on-surface);
    border: 1px solid var(--on-border);
    border-radius: 18px;
    padding: 9px 14px;
    box-shadow: var(--on-shadow-md);
  }
  .mink-pill-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .mink-pill-preview {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--on-border);
    font-size: 12px;
    color: var(--on-fg-muted);
    white-space: pre-wrap;
    max-height: 96px;
    overflow: auto;
  }
  .mink-pulse {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--on-accent);
    animation: minkPulse 1.2s ease-in-out infinite;
    flex-shrink: 0;
  }
  .mink-pulse.is-error {
    background: var(--on-danger);
    animation: none;
  }
  @keyframes minkPulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.35; transform: scale(0.8); }
  }
  @media print {
    .resume-editable:hover {
      outline: none;
    }
  }
</style>
