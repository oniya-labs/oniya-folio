<script module>
  // Persists across tab switches within the same SPA session, but resets on page reload
  const sessionEnhancedMap = {};
  const sessionUndoMap = {};
</script>

<script>
  import { tick } from "svelte";
  import { oniyaDropzone } from "@oniya-labs/ui/svelte";
  import { extractTextFromFile, formatSkillLabel, parseResumeText } from "../lib/parser.js";
  import { enhanceWithMink, MINK_FLAVORS, minkDisplayName } from "../lib/minkAi.js";

  let { profile = $bindable(), onSaveProfile, aiSettings = { tierId: "mink-1.5b", backend: "gpu" } } = $props();
  let rawDraft = $state("");
  let showPaste = $state(false);

  function notifyStatus(msg, variant) {
    if (!msg) return;
    window.Oniya?.toast(msg, variant ? { variant } : 3000);
  }

  let enhancingKey = $state("");
  let customInstruction = $state("");
  let enhanceFlavors = $state([]);
  let enhanceMode = $state("polish");
  let minSentences = $state(0);
  let enhancedMap = $state({ ...sessionEnhancedMap });
  let undoMap = $state({ ...sessionUndoMap });
  let enhanceErrorKey = $state("");
  let enhanceErrorMsg = $state("");
  let enhanceElapsed = $state(0);
  let enhanceStatus = $state(null);
  let enhanceCtrl = null;
  let enhanceTimer = null;

  function stopEnhance() {
    try { enhanceCtrl?.abort(); } catch {}
    enhanceCtrl = null;
    if (enhanceTimer) { clearInterval(enhanceTimer); enhanceTimer = null; }
    enhancingKey = "";
    enhanceStatus = null;
  }

  let photoInputEl = $state(null);

  function handlePhotoUpload(e) {
    const file = e.currentTarget?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 480;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
        profile = { ...profile, photo: dataUrl };
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
    e.currentTarget.value = "";
  }

  let pendingEnhance = $state(null);
  let enhanceDialogEl = $state(null);
  let enhanceInputEl = $state(null);

  async function openEnhanceModal(key, sectionType, sectionData, applyResult) {
    if (enhancingKey) return;
    pendingEnhance = { key, sectionType, sectionData, applyResult };
    if (!enhanceDialogEl?.open) enhanceDialogEl?.showModal();
    await tick();
    enhanceInputEl?.focus();
  }

  function closeEnhanceModal() {
    if (enhanceDialogEl?.open) enhanceDialogEl.close();
    pendingEnhance = null;
  }

  function submitEnhanceModal() {
    const task = pendingEnhance;
    closeEnhanceModal();
    if (task) {
      runEnhance(task.key, task.sectionType, task.sectionData, task.applyResult);
    }
  }

  async function runEnhance(key, sectionType, sectionData, applyResult) {
    if (enhancingKey) return;
    enhancingKey = key;
    enhanceErrorKey = "";
    enhanceErrorMsg = "";
    enhanceElapsed = 0;
    enhanceStatus = { stage: "loading", label: `Preparing ${minkDisplayName(aiSettings?.tierId)}...` };
    enhanceCtrl = new AbortController();
    enhanceTimer = setInterval(() => { enhanceElapsed += 1; }, 1000);
    try {
      const enhanced = await enhanceWithMink({
        sectionType,
        sectionData,
        profile,
        jd: null,
        experienceFormat: "bullets",
        customInstruction,
        flavor: enhanceFlavors,
        completeRewrite: enhanceMode === "rewrite",
        enhanceMode,
        minSentences: sectionType === "summary" ? minSentences : 0,
        tone: aiSettings?.tone || "executive",
        tierId: aiSettings?.tierId || "mink-1.5b",
        backendPref: aiSettings?.backend || "gpu",
        signal: enhanceCtrl.signal,
        onProgress: (p) => {
          enhanceStatus = p;
        },
      });
      if (enhanced && (!Array.isArray(enhanced) || enhanced.length > 0)) {
        const snapshot =
          sectionType === "summary"
            ? { kind: "summary", value: profile.summary }
            : sectionType === "headline"
              ? { kind: "headline", value: profile.headline }
              : sectionType === "exp"
                ? { kind: "exp", id: sectionData?.id, value: [...(sectionData?.bullets || [])] }
                : sectionType === "proj" && key.startsWith("exp-note-")
                  ? { kind: "exp-note", id: sectionData?.id, value: sectionData?.description || "" }
                  : sectionType === "proj"
                    ? { kind: "proj", id: sectionData?.id, value: sectionData?.description || "" }
                    : null;
        if (snapshot) {
          sessionUndoMap[key] = snapshot;
          undoMap = { ...sessionUndoMap };
        }
        applyResult(enhanced);
        onSaveProfile?.(profile);
        sessionEnhancedMap[key] = true;
        enhancedMap = { ...sessionEnhancedMap };
      } else {
        enhanceErrorKey = key;
        enhanceErrorMsg = "Mink returned an empty response — please try again.";
      }
    } catch (e) {
      if (e?.name !== "AbortError") {
        console.error("[ProfileView] Mink enhance failed:", e);
        enhanceErrorKey = key;
        enhanceErrorMsg = `Mink error: ${e?.message || e}`;
      }
    } finally {
      stopEnhance();
    }
  }

  function undoEnhance(key) {
    const snap = sessionUndoMap[key];
    if (!snap) return;
    if (snap.kind === "summary") {
      profile.summary = snap.value;
    } else if (snap.kind === "headline") {
      profile.headline = snap.value;
    } else if (snap.kind === "exp") {
      const job = (profile.experience || []).find((j) => j.id === snap.id);
      if (job) job.bullets = [...snap.value];
    } else if (snap.kind === "exp-note") {
      const job = (profile.experience || []).find((j) => j.id === snap.id);
      if (job) job.note = snap.value;
    } else if (snap.kind === "proj") {
      const proj = (profile.projects || []).find((p) => p.id === snap.id);
      if (proj) proj.description = snap.value;
    }
    delete sessionUndoMap[key];
    delete sessionEnhancedMap[key];
    undoMap = { ...sessionUndoMap };
    enhancedMap = { ...sessionEnhancedMap };
    onSaveProfile?.(profile);
    notifyStatus("Restored previous text");
  }

  function autoGrow(node, _value) {
    const resize = () => {
      node.style.height = "auto";
      node.style.height = `${Math.max(96, node.scrollHeight)}px`;
    };
    resize();
    node.addEventListener("input", resize);
    return {
      update() {
        resize();
      },
      destroy() {
        node.removeEventListener("input", resize);
      },
    };
  }

  function dropzone(node, opts) {
    return oniyaDropzone(node, opts);
  }

  async function handleFiles(files) {
    const file = files?.[0];
    if (!file) return;
    notifyStatus(`Parsing ${file.name}...`);
    try {
      const txt = await extractTextFromFile(file);
      profile = parseResumeText(txt);
      onSaveProfile?.(profile);
      notifyStatus(
        `Populated profile from ${file.name} (${profile.skills.length} skills, ${profile.experience.length} roles, ${profile.education.length} education).`,
        "success"
      );
    } catch (e) {
      notifyStatus(`Could not parse ${file.name}: ${e?.message || "unsupported format"}`, "danger");
    }
  }

  function handlePasteImport() {
    if (!rawDraft.trim()) return;
    profile = parseResumeText(rawDraft);
    onSaveProfile?.(profile);
    showPaste = false;
    notifyStatus(
      `Populated profile from pasted resume (${profile.skills.length} skills, ${profile.experience.length} roles).`,
      "success"
    );
  }

  const ADD_MODAL_META = {
    skill: {
      title: "Add Skill",
      subtitle: "Add technical or domain skills to your Master Profile.",
      icon: "on-icon-tag",
      submitLabel: "Add Skill",
      label: "Skill Name",
      placeholder: "e.g. TypeScript, GraphQL, System Design",
      hint: "Tip: Separate multiple skills with commas.",
      field: "skills",
    },
    certification: {
      title: "Add Certification",
      subtitle: "Include licenses, cloud certifications, or credentials.",
      icon: "on-icon-award",
      submitLabel: "Add Certification",
      label: "Certification Name",
      placeholder: "e.g. AWS Solutions Architect, PMP",
      hint: "Tip: Separate multiple certifications with commas.",
      field: "certifications",
    },
    language: {
      title: "Add Language",
      subtitle: "List languages and optional proficiency levels.",
      icon: "on-icon-globe",
      submitLabel: "Add Language",
      label: "Language",
      placeholder: "e.g. English (Native), French (B2)",
      hint: "Tip: Separate multiple languages with commas.",
      field: "languages",
    },
    role: {
      title: "Add Experience Role",
      subtitle: "Add a work history entry to your Master Profile.",
      icon: "on-icon-briefcase",
      submitLabel: "Add Role",
    },
    education: {
      title: "Add Education",
      subtitle: "Add a degree, bootcamp, or academic program.",
      icon: "on-icon-book-open",
      submitLabel: "Add Education",
    },
    project: {
      title: "Add Project",
      subtitle: "Highlight a portfolio project or key initiative.",
      icon: "on-icon-folder",
      submitLabel: "Add Project",
    },
  };

  let addModalKind = $state(null);
  let addModalValue = $state("");
  let draftRole = $state({ title: "", company: "", period: "", bullets: "", note: "" });
  let draftEdu = $state({ degree: "", school: "", period: "" });
  let draftProj = $state({ name: "", group: "Selected Projects", description: "" });
  let addDialogEl = $state(null);
  let addInputEl = $state(null);

  async function openAddModal(kind) {
    addModalKind = kind;
    addModalValue = "";
    draftRole = { title: "", company: "", period: "", bullets: "", note: "" };
    draftEdu = { degree: "", school: "", period: "" };
    draftProj = { name: "", group: "Selected Projects", description: "" };
    addDialogEl?.showModal();
    await tick();
    addInputEl?.focus();
  }

  function closeAddModal() {
    addDialogEl?.close();
    addModalKind = null;
    addModalValue = "";
  }

  function submitAddModal() {
    if (!addModalKind) return;
    if (addModalKind === "role") {
      if (!draftRole.title.trim() && !draftRole.company.trim()) return;
      const bullets = draftRole.bullets.split("\n").map((s) => s.trim()).filter(Boolean);
      profile = {
        ...profile,
        experience: [
          ...profile.experience,
          { id: `exp-${Date.now()}`, title: draftRole.title.trim(), company: draftRole.company.trim(), period: draftRole.period.trim(), bullets, note: draftRole.note.trim() },
        ],
      };
      onSaveProfile?.(profile);
      closeAddModal();
      return;
    }
    if (addModalKind === "education") {
      if (!draftEdu.degree.trim() && !draftEdu.school.trim()) return;
      profile = {
        ...profile,
        education: [
          ...profile.education,
          { id: `edu-${Date.now()}`, degree: draftEdu.degree.trim(), school: draftEdu.school.trim(), period: draftEdu.period.trim() },
        ],
      };
      onSaveProfile?.(profile);
      closeAddModal();
      return;
    }
    if (addModalKind === "project") {
      if (!draftProj.name.trim() && !draftProj.description.trim()) return;
      profile = {
        ...profile,
        projects: [
          ...(profile.projects || []),
          { id: `proj-${Date.now()}`, group: draftProj.group.trim() || "Selected Projects", name: draftProj.name.trim(), description: draftProj.description.trim() },
        ],
      };
      onSaveProfile?.(profile);
      closeAddModal();
      return;
    }
    const meta = ADD_MODAL_META[addModalKind];
    if (!meta?.field) return;
    const entries = addModalValue
      .split(",")
      .map((s) => (addModalKind === "skill" ? formatSkillLabel(s) : s.trim()))
      .filter(Boolean);
    if (!entries.length) return;
    const existing = profile[meta.field] || [];
    const seen = new Set(existing.map((x) => x.toLowerCase()));
    const added = entries.filter((x) => {
      const k = x.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (added.length) {
      profile = { ...profile, [meta.field]: [...existing, ...added] };
      onSaveProfile?.(profile);
    }
    closeAddModal();
  }

  function removeSkill(sk) {
    profile = { ...profile, skills: profile.skills.filter((x) => x !== sk) };
    onSaveProfile?.(profile);
  }

  function removeExperience(id) {
    profile = { ...profile, experience: profile.experience.filter((e) => e.id !== id) };
    onSaveProfile?.(profile);
  }

  function removeEducation(id) {
    profile = { ...profile, education: profile.education.filter((e) => e.id !== id) };
    onSaveProfile?.(profile);
  }

  function moveProject(idx, delta) {
    const list = [...(profile.projects || [])];
    const target = idx + delta;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    profile = { ...profile, projects: list };
    onSaveProfile?.(profile);
  }

  function removeProject(id) {
    profile = { ...profile, projects: (profile.projects || []).filter((p) => p.id !== id) };
    onSaveProfile?.(profile);
  }

  function removeCertification(cert) {
    profile = { ...profile, certifications: (profile.certifications || []).filter((c) => c !== cert) };
    onSaveProfile?.(profile);
  }

  function removeLanguage(lang) {
    profile = { ...profile, languages: (profile.languages || []).filter((l) => l !== lang) };
    onSaveProfile?.(profile);
  }
</script>

<div class="on-stack">
  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
      <div>
        <h2 class="on-card-title">Drop Resume to Populate Master Profile</h2>
        <p class="on-card-desc">
          Supports <code>.pdf</code>, <code>.txt</code>, <code>.md</code>, or <code>.json</code>. Parsed locally on-device.
        </p>
      </div>
      <div class="on-row">
        <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => (showPaste = !showPaste)}>
          <i class="on-icon on-icon-file-text" style="--on-icon-size:14px" aria-hidden="true"></i>
          {showPaste ? "Hide Paste" : "Paste Resume Text"}
        </button>
        <button class="on-btn" data-variant="primary" data-size="sm" type="button" onclick={() => { onSaveProfile?.(profile); notifyStatus("Master profile saved locally.", "success"); }}>
          <i class="on-icon on-icon-check" style="--on-icon-size:14px" aria-hidden="true"></i>
          Save Profile
        </button>
      </div>
    </div>

    <label
      class="on-dropzone"
      style="margin-top:14px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:24px;border:1.5px dashed var(--on-border);border-radius:10px;text-align:center"
      {@attach (el) => { const act = dropzone(el, { onFiles: handleFiles }); return () => act?.destroy?.(); }}
    >
      <input
        type="file"
        accept=".pdf,.txt,.md,.json"
        style="display:none"
        onchange={(e) => handleFiles(Array.from(e.currentTarget.files || []))}
      />
      <i class="on-icon on-icon-upload" style="--on-icon-size:22px;color:var(--on-accent)" aria-hidden="true"></i>
      <strong style="font-size:13.5px">Drop your resume here or click to browse</strong>
      <span style="font-size:12px;color:var(--on-fg-muted)">Reads and populates name, contact, summary, skills, experience, and education</span>
    </label>

    {#if showPaste}
      <div class="on-stack" style="margin-top:12px;gap:8px">
        <textarea
          class="on-textarea"
          rows="6"
          bind:value={rawDraft}
          placeholder="Paste your full resume text here..."
        ></textarea>
        <div style="display:flex;justify-content:flex-end">
          <button class="on-btn" data-variant="primary" data-size="sm" type="button" onclick={handlePasteImport}>
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
            Parse &amp; Populate
          </button>
        </div>
      </div>
    {/if}
  </div>

  <div class="on-card">
    <h3 class="on-card-title" style="margin-bottom:12px">Profile &amp; Summary</h3>
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--on-border)">
      <div style="width:56px;height:56px;border-radius:10px;overflow:hidden;border:1px solid var(--on-border);background:var(--on-surface-muted);display:flex;align-items:center;justify-content:center;flex-shrink:0">
        {#if profile.photo}
          <img src={profile.photo} alt={profile.name || "Profile photo"} style="width:100%;height:100%;object-fit:cover" />
        {:else}
          <i class="on-icon on-icon-user" style="--on-icon-size:22px;color:var(--on-fg-muted)" aria-hidden="true"></i>
        {/if}
      </div>
      <div style="display:flex;flex-direction:column;gap:4px">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <input
            type="file"
            accept="image/*"
            bind:this={photoInputEl}
            onchange={handlePhotoUpload}
            style="display:none"
          />
          <button type="button" class="on-btn" data-variant="outline" data-size="sm" onclick={() => photoInputEl?.click()}>
            <i class="on-icon on-icon-upload" style="--on-icon-size:13px" aria-hidden="true"></i>
            {profile.photo ? "Change Photo" : "Upload Photo"}
          </button>
          {#if profile.photo}
            <button
              type="button"
              class="on-btn"
              data-variant="ghost"
              data-size="sm"
              style="color:var(--on-danger,#dc2626)"
              onclick={() => (profile = { ...profile, photo: "" })}
            >
              Remove
            </button>
          {/if}
        </div>
        <span style="font-size:12px;color:var(--on-fg-muted)">Optional — shown on Slate Sidebar, Atelier &amp; Metro Clean templates.</span>
      </div>
    </div>
    <div class="on-grid-2">
      <div class="on-field">
        <label class="on-label" for="p-name">Full Name</label>
        <input id="p-name" class="on-input" bind:value={profile.name} placeholder="Your full name" />
      </div>
      <div class="on-field">
        <label class="on-label" for="p-head">Headline / Current Role</label>
        <div style="position:relative;display:flex;align-items:center">
          <input
            id="p-head"
            class={["on-input", enhancingKey === "headline" && "mink-field-active"]}
            style="width:100%;padding-right:38px"
            bind:value={profile.headline}
            placeholder="e.g. Senior Full-Stack Engineer"
          />
          <button
            type="button"
            class="on-btn"
            data-variant="ghost"
            data-size="sm"
            title="Enhance Headline with Mink"
            aria-label="Enhance Headline with Mink"
            disabled={Boolean(enhancingKey)}
            style="position:absolute;right:4px;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
            onclick={() =>
              openEnhanceModal("headline", "headline", { headline: profile.headline }, (text) => {
                profile = { ...profile, headline: text };
              })}
          >
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
          </button>
        </div>
      </div>
      <div class="on-field">
        <label class="on-label" for="p-email">Email</label>
        <input id="p-email" class="on-input" bind:value={profile.email} placeholder="you@example.com" />
      </div>
      <div class="on-field">
        <label class="on-label" for="p-phone">Phone / Location</label>
        <input id="p-phone" class="on-input" bind:value={profile.phone} placeholder="City, Country or phone" />
      </div>
    </div>
    <div class="on-field" style="margin-top:12px">
      <label class="on-label" for="p-note">Note <span style="font-weight:400;color:var(--on-fg-muted)">(optional — shown in resume header)</span></label>
      <input id="p-note" class="on-input" bind:value={profile.note} placeholder="e.g. Open to remote / relocation · Available immediately · Visa sponsorship not required" />
    </div>
    <div class="on-field" style="margin-top:12px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
        <label class="on-label" for="p-sum" style="margin:0">Summary</label>
        {#if enhancedMap["summary"]}
          <span class="on-badge" style="font-size:11px;display:inline-flex;align-items:center;gap:4px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Updated <i class="on-icon on-icon-check" style="--on-icon-size:12px" aria-hidden="true"></i></span>
          {#if undoMap["summary"]}
            <button
              type="button"
              class="on-badge"
              style="font-size:11px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;background:color-mix(in srgb, var(--on-danger,#dc2626) 8%, transparent);color:var(--on-danger,#dc2626);border-color:color-mix(in srgb, var(--on-danger,#dc2626) 35%, var(--on-border))"
              title="Click to undo this AI update"
              onclick={() => undoEnhance("summary")}
            >
              Undo
            </button>
          {/if}
        {/if}
      </div>
      <div style="position:relative">
        <textarea
          id="p-sum"
          class={["on-textarea", "mink-autogrow", enhancingKey === "summary" && "mink-field-active"]}
          style="width:100%;padding-right:44px"
          rows="4"
          {@attach (el) => { const act = autoGrow(el, profile.summary); return () => act?.destroy?.(); }}
          bind:value={profile.summary}
          placeholder="Brief overview of your experience and strengths..."
        ></textarea>
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          title={enhancingKey === "summary" ? "Enhancing..." : "Enhance Summary with Mink"}
          aria-label="Enhance Summary with Mink"
          disabled={Boolean(enhancingKey)}
          style="position:absolute;right:14px;top:6px;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
          onclick={() =>
            openEnhanceModal("summary", "summary", { summary: profile.summary, masterSummary: profile.summary }, (text) => {
              profile = { ...profile, summary: text };
            })}
        >
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
        </button>
      </div>
      {#if enhanceErrorKey === "summary" && enhanceErrorMsg}
        <p style="margin:6px 0 0;font-size:12px;color:var(--on-danger,#dc2626)">{enhanceErrorMsg}</p>
      {/if}
    </div>
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px">
      <h3 class="on-card-title">Skills ({profile.skills.length})</h3>
      <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => openAddModal("skill")}>
        <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
        Add Skill
      </button>
    </div>
    {#if profile.skills.length}
      <div class="on-row">
        {#each profile.skills as sk}
          <span class="on-badge">
            {formatSkillLabel(sk)}
            <button
              type="button"
              aria-label={`Remove ${sk}`}
              style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;line-height:1;display:inline-flex;align-items:center"
              onclick={() => removeSkill(sk)}
            ><i class="on-icon on-icon-x" style="--on-icon-size:12px" aria-hidden="true"></i></button>
          </span>
        {/each}
      </div>
    {:else}
      <p class="on-card-desc">No skills yet — drop your resume above or add skills manually.</p>
    {/if}
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
      <h3 class="on-card-title">Experience ({profile.experience.length})</h3>
      <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => openAddModal("role")}>
        <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
        Add Role
      </button>
    </div>
    {#if profile.experience.length}
      <div class="on-stack">
        {#each profile.experience as job, idx}
          <div class="on-card" style="padding:12px">
            <div style="display:grid;grid-template-columns:1fr 1fr 160px auto;gap:8px;align-items:end">
              <div class="on-field"><label class="on-label" for={`exp-t-${idx}`}>Title</label><input id={`exp-t-${idx}`} class="on-input" bind:value={job.title} placeholder="Role title" /></div>
              <div class="on-field"><label class="on-label" for={`exp-c-${idx}`}>Company</label><input id={`exp-c-${idx}`} class="on-input" bind:value={job.company} placeholder="Company name" /></div>
              <div class="on-field"><label class="on-label" for={`exp-p-${idx}`}>Period</label><input id={`exp-p-${idx}`} class="on-input" bind:value={job.period} placeholder="2022 – Present" /></div>
              <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => removeExperience(job.id)} title="Remove role">
                <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
                Remove
              </button>
            </div>
            <div class="on-field" style="margin-top:8px">
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
                <label class="on-label" for={`exp-b-${idx}`} style="margin:0">Bullets (one per line)</label>
                {#if enhancedMap[`exp-${job.id}`]}
                  <span class="on-badge" style="font-size:11px;display:inline-flex;align-items:center;gap:4px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Updated <i class="on-icon on-icon-check" style="--on-icon-size:12px" aria-hidden="true"></i></span>
                  {#if undoMap[`exp-${job.id}`]}
                    <button
                      type="button"
                      class="on-badge"
                      style="font-size:11px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;background:color-mix(in srgb, var(--on-danger,#dc2626) 8%, transparent);color:var(--on-danger,#dc2626);border-color:color-mix(in srgb, var(--on-danger,#dc2626) 35%, var(--on-border))"
                      title="Click to undo this AI update"
                      onclick={() => undoEnhance(`exp-${job.id}`)}
                    >
                      Undo
                    </button>
                  {/if}
                {/if}
              </div>
              <div style="position:relative">
                <textarea
                  id={`exp-b-${idx}`}
                  class={["on-textarea", enhancingKey === `exp-${job.id}` && "mink-field-active"]}
                  style="width:100%;padding-right:44px"
                  rows="3"
                  value={job.bullets.join("\n")}
                  oninput={(e) => (job.bullets = e.currentTarget.value.split("\n").map((s) => s.trim()).filter(Boolean))}
                ></textarea>
                <button
                  type="button"
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  title={enhancingKey === `exp-${job.id}` ? "Enhancing..." : "Enhance Bullets with Mink"}
                  aria-label="Enhance Bullets with Mink"
                  disabled={Boolean(enhancingKey)}
                  style="position:absolute;right:14px;top:6px;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
                  onclick={() =>
                    openEnhanceModal(
                      `exp-${job.id}`,
                      "exp",
                      { title: job.title, company: job.company, bullets: job.bullets },
                      (text) => {
                        const rawLines = Array.isArray(text) ? text : String(text || "").split("\n");
                        const nextBullets = rawLines
                          .map((s) => String(s).replace(/^[-•*]\s*/, "").trim())
                          .filter(Boolean);
                        if (nextBullets.length) {
                          profile = {
                            ...profile,
                            experience: profile.experience.map((item, i) =>
                              i === idx ? { ...item, bullets: nextBullets } : item
                            ),
                          };
                        }
                      }
                    )}
                >
                  <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
                </button>
              </div>
              {#if enhanceErrorKey === `exp-${job.id}` && enhanceErrorMsg}
                <p style="margin:6px 0 0;font-size:12px;color:var(--on-danger,#dc2626)">{enhanceErrorMsg}</p>
              {/if}
            </div>
            <div class="on-field" style="margin-top:8px">
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
                <label class="on-label" for={`exp-n-${idx}`} style="margin:0">Note (optional)</label>
                {#if enhancedMap[`exp-note-${job.id}`]}
                  <span class="on-badge" style="font-size:11px;display:inline-flex;align-items:center;gap:4px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Updated <i class="on-icon on-icon-check" style="--on-icon-size:12px" aria-hidden="true"></i></span>
                  {#if undoMap[`exp-note-${job.id}`]}
                    <button
                      type="button"
                      class="on-badge"
                      style="font-size:11px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;background:color-mix(in srgb, var(--on-danger,#dc2626) 8%, transparent);color:var(--on-danger,#dc2626);border-color:color-mix(in srgb, var(--on-danger,#dc2626) 35%, var(--on-border))"
                      title="Click to undo this AI update"
                      onclick={() => undoEnhance(`exp-note-${job.id}`)}
                    >
                      Undo
                    </button>
                  {/if}
                {/if}
              </div>
              <div style="position:relative">
                <textarea
                  id={`exp-n-${idx}`}
                  class={["on-textarea", enhancingKey === `exp-note-${job.id}` && "mink-field-active"]}
                  style="width:100%;padding-right:44px"
                  rows="2"
                  bind:value={job.note}
                  placeholder="Optional paragraph shown below the bullet points without a bullet..."
                ></textarea>
                <button
                  type="button"
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  title={enhancingKey === `exp-note-${job.id}` ? "Enhancing..." : "Enhance Note with Mink"}
                  aria-label="Enhance Note with Mink"
                  disabled={Boolean(enhancingKey)}
                  style="position:absolute;right:14px;top:6px;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
                  onclick={() =>
                    openEnhanceModal(
                      `exp-note-${job.id}`,
                      "proj",
                      { id: job.id, name: `${job.title || "Role"}${job.company ? ` at ${job.company}` : ""}`, description: job.note || "" },
                      (text) => {
                        const nextNote = Array.isArray(text) ? text.join(" ") : String(text || "").trim();
                        if (nextNote) {
                          profile = {
                            ...profile,
                            experience: profile.experience.map((item, i) =>
                              i === idx ? { ...item, note: nextNote } : item
                            ),
                          };
                        }
                      }
                    )}
                >
                  <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
                </button>
              </div>
              {#if enhanceErrorKey === `exp-note-${job.id}` && enhanceErrorMsg}
                <p style="margin:6px 0 0;font-size:12px;color:var(--on-danger,#dc2626)">{enhanceErrorMsg}</p>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <p class="on-card-desc">No experience roles added yet.</p>
    {/if}
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
      <h3 class="on-card-title">Education ({profile.education.length})</h3>
      <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => openAddModal("education")}>
        <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
        Add Education
      </button>
    </div>
    {#if profile.education.length}
      <div class="on-stack">
        {#each profile.education as ed, idx}
          <div style="display:grid;grid-template-columns:1.2fr 1fr 130px auto;gap:8px;align-items:end">
            <div class="on-field"><label class="on-label" for={`edu-d-${idx}`}>Degree</label><input id={`edu-d-${idx}`} class="on-input" bind:value={ed.degree} placeholder="Degree / Program" /></div>
            <div class="on-field"><label class="on-label" for={`edu-s-${idx}`}>School</label><input id={`edu-s-${idx}`} class="on-input" bind:value={ed.school} placeholder="University / School" /></div>
            <div class="on-field"><label class="on-label" for={`edu-p-${idx}`}>Year</label><input id={`edu-p-${idx}`} class="on-input" bind:value={ed.period} placeholder="2021" /></div>
            <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => removeEducation(ed.id)} title="Remove education">
              <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
              Remove
            </button>
          </div>
        {/each}
      </div>
    {:else}
      <p class="on-card-desc">No education entries added yet.</p>
    {/if}
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
      <h3 class="on-card-title">Portfolio &amp; Selected Projects ({(profile.projects || []).length})</h3>
      <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => openAddModal("project")}>
        <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
        Add Project
      </button>
    </div>
    {#if profile.projects?.length}
      <div class="on-stack">
        {#each profile.projects as proj, idx (proj.id || idx)}
          <div class="on-card" style="padding:12px">
            <div style="display:grid;grid-template-columns:1fr 220px auto;gap:8px;align-items:end">
              <div class="on-field">
                <label class="on-label" for={`proj-n-${idx}`}>Project Name</label>
                <input id={`proj-n-${idx}`} class="on-input" bind:value={proj.name} placeholder="Project or portfolio title" />
              </div>
              <div class="on-field">
                <label class="on-label" for={`proj-g-${idx}`}>Section / Group</label>
                <input id={`proj-g-${idx}`} class="on-input" bind:value={proj.group} placeholder="Selected Projects" />
              </div>
              <div style="display:flex;align-items:center;gap:4px">
                <button
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  type="button"
                  disabled={idx === 0}
                  onclick={() => moveProject(idx, -1)}
                  title="Move up"
                  aria-label="Move project up"
                >
                  ↑
                </button>
                <button
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  type="button"
                  disabled={idx === profile.projects.length - 1}
                  onclick={() => moveProject(idx, 1)}
                  title="Move down"
                  aria-label="Move project down"
                >
                  ↓
                </button>
                <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => removeProject(proj.id)} title="Remove project">
                  <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
                  Remove
                </button>
              </div>
            </div>
            <div class="on-field" style="margin-top:8px">
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
                <label class="on-label" for={`proj-d-${idx}`} style="margin:0">Description</label>
                {#if enhancedMap[`proj-${proj.id}`]}
                  <span class="on-badge" style="font-size:11px;display:inline-flex;align-items:center;gap:4px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Updated <i class="on-icon on-icon-check" style="--on-icon-size:12px" aria-hidden="true"></i></span>
                  {#if undoMap[`proj-${proj.id}`]}
                    <button
                      type="button"
                      class="on-badge"
                      style="font-size:11px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;background:color-mix(in srgb, var(--on-danger,#dc2626) 8%, transparent);color:var(--on-danger,#dc2626);border-color:color-mix(in srgb, var(--on-danger,#dc2626) 35%, var(--on-border))"
                      title="Click to undo this AI update"
                      onclick={() => undoEnhance(`proj-${proj.id}`)}
                    >
                      Undo
                    </button>
                  {/if}
                {/if}
              </div>
              <div style="position:relative">
                <textarea
                  id={`proj-d-${idx}`}
                  class={["on-textarea", enhancingKey === `proj-${proj.id}` && "mink-field-active"]}
                  style="width:100%;padding-right:44px"
                  rows="2"
                  bind:value={proj.description}
                  placeholder="Architecture, impact, stack, or link..."
                ></textarea>
                <button
                  type="button"
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  title={enhancingKey === `proj-${proj.id}` ? "Enhancing..." : "Enhance Project with Mink"}
                  aria-label="Enhance Project with Mink"
                  disabled={Boolean(enhancingKey)}
                  style="position:absolute;right:14px;top:6px;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:var(--on-accent)"
                  onclick={() =>
                    openEnhanceModal(
                      `proj-${proj.id}`,
                      "proj",
                      { name: proj.name, description: proj.description },
                      (text) => {
                        profile = {
                          ...profile,
                          projects: (profile.projects || []).map((item, i) =>
                            i === idx ? { ...item, description: text } : item
                          ),
                        };
                      }
                    )}
                >
                  <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
                </button>
              </div>
              {#if enhanceErrorKey === `proj-${proj.id}` && enhanceErrorMsg}
                <p style="margin:6px 0 0;font-size:12px;color:var(--on-danger,#dc2626)">{enhanceErrorMsg}</p>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <p class="on-card-desc">No portfolio or selected projects added yet.</p>
    {/if}
  </div>

  <div class="on-grid-2">
    <div class="on-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap">
        <h3 class="on-card-title">Certifications ({(profile.certifications || []).length})</h3>
        <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => openAddModal("certification")}>
          <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
          Add Certification
        </button>
      </div>
      {#if profile.certifications?.length}
        <div class="on-row">
          {#each profile.certifications as cert}
            <span class="on-badge">
              {cert}
              <button
                type="button"
                aria-label={`Remove ${cert}`}
                style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;line-height:1;display:inline-flex;align-items:center"
                onclick={() => removeCertification(cert)}
              ><i class="on-icon on-icon-x" style="--on-icon-size:12px" aria-hidden="true"></i></button>
            </span>
          {/each}
        </div>
      {:else}
        <p class="on-card-desc">No certifications added yet.</p>
      {/if}
    </div>

    <div class="on-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap">
        <h3 class="on-card-title">Languages ({(profile.languages || []).length})</h3>
        <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => openAddModal("language")}>
          <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
          Add Language
        </button>
      </div>
      {#if profile.languages?.length}
        <div class="on-row">
          {#each profile.languages as lang}
            <span class="on-badge">
              {lang}
              <button
                type="button"
                aria-label={`Remove ${lang}`}
                style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;line-height:1;display:inline-flex;align-items:center"
                onclick={() => removeLanguage(lang)}
              ><i class="on-icon on-icon-x" style="--on-icon-size:12px" aria-hidden="true"></i></button>
            </span>
          {/each}
        </div>
      {:else}
        <p class="on-card-desc">No languages added yet.</p>
      {/if}
    </div>
  </div>
</div>

{#if enhancingKey}
  <div class="mink-pill-float no-print" role="status" aria-live="polite">
    <div class="mink-pill-row">
      <span class="mink-pulse"></span>
      <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px;color:var(--on-accent)" aria-hidden="true"></i>
      <span style="font-size:12.5px;font-weight:500;color:var(--on-fg)">
        {enhanceStatus?.stage === "generating" && !enhanceStatus?.preview
          ? `${enhanceStatus?.label || `${minkDisplayName(aiSettings?.tierId)} · Thinking...`} (${enhanceElapsed}s)`
          : enhanceStatus?.label || `${minkDisplayName(aiSettings?.tierId)} · Thinking... (${enhanceElapsed}s)`}
      </span>
      <button
        type="button"
        class="on-btn"
        data-variant="ghost"
        data-size="sm"
        style="height:24px;padding:0 10px;font-size:11.5px;border-radius:999px;border:1px solid var(--on-border)"
        onclick={stopEnhance}
      >
        Cancel
      </button>
    </div>
    {#if enhanceStatus?.preview}
      <div class="mink-pill-preview">{enhanceStatus.preview}</div>
    {/if}
  </div>
{/if}

<dialog
  bind:this={addDialogEl}
  class="on-dialog"
  style="width:min(540px,92vw);max-width:92vw;padding:20px 24px 18px;box-sizing:border-box;overflow-x:hidden;outline:none"
  aria-labelledby="add-profile-item-title"
  onclose={() => { addModalKind = null; addModalValue = ""; }}
  onclick={(e) => e.target === addDialogEl && closeAddModal()}
>
  {#if addModalKind && ADD_MODAL_META[addModalKind]}
    <form
      onsubmit={(e) => { e.preventDefault(); submitAddModal(); }}
      style="display:flex;flex-direction:column;gap:16px;width:100%;box-sizing:border-box"
    >
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:14px;border-bottom:1px solid var(--on-border)">
        <div style="display:flex;align-items:center;gap:12px;min-width:0">
          <div style="width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--on-accent) 12%,transparent);color:var(--on-accent);flex-shrink:0">
            <i class={`on-icon ${ADD_MODAL_META[addModalKind].icon}`} style="--on-icon-size:18px" aria-hidden="true"></i>
          </div>
          <div style="min-width:0">
            <h3 id="add-profile-item-title" class="on-card-title" style="margin:0;font-size:16px">{ADD_MODAL_META[addModalKind].title}</h3>
            <p class="on-card-desc" style="margin:2px 0 0;font-size:12.5px">{ADD_MODAL_META[addModalKind].subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          aria-label="Close modal"
          style="width:32px;height:32px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;flex-shrink:0"
          onclick={closeAddModal}
        ><i class="on-icon on-icon-x" style="--on-icon-size:16px" aria-hidden="true"></i></button>
      </div>

      {#if addModalKind === "role"}
        <div class="on-field">
          <label class="on-label" for="add-role-title">Job Title</label>
          <input id="add-role-title" bind:this={addInputEl} class="on-input" bind:value={draftRole.title} placeholder="e.g. Staff Software Engineer" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 150px;gap:10px">
          <div class="on-field">
            <label class="on-label" for="add-role-company">Company</label>
            <input id="add-role-company" class="on-input" bind:value={draftRole.company} placeholder="Company name" />
          </div>
          <div class="on-field">
            <label class="on-label" for="add-role-period">Period</label>
            <input id="add-role-period" class="on-input" bind:value={draftRole.period} placeholder="2022 – Present" />
          </div>
        </div>
        <div class="on-field">
          <label class="on-label" for="add-role-bullets">Bullets (one per line)</label>
          <textarea id="add-role-bullets" class="on-textarea" rows="4" bind:value={draftRole.bullets} placeholder="Led architecture for..."></textarea>
        </div>
        <div class="on-field">
          <label class="on-label" for="add-role-note">Note (optional)</label>
          <textarea id="add-role-note" class="on-textarea" rows="2" bind:value={draftRole.note} placeholder="Optional paragraph shown below the bullet points without a bullet..."></textarea>
        </div>
      {:else if addModalKind === "education"}
        <div class="on-field">
          <label class="on-label" for="add-edu-degree">Degree / Program</label>
          <input id="add-edu-degree" bind:this={addInputEl} class="on-input" bind:value={draftEdu.degree} placeholder="e.g. B.S. in Computer Science" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 120px;gap:10px">
          <div class="on-field">
            <label class="on-label" for="add-edu-school">School</label>
            <input id="add-edu-school" class="on-input" bind:value={draftEdu.school} placeholder="University / School" />
          </div>
          <div class="on-field">
            <label class="on-label" for="add-edu-period">Year</label>
            <input id="add-edu-period" class="on-input" bind:value={draftEdu.period} placeholder="2021" />
          </div>
        </div>
      {:else if addModalKind === "project"}
        <div style="display:grid;grid-template-columns:1fr 160px;gap:10px">
          <div class="on-field">
            <label class="on-label" for="add-proj-name">Project Name</label>
            <input id="add-proj-name" bind:this={addInputEl} class="on-input" bind:value={draftProj.name} placeholder="Project or portfolio title" />
          </div>
          <div class="on-field">
            <label class="on-label" for="add-proj-group">Section / Group</label>
            <input id="add-proj-group" class="on-input" bind:value={draftProj.group} placeholder="Selected Projects" />
          </div>
        </div>
        <div class="on-field">
          <label class="on-label" for="add-proj-desc">Description</label>
          <textarea id="add-proj-desc" class="on-textarea" rows="3" bind:value={draftProj.description} placeholder="What you built and its impact..."></textarea>
        </div>
      {:else}
        <div class="on-field" style="display:flex;flex-direction:column;gap:8px;padding:4px 0">
          <label class="on-label" for="add-profile-item-input" style="margin:0">{ADD_MODAL_META[addModalKind].label}</label>
          <input
            id="add-profile-item-input"
            bind:this={addInputEl}
            class="on-input"
            style="height:40px;padding:0 12px"
            placeholder={ADD_MODAL_META[addModalKind].placeholder}
            bind:value={addModalValue}
          />
          <p class="on-card-desc" style="margin:2px 0 0;font-size:12px">{ADD_MODAL_META[addModalKind].hint}</p>
        </div>
      {/if}

      <div style="display:flex;justify-content:flex-end;align-items:center;gap:12px;padding-top:14px;border-top:1px solid var(--on-border)">
        <button type="button" class="on-btn" data-variant="ghost" style="min-width:88px" onclick={closeAddModal}>
          Cancel
        </button>
        <button
          type="submit"
          class="on-btn"
          data-variant="primary"
          style="min-width:120px"
          disabled={addModalKind === "role"
            ? (!draftRole.title.trim() && !draftRole.company.trim())
            : addModalKind === "education"
              ? (!draftEdu.degree.trim() && !draftEdu.school.trim())
              : addModalKind === "project"
                ? (!draftProj.name.trim() && !draftProj.description.trim())
                : !addModalValue.trim()}
        >
          <i class="on-icon on-icon-plus" style="--on-icon-size:15px" aria-hidden="true"></i>
          {ADD_MODAL_META[addModalKind].submitLabel}
        </button>
      </div>
    </form>
  {/if}
</dialog>

<dialog
  bind:this={enhanceDialogEl}
  class="on-dialog"
  style="width:min(540px,92vw);max-width:92vw;padding:20px 24px 18px;box-sizing:border-box;overflow-x:hidden;outline:none"
  aria-labelledby="enhance-mink-title"
  onclose={() => (pendingEnhance = null)}
  onclick={(e) => e.target === enhanceDialogEl && closeEnhanceModal()}
>
  <form
    onsubmit={(e) => { e.preventDefault(); submitEnhanceModal(); }}
    style="display:flex;flex-direction:column;gap:16px;width:100%;box-sizing:border-box"
  >
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:14px;border-bottom:1px solid var(--on-border)">
      <div style="display:flex;align-items:center;gap:12px;min-width:0">
        <div style="width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--on-accent) 12%,transparent);color:var(--on-accent);flex-shrink:0">
          <i class="on-icon on-icon-sparkles" style="--on-icon-size:18px" aria-hidden="true"></i>
        </div>
        <div style="min-width:0">
          <h3 id="enhance-mink-title" class="on-card-title" style="margin:0;font-size:16px">Enhance with Mink</h3>
          <p class="on-card-desc" style="margin:2px 0 0;font-size:12.5px">Optionally guide Mink with a custom instruction.</p>
        </div>
      </div>
      <button
        type="button"
        class="on-btn"
        data-variant="ghost"
        aria-label="Close modal"
        style="width:32px;height:32px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;flex-shrink:0"
        onclick={closeEnhanceModal}
      ><i class="on-icon on-icon-x" style="--on-icon-size:16px" aria-hidden="true"></i></button>
    </div>
    <div class="on-field" style="display:flex;flex-direction:column;gap:8px;padding:4px 0">
      <label class="on-label" for="enhance-custom-prompt" style="margin:0">Custom prompt (optional)</label>
      <textarea
        id="enhance-custom-prompt"
        bind:this={enhanceInputEl}
        class="on-textarea"
        rows="3"
        style="min-height:76px;padding:10px 12px;resize:vertical"
        bind:value={customInstruction}
        placeholder="e.g. add Rust, leadership, quantify impact..."
      ></textarea>
      <p class="on-card-desc" style="margin:2px 0 0;font-size:12px">Leave blank to enhance with default executive polish.</p>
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
          <input type="radio" name="profile-enhance-mode" value="polish" bind:group={enhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Polish only (improve tone &amp; clarity, keep current text)</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="profile-enhance-mode" value="grammar" bind:group={enhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Check grammar only (fix grammar &amp; typos without rewriting)</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;user-select:none">
          <input type="radio" name="profile-enhance-mode" value="rewrite" bind:group={enhanceMode} style="width:15px;height:15px;accent-color:var(--on-accent)" />
          <span>Complete rewrite (ignore current text in this field)</span>
        </label>
      </div>
      {#if pendingEnhance?.sectionType === "summary"}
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
      {/if}
    </div>
    <div style="display:flex;justify-content:flex-end;align-items:center;gap:12px;padding-top:14px;border-top:1px solid var(--on-border)">
      <button type="button" class="on-btn" data-variant="ghost" style="min-width:88px" onclick={closeEnhanceModal}>
        Cancel
      </button>
      <button type="button" class="on-btn" data-variant="primary" style="min-width:140px" onclick={submitEnhanceModal}>
        <i class="on-icon on-icon-sparkles" style="--on-icon-size:15px" aria-hidden="true"></i>
        Enhance
      </button>
    </div>
  </form>
</dialog>
