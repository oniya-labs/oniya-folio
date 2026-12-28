<script>
  import { onMount } from "svelte";
  import { normalizeProfile, parseJobDescription } from "./lib/parser.js";
  import ProfileView from "./components/ProfileView.svelte";
  import ApplicationsView from "./components/ApplicationsView.svelte";
  import SettingsView from "./components/SettingsView.svelte";

  const STORAGE_KEY = "oniya-folio-master-profile-v1";
  const EMPTY_PROFILE = normalizeProfile({
    name: "",
    headline: "",
    email: "",
    phone: "",
    location: "",
    links: [],
    summary: "",
    skills: [],
    experience: [],
    education: [],
    certifications: [],
  });

  function loadSavedProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalizeProfile(JSON.parse(raw));
    } catch {}
    return EMPTY_PROFILE;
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
  const AI_KEY = "oniya-folio-ai-v1";

  function loadSavedAiSettings() {
    try {
      const raw = localStorage.getItem(AI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          tierId: "mink-1.5b",
          backend: parsed.backend === "cpu" ? "cpu" : "gpu",
        };
      }
    } catch {}
    return { tierId: "mink-1.5b", backend: "gpu" };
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
    return "none";
  }

  const WORKSPACE_KEY = "oniya-folio-workspace-v1";
  const APPS_KEY = "oniya-folio-applications-v1";
  const ACTIVE_APP_KEY = "oniya-folio-active-app-v1";
  const TAB_KEY = "oniya-folio-tab-v1";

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
  let theme = $state(initialTheme);
  let preset = $state(loadSavedPreset(initialTheme));
  let aiSettings = $state(loadSavedAiSettings());
  let tab = $state(loadSavedTab());
  let profile = $state(loadSavedProfile());
  let applications = $state(initialApps);
  let activeAppId = $state(loadSavedActiveAppId(initialApps));
  let appSubTab = $state("tailor");
  let routerViewEl = null;

  function navigate(path) {
    if (window.OniyaRouter) {
      window.OniyaRouter.go(path);
    }
  }

  onMount(() => {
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
    try {
      localStorage.setItem(THEME_KEY, theme);
      localStorage.setItem(PRESET_KEY, preset);
      localStorage.setItem(AI_KEY, JSON.stringify(aiSettings));
    } catch {}
  });

  $effect(() => {
    saveProfile(profile);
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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  function clearProfile() {
    profile = { ...EMPTY_PROFILE };
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }
</script>

<div class="on-shell folio-shell" data-on-preset={preset !== "none" ? preset : undefined}>
  <aside class="on-sidebar no-print">
    <div style="display:flex;align-items:center;gap:10px;padding:6px 4px 14px;border-bottom:1px solid var(--on-border)">
      <div style="width:32px;height:32px;border-radius:8px;background:color-mix(in srgb,var(--on-accent) 16%,transparent);color:var(--on-accent);display:flex;align-items:center;justify-content:center;flex-shrink:0">
        <i class="on-icon on-icon-file-text" style="--on-icon-size:17px" aria-hidden="true"></i>
      </div>
      <div style="min-width:0">
        <strong style="font-size:14px;display:block;line-height:1.15">Oniya Folio</strong>
        <span style="font-size:11.5px;color:var(--on-fg-muted)">Resume &amp; JD Studio</span>
      </div>
    </div>

    <nav class="on-stack" style="gap:6px;margin-top:8px" aria-label="Workspace Steps">
      <a
        class="on-btn"
        style="width:100%;height:36px;justify-content:flex-start;text-decoration:none"
        data-variant={tab === "profile" ? "primary" : "ghost"}
        data-on-link="/profile"
        href="#/profile"
      >
        <i class="on-icon on-icon-user" style="--on-icon-size:15px" aria-hidden="true"></i>
        Master Profile
      </a>
      <a
        class="on-btn"
        style="width:100%;height:36px;justify-content:flex-start;text-decoration:none"
        data-variant={tab === "applications" ? "primary" : "ghost"}
        data-on-link="/applications"
        href="#/applications"
      >
        <i class="on-icon on-icon-briefcase" style="--on-icon-size:15px" aria-hidden="true"></i>
        Applications
        {#if applications.length > 0}
          <span class="on-badge" style="margin-left:auto;font-size:11px;line-height:1;padding:2px 7px">{applications.length}</span>
        {/if}
      </a>
      <a
        class="on-btn"
        style="width:100%;height:36px;justify-content:flex-start;text-decoration:none"
        data-variant={tab === "settings" ? "primary" : "ghost"}
        data-on-link="/settings"
        href="#/settings"
      >
        <i class="on-icon on-icon-settings" style="--on-icon-size:15px" aria-hidden="true"></i>
        Settings
      </a>
    </nav>

    <div class="on-card" style="margin-top:12px;padding:12px">
      <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:var(--on-fg-muted)">Saved Profile</div>
      <div style="font-size:13px;font-weight:600;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
        {profile.name || "Empty Profile"}
      </div>
      <div style="font-size:12px;color:var(--on-fg-muted);margin-top:2px">
        {profile.skills.length} skills · {profile.experience.length} roles · {profile.education.length} edu
      </div>
    </div>

    <div style="flex:1"></div>
  </aside>

  <main class="on-main">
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
        onUpdateProfile={(next) => (profile = next)}
        onNavigate={navigate}
      />
    {:else}
      <SettingsView bind:theme bind:preset bind:aiSettings presets={PRESETS} {profile} onClearProfile={clearProfile} />
    {/if}
  </main>
</div>
