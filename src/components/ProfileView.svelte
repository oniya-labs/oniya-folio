<script module>
  // Persists across tab switches within the same SPA session, but resets on page reload
  const sessionEnhancedMap = {};
</script>

<script>
  import { oniyaDropzone } from "@oniya-labs/ui/svelte";
  import { extractTextFromFile, parseResumeText } from "../lib/parser.js";
  import { enhanceWithMink } from "../lib/minkAi.js";

  let { profile = $bindable(), onSaveProfile, aiSettings = { tierId: "mink-1.5b", backend: "gpu" } } = $props();
  let newSkill = $state("");
  let statusMsg = $state("");
  let rawDraft = $state("");
  let showPaste = $state(false);

  let enhancingKey = $state("");
  let customInstruction = $state("");
  let enhancedMap = $state({ ...sessionEnhancedMap });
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

  async function runEnhance(key, sectionType, sectionData, applyResult) {
    if (enhancingKey) return;
    enhancingKey = key;
    enhanceErrorKey = "";
    enhanceErrorMsg = "";
    enhanceElapsed = 0;
    enhanceStatus = { stage: "loading", label: `Preparing ${aiSettings?.tierId || "mink-1.5b"}...` };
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
        tone: aiSettings?.tone || "executive",
        tierId: aiSettings?.tierId || "mink-1.5b",
        backendPref: aiSettings?.backend || "gpu",
        signal: enhanceCtrl.signal,
        onProgress: (p) => {
          enhanceStatus = p;
        },
      });
      if (enhanced && (!Array.isArray(enhanced) || enhanced.length > 0)) {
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
    statusMsg = `Parsing ${file.name}...`;
    try {
      const txt = await extractTextFromFile(file);
      profile = parseResumeText(txt);
      onSaveProfile?.(profile);
      statusMsg = `Populated profile from ${file.name} (${profile.skills.length} skills, ${profile.experience.length} roles, ${profile.education.length} education).`;
    } catch (e) {
      statusMsg = `Could not parse ${file.name}: ${e?.message || "unsupported format"}`;
    }
  }

  function handlePasteImport() {
    if (!rawDraft.trim()) return;
    profile = parseResumeText(rawDraft);
    onSaveProfile?.(profile);
    showPaste = false;
    statusMsg = `Populated profile from pasted resume (${profile.skills.length} skills, ${profile.experience.length} roles).`;
  }

  function addSkill() {
    const s = newSkill.trim();
    if (!s) return;
    if (!profile.skills.includes(s)) {
      profile = { ...profile, skills: [...profile.skills, s] };
      onSaveProfile?.(profile);
    }
    newSkill = "";
  }

  function removeSkill(sk) {
    profile = { ...profile, skills: profile.skills.filter((x) => x !== sk) };
    onSaveProfile?.(profile);
  }

  function addExperience() {
    profile = {
      ...profile,
      experience: [
        ...profile.experience,
        { id: `exp-${Date.now()}`, title: "", company: "", period: "", bullets: [] },
      ],
    };
  }

  function removeExperience(id) {
    profile = { ...profile, experience: profile.experience.filter((e) => e.id !== id) };
    onSaveProfile?.(profile);
  }

  function addEducation() {
    profile = {
      ...profile,
      education: [
        ...profile.education,
        { id: `edu-${Date.now()}`, degree: "", school: "", period: "" },
      ],
    };
  }

  function removeEducation(id) {
    profile = { ...profile, education: profile.education.filter((e) => e.id !== id) };
    onSaveProfile?.(profile);
  }

  let newCert = $state("");
  let newLang = $state("");

  function addProject() {
    profile = {
      ...profile,
      projects: [...(profile.projects || []), { id: `proj-${Date.now()}`, group: "Selected Projects", name: "", description: "" }],
    };
  }

  function removeProject(id) {
    profile = { ...profile, projects: (profile.projects || []).filter((p) => p.id !== id) };
    onSaveProfile?.(profile);
  }

  function addCertification() {
    const val = newCert.trim();
    if (!val) return;
    const list = profile.certifications || [];
    if (!list.includes(val)) {
      profile = { ...profile, certifications: [...list, val] };
      onSaveProfile?.(profile);
    }
    newCert = "";
  }

  function removeCertification(cert) {
    profile = { ...profile, certifications: (profile.certifications || []).filter((c) => c !== cert) };
    onSaveProfile?.(profile);
  }

  function addLanguage() {
    const val = newLang.trim();
    if (!val) return;
    const list = profile.languages || [];
    if (!list.includes(val)) {
      profile = { ...profile, languages: [...list, val] };
      onSaveProfile?.(profile);
    }
    newLang = "";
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
        <button class="on-btn" data-variant="primary" data-size="sm" type="button" onclick={() => { onSaveProfile?.(profile); statusMsg = "Master profile saved locally."; }}>
          <i class="on-icon on-icon-check" style="--on-icon-size:14px" aria-hidden="true"></i>
          Save Profile
        </button>
      </div>
    </div>

    <label
      class="on-dropzone"
      style="margin-top:14px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:24px;border:1.5px dashed var(--on-border);border-radius:10px;text-align:center"
      use:dropzone={{ onFiles: handleFiles }}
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

    {#if statusMsg}
      <div class="on-banner" style="margin-top:12px;font-size:12.5px">{statusMsg}</div>
    {/if}
  </div>

  <div class="on-card">
    <h3 class="on-card-title" style="margin-bottom:12px">Profile &amp; Summary</h3>
    <div class="on-grid-2">
      <div class="on-field">
        <label class="on-label" for="p-name">Full Name</label>
        <input id="p-name" class="on-input" bind:value={profile.name} placeholder="Your full name" />
      </div>
      <div class="on-field">
        <label class="on-label" for="p-head">Headline / Current Role</label>
        <input id="p-head" class="on-input" bind:value={profile.headline} placeholder="e.g. Senior Full-Stack Engineer" />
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
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
        <label class="on-label" for="p-sum" style="margin:0">Summary</label>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <input
            type="text"
            class="on-input"
            style="width:260px;height:28px;font-size:12px"
            bind:value={customInstruction}
            placeholder="Custom prompt (e.g. add Rust, leadership)..."
            title="Optional instruction appended to Mink prompts"
          />
          {#if enhancedMap["summary"]}
            <span class="on-badge" style="font-size:11px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Updated ✓</span>
          {/if}
          <button
            type="button"
            class="on-btn"
            data-variant="ghost"
            data-size="sm"
            disabled={Boolean(enhancingKey) || !(profile.summary || "").trim()}
            onclick={() =>
              runEnhance("summary", "summary", { summary: profile.summary, masterSummary: profile.summary }, (text) => {
                profile = { ...profile, summary: text };
              })}
          >
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
            {enhancingKey === "summary" ? "Enhancing..." : "Enhance with Mink"}
          </button>
        </div>
      </div>
      <textarea
        id="p-sum"
        class={["on-textarea", "mink-autogrow", enhancingKey === "summary" && "mink-field-active"]}
        rows="4"
        use:autoGrow={profile.summary}
        bind:value={profile.summary}
        placeholder="Brief overview of your experience and strengths..."
      ></textarea>
      {#if enhanceErrorKey === "summary" && enhanceErrorMsg}
        <p style="margin:6px 0 0;font-size:12px;color:var(--on-danger,#dc2626)">{enhanceErrorMsg}</p>
      {/if}
    </div>
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px">
      <h3 class="on-card-title">Skills ({profile.skills.length})</h3>
      <div class="on-row">
        <input
          class="on-input"
          style="width:220px;height:32px"
          placeholder="Add skill..."
          bind:value={newSkill}
          onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), addSkill())}
        />
        <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={addSkill}>
          <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
          Add
        </button>
      </div>
    </div>
    {#if profile.skills.length}
      <div class="on-row">
        {#each profile.skills as sk}
          <span class="on-badge">
            {sk}
            <button
              type="button"
              aria-label={`Remove ${sk}`}
              style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;line-height:1"
              onclick={() => removeSkill(sk)}
            >×</button>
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
      <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={addExperience}>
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
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
                <label class="on-label" for={`exp-b-${idx}`} style="margin:0">Bullets (one per line)</label>
                <div style="display:flex;align-items:center;gap:8px">
                  {#if enhancedMap[`exp-${job.id}`]}
                    <span class="on-badge" style="font-size:11px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Updated ✓</span>
                  {/if}
                  <button
                    type="button"
                    class="on-btn"
                    data-variant="ghost"
                    data-size="sm"
                    disabled={Boolean(enhancingKey) || !(job.bullets || []).length}
                    onclick={() =>
                      runEnhance(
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
                    <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
                    {enhancingKey === `exp-${job.id}` ? "Enhancing..." : "Enhance with Mink"}
                  </button>
                </div>
              </div>
              <textarea
                id={`exp-b-${idx}`}
                class={["on-textarea", enhancingKey === `exp-${job.id}` && "mink-field-active"]}
                rows="3"
                value={job.bullets.join("\n")}
                oninput={(e) => (job.bullets = e.currentTarget.value.split("\n").map((s) => s.trim()).filter(Boolean))}
              ></textarea>
              {#if enhanceErrorKey === `exp-${job.id}` && enhanceErrorMsg}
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
      <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={addEducation}>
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
      <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={addProject}>
        <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
        Add Project
      </button>
    </div>
    {#if profile.projects?.length}
      <div class="on-stack">
        {#each profile.projects as proj, idx}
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
              <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={() => removeProject(proj.id)} title="Remove project">
                <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
                Remove
              </button>
            </div>
            <div class="on-field" style="margin-top:8px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
                <label class="on-label" for={`proj-d-${idx}`} style="margin:0">Description</label>
                <div style="display:flex;align-items:center;gap:8px">
                  {#if enhancedMap[`proj-${proj.id}`]}
                    <span class="on-badge" style="font-size:11px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Updated ✓</span>
                  {/if}
                  <button
                    type="button"
                    class="on-btn"
                    data-variant="ghost"
                    data-size="sm"
                    disabled={Boolean(enhancingKey) || !(proj.description || "").trim()}
                    onclick={() =>
                      runEnhance(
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
                    <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
                    {enhancingKey === `proj-${proj.id}` ? "Enhancing..." : "Enhance with Mink"}
                  </button>
                </div>
              </div>
              <textarea
                id={`proj-d-${idx}`}
                class={["on-textarea", enhancingKey === `proj-${proj.id}` && "mink-field-active"]}
                rows="2"
                bind:value={proj.description}
                placeholder="Architecture, impact, stack, or link..."
              ></textarea>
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
        <div style="display:flex;gap:6px">
          <input
            class="on-input"
            style="width:180px;height:32px"
            placeholder="Add certification..."
            bind:value={newCert}
            onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), addCertification())}
          />
          <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={addCertification}>
            <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
            Add
          </button>
        </div>
      </div>
      {#if profile.certifications?.length}
        <div class="on-row">
          {#each profile.certifications as cert}
            <span class="on-badge">
              {cert}
              <button
                type="button"
                aria-label={`Remove ${cert}`}
                style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;line-height:1"
                onclick={() => removeCertification(cert)}
              >×</button>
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
        <div style="display:flex;gap:6px">
          <input
            class="on-input"
            style="width:180px;height:32px"
            placeholder="Add language..."
            bind:value={newLang}
            onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), addLanguage())}
          />
          <button class="on-btn" data-variant="ghost" data-size="sm" type="button" onclick={addLanguage}>
            <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
            Add
          </button>
        </div>
      </div>
      {#if profile.languages?.length}
        <div class="on-row">
          {#each profile.languages as lang}
            <span class="on-badge">
              {lang}
              <button
                type="button"
                aria-label={`Remove ${lang}`}
                style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;line-height:1"
                onclick={() => removeLanguage(lang)}
              >×</button>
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
          ? `Mink 1.5B · Thinking... (${enhanceElapsed}s)`
          : enhanceStatus?.label || `Mink 1.5B · Thinking... (${enhanceElapsed}s)`}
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
