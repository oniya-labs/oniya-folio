<script>
  import { bulletsToSentences, profileToMarkdown } from "../lib/tailor.js";
  import { groupSkillsByCategory } from "../lib/skillsDataset.js";
  import { scoreProfileAgainstJD } from "../lib/scorer.js";
  import { tick } from "svelte";
  import { formatSkillLabel } from "../lib/parser.js";
  import { enhanceWithMink, MINK_FLAVORS } from "../lib/minkAi.js";
  import { RESUME_TEMPLATES, RESUME_FONTS, RESUME_BACKGROUNDS } from "../lib/templates.js";

  const RESUME_FONT_KEY = "oniya-folio-resume-font-v1";
  const RESUME_BG_KEY = "oniya-folio-resume-bg-v1";
  let resumeFont = $state((() => {
    try {
      const saved = localStorage.getItem(RESUME_FONT_KEY);
      if (saved && RESUME_FONTS.some((f) => f.value === saved)) return saved;
    } catch {}
    return "default";
  })());
  let resumeBg = $state((() => {
    try {
      const saved = localStorage.getItem(RESUME_BG_KEY);
      if (saved && RESUME_BACKGROUNDS.some((b) => b.value === saved)) return saved;
    } catch {}
    return "default";
  })());
  let activeFontEntry = $derived(RESUME_FONTS.find((f) => f.value === resumeFont) || RESUME_FONTS[0]);
  let activeBgEntry = $derived(RESUME_BACKGROUNDS.find((b) => b.value === resumeBg) || RESUME_BACKGROUNDS[0]);
  let showFormatMenu = $state(false);

  $effect(() => {
    try { localStorage.setItem(RESUME_BG_KEY, activeBgEntry.value); } catch {}
    if (typeof document !== "undefined") {
      document.documentElement.style.setProperty("--resume-print-bg", activeBgEntry.bg || "#ffffff");
    }
  });

  $effect(() => {
    const f = activeFontEntry;
    try { localStorage.setItem(RESUME_FONT_KEY, f.value); } catch {}
    if (typeof document === "undefined" || !f.gf) return;
    const id = "resume-google-font";
    let link = document.getElementById(id);
    const href = `https://fonts.googleapis.com/css2?family=${f.gf}&display=swap`;
    if (!link) {
      link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    if (link.getAttribute("href") !== href) {
      link.setAttribute("href", href);
    }
  });

    let {
    profile,
    tailorResult,
    application = null,
    jd = null,
    aiSettings = { tierId: "mink-1.5b", backend: "gpu" },
    resumeTemplate = $bindable("classic"),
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
  let minSentences = $state(0);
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
        minSentences: sectionType === "summary" ? minSentences : 0,
        tone: aiSettings?.tone || "executive",
        tierId: aiSettings.tierId || "mink-1.5b",
        backendPref: aiSettings.backend || "gpu",
        signal: aiAbort.signal,
        onProgress: (p) => {
          aiStatus = p;
        },
      });

      if (sectionType === "headline") {
        const nextHead = String(enhanced || sectionData.headline || "").trim();
        draft = { ...draft, headline: nextHead };
      } else if (sectionType === "summary") {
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

  let headerDialogEl = $state(null);

  function startEdit(section, initialDraft) {
    editingSection = section;
    draft = initialDraft;
    if (section === "header") {
      if (!headerDialogEl?.open) headerDialogEl?.showModal();
    }
  }

  function cancelEdit() {
    if (headerDialogEl?.open) headerDialogEl.close();
    editingSection = null;
    draft = {};
  }

  function commitProfile(patch) {
    if (headerDialogEl?.open) headerDialogEl.close();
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
    <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:12px">
      <div>
        <h2 class="on-card-title">Tailored Resume Preview &amp; Export</h2>
        <span class="on-card-desc">
          {#if application}
            Linked to: {application.targetTitle || application.title || "Application"}{application.company ? ` at ${application.company}` : ""} ·
          {/if}
          {tailorResult ? `Tailored Score: ${tailorResult.afterScore.total}% (was ${tailorResult.beforeScore.total}%)` : "Showing Master Profile"} · Double-click any section to edit
        </span>
      </div>
      <div class="on-row" style="align-items:center;gap:8px;flex-wrap:wrap">
        <button
          class="on-btn"
          data-variant="outline"
          data-size="sm"
          type="button"
          style="height:34px;padding:0 12px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;color:var(--on-accent);border-color:color-mix(in srgb,var(--on-accent) 40%,var(--on-border))"
          disabled={Boolean(aiBusyKey)}
          onclick={openRerenderModal}
          title="Re-render Summary, Skills, and top Experience role with Mink"
        >
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
          Re-render with Mink
        </button>
        <button
          class="on-btn"
          data-variant="primary"
          data-size="sm"
          type="button"
          style="height:34px;padding:0 14px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap"
          onclick={() => window.print()}
        >
          <i class="on-icon on-icon-printer" style="--on-icon-size:14px" aria-hidden="true"></i>
          Print / Save PDF
        </button>
      </div>
    </div>

    <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--on-border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div class="on-row" style="align-items:center;gap:8px;flex-wrap:nowrap">
        <div style="width:180px;flex:0 0 180px">
          <select
            class="on-select"
            bind:value={resumeTemplate}
            aria-label="Resume template"
            style="height:34px;width:100%;font-family:inherit;font-size:12.5px;font-weight:500"
          >
            {#each RESUME_TEMPLATES as tmpl}
              <option value={tmpl.value}>{tmpl.label}</option>
            {/each}
          </select>
        </div>

        <div
          role="group"
          aria-label="Experience format"
          style="height:34px;padding:3px;border:1px solid var(--on-border);border-radius:var(--on-radius-md);background:var(--on-surface-muted);display:inline-flex;align-items:center;gap:2px"
        >
          <button
            class="on-btn"
            data-variant={experienceFormat === "bullets" ? "primary" : "ghost"}
            data-size="sm"
            type="button"
            style="height:26px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;border-radius:calc(var(--on-radius-md) - 3px)"
            onclick={() => setExperienceFormat("bullets")}
          >
            <i class="on-icon on-icon-list" style="--on-icon-size:13px" aria-hidden="true"></i>
            Bullets
          </button>
          <button
            class="on-btn"
            data-variant={experienceFormat === "sentences" ? "primary" : "ghost"}
            data-size="sm"
            type="button"
            style="height:26px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;border-radius:calc(var(--on-radius-md) - 3px)"
            onclick={() => setExperienceFormat("sentences")}
          >
            <i class="on-icon on-icon-align-left" style="--on-icon-size:13px" aria-hidden="true"></i>
            Sentences
          </button>
        </div>
      </div>

      <div
        class="on-row"
        style="align-items:center;gap:6px;flex-wrap:wrap;position:relative"
        {@attach (el) => {
          const onDocClick = (e) => {
            if (showFormatMenu && !el.contains(e.target)) showFormatMenu = false;
          };
          document.addEventListener("pointerdown", onDocClick);
          return () => document.removeEventListener("pointerdown", onDocClick);
        }}
      >
        {#if copyMsg}<span class="on-badge" style="font-size:11.5px;color:var(--on-accent);border-color:color-mix(in srgb,var(--on-accent) 35%,var(--on-border))">{copyMsg}</span>{/if}
        <button
          class="on-btn"
          data-variant="outline"
          data-size="sm"
          type="button"
          aria-expanded={showFormatMenu}
          style="height:32px;padding:0 12px;font-size:12.5px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap"
          onclick={() => (showFormatMenu = !showFormatMenu)}
        >
          <i class="on-icon on-icon-sliders" style="--on-icon-size:13px" aria-hidden="true"></i>
          Format &amp; Export
          <i class="on-icon on-icon-chevron-down" style="--on-icon-size:12px;opacity:0.7" aria-hidden="true"></i>
        </button>

        {#if showFormatMenu}
          <div
            class="on-card"
            role="dialog"
            aria-label="Format and export options"
            style="position:absolute;right:0;top:calc(100% + 6px);z-index:45;width:260px;padding:12px;display:flex;flex-direction:column;gap:10px;box-shadow:var(--on-shadow-md,0 10px 28px rgba(15,23,42,0.16))"
          >
            <div class="on-field" style="gap:4px">
              <label class="on-label" for="rs-font-sel" style="font-size:11.5px">Font</label>
              <select
                id="rs-font-sel"
                class="on-select"
                bind:value={resumeFont}
                style="height:32px;width:100%;font-family:inherit;font-size:12.5px;font-weight:500"
              >
                {#each RESUME_FONTS as f}
                  <option value={f.value}>{f.label}</option>
                {/each}
              </select>
            </div>
            <div class="on-field" style="gap:4px">
              <label class="on-label" for="rs-bg-sel" style="font-size:11.5px">Paper Background</label>
              <select
                id="rs-bg-sel"
                class="on-select"
                bind:value={resumeBg}
                style="height:32px;width:100%;font-family:inherit;font-size:12.5px;font-weight:500"
              >
                {#each RESUME_BACKGROUNDS as b}
                  <option value={b.value}>{b.label}</option>
                {/each}
              </select>
            </div>
            <div style="height:1px;background:var(--on-border)"></div>
            <div class="on-stack" style="gap:4px">
              <button
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                type="button"
                style="width:100%;height:32px;justify-content:flex-start;padding:0 8px;font-size:12.5px;display:inline-flex;align-items:center;gap:8px"
                onclick={() => { copyMarkdown(); showFormatMenu = false; }}
              >
                <i class="on-icon on-icon-copy" style="--on-icon-size:13px" aria-hidden="true"></i>
                Copy Markdown
              </button>
              <button
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                type="button"
                style="width:100%;height:32px;justify-content:flex-start;padding:0 8px;font-size:12.5px;display:inline-flex;align-items:center;gap:8px"
                onclick={() => { downloadJson(); showFormatMenu = false; }}
              >
                <i class="on-icon on-icon-download" style="--on-icon-size:13px" aria-hidden="true"></i>
                Export JSON
              </button>
              <button
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                type="button"
                style="width:100%;height:32px;justify-content:flex-start;padding:0 8px;font-size:12.5px;display:inline-flex;align-items:center;gap:8px;color:var(--on-fg-muted)"
                disabled={Boolean(aiBusyKey)}
                onclick={() => { resetToDefault(); showFormatMenu = false; }}
              >
                <i class="on-icon on-icon-rotate-ccw" style="--on-icon-size:13px" aria-hidden="true"></i>
                Reset to Master Profile
              </button>
            </div>
          </div>
        {/if}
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

  <article
    class="on-card resume-sheet"
    data-template={resumeTemplate}
    data-custom-font={activeFontEntry.family ? "true" : undefined}
    data-custom-bg={activeBgEntry.bg ? "true" : undefined}
    style={`padding:28px 32px;width:100%${activeFontEntry.family ? `;--resume-font-family:${activeFontEntry.family}` : ""}${activeBgEntry.bg ? `;background-color:${activeBgEntry.bg};color:${activeBgEntry.fg};--on-bg:${activeBgEntry.bg};--on-surface:${activeBgEntry.bg};--on-surface-muted:${activeBgEntry.bg};--on-fg:${activeBgEntry.fg};--on-fg-muted:${activeBgEntry.muted};--on-border:${activeBgEntry.border};color-scheme:light` : ""}`}
  >
    <!-- Header -->
    <header
        class="resume-editable resume-header"
        title="Double-click to edit header"
        style="padding-bottom:8px;margin-bottom:16px"
        ondblclick={() =>
          startEdit("header", {
            name: activeProfile.name || "",
            headline: activeProfile.headline || "",
            email: activeProfile.email || "",
            phone: activeProfile.phone || "",
            location: activeProfile.location || "",
            note: activeProfile.note || "",
            linksText: (activeProfile.links || []).join(", "),
          })}
      >
        <h1 style="margin:0;font-size:24px;letter-spacing:-0.01em">{activeProfile.name || "Your Name"}</h1>
        {#if activeProfile.headline}
          <div class="resume-header-role" style="font-size:14px;font-weight:500;color:var(--on-accent);margin-top:4px">{activeProfile.headline}</div>
        {/if}
        {#if activeProfile.note}
          <div class="resume-header-note">{activeProfile.note}</div>
        {/if}
        <div class="resume-contact" style="font-size:12.5px;color:var(--on-fg-muted);margin-top:6px">
          {#if activeProfile.email}
            <a class="resume-contact-item resume-contact-link" href={`mailto:${activeProfile.email}`}>
              <svg class="resume-contact-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
              <span>{activeProfile.email}</span>
            </a>
          {/if}
          {#if activeProfile.phone}
            <a class="resume-contact-item resume-contact-link" href={`tel:${String(activeProfile.phone).replace(/[^\d+]/g, "")}`}>
              <svg class="resume-contact-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              <span>{activeProfile.phone}</span>
            </a>
          {/if}
          {#if activeProfile.location}
            <span class="resume-contact-item">
              <svg class="resume-contact-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
              <span>{activeProfile.location}</span>
            </span>
          {/if}
          {#each activeProfile.links || [] as lnk}
            {#if lnk}
              <a
                class="resume-contact-item resume-contact-link"
                href={/^https?:\/\//i.test(lnk) ? lnk : `https://${lnk}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {#if /^https?:\/\/|github|linkedin/i.test(lnk)}
                  <svg class="resume-contact-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                {:else}
                  <svg class="resume-contact-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
                {/if}
                <span>{lnk}</span>
              </a>
            {/if}
          {/each}
        </div>
      </header>

    {#if activeProfile.photo}
      <div class="resume-photo-wrap">
        <img class="resume-photo" src={activeProfile.photo} alt={activeProfile.name || "Profile photo"} />
      </div>
    {/if}

    <div class="resume-body">
    <div class="resume-col-main">

    <!-- Summary -->
    {#if editingSection === "summary"}
      <section class="resume-section resume-section-summary" style="margin-bottom:16px">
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
              disabled={!profile?.summary || Boolean(aiBusyKey)}
              onclick={() => { if (profile?.summary) draft = { ...draft, summary: profile.summary }; }}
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
              onclick={() => handleEnhance("summary", "summary", { summary: draft.summary, masterSummary: profile.summary })}
            >
              <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
            </button>
          </div>
        </div>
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
        class="resume-editable resume-section resume-section-summary"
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

    <!-- Experience -->
    {#if activeProfile.experience?.length}
      <section class="resume-section resume-section-experience" style="margin-bottom:16px">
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
                <textarea class="on-textarea" rows="2" style="margin-top:8px" placeholder="Note (optional, shown below bullets without a bullet)" bind:value={draft.note}></textarea>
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
                                note: String(draft.note || "").trim(),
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
                    note: job.note || "",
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
                {#if job.note?.trim()}
                  <p class="resume-exp-note" style="margin:6px 0 0;font-size:13px;line-height:1.5;white-space:pre-line">{job.note.trim()}</p>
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
        <section class="resume-section resume-section-projects" style="margin-bottom:16px">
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
      <section class="resume-section resume-section-education" style="margin-bottom:16px">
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
                style="font-size:13px"
                ondblclick={() =>
                  startEdit(`edu:${ed.id}`, {
                    degree: ed.degree || "",
                    school: ed.school || "",
                    period: ed.period || "",
                  })}
              >
                <div style="display:flex;justify-content:space-between;align-items:baseline;gap:14px">
                  <strong style="min-width:0">{ed.degree}</strong>
                  {#if ed.period}<span style="color:var(--on-fg-muted);white-space:nowrap;flex-shrink:0">{ed.period}</span>{/if}
                </div>
                {#if ed.school}
                  <div style="color:var(--on-fg-muted);margin-top:2px;line-height:1.4">{ed.school}</div>
                {/if}
              </div>
            {/if}
          {/each}
        </div>
      </section>
    {/if}

    </div>
    <aside class="resume-col-side">
    {#if activeProfile.photo}
      <div class="resume-side-photo-wrap">
        <img class="resume-photo" src={activeProfile.photo} alt={activeProfile.name || "Profile photo"} />
      </div>
    {/if}

    <!-- Skills -->
    {#if editingSection === "skills"}
      <section class="resume-section resume-section-skills" style="margin-bottom:16px">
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
        class="resume-editable resume-section resume-section-skills"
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

    <!-- Certifications -->
    {#if editingSection === "certifications"}
      <section class="resume-section resume-section-certifications" style="margin-bottom:16px">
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
        class="resume-editable resume-section resume-section-certifications"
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
      <section class="resume-section resume-section-languages">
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
        class="resume-editable resume-section resume-section-languages"
        title="Double-click to edit languages"
        ondblclick={() => startEdit("languages", { langsText: (activeProfile.languages || []).join(", ") })}
      >
        <h2 style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:var(--on-fg-muted);margin:0 0 6px">Languages</h2>
        <div style="font-size:13px;line-height:1.5">{activeProfile.languages.join("  ·  ")}</div>
      </section>
    {/if}
    </aside>
    </div>
  </article>
</div>

{#if aiStatus && editingSection !== "header"}
  <div class="mink-pill-float no-print" role="status" aria-live="polite">
    <div class="mink-pill-row">
      <span class={["mink-pulse", aiStatus.error && "is-error"]}></span>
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
  bind:this={headerDialogEl}
  class="on-dialog no-print"
  style="width:min(600px,92vw);max-width:92vw;padding:20px 24px 18px;box-sizing:border-box;overflow-x:hidden;outline:none"
  aria-labelledby="edit-header-title"
  onclick={(e) => e.target === headerDialogEl && cancelEdit()}
>
  <form
    onsubmit={(e) => {
      e.preventDefault();
      commitProfile({
        name: draft.name,
        headline: draft.headline,
        email: draft.email,
        phone: draft.phone,
        location: draft.location,
        note: draft.note,
        links: String(draft.linksText || "").split(",").map((s) => s.trim()).filter(Boolean),
      });
    }}
    style="display:flex;flex-direction:column;gap:14px;width:100%;box-sizing:border-box"
  >
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:12px;border-bottom:1px solid var(--on-border)">
      <h3 id="edit-header-title" class="on-card-title" style="margin:0;font-size:16px">Edit Header</h3>
      <button type="button" class="on-btn" data-variant="ghost" data-size="sm" aria-label="Close" onclick={cancelEdit}>
        <i class="on-icon on-icon-x" style="--on-icon-size:15px" aria-hidden="true"></i>
      </button>
    </div>

    <div class="on-grid-2" style="gap:12px">
      <div class="on-field" style="grid-column:1 / -1">
        <label class="on-label" for="hdr-name">Full Name</label>
        <input id="hdr-name" class="on-input" placeholder="Full Name" bind:value={draft.name} />
      </div>
      <div class="on-field" style="grid-column:1 / -1">
        <label class="on-label" for="hdr-headline">Headline</label>
        <div style="display:flex;align-items:center;gap:6px">
          <input id="hdr-headline" class="on-input" style="flex:1;min-width:0" placeholder="Headline" bind:value={draft.headline} />
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            style="height:36px;padding:0 12px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;color:var(--on-accent)"
            title={aiBusyKey === "headline" ? "Enhancing..." : "Generate Headline with Mink"}
            aria-label="Generate Headline with Mink"
            disabled={Boolean(aiBusyKey)}
            onclick={() => handleEnhance("headline", "headline", { headline: draft.headline })}
          >
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
            <span>{aiBusyKey === "headline" ? "..." : "AI"}</span>
          </button>
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            style="height:36px;padding:0 12px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap"
            title={profile?.headline ? `Use Master Profile headline: ${profile.headline}` : "No headline in Master Profile"}
            disabled={!profile?.headline?.trim() || Boolean(aiBusyKey)}
            onclick={() => { if (profile?.headline) draft = { ...draft, headline: profile.headline }; }}
          >
            <i class="on-icon on-icon-user" style="--on-icon-size:14px" aria-hidden="true"></i>
            <span>Profile</span>
          </button>
        </div>
      </div>
      <div class="on-field">
        <label class="on-label" for="hdr-email">Email</label>
        <input id="hdr-email" class="on-input" placeholder="Email" bind:value={draft.email} />
      </div>
      <div class="on-field">
        <label class="on-label" for="hdr-phone">Phone</label>
        <input id="hdr-phone" class="on-input" placeholder="Phone" bind:value={draft.phone} />
      </div>
      <div class="on-field">
        <label class="on-label" for="hdr-location">Location</label>
        <input id="hdr-location" class="on-input" placeholder="Location" bind:value={draft.location} />
      </div>
      <div class="on-field">
        <label class="on-label" for="hdr-links">Links <span style="font-weight:400;color:var(--on-fg-muted)">(comma-separated)</span></label>
        <input id="hdr-links" class="on-input" placeholder="github.com/you, linkedin.com/in/you" bind:value={draft.linksText} />
      </div>
      <div class="on-field" style="grid-column:1 / -1">
        <label class="on-label" for="hdr-note">Note <span style="font-weight:400;color:var(--on-fg-muted)">(optional — shown in resume header)</span></label>
        <input id="hdr-note" class="on-input" placeholder="e.g. Open to remote / relocation" bind:value={draft.note} />
      </div>
    </div>

    {#if aiStatus && editingSection === "header"}
      <div class="mink-pill-row" role="status" aria-live="polite" style="padding:8px 12px;border:1px solid var(--on-border);border-radius:10px;background:var(--on-surface-muted,var(--on-surface))">
        <span class={["mink-pulse", aiStatus.error && "is-error"]}></span>
        <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px;color:var(--on-accent)" aria-hidden="true"></i>
        <span style="font-size:12.5px;font-weight:500;color:{aiStatus.error ? 'var(--on-danger)' : 'var(--on-fg)'}">
          {aiStatus.stage === "generating" && !aiStatus.preview
            ? `Mink S (0.5B) · Thinking... (${aiElapsed}s)`
            : aiStatus.label}
        </span>
        {#if aiBusyKey}
          <button
            type="button"
            class="on-btn"
            data-variant="ghost"
            data-size="sm"
            style="margin-left:auto;height:24px;padding:0 10px;font-size:11.5px;border-radius:999px;border:1px solid var(--on-border)"
            onclick={cancelEnhance}
          >
            Cancel
          </button>
        {/if}
      </div>
    {/if}

    <div class="on-row" style="justify-content:flex-end;gap:8px;padding-top:10px;border-top:1px solid var(--on-border)">
      <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={cancelEdit}>Cancel</button>
      <button type="submit" class="on-btn" data-variant="primary" data-size="sm">Save</button>
    </div>
  </form>
</dialog>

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
      <textarea
        id="rerender-custom-prompt"
        bind:this={rerenderInputEl}
        class="on-textarea"
        rows="3"
        style="min-height:76px;padding:10px 12px;resize:vertical"
        bind:value={customInstruction}
        placeholder="e.g. emphasize Ruby on Rails, distributed systems, leadership..."
      ></textarea>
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
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid var(--on-border)">
        <span style="font-size:12.5px;color:var(--on-fg-muted)">Minimum sentences</span>
        <div style="display:flex;align-items:center;gap:6px">
          {#each [{ v: 0, label: "Auto" }, { v: 2, label: "2+" }, { v: 3, label: "3+" }, { v: 4, label: "4+" }] as opt}
            <button
              type="button"
              class="on-btn"
              data-variant={minSentences === opt.v ? "primary" : "ghost"}
              style="height:26px;padding:0 10px;font-size:12px;border-radius:999px"
              onclick={() => (minSentences = opt.v)}
            >
              {opt.label}
            </button>
          {/each}
          <input
            type="number"
            min="1"
            max="10"
            class="on-input"
            style="width:68px;height:26px;padding:0 8px;font-size:12px;text-align:center"
            placeholder="Custom"
            value={minSentences > 0 ? minSentences : ""}
            oninput={(e) => {
              const n = parseInt(e.currentTarget.value, 10);
              minSentences = Number.isFinite(n) && n >= 1 ? Math.min(10, n) : 0;
            }}
          />
        </div>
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
  .resume-sheet[data-custom-font="true"],
  .resume-sheet[data-custom-font="true"] h1,
  .resume-sheet[data-custom-font="true"] h2,
  .resume-sheet[data-custom-font="true"] p,
  .resume-sheet[data-custom-font="true"] li,
  .resume-sheet[data-custom-font="true"] span,
  .resume-sheet[data-custom-font="true"] div,
  .resume-sheet[data-custom-font="true"] a {
    font-family: var(--resume-font-family) !important;
  }

  .resume-sheet .resume-header {
    border-radius: 0;
  }
  .resume-contact {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
  }
  .resume-contact-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }
  .resume-contact-link {
    color: inherit;
    text-decoration: none;
  }
  .resume-contact-link:hover {
    text-decoration: underline;
    color: var(--on-accent);
  }
  .resume-header-note {
    font-size: 12px;
    font-style: italic;
    color: var(--on-fg-muted);
    margin-top: 4px;
  }
  .resume-photo-wrap,
  .resume-side-photo-wrap {
    display: none;
  }
  .resume-photo {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
  }
  .resume-contact-icon {
    opacity: 0.72;
    flex-shrink: 0;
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
    .resume-sheet {
      padding: 0 !important;
    }
  }

  /* ===== Resume template layouts ===== */
  .resume-body {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  /* Single-column templates flatten both wrappers and preserve natural section order */
  .resume-col-main,
  .resume-col-side {
    display: contents;
  }
  .resume-section-summary { order: 1; }
  .resume-section-skills { order: 2; }
  .resume-section-experience { order: 3; }
  .resume-section-projects { order: 4; }
  .resume-section-education { order: 5; }
  .resume-section-certifications { order: 6; }
  .resume-section-languages { order: 7; }

  /* --- Modern (2-Col): independent left sidebar + right main column --- */
  .resume-sheet[data-template="modern"] .resume-body {
    display: grid;
    grid-template-columns: 260px 1fr;
    gap: 28px;
    align-items: start;
  }
  .resume-sheet[data-template="modern"] .resume-col-side {
    display: flex;
    flex-direction: column;
    gap: 18px;
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
    padding-right: 20px;
    border-right: 1px solid var(--on-border);
  }
  .resume-sheet[data-template="modern"] .resume-col-main {
    display: flex;
    flex-direction: column;
    gap: 18px;
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
  }
  .resume-sheet[data-template="modern"] .resume-section {
    order: 0;
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="modern"] .resume-section h2 {
    font-size: 11px;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--on-fg-muted);
    border-bottom: 1px solid var(--on-border);
    padding-bottom: 4px;
    margin-bottom: 8px;
  }
  .resume-sheet[data-template="modern"] .resume-section-skills ul {
    font-size: 12px;
    line-height: 1.5;
    padding-left: 16px;
    margin: 0;
  }
  .resume-sheet[data-template="modern"] .resume-section-skills li {
    margin-bottom: 6px;
  }
  .resume-sheet[data-template="modern"] .resume-section-languages div,
  .resume-sheet[data-template="modern"] .resume-section-certifications div {
    font-size: 12px;
    line-height: 1.55;
  }

  /* --- Classic: traditional single column, serif accents --- */
  .resume-sheet[data-template="classic"] .resume-header h1 {
    font-size: 27px;
    letter-spacing: -0.02em;
    border-bottom: 2px solid var(--on-fg);
    padding-bottom: 6px;
    display: inline-block;
  }
  .resume-sheet .resume-section h2 {
    flex: 1;
    width: 100%;
  }
  .resume-sheet .resume-section > div > h2 {
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="classic"] .resume-section h2 {
    font-size: 11.5px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--on-fg);
    border-bottom: 1px solid var(--on-border);
    padding-bottom: 4px;
    margin-bottom: 10px;
  }
  .resume-sheet[data-template="classic"] .resume-section ul {
    margin: 6px 0 0 18px;
    padding: 0;
  }
  .resume-sheet[data-template="classic"] .resume-section li {
    margin-bottom: 4px;
    line-height: 1.5;
  }

  /* --- Compact: tight single column, minimal whitespace --- */
  .resume-sheet[data-template="compact"] {
    padding: 12px 18px !important;
  }
  .resume-sheet[data-template="compact"] .resume-body {
    gap: 10px;
  }
  .resume-sheet[data-template="compact"] .resume-header {
    padding-bottom: 8px !important;
    margin-bottom: 10px !important;
    border-bottom: 1px solid var(--on-border);
    border-radius: 0;
  }
  .resume-sheet[data-template="compact"] .resume-header h1 {
    font-size: 20px;
    margin: 0;
  }
  .resume-sheet[data-template="compact"] .resume-header div {
    font-size: 11px;
    margin-top: 3px;
  }
  .resume-sheet[data-template="compact"] .resume-section {
    margin-bottom: 6px !important;
  }
  .resume-sheet[data-template="compact"] .resume-section h2 {
    font-size: 10.5px !important;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--on-fg-muted);
    margin: 0 0 6px !important;
    padding-bottom: 0 !important;
    border-bottom: none !important;
  }
  .resume-sheet[data-template="compact"] .resume-section p,
  .resume-sheet[data-template="compact"] .resume-section ul,
  .resume-sheet[data-template="compact"] .resume-section div[style*="line-height:1.5"] {
    font-size: 12px !important;
    line-height: 1.4 !important;
    margin: 4px 0 0 !important;
  }
  .resume-sheet[data-template="compact"] .resume-section li {
    margin-bottom: 2px !important;
    font-size: 12px !important;
  }
  .resume-sheet[data-template="compact"] .resume-editable {
    border-radius: 4px;
  }

  /* --- Executive: centered serif header, double-rule dividers --- */
  .resume-sheet[data-template="executive"] {
    font-family: Georgia, "Times New Roman", serif;
  }
  .resume-sheet[data-template="executive"] .resume-header {
    text-align: center;
    padding-bottom: 14px !important;
    margin-bottom: 16px !important;
    border-bottom: 3px double var(--on-fg);
  }
  .resume-sheet[data-template="executive"] .resume-header h1 {
    font-size: 28px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .resume-sheet[data-template="executive"] .resume-header div {
    justify-content: center;
  }
  .resume-sheet[data-template="executive"] .resume-section h2 {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 12px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    text-align: center;
    color: var(--on-fg);
    border-top: 1px solid var(--on-border);
    border-bottom: 1px solid var(--on-border);
    padding: 4px 0;
    margin-bottom: 10px;
  }

  /* --- Minimal: airy Swiss typography, no heavy rules --- */
  .resume-sheet[data-template="minimal"] .resume-body {
    gap: 24px;
  }
  .resume-sheet[data-template="minimal"] .resume-header {
    border-bottom: none !important;
    padding-bottom: 4px !important;
  }
  .resume-sheet[data-template="minimal"] .resume-header h1 {
    font-size: 26px;
    font-weight: 500;
    letter-spacing: -0.025em;
  }
  .resume-sheet[data-template="minimal"] .resume-section h2 {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--on-fg-muted);
    border-bottom: none !important;
    padding-bottom: 0 !important;
    margin-bottom: 8px;
  }

  /* --- Accent Bar: bold left accent stripe on header & headings --- */
  .resume-sheet[data-template="accent"] .resume-header {
    border-left: 4px solid var(--on-accent);
    padding: 4px 0 4px 16px !important;
    border-bottom: none !important;
    margin-bottom: 16px !important;
  }
  .resume-sheet[data-template="accent"] .resume-header h1 {
    font-size: 26px;
    color: var(--on-fg);
  }
  .resume-sheet[data-template="accent"] .resume-section h2 {
    font-size: 12px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--on-accent);
    border-left: 3px solid var(--on-accent);
    border-bottom: none !important;
    padding: 2px 0 2px 10px;
    margin-bottom: 10px;
  }

  /* --- Split (Right Bar): main content left, tinted sidebar right --- */
  .resume-sheet[data-template="sidebar-right"] .resume-body {
    display: grid;
    grid-template-columns: 1fr 250px;
    gap: 28px;
    align-items: start;
  }
  .resume-sheet[data-template="sidebar-right"] .resume-header {
    border-bottom: 2px solid var(--on-accent);
    padding-bottom: 12px !important;
  }
  .resume-sheet[data-template="sidebar-right"] .resume-col-main {
    display: flex;
    flex-direction: column;
    gap: 18px;
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
  }
  .resume-sheet[data-template="sidebar-right"] .resume-col-side {
    display: flex;
    flex-direction: column;
    gap: 16px;
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
    background: var(--on-surface-muted);
    padding: 14px 16px;
    border-radius: 8px;
  }
  .resume-sheet[data-template="sidebar-right"] .resume-section {
    order: 0;
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="sidebar-right"] .resume-col-side h2 {
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--on-accent);
    border-bottom: 1px solid var(--on-border);
    padding-bottom: 4px;
    margin-bottom: 8px;
  }
  .resume-sheet[data-template="sidebar-right"] .resume-section-skills ul {
    font-size: 12px;
    line-height: 1.5;
    padding-left: 16px;
    margin: 0;
  }

  /* --- Technical: monospace heading accents & crisp geometric rules --- */
  .resume-sheet[data-template="technical"] .resume-header {
    border-bottom: 2px solid var(--on-fg);
    padding-bottom: 10px !important;
    margin-bottom: 14px !important;
  }
  .resume-sheet[data-template="technical"] .resume-header h1 {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 23px;
    letter-spacing: -0.02em;
  }
  .resume-sheet[data-template="technical"] .resume-section h2 {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--on-accent);
    border-bottom: 1px dashed var(--on-border);
    padding-bottom: 4px;
    margin-bottom: 10px;
  }
  .resume-sheet[data-template="technical"] .resume-section h2::before {
    content: "// ";
    opacity: 0.6;
  }
  /* --- Editorial (2-Col): airy wide-tracked uppercase header + crisp vertical rule --- */
  .resume-sheet[data-template="editorial"] .resume-header {
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-areas:
      "name contact"
      "role contact"
      "note contact";
    column-gap: 40px;
    row-gap: 6px;
    align-items: start;
    border-bottom: 1px solid var(--on-border);
    padding-bottom: 20px !important;
    margin-bottom: 22px !important;
  }
  .resume-sheet[data-template="editorial"] .resume-header h1 {
    grid-area: name;
    font-size: 28px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    line-height: 1;
    margin: 0 !important;
    padding-top: 0;
    align-self: start;
  }
  .resume-sheet[data-template="editorial"] .resume-header-role {
    grid-area: role;
    font-size: 11px !important;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--on-fg-muted) !important;
    font-weight: 500 !important;
    margin-top: 2px !important;
  }
  .resume-sheet[data-template="editorial"] .resume-header-note {
    grid-area: note;
    font-size: 11.5px;
    margin-top: 2px;
  }
  .resume-sheet[data-template="editorial"] .resume-header > div.resume-contact {
    grid-area: contact;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    align-self: start;
    gap: 8px;
    text-align: right;
    font-size: 12px !important;
    line-height: 1.2;
    margin-top: 0 !important;
    padding-top: 0;
    padding-left: 24px;
  }
  .resume-sheet[data-template="editorial"] .resume-contact-item {
    flex-direction: row-reverse;
    gap: 9px;
  }
  .resume-sheet[data-template="editorial"] .resume-contact-icon {
    color: var(--on-fg);
    opacity: 0.78;
    width: 13px;
    height: 13px;
  }
  .resume-sheet[data-template="editorial"] .resume-body {
    display: grid;
    grid-template-columns: 230px 1fr;
    gap: 28px;
    align-items: start;
  }
  .resume-sheet[data-template="editorial"] .resume-col-side {
    display: flex;
    flex-direction: column;
    gap: 20px;
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
    padding-right: 20px;
    border-right: 1px solid var(--on-border);
  }
  .resume-sheet[data-template="editorial"] .resume-col-main {
    display: flex;
    flex-direction: column;
    gap: 20px;
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
  }
  .resume-sheet[data-template="editorial"] .resume-section {
    order: 0;
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="editorial"] .resume-section h2 {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--on-fg-muted);
    border-bottom: none !important;
    padding-bottom: 0 !important;
    margin-bottom: 8px;
  }
  .resume-sheet[data-template="editorial"] .resume-section-summary {
    padding-bottom: 16px;
    border-bottom: 1px solid var(--on-border);
    border-radius: 0;
  }
  .resume-sheet[data-template="editorial"] .resume-section-skills ul {
    font-size: 12px;
    line-height: 1.5;
    padding-left: 0 !important;
    list-style: none;
    margin: 0;
  }
  .resume-sheet[data-template="editorial"] .resume-section-skills li {
    margin-bottom: 10px !important;
    color: var(--on-fg-muted);
  }
  .resume-sheet[data-template="editorial"] .resume-section-skills li strong {
    display: block;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--on-fg);
    margin-bottom: 2px;
  }

  /* --- Crimson Bold: bold #CE132B header band & tinted section headings --- */
  .resume-sheet[data-template="crimson"] .resume-header {
    background: color-mix(in srgb, #ce132b 10%, transparent);
    border-left: 5px solid #ce132b;
    padding: 16px 20px !important;
    margin-bottom: 18px !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .resume-sheet[data-template="crimson"] .resume-header h1 {
    font-size: 32px;
    font-weight: 800;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: #ce132b;
    margin: 0;
  }
  .resume-sheet[data-template="crimson"] .resume-header > div:first-of-type {
    color: var(--on-fg) !important;
    font-weight: 600 !important;
    margin-top: 4px !important;
  }
  .resume-sheet[data-template="crimson"] .resume-section h2 {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: #ce132b;
    background: color-mix(in srgb, #ce132b 9%, transparent);
    border-left: 3px solid #ce132b;
    border-bottom: none !important;
    padding: 4px 10px;
    margin-bottom: 10px;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* --- Slate Sidebar: dark charcoal #2d3138 left sidebar with photo + header + skills --- */
  .resume-sheet[data-template="slate"] {
    padding: 0 !important;
    overflow: hidden;
    display: grid;
    grid-template-columns: 265px 1fr;
    grid-template-rows: auto auto 1fr;
    align-items: stretch;
  }
  .resume-sheet[data-template="slate"]:not(:has(.resume-photo-wrap)) {
    grid-template-rows: auto 1fr;
  }
  .resume-sheet[data-template="slate"]:not(:has(.resume-photo-wrap)) .resume-header {
    grid-row: 1;
  }
  .resume-sheet[data-template="slate"]:not(:has(.resume-photo-wrap)) .resume-col-side {
    grid-row: 2;
  }
  .resume-sheet[data-template="slate"]:not(:has(.resume-photo-wrap)) .resume-col-main {
    grid-row: 1 / span 2;
  }
  .resume-sheet[data-template="slate"] .resume-photo-wrap {
    display: block;
    grid-column: 1;
    grid-row: 1;
    width: 100%;
    aspect-ratio: 1 / 1;
    background: #1f2228;
    overflow: hidden;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .resume-sheet[data-template="slate"] .resume-header {
    grid-column: 1;
    grid-row: 2;
    background: #2d3138;
    color: #ffffff;
    padding: 24px 22px 18px !important;
    margin-bottom: 0 !important;
    border-bottom: 1px solid rgba(255, 255, 255, 0.14);
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .resume-sheet[data-template="slate"] .resume-header h1 {
    color: #ffffff;
    font-size: 24px;
    font-weight: 700;
    line-height: 1.15;
    margin: 0;
  }
  .resume-sheet[data-template="slate"] .resume-header-role {
    color: rgba(255, 255, 255, 0.78) !important;
    font-size: 12px !important;
    margin-top: 6px !important;
  }
  .resume-sheet[data-template="slate"] .resume-header-note {
    color: rgba(255, 255, 255, 0.62);
    font-size: 11px;
    margin-top: 6px;
  }
  .resume-sheet[data-template="slate"] .resume-contact {
    flex-direction: column;
    align-items: flex-start;
    gap: 7px;
    margin-top: 16px !important;
    color: rgba(255, 255, 255, 0.85) !important;
    font-size: 11.5px !important;
  }
  .resume-sheet[data-template="slate"] .resume-contact-icon {
    color: #ffffff;
    opacity: 0.82;
  }
  .resume-sheet[data-template="slate"] .resume-body {
    display: contents;
  }
  .resume-sheet[data-template="slate"] .resume-col-side {
    grid-column: 1;
    grid-row: 3;
    background: #2d3138;
    color: rgba(255, 255, 255, 0.88);
    padding: 18px 22px 28px;
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .resume-sheet[data-template="slate"] .resume-col-side .resume-section {
    order: 0;
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="slate"] .resume-col-side h2 {
    color: #ffffff !important;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: none;
    border-bottom: 2px solid rgba(255, 255, 255, 0.45);
    padding-bottom: 5px;
    margin-bottom: 10px;
  }
  .resume-sheet[data-template="slate"] .resume-col-side .resume-section-skills ul {
    font-size: 11.5px;
    line-height: 1.5;
    padding-left: 0 !important;
    list-style: none;
    margin: 0;
  }
  .resume-sheet[data-template="slate"] .resume-col-side .resume-section-skills li {
    margin-bottom: 9px !important;
    color: rgba(255, 255, 255, 0.8);
  }
  .resume-sheet[data-template="slate"] .resume-col-side .resume-section-skills li strong {
    display: block;
    color: #ffffff;
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin-bottom: 2px;
  }
  .resume-sheet[data-template="slate"] .resume-col-main {
    grid-column: 2;
    grid-row: 1 / span 3;
    padding: 28px 30px;
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
  }
  .resume-sheet[data-template="slate"] .resume-col-main .resume-section {
    order: 0;
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="slate"] .resume-col-main h2 {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: none;
    color: #2d3138;
    border-bottom: 2px solid #2d3138;
    padding-bottom: 4px;
    margin-bottom: 10px;
  }

  /* --- Atelier: left-column Photo + Name + Contact + Skills, right-column main content, dark footer bar --- */
  .resume-sheet[data-template="atelier"] {
    padding: 0 !important;
    border-bottom: 10px solid #3a3a3a;
    display: grid;
    grid-template-columns: 260px 1fr;
    grid-template-rows: auto auto 1fr;
    align-items: start;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .resume-sheet[data-template="atelier"]:not(:has(.resume-photo-wrap)) {
    grid-template-rows: auto 1fr;
  }
  .resume-sheet[data-template="atelier"]:not(:has(.resume-photo-wrap)) .resume-header {
    grid-row: 1;
    padding-top: 28px !important;
  }
  .resume-sheet[data-template="atelier"]:not(:has(.resume-photo-wrap)) .resume-col-side {
    grid-row: 2;
  }
  .resume-sheet[data-template="atelier"]:not(:has(.resume-photo-wrap)) .resume-col-main {
    grid-row: 1 / span 2;
  }
  .resume-sheet[data-template="atelier"] .resume-photo-wrap {
    display: block;
    grid-column: 1;
    grid-row: 1;
    width: 100%;
    aspect-ratio: 1 / 1;
    background: var(--on-surface-muted);
    overflow: hidden;
    padding: 24px 24px 0;
  }
  .resume-sheet[data-template="atelier"] .resume-photo-wrap .resume-photo {
    border-radius: 2px;
  }
  .resume-sheet[data-template="atelier"] .resume-header {
    grid-column: 1;
    grid-row: 2;
    padding: 22px 24px 18px !important;
    margin-bottom: 0 !important;
    border-bottom: 1px solid var(--on-border);
    border-right: 1px solid var(--on-border);
  }
  .resume-sheet[data-template="atelier"] .resume-header h1 {
    font-size: 26px;
    font-weight: 800;
    letter-spacing: 0.05em;
    line-height: 1.08;
    text-transform: uppercase;
    color: var(--on-fg);
    margin: 0;
  }
  .resume-sheet[data-template="atelier"] .resume-header-role {
    font-size: 10.5px !important;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--on-fg-muted) !important;
    font-weight: 500 !important;
    margin-top: 8px !important;
  }
  .resume-sheet[data-template="atelier"] .resume-contact {
    flex-direction: column;
    align-items: flex-start;
    gap: 7px;
    margin-top: 14px !important;
    font-size: 11.5px !important;
  }
  .resume-sheet[data-template="atelier"] .resume-body {
    display: contents;
  }
  .resume-sheet[data-template="atelier"] .resume-col-side {
    grid-column: 1;
    grid-row: 3;
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
    padding: 18px 24px 28px;
    border-right: 1px solid var(--on-border);
  }
  .resume-sheet[data-template="atelier"] .resume-col-main {
    grid-column: 2;
    grid-row: 1 / span 3;
    display: flex;
    flex-direction: column;
    gap: 22px;
    min-width: 0;
    padding: 28px 30px;
  }
  .resume-sheet[data-template="atelier"] .resume-side-photo-wrap {
    display: none;
  }
  .resume-sheet[data-template="atelier"] .resume-section {
    order: 0;
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="atelier"] .resume-section h2 {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--on-fg);
    border-bottom: 1px solid var(--on-border);
    padding-bottom: 5px;
    margin-bottom: 12px;
  }
  .resume-sheet[data-template="atelier"] .resume-section-experience .on-stack {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .resume-sheet[data-template="atelier"] .resume-section-experience .resume-editable > div:first-child {
    margin-bottom: 5px;
  }
  .resume-sheet[data-template="atelier"] .resume-section-experience p {
    line-height: 1.52;
  }
  .resume-sheet[data-template="atelier"] .resume-section-skills ul {
    font-size: 12px;
    line-height: 1.5;
    padding-left: 0 !important;
    list-style: none;
    margin: 0;
  }
  .resume-sheet[data-template="atelier"] .resume-section-skills li {
    margin-bottom: 10px !important;
    color: var(--on-fg-muted);
  }
  .resume-sheet[data-template="atelier"] .resume-section-skills li strong {
    display: block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--on-fg);
    margin-bottom: 2px;
  }

  /* --- Metro Clean: bold left uppercase name, right icon stack, borderless 2-col --- */
  .resume-sheet[data-template="metro"] .resume-header {
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-areas:
      "name contact"
      "role contact"
      "note contact";
    column-gap: 36px;
    row-gap: 6px;
    align-items: start;
    border-bottom: 1px solid var(--on-border);
    padding-bottom: 18px !important;
    margin-bottom: 22px !important;
  }
  .resume-sheet[data-template="metro"] .resume-header h1 {
    grid-area: name;
    font-size: 30px;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    line-height: 1;
    margin: 0 !important;
  }
  .resume-sheet[data-template="metro"] .resume-header-role {
    grid-area: role;
    font-size: 12.5px !important;
    font-weight: 500 !important;
    color: var(--on-fg-muted) !important;
  }
  .resume-sheet[data-template="metro"] .resume-header-note {
    grid-area: note;
    font-size: 11.5px;
  }
  .resume-sheet[data-template="metro"] .resume-header > div.resume-contact {
    grid-area: contact;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    align-self: start;
    gap: 7px;
    text-align: right;
    font-size: 12px !important;
    line-height: 1.25;
    margin-top: 0 !important;
  }
  .resume-sheet[data-template="metro"] .resume-contact-item {
    flex-direction: row-reverse;
    gap: 8px;
  }
  .resume-sheet[data-template="metro"] .resume-body {
    display: grid;
    grid-template-columns: 245px 1fr;
    gap: 32px;
    align-items: start;
  }
  .resume-sheet[data-template="metro"] .resume-col-side {
    display: flex;
    flex-direction: column;
    gap: 20px;
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
  }
  .resume-sheet[data-template="metro"] .resume-col-main {
    display: flex;
    flex-direction: column;
    gap: 20px;
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
  }
  .resume-sheet[data-template="metro"] .resume-side-photo-wrap {
    display: block;
    width: 100%;
    aspect-ratio: 1 / 1;
    border-radius: 4px;
    overflow: hidden;
    background: var(--on-surface-muted);
    margin-bottom: 4px;
  }
  .resume-sheet[data-template="metro"] .resume-section {
    order: 0;
    margin-bottom: 0 !important;
  }
  .resume-sheet[data-template="metro"] .resume-section h2 {
    font-size: 11.5px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--on-fg);
    border-bottom: 1.5px solid var(--on-fg);
    padding-bottom: 5px;
    margin-bottom: 10px;
  }
  .resume-sheet[data-template="metro"] .resume-section-skills ul {
    font-size: 12px;
    line-height: 1.55;
    padding-left: 0 !important;
    list-style: none;
    margin: 0;
  }
  .resume-sheet[data-template="metro"] .resume-section-skills li {
    margin-bottom: 9px !important;
    color: var(--on-fg-muted);
  }
  .resume-sheet[data-template="metro"] .resume-section-skills li strong {
    display: block;
    font-size: 10.5px;
    font-weight: 700;
    color: var(--on-fg);
    margin-bottom: 2px;
  }

  @media print {
    /* Preserve the exact 2-column Modern, Split, Editorial, Slate, Atelier, and Metro layouts in print */
    .resume-sheet[data-template="modern"] .resume-body,
    .resume-sheet[data-template="editorial"] .resume-body,
    .resume-sheet[data-template="metro"] .resume-body {
      display: grid;
      grid-template-columns: 195px 1fr;
      gap: 18px;
      align-items: start;
    }
    .resume-sheet[data-template="slate"] {
      page: slate;
      grid-template-columns: 205px 1fr;
      border-radius: 0 !important;
      overflow: visible !important;
    }
    .resume-sheet[data-template="slate"]::before {
      content: "";
      position: fixed;
      top: 0;
      left: 0;
      bottom: 0;
      width: 205px;
      background: #2d3138;
      z-index: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .resume-sheet[data-template="slate"] .resume-photo-wrap,
    .resume-sheet[data-template="slate"] .resume-header,
    .resume-sheet[data-template="slate"] .resume-col-side,
    .resume-sheet[data-template="slate"] .resume-col-main {
      position: relative;
      z-index: 1;
    }
    .resume-sheet[data-template="slate"] .resume-col-main {
      padding: 12mm 12mm 12mm 10mm;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
    }
    .resume-sheet[data-template="slate"] .resume-col-side {
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
    }
    .resume-sheet[data-template="slate"] .resume-section-projects,
    .resume-sheet[data-template="slate"] .resume-section-certifications {
      padding-top: 10mm;
    }
    .resume-sheet[data-template="atelier"] {
      page: slate;
      grid-template-columns: 205px 1fr;
      border-radius: 0 !important;
    }
    .resume-sheet[data-template="atelier"] .resume-col-main {
      padding: 12mm 12mm 12mm 10mm;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
    }
    .resume-sheet[data-template="atelier"] .resume-col-side {
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
    }
    .resume-sheet[data-template="sidebar-right"] .resume-body {
      display: grid;
      grid-template-columns: 1fr 195px;
      gap: 18px;
      align-items: start;
    }
    .resume-sheet[data-template="modern"] .resume-col-side,
    .resume-sheet[data-template="editorial"] .resume-col-side,
    .resume-sheet[data-template="atelier"] .resume-col-side,
    .resume-sheet[data-template="metro"] .resume-col-side {
      padding-right: 14px;
      gap: 12px;
    }
    .resume-sheet[data-template="sidebar-right"] .resume-col-side {
      padding: 10px 12px;
      gap: 12px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .resume-sheet[data-template="modern"] .resume-col-main,
    .resume-sheet[data-template="editorial"] .resume-col-main,
    .resume-sheet[data-template="atelier"] .resume-col-main,
    .resume-sheet[data-template="metro"] .resume-col-main,
    .resume-sheet[data-template="sidebar-right"] .resume-col-main {
      gap: 12px;
    }
    .resume-sheet[data-template="modern"],
    .resume-sheet[data-template="editorial"],
    .resume-sheet[data-template="atelier"],
    .resume-sheet[data-template="metro"],
    .resume-sheet[data-template="slate"],
    .resume-sheet[data-template="sidebar-right"] {
      font-size: 9.5pt;
    }
    .resume-sheet[data-template="modern"] .resume-section p,
    .resume-sheet[data-template="modern"] .resume-section li,
    .resume-sheet[data-template="editorial"] .resume-section p,
    .resume-sheet[data-template="editorial"] .resume-section li,
    .resume-sheet[data-template="atelier"] .resume-section p,
    .resume-sheet[data-template="atelier"] .resume-section li,
    .resume-sheet[data-template="metro"] .resume-section p,
    .resume-sheet[data-template="metro"] .resume-section li,
    .resume-sheet[data-template="slate"] .resume-section p,
    .resume-sheet[data-template="slate"] .resume-section li,
    .resume-sheet[data-template="sidebar-right"] .resume-section p,
    .resume-sheet[data-template="sidebar-right"] .resume-section li {
      font-size: 9.2pt !important;
      line-height: 1.38 !important;
    }
    .resume-sheet[data-template="modern"] .resume-section-skills ul,
    .resume-sheet[data-template="editorial"] .resume-section-skills ul,
    .resume-sheet[data-template="atelier"] .resume-section-skills ul,
    .resume-sheet[data-template="metro"] .resume-section-skills ul,
    .resume-sheet[data-template="slate"] .resume-section-skills ul,
    .resume-sheet[data-template="sidebar-right"] .resume-section-skills ul {
      font-size: 8.6pt;
      line-height: 1.38;
    }
    .resume-sheet[data-template="modern"] .resume-section-skills ul,
    .resume-sheet[data-template="sidebar-right"] .resume-section-skills ul {
      padding-left: 14px;
    }
  }
</style>
