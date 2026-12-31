<script>
  import { generateOutreachWithMink, MINK_FLAVORS, minkDisplayName } from "../lib/minkAi.js";

  let {
    profile,
    tailorResult = null,
    jd,
    beforeScore = null,
    coverLetter = "",
    coverLength = "concise",
    kudosMessage = "",
    kudosChannel = "linkedin",
    aiSettings = { tierId: "mink-1.5b", backend: "gpu", tone: "executive" },
    onCoverLetterChange,
    onCoverLengthChange,
    onKudosMessageChange,
    onKudosChannelChange,
  } = $props();

  let activeProfile = $derived(tailorResult?.tailoredProfile || profile);
  let matchedSkills = $derived(beforeScore?.matchedSkills || []);
  let hasJd = $derived(Boolean(jd?.rawText?.trim() || jd?.title));
  let showPdfPreview = $state(false);
  let showCoverExportMenu = $state(false);
  let formattedDate = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  let busyKind = $state("");
  let status = $state(null);
  let elapsed = $state(0);
  let abortCtrl = null;
  let timer = null;

  let coverCustom = $state("");
  let kudosCustom = $state("");
  let coverFlavors = $state([]);
  let copiedKind = $state("");

  function autoGrow(node, _val) {
    const resize = () => {
      node.style.height = "auto";
      node.style.height = `${Math.max(110, node.scrollHeight)}px`;
    };
    resize();
    node.addEventListener("input", resize);
    return () => node.removeEventListener("input", resize);
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function cancelGen() {
    abortCtrl?.abort();
    abortCtrl = null;
    stopTimer();
    busyKind = "";
    status = null;
    elapsed = 0;
  }

  async function runGenerate(kind) {
    if (busyKind) return;
    busyKind = kind;
    abortCtrl = new AbortController();
    elapsed = 0;
    stopTimer();
    timer = setInterval(() => { elapsed += 1; }, 1000);
    status = {
      stage: "loading",
      pct: 0,
      label: `Preparing ${minkDisplayName(aiSettings?.tierId)}...`,
      preview: "",
    };

    try {
      const result = await generateOutreachWithMink({
        kind,
        channel: kudosChannel || "linkedin",
        coverLength: coverLength || "concise",
        profile: activeProfile,
        jd,
        matchedSkills,
        tone: aiSettings?.tone || "executive",
        flavor: kind === "cover" ? coverFlavors : [],
        customInstruction: kind === "cover" ? coverCustom : kudosCustom,
        tierId: aiSettings?.tierId || "mink-1.5b",
        backendPref: aiSettings?.backend || "gpu",
        signal: abortCtrl.signal,
        onProgress: (p) => {
          status = p;
        },
        onToken: (partial) => {
          if (kind === "cover") onCoverLetterChange?.(partial);
          else onKudosMessageChange?.(partial);
        },
      });
      if (result) {
        if (kind === "cover") onCoverLetterChange?.(result);
        else onKudosMessageChange?.(result);
      }
      status = null;
    } catch (err) {
      if (err?.name === "AbortError" || abortCtrl?.signal?.aborted) {
        status = null;
      } else {
        status = { pct: 0, label: `Mink error: ${err?.message || err}`, error: true };
      }
    } finally {
      stopTimer();
      abortCtrl = null;
      busyKind = "";
    }
  }

  async function copyText(kind, text) {
    if (!text?.trim()) return;
    await navigator.clipboard.writeText(text);
    copiedKind = kind;
    setTimeout(() => {
      if (copiedKind === kind) copiedKind = "";
    }, 2000);
  }

  function downloadCoverTxt() {
    if (!coverLetter?.trim()) return;
    const blob = new Blob([coverLetter], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const slug = (jd?.title || "cover-letter").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    a.download = `${slug || "cover-letter"}-cover-letter.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function toggleFlavor(id) {
    coverFlavors = coverFlavors.includes(id)
      ? coverFlavors.filter((f) => f !== id)
      : [...coverFlavors, id];
  }
</script>

<div class="on-stack" style="gap:16px">
  <!-- Alignment Context -->
  <div class="on-card no-print" style="padding:14px 18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
    <div class="on-row" style="align-items:center;gap:8px;flex-wrap:wrap">
      <span style="font-size:12px;font-weight:600;color:var(--on-fg-muted)">JD Alignment:</span>
      {#if hasJd}
        <span class="on-badge" style="font-size:12px">
          {jd?.title || "Target Role"}{jd?.company ? ` · ${jd.company}` : ""}
        </span>
      {:else}
        <span class="on-card-desc" style="font-size:12px">Add a job description in JD Match &amp; Tailor for tighter targeting.</span>
      {/if}
      {#each matchedSkills.slice(0, 6) as sk}
        <span class="on-badge" style="font-size:11.5px;color:var(--on-accent);border-color:color-mix(in srgb,var(--on-accent) 30%,var(--on-border))">{sk}</span>
      {/each}
    </div>
  </div>

  <!-- Cover Letter Card -->
  <div class="on-card" style={showPdfPreview ? "padding:0;border:none;background:transparent;box-shadow:none" : "padding:18px 20px"}>
    <div class="no-print" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px">
      <div>
        <h3 class="on-card-title" style="margin:0">Cover Letter</h3>
        <p class="on-card-desc" style="margin:2px 0 0">
          Tailored {coverLength === "full" ? "full-page PDF" : "concise"} letter generated by Mink from your profile, matched skills, and JD.
        </p>
      </div>
      <div class="on-row" style="align-items:center;gap:6px;flex-wrap:wrap">
        <div class="on-row" style="gap:3px;padding:3px;border:1px solid var(--on-border);border-radius:var(--on-radius-md);background:var(--on-surface-muted)">
          <button
            type="button"
            class="on-btn"
            data-variant={coverLength !== "full" ? "primary" : "ghost"}
            data-size="sm"
            style="height:24px;padding:0 9px;font-size:11.5px;border-radius:calc(var(--on-radius-md) - 3px)"
            onclick={() => { onCoverLengthChange?.("concise"); showPdfPreview = false; }}
          >
            Concise
          </button>
          <button
            type="button"
            class="on-btn"
            data-variant={coverLength === "full" ? "primary" : "ghost"}
            data-size="sm"
            style="height:24px;padding:0 9px;font-size:11.5px;border-radius:calc(var(--on-radius-md) - 3px)"
            onclick={() => { onCoverLengthChange?.("full"); showPdfPreview = true; }}
          >
            Full PDF
          </button>
        </div>
        {#if copiedKind === "cover"}
          <span class="on-badge" style="font-size:11.5px;color:var(--on-accent)">Copied</span>
        {/if}
        <div
          style="position:relative"
          {@attach (el) => {
            const onDocClick = (e) => {
              if (showCoverExportMenu && !el.contains(e.target)) showCoverExportMenu = false;
            };
            document.addEventListener("pointerdown", onDocClick);
            return () => document.removeEventListener("pointerdown", onDocClick);
          }}
        >
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            aria-expanded={showCoverExportMenu}
            style="height:30px;padding:0 10px;font-size:12px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap"
            onclick={() => (showCoverExportMenu = !showCoverExportMenu)}
          >
            <i class="on-icon on-icon-sliders" style="--on-icon-size:13px" aria-hidden="true"></i>
            Export
            <i class="on-icon on-icon-chevron-down" style="--on-icon-size:12px;opacity:0.7" aria-hidden="true"></i>
          </button>

          {#if showCoverExportMenu}
            <div
              class="on-card"
              role="menu"
              aria-label="Cover letter actions"
              style="position:absolute;right:0;top:calc(100% + 6px);z-index:45;width:210px;padding:8px;display:flex;flex-direction:column;gap:4px;box-shadow:var(--on-shadow-md,0 10px 28px rgba(15,23,42,0.16))"
            >
              <button
                type="button"
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                style="width:100%;height:30px;justify-content:flex-start;padding:0 8px;font-size:12px;display:inline-flex;align-items:center;gap:7px"
                onclick={() => { showPdfPreview = !showPdfPreview; showCoverExportMenu = false; }}
              >
                <i class="on-icon on-icon-eye" style="--on-icon-size:13px" aria-hidden="true"></i>
                {showPdfPreview ? "Edit Text" : "PDF Preview"}
              </button>
              <button
                type="button"
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                style="width:100%;height:30px;justify-content:flex-start;padding:0 8px;font-size:12px;display:inline-flex;align-items:center;gap:7px"
                disabled={!coverLetter?.trim()}
                onclick={() => { copyText("cover", coverLetter); showCoverExportMenu = false; }}
              >
                <i class="on-icon on-icon-copy" style="--on-icon-size:13px" aria-hidden="true"></i>
                Copy Text
              </button>
              <button
                type="button"
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                style="width:100%;height:30px;justify-content:flex-start;padding:0 8px;font-size:12px;display:inline-flex;align-items:center;gap:7px"
                disabled={!coverLetter?.trim()}
                onclick={() => { downloadCoverTxt(); showCoverExportMenu = false; }}
              >
                <i class="on-icon on-icon-download" style="--on-icon-size:13px" aria-hidden="true"></i>
                Export TXT
              </button>
              <button
                type="button"
                class="on-btn"
                data-variant="ghost"
                data-size="sm"
                style="width:100%;height:30px;justify-content:flex-start;padding:0 8px;font-size:12px;display:inline-flex;align-items:center;gap:7px"
                disabled={!coverLetter?.trim()}
                onclick={() => { showPdfPreview = true; showCoverExportMenu = false; setTimeout(() => window.print(), 60); }}
              >
                <i class="on-icon on-icon-printer" style="--on-icon-size:13px" aria-hidden="true"></i>
                Print / Save PDF
              </button>
            </div>
          {/if}
        </div>
        {#if busyKind === "cover"}
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            style="height:30px;padding:0 10px;font-size:12px"
            onclick={cancelGen}
          >
            Cancel
          </button>
        {:else}
          <button
            type="button"
            class="on-btn"
            data-variant="primary"
            data-size="sm"
            style="height:30px;padding:0 12px;font-size:12px;display:inline-flex;align-items:center;gap:5px"
            disabled={Boolean(busyKind)}
            onclick={() => runGenerate("cover")}
          >
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
            {coverLetter?.trim() ? "Regenerate with Mink" : "Generate with Mink"}
          </button>
        {/if}
      </div>
    </div>

    <div class="on-row no-print" style="gap:8px;margin-bottom:10px;flex-wrap:wrap;align-items:center">
      <input
        class="on-input"
        style="flex:1;min-width:220px;height:32px;font-size:12.5px"
        bind:value={coverCustom}
        placeholder="Optional custom instruction (e.g. highlight banking security, keep under 220 words)..."
      />
    </div>

    <div class="no-print" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
      {#each MINK_FLAVORS.slice(0, 7) as fl}
        <button
          type="button"
          class="on-btn"
          data-variant={coverFlavors.includes(fl.id) ? "primary" : "outline"}
          data-size="sm"
          style="height:24px;padding:0 9px;font-size:11.5px;border-radius:999px"
          onclick={() => toggleFlavor(fl.id)}
        >
          {fl.label}
        </button>
      {/each}
    </div>

    {#if showPdfPreview}
      <article class="on-card resume-sheet" style="padding:36px 42px;width:100%;max-width:820px;margin:0 auto">
        <header style="border-bottom:1.5px solid var(--on-border);padding-bottom:14px;margin-bottom:20px">
          <h1 style="margin:0;font-size:22px;font-weight:700;letter-spacing:-0.01em">
            {activeProfile?.name || "Your Name"}
          </h1>
          {#if activeProfile?.headline}
            <div style="font-size:13px;color:var(--on-fg-muted);margin-top:3px">
              {String(activeProfile.headline).split("|")[0].trim()}
            </div>
          {/if}
          <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--on-fg-muted);margin-top:8px">
            {#if activeProfile?.email}<span>{activeProfile.email}</span>{/if}
            {#if activeProfile?.phone}<span>{activeProfile.phone}</span>{/if}
            {#if activeProfile?.location}<span>{activeProfile.location}</span>{/if}
          </div>
        </header>

        <div style="font-size:12.5px;color:var(--on-fg-muted);margin-bottom:16px">
          <div>{formattedDate}</div>
          {#if jd?.title || jd?.company}
            <div style="margin-top:6px;font-weight:600;color:var(--on-fg)">
              Re: {jd?.title || "Application"}{jd?.company ? ` — ${jd.company}` : ""}
            </div>
          {/if}
        </div>

        <div style="font-size:13.5px;line-height:1.7;white-space:pre-wrap">
          {coverLetter || "Click Generate with Mink to draft your cover letter."}
        </div>
      </article>
    {:else}
      <textarea
        class={["on-textarea", "mink-autogrow", busyKind === "cover" && "mink-field-active"]}
        rows="10"
        style="width:100%;line-height:1.6"
        {@attach (el) => autoGrow(el, coverLetter)}
        value={coverLetter}
        oninput={(e) => onCoverLetterChange?.(e.currentTarget.value)}
        placeholder="Click Generate with Mink to draft a tailored cover letter for this role..."
      ></textarea>
    {/if}
  </div>

  <!-- Recruiter Kudos / Outreach Message Card -->
  <div class="on-card no-print" style="padding:18px 20px">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px">
      <div>
        <h3 class="on-card-title" style="margin:0">Recruiter Kudos &amp; Outreach Message</h3>
        <p class="on-card-desc" style="margin:2px 0 0">
          Short, ready-to-send note for recruiters or hiring managers aligned with your matched skills.
        </p>
      </div>
      <div class="on-row" style="align-items:center;gap:6px;flex-wrap:wrap">
        {#if copiedKind === "kudos"}
          <span class="on-badge" style="font-size:11.5px;color:var(--on-accent)">Copied</span>
        {/if}
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          style="height:30px;padding:0 10px;font-size:12px;display:inline-flex;align-items:center;gap:5px"
          disabled={!kudosMessage?.trim()}
          onclick={() => copyText("kudos", kudosMessage)}
        >
          <i class="on-icon on-icon-copy" style="--on-icon-size:13px" aria-hidden="true"></i>
          Copy
        </button>
        {#if busyKind === "kudos"}
          <button
            type="button"
            class="on-btn"
            data-variant="outline"
            data-size="sm"
            style="height:30px;padding:0 10px;font-size:12px"
            onclick={cancelGen}
          >
            Cancel
          </button>
        {:else}
          <button
            type="button"
            class="on-btn"
            data-variant="primary"
            data-size="sm"
            style="height:30px;padding:0 12px;font-size:12px;display:inline-flex;align-items:center;gap:5px"
            disabled={Boolean(busyKind)}
            onclick={() => runGenerate("kudos")}
          >
            <i class="on-icon on-icon-sparkles" style="--on-icon-size:13px" aria-hidden="true"></i>
            {kudosMessage?.trim() ? "Regenerate" : "Generate Kudos"}
          </button>
        {/if}
      </div>
    </div>

    <div class="on-row" style="align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
      <div class="on-row" style="gap:4px;padding:3px;border:1px solid var(--on-border);border-radius:var(--on-radius-md);background:var(--on-surface-muted)">
        {#each [
          { id: "linkedin", label: "LinkedIn DM" },
          { id: "email", label: "Email Intro" },
          { id: "followup", label: "Follow-Up" },
        ] as ch}
          <button
            type="button"
            class="on-btn"
            data-variant={kudosChannel === ch.id ? "primary" : "ghost"}
            data-size="sm"
            style="height:26px;padding:0 10px;font-size:12px;border-radius:calc(var(--on-radius-md) - 3px)"
            onclick={() => onKudosChannelChange?.(ch.id)}
          >
            {ch.label}
          </button>
        {/each}
      </div>
      <input
        class="on-input"
        style="flex:1;min-width:200px;height:32px;font-size:12.5px"
        bind:value={kudosCustom}
        placeholder="Optional note (e.g. mention open-source work or quick call)..."
      />
    </div>

    <textarea
      class={["on-textarea", "mink-autogrow", busyKind === "kudos" && "mink-field-active"]}
      rows="5"
      style="width:100%;line-height:1.6"
      {@attach (el) => autoGrow(el, kudosMessage)}
      value={kudosMessage}
      oninput={(e) => onKudosMessageChange?.(e.currentTarget.value)}
      placeholder="Click Generate Kudos to draft a short recruiter message..."
    ></textarea>
  </div>
</div>

{#if status}
  <div class="mink-pill-float no-print" role="status" aria-live="polite">
    <div class="mink-pill-row">
      <span class={["mink-pulse", status.error && "is-error"]}></span>
      <i class="on-icon on-icon-sparkles" style="--on-icon-size:14px;color:var(--on-accent)" aria-hidden="true"></i>
      <span style="font-size:12.5px;font-weight:500;color:{status.error ? 'var(--on-danger)' : 'var(--on-fg)'}">
        {status.label}
      </span>
      {#if !status.error && elapsed > 0}
        <span style="font-size:11.5px;color:var(--on-fg-muted);font-variant-numeric:tabular-nums">{elapsed}s</span>
      {/if}
      <button
        type="button"
        class="on-btn"
        data-variant="ghost"
        data-size="sm"
        style="margin-left:auto;height:24px;padding:0 8px;font-size:11.5px"
        onclick={status.error ? () => (status = null) : cancelGen}
      >
        {status.error ? "Dismiss" : "Cancel"}
      </button>
    </div>
  </div>
{/if}
