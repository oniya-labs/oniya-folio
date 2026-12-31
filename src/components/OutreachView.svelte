<script>
  import { generateOutreachWithMink, MINK_FLAVORS } from "../lib/minkAi.js";

  let {
    profile,
    tailorResult = null,
    jd,
    beforeScore = null,
    coverLetter = "",
    kudosMessage = "",
    kudosChannel = "linkedin",
    aiSettings = { tierId: "mink-1.5b", backend: "gpu", tone: "executive" },
    onCoverLetterChange,
    onKudosMessageChange,
    onKudosChannelChange,
  } = $props();

  let activeProfile = $derived(tailorResult?.tailoredProfile || profile);
  let matchedSkills = $derived(beforeScore?.matchedSkills || []);
  let hasJd = $derived(Boolean(jd?.rawText?.trim() || jd?.title));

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
      label: `Preparing ${aiSettings?.tierId || "mink-1.5b"}...`,
      preview: "",
    };

    try {
      const result = await generateOutreachWithMink({
        kind,
        channel: kudosChannel || "linkedin",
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
  <div class="on-card" style="padding:14px 18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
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
  <div class="on-card" style="padding:18px 20px">
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px">
      <div>
        <h3 class="on-card-title" style="margin:0">Cover Letter</h3>
        <p class="on-card-desc" style="margin:2px 0 0">
          Tailored 3-paragraph letter generated by Mink from your profile, matched skills, and JD.
        </p>
      </div>
      <div class="on-row" style="align-items:center;gap:6px;flex-wrap:wrap">
        {#if copiedKind === "cover"}
          <span class="on-badge" style="font-size:11.5px;color:var(--on-accent)">Copied</span>
        {/if}
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          style="height:30px;padding:0 10px;font-size:12px;display:inline-flex;align-items:center;gap:5px"
          disabled={!coverLetter?.trim()}
          onclick={() => copyText("cover", coverLetter)}
        >
          <i class="on-icon on-icon-copy" style="--on-icon-size:13px" aria-hidden="true"></i>
          Copy
        </button>
        <button
          type="button"
          class="on-btn"
          data-variant="ghost"
          data-size="sm"
          style="height:30px;padding:0 10px;font-size:12px;display:inline-flex;align-items:center;gap:5px"
          disabled={!coverLetter?.trim()}
          onclick={downloadCoverTxt}
        >
          <i class="on-icon on-icon-download" style="--on-icon-size:13px" aria-hidden="true"></i>
          Export TXT
        </button>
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

    <div class="on-row" style="gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <input
        class="on-input"
        style="flex:1;min-width:220px;height:32px;font-size:12.5px"
        bind:value={coverCustom}
        placeholder="Optional custom instruction (e.g. highlight banking security, keep under 220 words)..."
      />
    </div>

    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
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

    <textarea
      class={["on-textarea", "mink-autogrow", busyKind === "cover" && "mink-field-active"]}
      rows="10"
      style="width:100%;line-height:1.6"
      {@attach (el) => autoGrow(el, coverLetter)}
      value={coverLetter}
      oninput={(e) => onCoverLetterChange?.(e.currentTarget.value)}
      placeholder="Click Generate with Mink to draft a tailored cover letter for this role..."
    ></textarea>
  </div>

  <!-- Recruiter Kudos / Outreach Message Card -->
  <div class="on-card" style="padding:18px 20px">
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
