<script>
  import { parseJobDescription } from "../lib/parser.js";
  import { scoreProfileAgainstJD } from "../lib/scorer.js";
  import { tailorProfile } from "../lib/tailor.js";
  import TailorView from "./TailorView.svelte";
  import ResumeSheet from "./ResumeSheet.svelte";
  import OutreachView from "./OutreachView.svelte";

  let {
    applications = $bindable([]),
    activeAppId = $bindable(null),
    appSubTab = $bindable("tailor"),
    profile,
    aiSettings = { tierId: "mink-1.5b", backend: "gpu" },
    resumeTemplate = $bindable("classic"),
    onUpdateProfile,
    onNavigate,
  } = $props();

  let searchQuery = $state("");
  let statusFilter = $state("All");
  let isTailoring = $state(false);
  let editingTitle = $state(false);
  let draftTitle = $state("");
  let pendingDeleteApp = $state(null);
  let deleteDialogEl = null;

  function promptDelete(app) {
    pendingDeleteApp = app;
    if (deleteDialogEl && !deleteDialogEl.open) {
      deleteDialogEl.showModal();
    }
  }

  function closeDeleteModal() {
    pendingDeleteApp = null;
    if (deleteDialogEl?.open) {
      deleteDialogEl.close();
    }
  }

  function confirmDelete() {
    if (pendingDeleteApp) {
      deleteApplication(pendingDeleteApp.id);
    }
    closeDeleteModal();
  }

  function startEditTitle() {
    if (!activeApp) return;
    draftTitle =
      activeApp.title ||
      activeApp.targetTitle?.trim() ||
      (activeJd?.rawText?.trim() ? activeJd.title : "") ||
      "";
    editingTitle = true;
  }

  function commitEditTitle() {
    if (!editingTitle) return;
    editingTitle = false;
    const clean = draftTitle.trim();
    updateActiveApp({ title: clean, targetTitle: clean });
  }

  function cancelEditTitle() {
    editingTitle = false;
  }

  function focusOnMount(node) {
    node.focus();
    node.select();
  }

  const STATUSES = ["Draft", "Tailored", "Applied", "Interview", "Offer", "Archived"];

  let activeApp = $derived(applications.find((a) => a.id === activeAppId) || null);

  let activeJd = $derived(activeApp ? parseJobDescription(activeApp.jdText || "", activeApp.jdUrl || "") : null);
  let activeBeforeScore = $derived(
    activeApp && activeJd ? scoreProfileAgainstJD(profile, activeJd) : null
  );

  let filteredApps = $derived(
    applications.filter((app) => {
      if (statusFilter !== "All" && app.status !== statusFilter) return false;
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      const parsed = parseJobDescription(app.jdText || "", app.jdUrl || "");
      const hay = [
        app.targetTitle,
        app.title,
        app.company,
        parsed.title,
        parsed.company,
        app.status,
        ...(app.selectedSkills || []),
        ...(parsed.allSkills || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    })
  );

  function createApplication() {
    const now = new Date().toISOString();
    const id = `app-${Date.now()}`;
    const next = {
      id,
      title: "",
      company: "",
      jdUrl: "",
      jdText: "",
      status: "Draft",
      selectedSkills: [],
      skillRoleMap: {},
      extraNotes: "",
      targetTitle: "",
      tailorResult: null,
      createdAt: now,
      updatedAt: now,
    };
    applications = [next, ...applications];
    activeAppId = id;
    appSubTab = "tailor";
    onNavigate?.(`/applications/${id}/tailor`);
  }

  function deleteApplication(id) {
    applications = applications.filter((a) => a.id !== id);
    if (activeAppId === id) {
      activeAppId = null;
      onNavigate?.("/applications");
    }
  }

  function openApplication(id, subTab = "tailor") {
    activeAppId = id;
    appSubTab = subTab;
    onNavigate?.(`/applications/${id}/${subTab}`);
  }

  function updateActiveApp(patch) {
    if (!activeAppId) return;
    const now = new Date().toISOString();
    applications = applications.map((a) => {
      if (a.id !== activeAppId) return a;
      const updated = { ...a, ...patch, updatedAt: now };
      if (patch.jdText !== undefined) {
        const parsed = parseJobDescription(patch.jdText, updated.jdUrl || "");
        updated.title = parsed.title || updated.title || "";
        updated.company = parsed.company || updated.company || "";
        if (patch.jdText !== a.jdText) {
          updated.tailorResult = null;
          updated.selectedSkills = [];
        }
      }
      if (patch.jdUrl !== undefined && patch.jdText === undefined) {
        const parsed = parseJobDescription(updated.jdText || "", updated.jdUrl || "");
        updated.title = parsed.title || updated.title || "";
      }
      return updated;
    });
  }

  async function runTailorForActive() {
    if (!activeApp || !activeJd) return;
    isTailoring = true;
    try {
      const result = await tailorProfile(profile, activeJd, {
        selectedSkills: activeApp.selectedSkills || [],
        skillRoleMap: activeApp.skillRoleMap || {},
        extraNotes: activeApp.extraNotes || "",
        targetTitle: activeApp.targetTitle || "",
        mode: "dataset",
      });
      updateActiveApp({
        tailorResult: result,
        title: activeJd.title || activeApp.title || activeApp.targetTitle?.trim(),
        company: activeJd.company || activeApp.company,
        status: activeApp.status === "Draft" ? "Tailored" : activeApp.status,
      });
    } finally {
      isTailoring = false;
    }
  }

  function handleResumeEdit(nextProfile) {
    if (!activeApp) return;
    const patch = {};
    if (activeApp.targetTitle && nextProfile.headline !== activeApp.targetTitle) {
      patch.targetTitle = nextProfile.headline || "";
    }
    if (activeApp.tailorResult) {
      const nextAfterScore = activeJd ? scoreProfileAgainstJD(nextProfile, activeJd) : activeApp.tailorResult.afterScore;
      const beforeTotal = activeApp.tailorResult.beforeScore?.total ?? 0;
      updateActiveApp({
        ...patch,
        tailorResult: {
          ...activeApp.tailorResult,
          tailoredProfile: nextProfile,
          afterScore: nextAfterScore,
          delta: nextAfterScore.total - beforeTotal,
        },
      });
    } else {
      if (Object.keys(patch).length) updateActiveApp(patch);
      onUpdateProfile?.(nextProfile);
    }
  }

  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    } catch {
      return "";
    }
  }
</script>

{#if !activeApp}
  <div class="on-stack" style="gap:20px">
    <div class="on-card" style="padding:20px">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
        <div>
          <h2 class="on-card-title">Applications ({applications.length})</h2>
          <p class="on-card-desc">Create an application per job opening, score &amp; tailor your JD match, and keep each tailored resume linked.</p>
        </div>
        <button type="button" class="on-btn" data-variant="primary" data-size="sm" onclick={createApplication}>
          <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
          New Application
        </button>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-top:16px">
        <div style="position:relative;flex:1;min-width:220px;max-width:380px">
          <i
            class="on-icon on-icon-search"
            style="--on-icon-size:14px;position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--on-fg-muted);pointer-events:none"
            aria-hidden="true"
          ></i>
          <input
            class="on-input"
            style="padding-left:32px;width:100%"
            bind:value={searchQuery}
            placeholder="Search by role, company, skill, or status..."
          />
        </div>

        <div class="on-row" style="gap:6px;flex-wrap:wrap">
          {#each ["All", ...STATUSES] as st}
            <button
              type="button"
              class="on-btn"
              data-variant={statusFilter === st ? "primary" : "ghost"}
              data-size="sm"
              style={statusFilter === st ? "border-radius:999px" : "border-radius:999px;border:1px solid var(--on-border)"}
              onclick={() => (statusFilter = st)}
            >
              {st}
            </button>
          {/each}
        </div>
      </div>
    </div>

    {#if filteredApps.length}
      <div class="on-stack" style="gap:12px">
        {#each filteredApps as app (app.id)}
          {@const parsed = parseJobDescription(app.jdText || "", app.jdUrl || "")}
          {@const liveScore = app.tailorResult ? app.tailorResult.afterScore : (parsed.rawText.trim() ? scoreProfileAgainstJD(profile, parsed) : null)}
          <div class="on-card" style="padding:18px 20px">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
              <div style="min-width:0;flex:1">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:nowrap;min-width:0">
                  {#if parsed.companyLogoUrl}
                    <img
                      src={parsed.companyLogoUrl}
                      alt={app.company || parsed.company || "Company logo"}
                      width="18"
                      height="18"
                      style="width:18px;height:18px;border-radius:4px;object-fit:contain;flex-shrink:0"
                      onerror={(e) => (e.currentTarget.style.display = "none")}
                    />
                  {/if}
                  <strong
                    title={app.title || (parsed.rawText.trim() ? parsed.title : "") || app.targetTitle?.trim() || "Untitled Application"}
                    style="font-size:15px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
                  >
                    {app.title || (parsed.rawText.trim() ? parsed.title : "") || app.targetTitle?.trim() || "Untitled Application"}
                  </strong>
                  <span class="on-badge" style="flex-shrink:0">{app.status || "Draft"}</span>
                  {#if liveScore}
                    <span
                      class="on-badge"
                      style={app.tailorResult ? "flex-shrink:0;background:color-mix(in srgb,#10b981 18%,transparent);color:#10b981" : "flex-shrink:0"}
                    >
                      {app.tailorResult ? `Tailored: ${liveScore.total}%` : `Match: ${liveScore.total}%`}
                    </span>
                  {/if}
                </div>
                <div class="on-card-desc" style="margin-top:4px">
                  {[
                    app.company || parsed.company,
                    parsed.location,
                    parsed.workMode,
                    app.updatedAt ? `Updated ${formatDate(app.updatedAt)}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ") || "No job description added yet"}
                </div>
              </div>

              <div class="on-row" style="gap:8px">
                <button
                  type="button"
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  style="border:1px solid var(--on-border)"
                  onclick={() => openApplication(app.id, "tailor")}
                >
                  <i class="on-icon on-icon-sliders" style="--on-icon-size:14px" aria-hidden="true"></i>
                  JD &amp; Tailor
                </button>
                {#if app.tailorResult}
                  <button
                    type="button"
                    class="on-btn"
                    data-variant="primary"
                    data-size="sm"
                    onclick={() => openApplication(app.id, "resume")}
                  >
                    <i class="on-icon on-icon-eye" style="--on-icon-size:14px" aria-hidden="true"></i>
                    Tailored Resume
                  </button>
                {/if}
                <button
                  type="button"
                  class="on-btn"
                  data-variant="ghost"
                  data-size="sm"
                  title="Delete application"
                  onclick={() => promptDelete(app)}
                >
                  <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
                </button>
              </div>
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="on-card" style="padding:32px 20px;text-align:center">
        <i class="on-icon on-icon-briefcase" style="--on-icon-size:24px;color:var(--on-fg-muted)" aria-hidden="true"></i>
        <h3 class="on-card-title" style="margin-top:10px">
          {applications.length ? "No matching applications" : "No applications yet"}
        </h3>
        <p class="on-card-desc" style="margin-top:4px;margin-bottom:14px">
          {applications.length
            ? "Try a different search query or status filter."
            : "Create your first application to parse a job description, score your match, and save a tailored resume."}
        </p>
        {#if !applications.length}
          <button type="button" class="on-btn" data-variant="primary" data-size="sm" onclick={createApplication}>
            <i class="on-icon on-icon-plus" style="--on-icon-size:14px" aria-hidden="true"></i>
            Create First Application
          </button>
        {/if}
      </div>
    {/if}
  </div>
{:else}
  <div class="on-stack" style="gap:20px">
    <div class="on-card no-print" style="padding:18px 20px">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          style="border:1px solid var(--on-border)"
          onclick={() => { activeAppId = null; onNavigate?.("/applications"); }}
        >
          <i class="on-icon on-icon-arrow-left" style="--on-icon-size:14px" aria-hidden="true"></i>
          All Applications
        </button>

        <div class="on-row" style="gap:10px;align-items:center;flex-wrap:wrap">
          <select
            class="on-select"
            style="height:32px;font-size:12.5px;width:130px"
            aria-label="Application status"
            value={activeApp.status || "Draft"}
            onchange={(e) => updateActiveApp({ status: e.currentTarget.value })}
          >
            {#each STATUSES as st}
              <option value={st}>{st}</option>
            {/each}
          </select>

          <div class="on-row" style="gap:6px">
            <button
              type="button"
              class="on-btn"
              data-variant={appSubTab === "tailor" ? "primary" : "ghost"}
              data-size="sm"
              onclick={() => { appSubTab = "tailor"; onNavigate?.(`/applications/${activeApp.id}/tailor`); }}
            >
              <i class="on-icon on-icon-sliders" style="--on-icon-size:14px" aria-hidden="true"></i>
              JD Match &amp; Tailor
            </button>
            <button
              type="button"
              class="on-btn"
              data-variant={appSubTab === "resume" ? "primary" : "ghost"}
              data-size="sm"
              onclick={() => { appSubTab = "resume"; onNavigate?.(`/applications/${activeApp.id}/resume`); }}
            >
              <i class="on-icon on-icon-eye" style="--on-icon-size:14px" aria-hidden="true"></i>
              Tailored Resume
            </button>
            <button
              type="button"
              class="on-btn"
              data-variant={appSubTab === "outreach" ? "primary" : "ghost"}
              data-size="sm"
              onclick={() => { appSubTab = "outreach"; onNavigate?.(`/applications/${activeApp.id}/outreach`); }}
            >
              <i class="on-icon on-icon-mail" style="--on-icon-size:14px" aria-hidden="true"></i>
              Cover &amp; Kudos
            </button>
          </div>
        </div>
      </div>

      <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--on-border)">
        {#if editingTitle}
          <input
            class="on-input"
            style="height:36px;font-size:16px;font-weight:600;max-width:520px;width:100%"
            bind:value={draftTitle}
            {@attach (el) => { el.focus(); el.select?.(); }}
            placeholder="Application title..."
            onblur={commitEditTitle}
            onkeydown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitEditTitle();
              } else if (e.key === "Escape") {
                e.preventDefault();
                cancelEditTitle();
              }
            }}
          />
        {:else}
          <div
            role="button"
            tabindex="0"
            title="Double-click to rename application"
            style="font-size:17px;font-weight:600;line-height:1.3;cursor:text;user-select:none"
            ondblclick={startEditTitle}
            onkeydown={(e) => e.key === "Enter" && startEditTitle()}
          >
            {activeApp.title || activeApp.targetTitle?.trim() || (activeJd?.rawText?.trim() ? activeJd.title : "") || "Untitled Application"}
          </div>
        {/if}
        {#if activeApp.company || activeJd?.company}
          <div class="on-card-desc" style="margin-top:4px">{activeApp.company || activeJd?.company}</div>
        {/if}
      </div>
    </div>

    {#if appSubTab === "tailor"}
      <TailorView
        jdText={activeApp.jdText || ""}
        onJdTextChange={(val) => updateActiveApp({ jdText: val })}
        jdUrl={activeApp.jdUrl || ""}
        onJdUrlChange={(val) => updateActiveApp({ jdUrl: val })}
        jd={activeJd}
        beforeScore={activeBeforeScore}
        selectedSkills={activeApp.selectedSkills || []}
        onSelectedSkillsChange={(val) => updateActiveApp({ selectedSkills: val, tailorResult: null })}
        skillRoleMap={activeApp.skillRoleMap || {}}
        onSkillRoleMapChange={(val) => updateActiveApp({ skillRoleMap: val, tailorResult: null })}
        experience={profile.experience || []}
        extraNotes={activeApp.extraNotes || ""}
        onExtraNotesChange={(val) => updateActiveApp({ extraNotes: val })}
        targetTitle={activeApp.targetTitle || ""}
        onTargetTitleChange={(val) => updateActiveApp({ targetTitle: val })}
        tailorResult={activeApp.tailorResult}
        {profile}
        {aiSettings}
        {isTailoring}
        onRunTailor={runTailorForActive}
        onOpenPreview={() => { appSubTab = "resume"; onNavigate?.(`/applications/${activeApp.id}/resume`); }}
      />
    {:else if appSubTab === "outreach"}
      <OutreachView
        {profile}
        tailorResult={activeApp.tailorResult}
        jd={activeJd}
        beforeScore={activeBeforeScore}
        coverLetter={activeApp.coverLetter || ""}
        coverLength={activeApp.coverLength || "concise"}
        kudosMessage={activeApp.kudosMessage || ""}
        kudosChannel={activeApp.kudosChannel || "linkedin"}
        {aiSettings}
        onCoverLetterChange={(val) => updateActiveApp({ coverLetter: val })}
        onCoverLengthChange={(val) => updateActiveApp({ coverLength: val })}
        onKudosMessageChange={(val) => updateActiveApp({ kudosMessage: val })}
        onKudosChannelChange={(val) => updateActiveApp({ kudosChannel: val })}
      />
    {:else}
      <ResumeSheet
        {profile}
        tailorResult={activeApp.tailorResult}
        application={activeApp}
        jd={activeJd}
        {aiSettings}
        bind:resumeTemplate
        experienceFormat={activeApp.experienceFormat || "bullets"}
        onExperienceFormatChange={(val) => updateActiveApp({ experienceFormat: val })}
        onProfileEdit={handleResumeEdit}
      />
    {/if}
  </div>
{/if}

<dialog
  bind:this={deleteDialogEl}
  class="on-dialog"
  aria-labelledby="delete-app-title"
  onclose={() => (pendingDeleteApp = null)}
  onclick={(e) => e.target === deleteDialogEl && closeDeleteModal()}
>
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
    <i class="on-icon on-icon-alert-circle" style="--on-icon-size:18px;color:var(--on-danger)" aria-hidden="true"></i>
    <h3 id="delete-app-title" class="on-card-title" style="margin:0">Delete Application</h3>
  </div>
  <p class="on-card-desc" style="margin:0 0 18px;line-height:1.5">
    Are you sure you want to delete
    <strong>{pendingDeleteApp?.targetTitle?.trim() || pendingDeleteApp?.title || "Untitled Application"}</strong>
    {pendingDeleteApp?.company ? ` at ${pendingDeleteApp.company}` : ""}? This will also remove its linked tailored resume.
  </p>
  <div style="display:flex;justify-content:flex-end;gap:8px">
    <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={closeDeleteModal}>
      Cancel
    </button>
    <button
      type="button"
      class="on-btn"
      data-variant="primary"
      data-size="sm"
      style="background:var(--on-danger,#dc2626);border-color:transparent"
      onclick={confirmDelete}
    >
      <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
      Delete
    </button>
  </div>
</dialog>
