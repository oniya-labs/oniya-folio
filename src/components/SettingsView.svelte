<script>
  import { onMount } from "svelte";
  import {
    MINK_TIERS,
    getMinkStatus,
    pullAndLoadMink,
    clearMinkCache,
  } from "../lib/minkAi.js";

  let {
    theme = $bindable("light"),
    preset = $bindable("none"),
    aiSettings = $bindable({ tierId: "mink-1.5b", backend: "gpu", tone: "executive" }),
    presets = [],
    profile,
    onClearProfile,
  } = $props();

  let statusMsg = $state("");
  let presetOpen = $state(false);
  let minkStatus = $state({ installed: false, loaded: false, backend: "Checking..." });
  let minkProgress = $state(null);
  let minkBusy = $state(false);

  async function refreshMinkStatus() {
    minkStatus = await getMinkStatus(aiSettings.tierId, aiSettings.backend);
  }

  onMount(() => {
    refreshMinkStatus();
  });

  async function handleLoadMink() {
    minkBusy = true;
    minkProgress = { stage: "downloading", pct: 0, label: `Preparing ${aiSettings.tierId}...` };
    try {
      await pullAndLoadMink(aiSettings.tierId, aiSettings.backend, (p) => {
        minkProgress = p;
      });
      await refreshMinkStatus();
      minkProgress = null;
    } catch (err) {
      minkProgress = { stage: "error", pct: 0, label: err?.message || "Failed to load Mink" };
    } finally {
      minkBusy = false;
    }
  }

  async function handleClearMink() {
    minkBusy = true;
    try {
      await clearMinkCache();
      await refreshMinkStatus();
      minkProgress = null;
    } finally {
      minkBusy = false;
    }
  }

  let availablePresets = $derived(
    presets.filter((p) => p.mode === "both" || p.mode === theme)
  );
  let activePresetLabel = $derived(
    availablePresets.find((p) => p.value === preset)?.label || "Default"
  );

  function setTheme(nextTheme) {
    theme = nextTheme;
    const current = presets.find((p) => p.value === preset);
    if (current && current.mode !== "both" && current.mode !== nextTheme) {
      preset = "none";
    }
    presetOpen = false;
  }

  function selectPreset(val) {
    preset = val;
    presetOpen = false;
  }

  function exportMasterJson() {
    const blob = new Blob([JSON.stringify(profile, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(profile?.name || "master-profile").toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    statusMsg = "Master profile exported as JSON.";
  }

  function handleReset() {
    onClearProfile?.();
    statusMsg = "Saved profile cleared.";
  }
</script>

<div class="on-stack">
  <div class="on-card">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
      <i class="on-icon on-icon-settings" style="--on-icon-size:18px;color:var(--on-accent)" aria-hidden="true"></i>
      <h2 class="on-card-title">Settings</h2>
    </div>
    <p class="on-card-desc">Customize Oniya Core appearance, theme presets, and local profile storage.</p>
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
      <i class="on-icon on-icon-palette" style="--on-icon-size:16px;color:var(--on-accent)" aria-hidden="true"></i>
      <h3 class="on-card-title">Appearance</h3>
    </div>

    <div class="on-grid-2">
      <div class="on-field">
        <span class="on-label">Color Mode</span>
        <div class="on-row" style="margin-top:4px">
          <button
            type="button"
            class="on-btn"
            data-variant={theme === "light" ? "primary" : "ghost"}
            data-size="sm"
            onclick={() => setTheme("light")}
          >
            <i class="on-icon on-icon-sun" style="--on-icon-size:14px" aria-hidden="true"></i>
            Light
          </button>
          <button
            type="button"
            class="on-btn"
            data-variant={theme === "dark" ? "primary" : "ghost"}
            data-size="sm"
            onclick={() => setTheme("dark")}
          >
            <i class="on-icon on-icon-moon" style="--on-icon-size:14px" aria-hidden="true"></i>
            Dark
          </button>
        </div>
      </div>

      <div class="on-field" style="position:relative">
        <span class="on-label">Oniya Theme Preset ({theme === "light" ? "Light" : "Dark"} Presets)</span>
        <button
          type="button"
          class="on-input"
          style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;text-align:left;width:100%"
          aria-expanded={presetOpen}
          onclick={() => (presetOpen = !presetOpen)}
        >
          <span>{activePresetLabel}</span>
          <i class="on-icon on-icon-chevron-down" style="--on-icon-size:14px;color:var(--on-fg-muted)" aria-hidden="true"></i>
        </button>

        {#if presetOpen}
          <div
            class="on-card on-stack"
            style="position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:60;padding:4px;gap:2px;max-height:220px;overflow:auto;box-shadow:var(--on-shadow-md)"
          >
            {#each availablePresets as item}
              <button
                type="button"
                class="on-btn"
                data-variant={preset === item.value ? "primary" : "ghost"}
                data-size="sm"
                style="width:100%;justify-content:space-between"
                onclick={() => selectPreset(item.value)}
              >
                <span>{item.label}</span>
                {#if preset === item.value}
                  <i class="on-icon on-icon-check" style="--on-icon-size:13px" aria-hidden="true"></i>
                {/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px">
      <div style="display:flex;align-items:center;gap:8px">
        <i class="on-icon on-icon-sparkles" style="--on-icon-size:16px;color:var(--on-accent)" aria-hidden="true"></i>
        <h3 class="on-card-title">Local AI (Mink)</h3>
      </div>
      <div class="on-row" style="gap:6px">
        <span class="on-badge">{minkStatus.backend || "WebGPU"}</span>
        <span
          class="on-badge"
          style={minkStatus.loaded
            ? "background:color-mix(in srgb,#10b981 18%,transparent);color:#10b981"
            : ""}
        >
          {minkStatus.loaded ? "Loaded" : minkStatus.installed ? "Downloaded" : "Not downloaded"}
        </span>
      </div>
    </div>
    <p class="on-card-desc" style="margin-bottom:14px">
      Runs 100% locally in your browser via WebGPU (with WASM SIMD fallback) to enhance resume sections for each JD.
    </p>

    <div class="on-grid-2" style="margin-bottom:14px">
      <div class="on-field">
        <label class="on-label" for="mink-tier">Mink Model</label>
        <select
          id="mink-tier"
          class="on-select"
          value={aiSettings.tierId}
          onchange={(e) => {
            aiSettings = { ...aiSettings, tierId: e.currentTarget.value };
            refreshMinkStatus();
          }}
        >
          {#each MINK_TIERS as t}
            <option value={t.id}>{t.label}</option>
          {/each}
        </select>
      </div>

      <div class="on-field">
        <label class="on-label" for="mink-backend">Inference Backend</label>
        <select
          id="mink-backend"
          class="on-select"
          value={aiSettings.backend}
          onchange={(e) => {
            aiSettings = { ...aiSettings, backend: e.currentTarget.value };
            refreshMinkStatus();
          }}
        >
          <option value="gpu">Auto (WebGPU with WASM fallback)</option>
          <option value="cpu">CPU (WASM SIMD)</option>
        </select>
      </div>

      <div class="on-field" style="grid-column:1 / -1">
        <label class="on-label" for="mink-tone">Resume Tone</label>
        <select
          id="mink-tone"
          class="on-select"
          value={aiSettings.tone || "executive"}
          onchange={(e) => {
            aiSettings = { ...aiSettings, tone: e.currentTarget.value };
          }}
        >
          <option value="executive">Executive (Strategic leadership &amp; third-person polish)</option>
          <option value="technical">Technical (Architecture, systems &amp; engineering depth)</option>
          <option value="impact">Impact-Driven (Outcomes, delivery &amp; measurable value)</option>
          <option value="concise">Concise (Crisp, tight &amp; high-signal)</option>
        </select>
      </div>
    </div>

    {#if minkProgress}
      <div style="margin-bottom:12px">
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
          <span>{minkProgress.label}</span>
          <span>{minkProgress.pct}%</span>
        </div>
        <progress class="on-progress" max="100" value={minkProgress.pct}></progress>
      </div>
    {/if}

    <div class="on-row" style="gap:8px;flex-wrap:wrap">
      <button type="button" class="on-btn" data-variant="primary" data-size="sm" disabled={minkBusy} onclick={handleLoadMink}>
        <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px" aria-hidden="true"></i>
        {minkBusy ? "Working..." : minkStatus.loaded ? "Model Ready" : minkStatus.installed ? "Load Mink" : "Download & Load Mink"}
      </button>
      {#if minkStatus.installed}
        <button type="button" class="on-btn" data-variant="ghost" data-size="sm" disabled={minkBusy} onclick={handleClearMink}>
          <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
          Clear Model Cache
        </button>
      {/if}
    </div>
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
      <i class="on-icon on-icon-file-text" style="--on-icon-size:16px;color:var(--on-accent)" aria-hidden="true"></i>
      <h3 class="on-card-title">Profile &amp; Local Data</h3>
    </div>
    <p class="on-card-desc" style="margin-bottom:14px">
      All resume parsing, scoring, and profile data stay in your browser&apos;s local storage.
    </p>

    <div class="on-row" style="justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div class="on-row">
        <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={exportMasterJson}>
          <i class="on-icon on-icon-download" style="--on-icon-size:14px" aria-hidden="true"></i>
          Export Master Profile JSON
        </button>
        <button type="button" class="on-btn" data-variant="ghost" data-size="sm" onclick={handleReset}>
          <i class="on-icon on-icon-trash" style="--on-icon-size:14px" aria-hidden="true"></i>
          Reset Saved Profile
        </button>
      </div>
      {#if statusMsg}
        <span style="font-size:12.5px;color:var(--on-accent)">{statusMsg}</span>
      {/if}
    </div>
  </div>
</div>
