<script>
  import { onMount } from "svelte";
  import {
    MINK_TIERS,
    DEFAULT_NIOXS_HOST_URL,
    minkDisplayName,
    getMinkStatus,
    pullAndLoadMink,
    clearMinkCache,
    fetchNioxsHostModels,
  } from "../lib/minkAi.js";
  import { testTursoConnection } from "../lib/tursoSync.js";

  let {
    theme = $bindable("light"),
    preset = $bindable("none"),
    resumeTemplate = $bindable("classic"),
    fontScale = $bindable(1),
    aiSettings = $bindable({
      provider: "web-sdk",
      tierId: "mink-1.5b",
      backend: "gpu",
      tone: "executive",
      hostUrl: DEFAULT_NIOXS_HOST_URL,
      hostToken: "",
      hostModel: "",
      hostTransport: "ws",
    }),
    tursoConfig = $bindable({ url: "", token: "", lastSyncedAt: 0 }),
    syncBusy = false,
    syncStatus = "",
    syncError = false,
    onTursoPush,
    onTursoPull,
    presets = [],
    resumeTemplates = [],
    profile,
    onClearProfile,
  } = $props();

  let tursoTesting = $state(false);
  let tursoTestMsg = $state("");
  let tursoTestError = $state(false);

  async function handleTestTurso() {
    tursoTesting = true;
    tursoTestMsg = "";
    tursoTestError = false;
    try {
      await testTursoConnection(tursoConfig);
      tursoTestMsg = "Connected to Turso successfully.";
    } catch (err) {
      tursoTestError = true;
      tursoTestMsg = err?.message || String(err);
    } finally {
      tursoTesting = false;
    }
  }

  function stepFontScale(delta) {
    const next = Math.round((fontScale + delta) * 100) / 100;
    fontScale = Math.max(0.85, Math.min(1.3, next));
  }

  let statusMsg = $state("");
  let presetOpen = $state(false);
  let minkStatus = $state({ installed: false, loaded: false, backend: "Checking..." });
  let minkProgress = $state(null);
  let minkBusy = $state(false);
  let hostModels = $state([]);
  let hostFetching = $state(false);
  let hostMsg = $state("");
  let hostError = $state(false);

  async function refreshMinkStatus() {
    minkStatus = await getMinkStatus(aiSettings.tierId, aiSettings.backend);
  }

  async function handleConnectNioxsHost() {
    hostFetching = true;
    hostMsg = "";
    hostError = false;
    try {
      const list = await fetchNioxsHostModels(aiSettings.hostUrl, aiSettings.hostToken);
      hostModels = list;
      if (list.length > 0 && (!aiSettings.hostModel || !list.some((m) => m.id === aiSettings.hostModel))) {
        aiSettings = { ...aiSettings, hostModel: list[0].id };
      }
      hostMsg = `Connected — ${list.length} model${list.length === 1 ? "" : "s"} available from NioXS CLI.`;
      await refreshMinkStatus();
    } catch (err) {
      hostError = true;
      hostMsg = err?.message || "Could not reach NioXS Host. Make sure `nioxs serve` is running.";
      await refreshMinkStatus();
    } finally {
      hostFetching = false;
    }
  }

  onMount(() => {
    refreshMinkStatus();
    if (aiSettings?.provider === "nioxs-host") {
      handleConnectNioxsHost();
    }
  });

  async function handleLoadMink() {
    minkBusy = true;
    minkProgress = { stage: "downloading", pct: 0, label: `Preparing ${minkDisplayName(aiSettings.tierId)}...` };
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

    <div class="on-field" style="margin-top:14px">
      <label class="on-label" for="settings-resume-template">Resume Template</label>
      <div style="margin-top:4px;max-width:260px">
        <select
          id="settings-resume-template"
          class="on-select"
          data-size="sm"
          style="width:100%;font-family:inherit"
          bind:value={resumeTemplate}
        >
          {#each resumeTemplates as tmpl (tmpl.value)}
            <option value={tmpl.value}>{tmpl.label}</option>
          {/each}
        </select>
      </div>
      <p class="on-card-desc" style="margin:4px 0 0;font-size:12px">Changes the print-ready resume sheet layout.</p>
    </div>

    <div class="on-field" style="margin-top:14px">
      <span class="on-label">Font Size</span>
      <div style="margin-top:6px">
        <div
          style="display:inline-flex;align-items:center;gap:4px;padding:3px;border:1px solid var(--on-border);border-radius:var(--on-radius-md,8px);background:var(--on-surface-muted,transparent)"
        >
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            style="min-width:40px;height:28px;border:0;background:var(--on-surface);font-weight:600"
            disabled={fontScale <= 0.85}
            onclick={() => stepFontScale(-0.05)}
            title="Decrease font size"
          >
            A−
          </button>
          <button
            type="button"
            class="on-btn"
            data-variant="ghost"
            data-size="sm"
            style="min-width:56px;height:28px;font-weight:600;color:var(--on-fg)"
            onclick={() => (fontScale = 1)}
            title="Reset to 100%"
          >
            {Math.round(fontScale * 100)}%
          </button>
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            style="min-width:40px;height:28px;border:0;background:var(--on-surface);font-weight:600"
            disabled={fontScale >= 1.3}
            onclick={() => stepFontScale(0.05)}
            title="Increase font size"
          >
            A+
          </button>
        </div>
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
          {#if aiSettings.provider === "nioxs-host"}
            {minkStatus.loaded ? "Connected" : "Offline"}
          {:else}
            {minkStatus.loaded ? "Loaded" : minkStatus.installed ? "Downloaded" : "Not downloaded"}
          {/if}
        </span>
      </div>
    </div>
    <p class="on-card-desc" style="margin-bottom:14px">
      {#if aiSettings.provider === "nioxs-host"}
        Connect to a local or LAN <code>nioxs serve</code> gateway so models and hardware are managed by the NioXS CLI.
      {:else}
        Runs 100% locally in your browser via WebGPU (with WASM SIMD fallback) to enhance resume sections for each JD.
      {/if}
    </p>

    <div class="on-grid-2" style="margin-bottom:14px">
      <div class="on-field" style="grid-column:1 / -1">
        <label class="on-label" for="ai-provider">AI Runtime</label>
        <select
          id="ai-provider"
          class="on-select"
          value={aiSettings.provider || "web-sdk"}
          onchange={(e) => {
            const nextProvider = e.currentTarget.value;
            aiSettings = {
              ...aiSettings,
              provider: nextProvider,
              hostUrl: aiSettings.hostUrl || DEFAULT_NIOXS_HOST_URL,
            };
            if (nextProvider === "nioxs-host") {
              handleConnectNioxsHost();
            } else {
              refreshMinkStatus();
            }
          }}
        >
          <option value="web-sdk">Browser SDK (@nio-labs/web-sdk)</option>
          <option value="nioxs-host">NioXS Host (nioxs serve CLI)</option>
        </select>
      </div>

      {#if aiSettings.provider === "nioxs-host"}
        <div class="on-field">
          <label class="on-label" for="nioxs-host-url">NioXS Host URL (IP / Port)</label>
          <input
            id="nioxs-host-url"
            class="on-input"
            type="url"
            placeholder="http://127.0.0.1:7460"
            value={aiSettings.hostUrl || DEFAULT_NIOXS_HOST_URL}
            oninput={(e) => {
              aiSettings = { ...aiSettings, hostUrl: e.currentTarget.value };
            }}
          />
        </div>

        <div class="on-field">
          <label class="on-label" for="nioxs-host-token">API Token (optional)</label>
          <input
            id="nioxs-host-token"
            class="on-input"
            type="password"
            placeholder="Leave blank if nioxs serve has no token"
            value={aiSettings.hostToken || ""}
            oninput={(e) => {
              aiSettings = { ...aiSettings, hostToken: e.currentTarget.value };
            }}
          />
        </div>

        <div class="on-field">
          <label class="on-label" for="nioxs-host-model">NioXS Model</label>
          {#if hostModels.length > 0}
            <select
              id="nioxs-host-model"
              class="on-select"
              value={aiSettings.hostModel || hostModels[0]?.id || ""}
              onchange={(e) => {
                aiSettings = { ...aiSettings, hostModel: e.currentTarget.value };
              }}
            >
              {#each hostModels as m}
                <option value={m.id}>{m.name} ({m.id})</option>
              {/each}
            </select>
          {:else}
            <input
              id="nioxs-host-model"
              class="on-input"
              type="text"
              placeholder="e.g. rhino-max, rhino-flash, mink-pro-3b (click Connect to load list)"
              value={aiSettings.hostModel || ""}
              oninput={(e) => {
                aiSettings = { ...aiSettings, hostModel: e.currentTarget.value };
              }}
            />
          {/if}
        </div>

        <div class="on-field">
          <label class="on-label" for="nioxs-host-transport">Connection Protocol</label>
          <select
            id="nioxs-host-transport"
            class="on-select"
            value={aiSettings.hostTransport || "ws"}
            onchange={(e) => {
              aiSettings = { ...aiSettings, hostTransport: e.currentTarget.value };
            }}
          >
            <option value="ws">WebSocket (ws:// — NioXS CLI)</option>
            <option value="http">HTTP (http:// — OpenAI SSE API)</option>
          </select>
        </div>
      {:else}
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
      {/if}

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

    {#if aiSettings.provider === "nioxs-host"}
      <div class="on-row" style="gap:8px;flex-wrap:wrap;align-items:center">
        <button type="button" class="on-btn" data-variant="primary" data-size="sm" disabled={hostFetching} onclick={handleConnectNioxsHost}>
          <i class="on-icon on-icon-refresh" style="--on-icon-size:14px" aria-hidden="true"></i>
          {hostFetching ? "Connecting..." : "Connect & Fetch Models"}
        </button>
        <span class="on-text-xs" style="color:var(--on-muted)">
          Terminal: <code>nioxs serve</code> (or set <code>NIOXS_LISTEN=0.0.0.0:7460</code> for LAN IP)
        </span>
      </div>
      {#if hostMsg}
        <p class="on-text-xs" style={`margin-top:8px;color:${hostError ? "var(--on-danger,#dc2626)" : "var(--on-success,#10b981)"}`}>
          {hostMsg}
        </p>
      {/if}
    {:else}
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
    {/if}
  </div>

  <div class="on-card">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;flex-wrap:wrap">
      <div style="display:flex;align-items:center;gap:8px">
        <i class="on-icon on-icon-database" style="--on-icon-size:16px;color:var(--on-accent)" aria-hidden="true"></i>
        <h3 class="on-card-title">Cloud Sync (BYO Turso)</h3>
      </div>
      {#if tursoConfig?.url?.trim() && tursoConfig?.token?.trim()}
        <span class="on-badge" style="font-size:11px;color:var(--on-success,#15803d);border-color:color-mix(in srgb, var(--on-success,#15803d) 30%, var(--on-border))">Configured</span>
      {:else}
        <span class="on-badge" style="font-size:11px">Local only</span>
      {/if}
    </div>
    <p class="on-card-desc" style="margin-bottom:14px">
      Optionally sync all profiles, applications, and preferences to your own Turso database via HTTP. Leave blank to keep everything 100% local in this browser.
    </p>

    <div class="on-grid-2" style="margin-bottom:12px">
      <div class="on-field">
        <label class="on-label" for="turso-url">Turso Database URL</label>
        <input
          id="turso-url"
          class="on-input"
          type="text"
          bind:value={tursoConfig.url}
          placeholder="libsql://your-db-org.turso.io"
          autocomplete="off"
        />
      </div>
      <div class="on-field">
        <label class="on-label" for="turso-token">Auth Token</label>
        <input
          id="turso-token"
          class="on-input"
          type="password"
          bind:value={tursoConfig.token}
          placeholder="eyJ..."
          autocomplete="off"
        />
      </div>
    </div>

    <div class="on-row" style="gap:8px;flex-wrap:wrap;align-items:center">
      <button
        type="button"
        class="on-btn"
        data-variant="primary"
        data-size="sm"
        disabled={syncBusy || tursoTesting || !tursoConfig?.url?.trim() || !tursoConfig?.token?.trim()}
        onclick={() => onTursoPush?.()}
      >
        <i class="on-icon on-icon-upload" style="--on-icon-size:14px" aria-hidden="true"></i>
        {syncBusy ? "Syncing..." : "Push to Turso"}
      </button>
      <button
        type="button"
        class="on-btn"
        data-variant="outline"
        data-size="sm"
        disabled={syncBusy || tursoTesting || !tursoConfig?.url?.trim() || !tursoConfig?.token?.trim()}
        onclick={() => onTursoPull?.()}
      >
        <i class="on-icon on-icon-download" style="--on-icon-size:14px" aria-hidden="true"></i>
        Pull from Turso
      </button>
      <button
        type="button"
        class="on-btn"
        data-variant="ghost"
        data-size="sm"
        disabled={syncBusy || tursoTesting || !tursoConfig?.url?.trim() || !tursoConfig?.token?.trim()}
        onclick={handleTestTurso}
      >
        {tursoTesting ? "Testing..." : "Test Connection"}
      </button>
      {#if tursoConfig?.lastSyncedAt}
        <span style="font-size:12px;color:var(--on-fg-muted);margin-left:auto">
          Last synced: {new Date(tursoConfig.lastSyncedAt).toLocaleString()}
        </span>
      {/if}
    </div>

    {#if syncStatus}
      <p style="margin:8px 0 0;font-size:12px;color:{syncError ? 'var(--on-danger,#dc2626)' : 'var(--on-accent)'}">{syncStatus}</p>
    {:else if tursoTestMsg}
      <p style="margin:8px 0 0;font-size:12px;color:{tursoTestError ? 'var(--on-danger,#dc2626)' : 'var(--on-success,#15803d)'}">{tursoTestMsg}</p>
    {/if}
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
