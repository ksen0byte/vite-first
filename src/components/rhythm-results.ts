import {updateLanguageUI} from "../localization/localization.ts";
import {mobilitySpeed, rhythmDelay, type RhythmBlock} from "../domain/forced-rhythm.ts";

function rhythmMetric(label: string, hint: string, value: string): string {
  return `<div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
    <div class="stat-title text-xs font-medium flex items-center justify-center gap-1">
      <span data-localize="${label}"></span>
      <span tabindex="0" class="tooltip tooltip-bottom cursor-help text-xs opacity-70 hover:opacity-100"
        data-localize-tip="${hint}" data-localize-aria="${hint}">(?)</span>
    </div>
    <div class="stat-value text-base sm:text-lg font-bold">${value}</div>
  </div>`;
}

function rhythmMetrics(blocks: readonly RhythmBlock[], errorPercentage: number) {
  const speed = mobilitySpeed(blocks);
  return [
    {label: "feedbackMobility", hint: "rhythmMobilityHelp",
      value: speed === undefined ? "—" : `${speed} <span data-localize="rhythmSpeedUnit"></span>`},
    {label: "feedbackStrength", hint: "rhythmStrengthHelp", value: `${errorPercentage.toFixed(2)}%`},
  ];
}

export function rhythmHighlights(blocks: readonly RhythmBlock[], errorPercentage: number): string {
  return `<div class="grid grid-cols-1 sm:grid-cols-2 border-b border-primary/20 divide-y sm:divide-y-0 sm:divide-x divide-primary/20">
    ${rhythmMetrics(blocks, errorPercentage).map(({label, hint, value}) => rhythmMetric(label, hint, value)).join("")}
  </div>`;
}

export function rhythmProfileRows(blocks: readonly RhythmBlock[], errorPercentage: number): string {
  return rhythmMetrics(blocks, errorPercentage).map(({label, hint, value}) => `
    <tr class="text-center bg-primary/10 font-semibold">
      <td><div class="inline-flex items-center justify-center gap-1">
        <strong data-localize="${label}"></strong>
        <span tabindex="0" class="tooltip tooltip-right cursor-help text-xs opacity-70 hover:opacity-100"
          data-localize-tip="${hint}" data-localize-aria="${hint}">(?)</span>
      </div></td>
      <td>${value}</td>
    </tr>`).join("");
}

export function rhythmTable(blocks: readonly RhythmBlock[], exposure: number, layout: "standard" | "results" = "standard"): string {
  const durationMs = (block: RhythmBlock) => block.count * (exposure + rhythmDelay(block.speed));
  const cells = (count: number, errors: number, ms: number) => `
    <td>${count}</td><td>${(ms / 1000).toFixed(2)}</td>
    <td>${errors}</td><td>${(100 * errors / count).toFixed(2)}%</td>`;
  const totals = blocks.reduce((sum, block) => ({
    count: sum.count + block.count,
    errors: sum.errors + block.errors,
    ms: sum.ms + durationMs(block),
  }), {count: 0, errors: 0, ms: 0});

  const scrollable = layout === "results" && blocks.length > 3;
  return `<div ${scrollable ? 'tabindex="0" role="region" data-localize-aria="rhythmScroll"' : ""} class="overflow-auto ${layout === "results" ? "rhythm-scroll max-h-[178px]" : "max-h-[50vh]"} shrink-0 rounded-box bg-base-100 border border-base-300 text-sm font-normal">
    <table class="table table-zebra table-sm tabular-nums [&_th]:whitespace-normal [&_th]:text-center [&_td]:text-center">
      <thead class="sticky top-0 bg-base-200"><tr>
        <th><span data-localize="rhythmBlock"></span>${scrollable ? ' <span class="whitespace-nowrap font-medium text-base-content" data-block-range></span>' : ""}</th>
        <th><span data-localize="rhythmSpeed"></span> (<span data-localize="rhythmSpeedUnit"></span>)</th>
        <th data-localize="statStimuliProcessed"></th>
        <th><span data-localize="durationLabel"></span> (<span data-localize="s"></span>)</th>
        <th data-localize="rhythmErrors"></th><th data-localize="rhythmErrorRate"></th>
      </tr></thead>
      <tbody>${blocks.map((b, i) => `<tr><td>${i + 1}</td><td>${b.speed}</td>
        ${cells(b.count, b.errors, durationMs(b))}</tr>`).join("")}</tbody>
      ${blocks.length > 1 ? `<tfoot class="sticky bottom-0 border-t border-base-300 bg-base-200 text-base-content font-semibold">
        <tr><th scope="row" data-localize="rhythmTotal"></th><td>—</td>
          ${cells(totals.count, totals.errors, totals.ms)}</tr>
      </tfoot>` : ""}
    </table>
  </div>`;
}

// Each hidden body row accounts for one row height of scroll distance
// above or below the visible range. The header and total stay fixed.
export function setupRhythmScroll(appContainer: HTMLElement): void {
  const scrollArea = appContainer.querySelector<HTMLElement>(".rhythm-scroll");
  const range = scrollArea?.querySelector<HTMLElement>("[data-block-range]");
  if (scrollArea && range) {
    const rows = scrollArea.querySelectorAll("tbody tr");
    const updateRange = () => {
      const height = rows[0].getBoundingClientRect().height;
      if (!height) return;
      const first = Math.round(scrollArea.scrollTop / height) + 1;
      const last = rows.length - Math.round((scrollArea.scrollHeight - scrollArea.clientHeight - scrollArea.scrollTop) / height);
      range.textContent = `${first}–${last} / ${rows.length} ↕`;
    };
    scrollArea.addEventListener("scroll", updateRange);
    updateRange();
  }
}

export function showBlockBreak(
  container: HTMLElement,
  blocks: readonly RhythmBlock[],
  exposureMs: number,
  nextSpeed: number,
  actions: {abort: () => void; resume: () => void},
): void {
  container.innerHTML = `
    <section class="card w-full min-w-0 max-w-4xl bg-base-100 text-base-content text-base font-normal mx-4 shadow-lg">
      <div class="card-body gap-5 p-5 sm:p-8 text-center">
        <div class="space-y-2">
          <h2 class="text-2xl font-bold" data-localize="rhythmPassed"></h2>
          <p class="text-base text-base-content/75" data-localize="rhythmRest"></p>
        </div>
        ${rhythmTable(blocks, exposureMs)}
        <div class="flex flex-wrap items-center justify-center gap-1 text-base">
          <span data-localize="rhythmNextSpeed"></span>
          <strong>${nextSpeed} <span data-localize="rhythmSpeedUnit"></span></strong>
        </div>
        <div class="flex flex-wrap justify-center gap-3">
          <button id="rhythm-abort" class="btn btn-outline btn-error" data-localize="rhythmAbort"></button>
          <button id="rhythm-continue" class="btn btn-primary" data-localize="rhythmContinue"></button>
        </div>
      </div>
    </section>`;
  updateLanguageUI(container);
  container.querySelector("#rhythm-abort")?.addEventListener("click", actions.abort);
  container.querySelector("#rhythm-continue")?.addEventListener("click", actions.resume);
}
