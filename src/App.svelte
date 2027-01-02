<script>
  import { onMount, untrack } from "svelte";
  import { normalizeProfile, parseJobDescription } from "./lib/parser.js";
  import { RESUME_TEMPLATES } from "./lib/templates.js";
  import { MINK_TIERS, DEFAULT_NIOXS_HOST_URL, setActiveAiConfig, setNioxsMissingModelHandler } from "./lib/minkAi.js";
  import { loadTursoConfig, saveTursoConfig, pushToTurso, pullFromTurso } from "./lib/tursoSync.js";
  import ProfileView from "./components/ProfileView.svelte";
  import ApplicationsView from "./components/ApplicationsView.svelte";
  import SettingsView from "./components/SettingsView.svelte";

  const STORAGE_KEY = "oniya-folio-master-profile-v1";
  const PROFILES_KEY = "oniya-folio-profiles-v1";
  const ACTIVE_PROFILE_ID_KEY = "oniya-folio-active-profile-id-v1";
  const EMPTY_PROFILE = normalizeProfile({
    name: "",
    headline: "",
    email: "",
    phone: "",
    location: "",
    note: "",
    photo: "",
    links: [],
    summary: "",
    skills: [],
    experience: [],
    education: [],
    certifications: [],
  });

  function loadSavedProfiles() {
    try {
      const raw = localStorage.getItem(PROFILES_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list) && list.length > 0) {
          return list.map((p, i) => ({
            id: p.id || `prof-${i + 1}`,
            label: String(p.label || p.data?.name || `Profile ${i + 1}`),
            data: normalizeProfile(p.data || {}),
          }));
        }
      }
    } catch {}
    let legacy = EMPTY_PROFILE;
    try {
      const oldRaw = localStorage.getItem(STORAGE_KEY);
      if (oldRaw) legacy = normalizeProfile(JSON.parse(oldRaw));
    } catch {}
    return [{ id: "prof-1", label: legacy.name || "Default Profile", data: legacy }];
  }

  function loadSavedActiveProfileId(list) {
    try {
      const id = localStorage.getItem(ACTIVE_PROFILE_ID_KEY);
      if (id && list.some((p) => p.id === id)) return id;
    } catch {}
    return list[0].id;
  }

  const PRESETS = [
    { value: "none", label: "Default", mode: "both" },
    { value: "minimal", label: "Minimal", mode: "light" },
    { value: "classic", label: "Classic", mode: "light" },
    { value: "nordic", label: "Nordic", mode: "light" },
    { value: "matcha", label: "Matcha", mode: "light" },
    { value: "swiss", label: "Swiss", mode: "light" },
    { value: "glass", label: "Glass", mode: "light" },
    { value: "pastel", label: "Pastel", mode: "light" },
    { value: "obsidian", label: "Obsidian", mode: "dark" },
    { value: "ocean", label: "Ocean", mode: "dark" },
    { value: "espresso", label: "Espresso", mode: "dark" },
    { value: "cyberpunk", label: "Cyberpunk", mode: "dark" },
    { value: "terminal", label: "Terminal", mode: "dark" },
    { value: "blueprint", label: "Blueprint", mode: "dark" },
  ];

  const THEME_KEY = "oniya-folio-theme-v1";
  const PRESET_KEY = "oniya-folio-preset-v1";
  const RESUME_TEMPLATE_KEY = "oniya-folio-resume-template-v1";
  const FONT_SCALE_KEY = "oniya-folio-font-scale-v1";
  const AI_KEY = "oniya-folio-ai-v1";

  function loadSavedFontScale() {
    try {
      const n = parseFloat(localStorage.getItem(FONT_SCALE_KEY) || "1");
      if (Number.isFinite(n) && n >= 0.85 && n <= 1.35) return Math.round(n * 100) / 100;
    } catch {}
    return 1;
  }

  function loadSavedAiSettings() {
    try {
      const raw = localStorage.getItem(AI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const validTier = MINK_TIERS.some((t) => t.id === parsed.tierId) ? parsed.tierId : "mink-1.5b";
        return {
          provider: parsed.provider === "nioxs-host" ? "nioxs-host" : "web-sdk",
          tierId: validTier,
          backend: parsed.backend === "cpu" ? "cpu" : "gpu",
          tone: parsed.tone || "executive",
          hostUrl: parsed.hostUrl || DEFAULT_NIOXS_HOST_URL,
          hostToken: parsed.hostToken || "",
          hostModel: parsed.hostModel || "",
          hostTransport: parsed.hostTransport === "http" ? "http" : "ws",
        };
      }
    } catch {}
    return {
      provider: "web-sdk",
      tierId: "mink-1.5b",
      backend: "gpu",
      tone: "executive",
      hostUrl: DEFAULT_NIOXS_HOST_URL,
      hostToken: "",
      hostModel: "",
      hostTransport: "ws",
    };
  }

  function loadSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return "light";
  }

  function loadSavedPreset(currentTheme) {
    try {
      const saved = localStorage.getItem(PRESET_KEY);
      const found = PRESETS.find((p) => p.value === saved);
      if (found && (found.mode === "both" || found.mode === currentTheme)) {
        return found.value;
      }
    } catch {}
    return currentTheme === "light" ? "swiss" : "none";
  }

  function loadSavedResumeTemplate() {
    try {
      const saved = localStorage.getItem(RESUME_TEMPLATE_KEY);
      if (RESUME_TEMPLATES.some((t) => t.value === saved)) return saved;
    } catch {}
    return "classic";
  }

  const WORKSPACE_KEY = "oniya-folio-workspace-v1";
  const APPS_KEY = "oniya-folio-applications-v1";
  const ACTIVE_APP_KEY = "oniya-folio-active-app-v1";
  const TAB_KEY = "oniya-folio-tab-v1";
  const SIDEBAR_COLLAPSED_KEY = "oniya-folio-sidebar-collapsed-v1";

  function loadSavedSidebarCollapsed() {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {}
    return false;
  }

  function loadSavedApplications() {
    try {
      const raw = localStorage.getItem(APPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
      // One-time migration from legacy single-JD workspace if present
      const legacyRaw = localStorage.getItem(WORKSPACE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (legacy?.jdText?.trim()) {
          const parsedJd = parseJobDescription(legacy.jdText);
          const now = new Date().toISOString();
          return [{
            id: `app-${Date.now()}`,
            title: legacy.targetTitle || parsedJd.title || "",
            company: parsedJd.company || "",
            jdUrl: "",
            jdText: legacy.jdText,
            status: "Draft",
            selectedSkills: Array.isArray(legacy.selectedSkills) ? legacy.selectedSkills : [],
            extraNotes: typeof legacy.extraNotes === "string" ? legacy.extraNotes : "",
            targetTitle: typeof legacy.targetTitle === "string" ? legacy.targetTitle : "",
            tailorResult: null,
            createdAt: now,
            updatedAt: now,
          }];
        }
      }
    } catch {}
    return [];
  }

  function loadSavedActiveAppId(apps) {
    try {
      const saved = localStorage.getItem(ACTIVE_APP_KEY);
      if (saved && apps.some((a) => a.id === saved)) return saved;
    } catch {}
    return null;
  }

  function loadSavedTab() {
    try {
      const saved = localStorage.getItem(TAB_KEY);
      if (saved === "profile" || saved === "applications" || saved === "settings") {
        return saved;
      }
      if (saved === "tailor" || saved === "preview") return "applications";
    } catch {}
    return "profile";
  }

  const initialTheme = loadSavedTheme();
  const initialApps = loadSavedApplications();
  const initialPreset = loadSavedPreset(initialTheme);
  const initialTemplate = loadSavedResumeTemplate();
  const initialProfiles = loadSavedProfiles();
  const initialActiveProfileId = loadSavedActiveProfileId(initialProfiles);
  const initialActiveProfile = initialProfiles.find((p) => p.id === initialActiveProfileId) || initialProfiles[0];
  let theme = $state(initialTheme);
  let preset = $state(initialPreset);
  let resumeTemplate = $state(initialTemplate);
  let fontScale = $state(loadSavedFontScale());
  let aiSettings = $state(loadSavedAiSettings());
  let missingNioxsModal = $state(null);
  let missingNioxsDialogEl = $state(null);
  let pullCmdCopied = $state(false);

  setNioxsMissingModelHandler((info) => {
    missingNioxsModal = info;
    pullCmdCopied = false;
    queueMicrotask(() => {
      if (missingNioxsDialogEl && !missingNioxsDialogEl.open) {
        missingNioxsDialogEl.showModal();
      }
    });
  });

  function closeMissingNioxsModal() {
    if (missingNioxsDialogEl?.open) missingNioxsDialogEl.close();
    missingNioxsModal = null;
  }

  async function copyNioxsPullCmd() {
    if (!missingNioxsModal?.pullCommand) return;
    try {
      await navigator.clipboard.writeText(missingNioxsModal.pullCommand);
      pullCmdCopied = true;
      setTimeout(() => (pullCmdCopied = false), 2200);
    } catch {}
  }
  let tab = $state(loadSavedTab());
  let profiles = $state(initialProfiles);
  let activeProfileId = $state(initialActiveProfile.id);
  let profile = $state(structuredClone(initialActiveProfile.data));
  let applications = $state(initialApps);
  let activeAppId = $state(loadSavedActiveAppId(initialApps));
  let appSubTab = $state("tailor");
  let sidebarCollapsed = $state(loadSavedSidebarCollapsed());
  let tursoConfig = $state(loadTursoConfig());
  let syncBusy = $state(false);
  let syncStatus = $state("");
  let syncError = $state(false);
  let webGpuReason = $state("");
  let gpuBannerDismissed = $state(false);
  let routerViewEl = null;

  async function detectWebGpu() {
    if (typeof window === "undefined") return;
    if (!window.isSecureContext) {
      webGpuReason = "insecure-context";
      return;
    }
    if (!navigator.gpu) {
      webGpuReason = "unsupported";
      return;
    }
    try {
      const adapter = await navigator.gpu.requestAdapter();
      webGpuReason = adapter ? "" : "no-adapter";
    } catch {
      webGpuReason = "no-adapter";
    }
  }

  function toggleSidebar() {
    sidebarCollapsed = !sidebarCollapsed;
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? "1" : "0");
    } catch {}
  }

  function navigate(path) {
    if (window.OniyaRouter) {
      window.OniyaRouter.go(path);
    }
  }

  onMount(() => {
    detectWebGpu();
    const router = window.OniyaRouter;
    if (!router || !routerViewEl) return;

    const applyTab = (nextTab, appId = null, sub = "tailor") => {
      tab = nextTab;
      activeAppId = appId;
      if (sub) appSubTab = sub;
      return "";
    };

    router
      .register("/", () => {
        // Respect last saved tab on root if no explicit hash
        if (tab === "applications" && activeAppId) {
          router.go(`/applications/${activeAppId}/${appSubTab}`, { replace: true });
        } else if (tab === "applications") {
          router.go("/applications", { replace: true });
        } else if (tab === "settings") {
          router.go("/settings", { replace: true });
        } else {
          applyTab("profile", null);
        }
        return "";
      })
      .register("/profile", () => applyTab("profile", null))
      .register("/applications", () => applyTab("applications", null))
      .register("/applications/:id", (_p, params) => applyTab("applications", params.id, "tailor"))
      .register("/applications/:id/tailor", (_p, params) => applyTab("applications", params.id, "tailor"))
      .register("/applications/:id/resume", (_p, params) => applyTab("applications", params.id, "resume"))
      .register("/applications/:id/outreach", (_p, params) => applyTab("applications", params.id, "outreach"))
      .register("/settings", () => applyTab("settings", null));

    router.start({
      view: routerViewEl,
      mode: "hash",
      transition: "none",
      fetchFallback: false,
      notFound: () => applyTab("profile", null),
    });
  });

  $effect(() => {
    const active = PRESETS.find((p) => p.value === preset);
    if (active && active.mode !== "both" && active.mode !== theme) {
      preset = "none";
      return;
    }
    document.documentElement.setAttribute("data-on-theme", theme);
    if (preset && preset !== "none") {
      document.documentElement.setAttribute("data-on-preset", preset);
      document.documentElement.removeAttribute("data-on-palette");
    } else {
      document.documentElement.removeAttribute("data-on-preset");
      document.documentElement.setAttribute("data-on-palette", "blue");
    }
    document.documentElement.style.zoom = fontScale === 1 ? "" : String(fontScale);
    document.documentElement.style.setProperty("--folio-zoom", String(fontScale || 1));
    try {
      setActiveAiConfig(aiSettings);
      localStorage.setItem(THEME_KEY, theme);
      localStorage.setItem(PRESET_KEY, preset);
      localStorage.setItem(RESUME_TEMPLATE_KEY, resumeTemplate);
      localStorage.setItem(FONT_SCALE_KEY, String(fontScale));
      localStorage.setItem(AI_KEY, JSON.stringify(aiSettings));
    } catch {}
  });

  $effect(() => {
    const snap = $state.snapshot(profile);
    untrack(() => saveProfile(snap));
  });

  $effect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab);
      localStorage.setItem(APPS_KEY, JSON.stringify(applications));
      if (activeAppId) localStorage.setItem(ACTIVE_APP_KEY, activeAppId);
      else localStorage.removeItem(ACTIVE_APP_KEY);
    } catch {}
  });

  function saveProfile(next) {
    const snap = structuredClone($state.snapshot(next));
    const idx = profiles.findIndex((p) => p.id === activeProfileId);
    if (idx !== -1) {
      const nextLabel = snap.name?.trim() || profiles[idx].label || `Profile ${idx + 1}`;
      profiles = profiles.map((p, i) => (i === idx ? { ...p, label: nextLabel, data: snap } : p));
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
      localStorage.setItem(PROFILES_KEY, JSON.stringify($state.snapshot(profiles)));
      localStorage.setItem(ACTIVE_PROFILE_ID_KEY, activeProfileId);
    } catch {}
  }

  function switchProfile(id) {
    const found = profiles.find((p) => p.id === id);
    if (!found) return;
    activeProfileId = found.id;
    profile = normalizeProfile(structuredClone($state.snapshot(found.data)));
    try {
      localStorage.setItem(ACTIVE_PROFILE_ID_KEY, activeProfileId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(profile)));
    } catch {}
  }

  function createProfile() {
    const newId = `prof-${Date.now()}`;
    const label = `Profile ${profiles.length + 1}`;
    const blank = normalizeProfile(structuredClone(EMPTY_PROFILE));
    profiles = [...profiles, { id: newId, label, data: blank }];
    activeProfileId = newId;
    profile = blank;
    try {
      localStorage.setItem(PROFILES_KEY, JSON.stringify($state.snapshot(profiles)));
      localStorage.setItem(ACTIVE_PROFILE_ID_KEY, activeProfileId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(blank));
    } catch {}
    navigate("/profile");
  }

  function duplicateProfile() {
    const cur = profiles.find((p) => p.id === activeProfileId);
    if (!cur) return;
    const newId = `prof-${Date.now()}`;
    const copyData = normalizeProfile(structuredClone($state.snapshot(profile)));
    const label = `${cur.data?.name?.trim() || cur.label} (Copy)`;
    if (copyData.name) copyData.name = `${copyData.name} (Copy)`;
    profiles = [...profiles, { id: newId, label, data: copyData }];
    activeProfileId = newId;
    profile = copyData;
    try {
      localStorage.setItem(PROFILES_KEY, JSON.stringify($state.snapshot(profiles)));
      localStorage.setItem(ACTIVE_PROFILE_ID_KEY, activeProfileId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(copyData));
    } catch {}
  }

  function deleteProfile() {
    if (profiles.length <= 1) return;
    const cur = profiles.find((p) => p.id === activeProfileId);
    const name = cur?.data?.name?.trim() || cur?.label || "this profile";
    if (!confirm(`Delete "${name}"?`)) return;
    const remaining = profiles.filter((p) => p.id !== activeProfileId);
    profiles = remaining;
    activeProfileId = remaining[0].id;
    profile = normalizeProfile(structuredClone($state.snapshot(remaining[0].data)));
    try {
      localStorage.setItem(PROFILES_KEY, JSON.stringify($state.snapshot(profiles)));
      localStorage.setItem(ACTIVE_PROFILE_ID_KEY, activeProfileId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(profile)));
    } catch {}
  }

  $effect(() => {
    saveTursoConfig(tursoConfig);
  });

  function buildSyncPayload() {
    return {
      profiles: $state.snapshot(profiles),
      activeProfileId,
      applications: $state.snapshot(applications),
      theme,
      preset,
      resumeTemplate,
      fontScale,
    };
  }

  async function handleTursoPush() {
    if (syncBusy) return;
    syncBusy = true;
    syncError = false;
    syncStatus = "Pushing to Turso...";
    try {
      const ts = await pushToTurso(tursoConfig, buildSyncPayload());
      tursoConfig = { ...tursoConfig, lastSyncedAt: ts };
      syncStatus = "Synced to Turso.";
      window.Oniya?.toast("Synced to Turso", { variant: "success" });
    } catch (err) {
      syncError = true;
      syncStatus = err?.message || String(err);
      window.Oniya?.toast(`Sync failed: ${syncStatus}`, { variant: "danger" });
    } finally {
      syncBusy = false;
    }
  }

  async function handleTursoPull() {
    if (syncBusy) return;
    syncBusy = true;
    syncError = false;
    syncStatus = "Pulling from Turso...";
    try {
      const res = await pullFromTurso(tursoConfig);
      if (!res?.data) {
        syncStatus = "No cloud snapshot found yet. Push first to create one.";
        window.Oniya?.toast("No remote snapshot found yet", 3000);
        return;
      }
      const d = res.data;
      if (Array.isArray(d.profiles) && d.profiles.length > 0) {
        const nextProfiles = d.profiles.map((p, i) => ({
          id: p.id || `prof-${i + 1}`,
          label: String(p.label || p.data?.name || `Profile ${i + 1}`),
          data: normalizeProfile(p.data || {}),
        }));
        const nextActiveId = nextProfiles.some((p) => p.id === d.activeProfileId)
          ? d.activeProfileId
          : nextProfiles[0].id;
        const nextActive = nextProfiles.find((p) => p.id === nextActiveId) || nextProfiles[0];
        profiles = nextProfiles;
        activeProfileId = nextActiveId;
        profile = normalizeProfile(structuredClone(nextActive.data));
        try {
          localStorage.setItem(PROFILES_KEY, JSON.stringify($state.snapshot(nextProfiles)));
          localStorage.setItem(ACTIVE_PROFILE_ID_KEY, nextActiveId);
          localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(profile)));
        } catch {}
      }
      if (Array.isArray(d.applications)) {
        applications = d.applications;
        try {
          localStorage.setItem(APPS_KEY, JSON.stringify(d.applications));
        } catch {}
      }
      if (typeof d.theme === "string") theme = d.theme;
      if (typeof d.preset === "string") preset = d.preset;
      if (typeof d.resumeTemplate === "string") resumeTemplate = d.resumeTemplate;
      if (typeof d.fontScale === "number" && Number.isFinite(d.fontScale)) fontScale = d.fontScale;
      tursoConfig = { ...tursoConfig, lastSyncedAt: res.updatedAt || Date.now() };
      syncStatus = "Pulled latest snapshot from Turso.";
      window.Oniya?.toast("Pulled from Turso", { variant: "success" });
    } catch (err) {
      syncError = true;
      syncStatus = err?.message || String(err);
      window.Oniya?.toast(`Pull failed: ${syncStatus}`, { variant: "danger" });
    } finally {
      syncBusy = false;
    }
  }

  function clearProfile() {
    const blank = normalizeProfile(structuredClone(EMPTY_PROFILE));
    profile = blank;
    saveProfile(blank);
  }
</script>

<div class={["on-shell folio-shell", sidebarCollapsed && "is-sidebar-collapsed"]} data-on-preset={preset !== "none" ? preset : undefined}>
  <aside class="on-sidebar no-print">
    <div style="display:flex;align-items:center;justify-content:{sidebarCollapsed ? 'center' : 'flex-start'};gap:10px;padding:6px 4px 14px;border-bottom:1px solid var(--on-border);width:100%">
      <svg width="32" height="32" viewBox="0 0 64 64" fill="none" style="flex-shrink:0" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#0F172A"/>
        <path d="M33 15H25a8 8 0 0 0-8 8v18a8 8 0 0 0 8 8h14a8 8 0 0 0 8-8V29" stroke="#3B82F6" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="44.5" cy="17.5" r="5.5" fill="#F97316"/>
      </svg>
      {#if !sidebarCollapsed}
        <div style="min-width:0">
          <strong style="font-size:14px;display:block;line-height:1.15">Oniya Folio</strong>
          <span style="font-size:11.5px;color:var(--on-fg-muted)">Resume &amp; JD Studio</span>
        </div>
      {/if}
    </div>

    <nav class="on-stack" style="gap:6px;margin-top:8px;width:100%" aria-label="Workspace Steps">
      <a
        class="on-btn"
        style="width:100%;height:36px;justify-content:{sidebarCollapsed ? 'center' : 'flex-start'};padding:{sidebarCollapsed ? '0' : '0 12px'};text-decoration:none"
        data-variant={tab === "profile" ? "primary" : "ghost"}
        data-on-link="/profile"
        href="#/profile"
        title="Master Profile"
        aria-label="Master Profile"
      >
        <i class="on-icon on-icon-user" style="--on-icon-size:15px" aria-hidden="true"></i>
        {#if !sidebarCollapsed}Master Profile{/if}
      </a>
      <a
        class="on-btn"
        style="width:100%;height:36px;justify-content:{sidebarCollapsed ? 'center' : 'flex-start'};padding:{sidebarCollapsed ? '0' : '0 12px'};text-decoration:none;position:relative"
        data-variant={tab === "applications" ? "primary" : "ghost"}
        data-on-link="/applications"
        href="#/applications"
        title="Applications"
        aria-label="Applications"
      >
        <i class="on-icon on-icon-briefcase" style="--on-icon-size:15px" aria-hidden="true"></i>
        {#if !sidebarCollapsed}
          Applications
          {#if applications.length > 0}
            <span class="on-badge" style="margin-left:auto;display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;border-radius:999px;font-size:11px;line-height:1">{applications.length}</span>
          {/if}
        {/if}
      </a>
      <a
        class="on-btn"
        style="width:100%;height:36px;justify-content:{sidebarCollapsed ? 'center' : 'flex-start'};padding:{sidebarCollapsed ? '0' : '0 12px'};text-decoration:none"
        data-variant={tab === "settings" ? "primary" : "ghost"}
        data-on-link="/settings"
        href="#/settings"
        title="Settings"
        aria-label="Settings"
      >
        <i class="on-icon on-icon-settings" style="--on-icon-size:15px" aria-hidden="true"></i>
        {#if !sidebarCollapsed}Settings{/if}
      </a>
    </nav>

    {#if !sidebarCollapsed}
      <div class="on-card" style="margin-top:12px;padding:12px;display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
          <div style="display:flex;align-items:center;gap:6px">
            <span style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:var(--on-fg-muted)">Profiles</span>
            <span class="on-badge" style="display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;font-size:10.5px;line-height:1">{profiles.length}</span>
          </div>
          <button
            type="button"
            class="on-btn"
            data-variant="ghost"
            data-size="sm"
            style="height:24px;padding:0 7px;font-size:11.5px;display:inline-flex;align-items:center;gap:3px;color:var(--on-accent)"
            onclick={createProfile}
            title="Create a new profile"
          >
            <i class="on-icon on-icon-plus" style="--on-icon-size:12px" aria-hidden="true"></i>
            New
          </button>
        </div>

        <select
          class="on-select"
          aria-label="Active profile"
          value={activeProfileId}
          onchange={(e) => switchProfile(e.currentTarget.value)}
          style="height:32px;width:100%;font-family:inherit;font-size:12.5px;font-weight:500"
        >
          {#each profiles as item (item.id)}
            <option value={item.id}>{item.data?.name?.trim() || item.label || "Untitled Profile"}</option>
          {/each}
        </select>

        <div style="font-size:11.5px;color:var(--on-fg-muted)">
          {profile.skills.length} skills · {profile.experience.length} roles · {profile.education.length} edu
        </div>

        <div style="display:flex;align-items:center;gap:6px">
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            style="flex:1;height:28px;font-size:11.5px;padding:0 8px;display:inline-flex;align-items:center;justify-content:center;gap:4px"
            onclick={duplicateProfile}
            title="Duplicate active profile"
          >
            <i class="on-icon on-icon-copy" style="--on-icon-size:12px" aria-hidden="true"></i>
            Duplicate
          </button>
          {#if profiles.length > 1}
            <button
              type="button"
              class="on-btn"
              data-variant="ghost"
              data-size="sm"
              style="height:28px;width:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;color:var(--on-danger,#dc2626)"
              onclick={deleteProfile}
              title="Delete active profile"
              aria-label="Delete active profile"
            >
              <i class="on-icon on-icon-trash" style="--on-icon-size:13px" aria-hidden="true"></i>
            </button>
          {/if}
        </div>
      </div>
    {/if}

    <div style="flex:1"></div>

    {#if tursoConfig?.url?.trim() && tursoConfig?.token?.trim()}
      <div style="padding-bottom:8px;width:100%">
        <button
          type="button"
          class="on-btn"
          data-variant="outline"
          style="width:100%;height:34px;justify-content:{sidebarCollapsed ? 'center' : 'flex-start'};padding:{sidebarCollapsed ? '0' : '0 10px'};font-size:12.5px"
          disabled={syncBusy}
          onclick={handleTursoPush}
          title={syncBusy ? "Syncing..." : "Sync workspace to Turso"}
          aria-label="Sync workspace to Turso"
        >
          <i class="on-icon on-icon-refresh" style="--on-icon-size:14px;color:var(--on-accent)" aria-hidden="true"></i>
          {#if !sidebarCollapsed}
            <span>{syncBusy ? "Syncing..." : "Sync to Turso"}</span>
          {/if}
        </button>
      </div>
    {/if}

    <div class="sidebar-collapse-footer" style="padding-top:10px;border-top:1px solid var(--on-border);width:100%">
      <button
        type="button"
        class="on-btn sidebar-collapse-btn"
        data-variant="ghost"
        style="width:100%;height:34px;justify-content:{sidebarCollapsed ? 'center' : 'flex-start'};padding:{sidebarCollapsed ? '0' : '0 10px'};font-size:12.5px;color:var(--on-fg-muted)"
        onclick={toggleSidebar}
        title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!sidebarCollapsed}
      >
        <i class="on-icon on-icon-sidebar" style="--on-icon-size:15px" aria-hidden="true"></i>
        {#if !sidebarCollapsed}
          <span>Collapse</span>
        {/if}
      </button>
    </div>
  </aside>

  <main class="on-main">
    {#if aiSettings?.provider !== "nioxs-host" && (webGpuReason || aiSettings?.backend === "cpu") && !gpuBannerDismissed}
      <div class="on-banner no-print" data-variant="danger" role="alert" style="margin-bottom:16px">
        <div class="on-between on-wrap on-gap-2" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <span class="on-text-sm" style="line-height:1.45">
            {#if webGpuReason}
              <strong>WebGPU unavailable ({webGpuReason}):</strong> Local AI (Mink) requires WebGPU — CPU (WASM SIMD) is not supported reliably for the 0.5B model.
              {#if webGpuReason === "no-adapter"}
                On Windows Chrome: enable <code>chrome://flags/#ignore-gpu-blocklist</code> and <code>chrome://flags/#enable-unsafe-webgpu</code>, then relaunch (or check <code>chrome://settings/system</code>).
              {:else if webGpuReason === "insecure-context"}
                Open this page on <code>http://localhost:5173</code>, <code>http://127.0.0.1:5173</code>, or HTTPS.
              {:else}
                Enable <code>chrome://flags/#enable-unsafe-webgpu</code> and check <code>chrome://settings/system</code> (Use graphics acceleration when available), then relaunch Chrome.
              {/if}
            {:else}
              <strong>CPU (WASM SIMD) selected:</strong> Local AI (Mink) currently requires <strong>WebGPU</strong> — WASM runs out of browser memory loading the 0.5B model. Switch back to WebGPU for reliable speed and LoRA support.
            {/if}
          </span>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            {#if !webGpuReason && aiSettings?.backend === "cpu"}
              <button
                class="on-btn"
                data-variant="primary"
                data-size="sm"
                type="button"
                onclick={() => {
                  aiSettings = { ...aiSettings, backend: "gpu" };
                  gpuBannerDismissed = false;
                }}
              >
                Switch to WebGPU
              </button>
            {/if}
            <button
              class="on-btn"
              data-size="sm"
              type="button"
              onclick={() => (gpuBannerDismissed = true)}
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    {/if}
    <div bind:this={routerViewEl} data-on-view data-on-manual style="display:none"></div>
    {#if tab === "profile"}
      <ProfileView bind:profile onSaveProfile={saveProfile} {aiSettings} />
    {:else if tab === "applications"}
      <ApplicationsView
        bind:applications
        bind:activeAppId
        bind:appSubTab
        {profile}
        {aiSettings}
        bind:resumeTemplate
        onUpdateProfile={(next) => (profile = next)}
        onNavigate={navigate}
      />
    {:else}
      <SettingsView
        bind:theme
        bind:preset
        bind:fontScale
        bind:aiSettings
        bind:resumeTemplate
        bind:tursoConfig
        {syncBusy}
        {syncStatus}
        {syncError}
        onTursoPush={handleTursoPush}
        onTursoPull={handleTursoPull}
        presets={PRESETS}
        resumeTemplates={RESUME_TEMPLATES}
        {profile}
        onClearProfile={clearProfile}
      />
    {/if}
  </main>

  <dialog
    bind:this={missingNioxsDialogEl}
    class="on-dialog no-print"
    style="width:min(480px,92vw);max-width:92vw;padding:20px 22px;box-sizing:border-box;outline:none"
    aria-labelledby="nioxs-pull-title"
    onclick={(e) => e.target === missingNioxsDialogEl && closeMissingNioxsModal()}
  >
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:12px;border-bottom:1px solid var(--on-border)">
      <div style="display:flex;align-items:center;gap:10px">
        <div style="width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--on-accent) 12%,transparent);color:var(--on-accent);flex-shrink:0">
          <i class="on-icon on-icon-download" style="--on-icon-size:17px" aria-hidden="true"></i>
        </div>
        <div>
          <h3 id="nioxs-pull-title" class="on-card-title" style="margin:0;font-size:15.5px">Model Not Downloaded</h3>
          <p class="on-card-desc" style="margin:2px 0 0;font-size:12.5px">
            <strong>{missingNioxsModal?.model || "Model"}</strong> is not downloaded on your NioXS Host yet.
          </p>
        </div>
      </div>
      <button type="button" class="on-btn" data-variant="ghost" data-size="sm" aria-label="Close" onclick={closeMissingNioxsModal}>
        <i class="on-icon on-icon-x" style="--on-icon-size:15px" aria-hidden="true"></i>
      </button>
    </div>

    <div style="margin:14px 0">
      <p class="on-text-xs" style="margin:0 0 8px;color:var(--on-muted);line-height:1.45">
        Run this command in your terminal to download it via NioXS CLI, then retry generating:
      </p>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;border:1px solid var(--on-border);border-radius:8px;background:var(--on-surface-muted)">
        <code style="font-size:13px;word-break:break-all">{missingNioxsModal?.pullCommand || ""}</code>
        <button type="button" class="on-btn" data-variant="primary" data-size="sm" onclick={copyNioxsPullCmd}>
          {pullCmdCopied ? "Copied!" : "Copy"}
        </button>
      </div>
    </div>

    <div class="on-row" style="justify-content:flex-end;gap:8px;padding-top:10px;border-top:1px solid var(--on-border)">
      <button
        type="button"
        class="on-btn"
        data-variant="ghost"
        data-size="sm"
        onclick={() => {
          closeMissingNioxsModal();
          navigate("/settings");
        }}
      >
        Open Settings
      </button>
      <button type="button" class="on-btn" data-variant="primary" data-size="sm" onclick={closeMissingNioxsModal}>
        Done
      </button>
    </div>
  </dialog>
</div>
