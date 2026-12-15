import {reactionTimeUpperBoundMs} from "../stats/response-window.ts";
import {isCompleteAssessment, rhythmBlocks} from "../domain/forced-rhythm.ts";
import {setupRhythmScroll, rhythmHighlights, rhythmTable} from "../components/rhythm-results.ts";
// results-screen.ts

import {setupHeader} from "../components/header.ts";
import {setupFooter} from "../components/footer.ts";
import {drawExposureTimeChart} from "../components/exposure-time-chart.ts";
import {localize, updateLanguageUI} from "../localization/localization.ts";
import {MultiHandReactionTimeStats, ERRORS_AND_CORRECT_REJECTIONS, ReactionTimeStats} from "../stats/ReactionTimeStats.ts";
import {getTestsForUser, saveTestRecord, upsertUser} from "../db/operations.ts";
import {TestRecord} from "../db/db.ts";
import AppContextManager from "../config/AppContextManager.ts";
import Router from "../routing/router.ts";
import {TrialResult, TestMode, TestSettings, OptimalSettings, FeedbackMobilitySettings, FeedbackStrengthSettings, isForcedRhythm, isFeedback, feedbackTuning} from "../config/domain.ts";
import {summarizeExposure} from "../stats/exposure-curve.ts";
import {getHandLocalizationKey} from "../config/settings.ts";
import {calculateCpiFromStats, getTestStats, CrtTestType} from "../stats/central-processing.ts";
import {features} from '../config/features.ts';

type NextTestRecommendation =
  | {kind: 'feedback-protocol'}
  | {kind: 'sequence-complete'}
  | {kind: 'next-test'; settings: OptimalSettings};

type SaveDestination =
  | {kind: 'profile'}
  | {kind: 'next-test-settings'; settings: OptimalSettings};

function recommendNextTest(completedSettings: TestSettings): NextTestRecommendation {
  if (completedSettings.protocolMode !== 'optimal') return {kind: 'feedback-protocol'};
  switch (completedSettings.testType) {
    case 'svmr':
      return {kind: 'next-test', settings: {...completedSettings, testType: 'crt1-3'}};
    case 'crt1-3':
      return {kind: 'next-test', settings: {...completedSettings, testType: 'crt2-3'}};
    case 'crt2-3':
      return {kind: 'sequence-complete'};
  }
}

export function setupResultsScreen(
  appContainer: HTMLElement,
  reactionTimes: Map<number, TrialResult>
) {
  const trialResults = Array.from(reactionTimes.values());

  if (!trialResults.length) {
    appContainer.innerHTML = `
      <div id="results-screen" class="flex flex-col flex-grow bg-base-200 text-base-content p-4">
        <h2 class="text-2xl font-bold mb-4" data-localize="noReactionTimes">No Reaction Times</h2>
      </div>
    `;
    setupHeader(appContainer);
    setupFooter(appContainer, footerHtml({kind: 'sequence-complete'}, false), []);
    updateLanguageUI();
    return;
  }

  // Frequency distribution
  const testSettings = AppContextManager.getContext().testSettings;
  const isRhythmSession = isForcedRhythm(testSettings);
  const canSave = !isRhythmSession || isCompleteAssessment(testSettings, trialResults);
  const blocks = isRhythmSession ? rhythmBlocks(trialResults) : [];
  const nextTestRecommendation = recommendNextTest(testSettings);
  const isFeedbackSession = isFeedback(testSettings);
  const testType = testSettings.testType;
  const rtUpperBound = reactionTimeUpperBoundMs(testSettings);
  const multiHandStats = new MultiHandReactionTimeStats(trialResults, rtUpperBound, 100, "Current test results", testType);
  const reactionTimeStats = multiHandStats.total;
  const showHandBreakdown = testType === "crt2-3";
  const errorBreakdownStats = errorAndRejectionStatsHtml(multiHandStats, showHandBreakdown);
  const exposureSummary = isFeedback(testSettings) ? feedbackExposureStatsHtml(trialResults, testSettings) : "";

  const functionalLevelVal = reactionTimeStats.calculateFunctionalLevel();
  const reactionStability = reactionTimeStats.calculateReactionStability();
  const functionalCapabilities = reactionTimeStats.calculateFunctionalCapabilities();

  // Render
  appContainer.innerHTML = `
    <div id="results-screen" class="flex flex-col flex-1 min-h-0 lg:h-[calc(100vh-8rem)] lg:max-h-[calc(100vh-8rem)] p-3 sm:p-4 space-y-2 sm:space-y-3 overflow-y-auto ${isRhythmSession ? "" : "lg:overflow-hidden"}">
      <!-- Title & Info -->
      <div class="flex items-center justify-between mb-1 flex-wrap gap-2">
        <h2 class="text-xl sm:text-2xl font-bold" data-localize="testResultsTitle">Test Results</h2>
        ${testType !== "crt2-3" ? `
        <div id="results-hand-badge" class="badge badge-md sm:badge-lg badge-outline gap-2">
          <strong data-localize="handLabel"></strong>:
          <span data-localize="${getHandLocalizationKey(testSettings.hand)}"></span>
        </div>` : ""}
      </div>

      <!-- Important measures share one highlighted panel. -->
      <div id="important-stats-group" class="bg-primary/10 ring-2 ring-primary ring-inset rounded-box shadow w-full shrink-0">
      ${isRhythmSession && testSettings.training ? '<div class="text-center p-2" data-localize="rhythmTraining"></div>' : ""}
      ${isRhythmSession ? rhythmHighlights(blocks, reactionTimeStats.errorPercentage) : ""}
      <div id="primary-stats-grid" class="grid grid-cols-1 ${features.advancedAnalysis ? (testType === 'crt2-3' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3') : ''} divide-y sm:divide-y-0 sm:divide-x divide-primary/20 w-full">

        <!-- Mean -->
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium" data-localize="statMean">Mean</div>
          <div class="stat-value text-base sm:text-lg font-bold">${(reactionTimeStats.meanVal === null ? "N/A" : `${reactionTimeStats.meanVal.toFixed(2)} ${localize("ms")}`)}</div>
          ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => `${stats.meanVal.toFixed(2)} ${localize("ms")}`)}
        </div>

        <!-- Motor Component -->
        ${features.advancedAnalysis ? `
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium flex items-center justify-center gap-1">
            <span data-localize="motorComponentLabel">Motor Component</span>
            <span class="tooltip tooltip-bottom cursor-help text-xs opacity-70 hover:opacity-100" data-localize-tip="motorComponentHelp" data-tip="${localize('motorComponentHelp')}">(?)</span>
          </div>
          <div class="stat-value text-base sm:text-lg font-bold">
            ${formatMotorComponentHtml(reactionTimeStats)}
          </div>
          ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) =>
            formatMotorComponentText(stats)
          )}
        </div>

        <!-- Sensory Component for every test type -->
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium flex items-center justify-center gap-1">
            <span data-localize="sensoryComponentLabel">Sensory Component</span>
            <span class="tooltip tooltip-bottom cursor-help text-xs opacity-70 hover:opacity-100" data-localize-tip="sensoryComponentHelp" data-tip="${localize('sensoryComponentHelp')}">(?)</span>
          </div>
          <div class="stat-value text-base sm:text-lg font-bold">
            ${formatSensoryComponentHtml(reactionTimeStats)}
          </div>
          ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, formatSensoryComponentHtml)}
        </div>
        ` : ''}
        ${features.advancedAnalysis && testType === "crt2-3" ? `
        <div id="cpi-result-stat" class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium flex items-center justify-center gap-1">
            <span data-localize="statCpi23"></span>
            <span class="tooltip tooltip-bottom cursor-help text-xs opacity-70 hover:opacity-100" data-localize-tip="cpiBaselineHelp" data-tip="${localize('cpiBaselineHelp')}">(?)</span>
          </div>
          <div id="cpi-result-value" class="stat-value text-base sm:text-lg font-bold">
            <span class="loading loading-spinner loading-xs"></span>
          </div>
          <div id="cpi-result-desc" class="stat-desc w-full max-w-full whitespace-normal break-words text-[10px] leading-tight sm:text-xs"></div>
        </div>
        ` : ""}

      </div>
      ${exposureSummary}
      </div>

      <!-- Supporting measures share one divided strip. -->
      <div id="supporting-stats-group" class="grid grid-cols-1 sm:grid-cols-5 bg-base-100 rounded-box border border-base-300 shadow divide-y sm:divide-y-0 sm:divide-x divide-base-300 w-full shrink-0">
        <!-- Count -->
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium" data-localize="statCount">Count</div>
          <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.count}${filteredCountHtml(reactionTimeStats.filteredCount)}</div>
          ${handBreakdownDescHtml(multiHandStats.left.count, multiHandStats.right.count, showHandBreakdown)}
        </div>

        <!-- Mode -->
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium" data-localize="statMode">Median</div>
          <div class="stat-value text-base sm:text-lg font-bold">${(reactionTimeStats.modeVal === null ? "N/A" : `${reactionTimeStats.modeVal.toFixed(2)} ${localize("ms")}`)}</div>
          ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => stats.modeVal === null ? "N/A" : `${stats.modeVal.toFixed(2)} ${localize("ms")}`)}
        </div>

        <!-- Std Dev -->
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium" data-localize="statStdDev">Std Dev</div>
          <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.stdevVal.toFixed(2)} <span data-localize="ms"></span></div>
          ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => `${stats.stdevVal.toFixed(2)} ${localize("ms")}`)}
        </div>
        
        <!-- Coefficient of Variation -->
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium" data-localize="statCV">CV</div>
          <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.cvVal.toFixed(2)}%</div>
          ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => `${stats.cvVal.toFixed(2)}%`)}
        </div>

        <!-- Discretized Shannon Entropy -->
        <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
          <div class="stat-title text-xs font-medium" data-localize="statEntropy">Shannon Entropy</div>
          <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.entropyVal.toFixed(3)} <span data-localize="bits"></span></div>
          ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => `${stats.entropyVal.toFixed(3)} ${localize("bits")}`)}
        </div>

      </div>

      <!-- Secondary Stats Row (Errors + Percentiles + Loskutova functional-state metrics) -->
      <div id="secondary-stats-grid" class="grid grid-cols-1 lg:grid-cols-12 gap-2 w-full">
        <!-- Errors block -->
        <div id="error-stats-group" class="grid grid-cols-3 sm:grid-cols-7 ${testType === 'svmr' ? 'lg:col-span-7' : 'lg:col-span-9'} bg-base-100 rounded-box border border-base-300 shadow divide-x divide-base-300 w-full overflow-hidden">
          <!-- Errors Total -->
          <div class="stat p-1 sm:p-2 place-items-center text-center">
            <div class="stat-title whitespace-normal text-xs leading-tight font-medium" data-localize="statErrorsTotal">Errors Total</div>
            <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.errorCount}</div>
            ${handBreakdownDescHtml(multiHandStats.left.errorCount, multiHandStats.right.errorCount, showHandBreakdown)}
          </div>

          <!-- Error Percentage -->
          <div class="stat p-1 sm:p-2 place-items-center text-center">
            <div class="stat-title whitespace-normal text-xs leading-tight font-medium" data-localize="statErrorsPercentage">Error Rate</div>
            <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.errorPercentage.toFixed(2)}%</div>
            ${handBreakdownDescHtml(multiHandStats.left.errorPercentage, multiHandStats.right.errorPercentage, showHandBreakdown, (value) => `${value.toFixed(2)}%`)}
          </div>

          ${errorBreakdownStats}
        </div>

        <!-- Reaction-time percentiles block -->
        <div id="percentile-stats-group" class="grid grid-cols-2 ${testType === 'svmr' ? 'lg:col-span-2' : 'lg:col-span-3'} bg-base-100 rounded-box border border-base-300 shadow divide-x divide-base-300 w-full overflow-hidden">
          <!-- p50 -->
          <div class="stat p-1 sm:p-2 place-items-center text-center">
            <div class="stat-title text-xs font-medium" data-localize="statP50">p50</div>
            <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.p50Val.toFixed(2)} <span data-localize="ms"></span></div>
            ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => `${stats.p50Val.toFixed(2)} ${localize("ms")}`)}
          </div>

          <!-- p90 -->
          <div class="stat p-1 sm:p-2 place-items-center text-center">
            <div class="stat-title text-xs font-medium" data-localize="statP90">p90</div>
            <div class="stat-value text-base sm:text-lg font-bold">${reactionTimeStats.p90Val.toFixed(2)} <span data-localize="ms"></span></div>
            ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => `${stats.p90Val.toFixed(2)} ${localize("ms")}`)}
          </div>
        </div>

        <!-- Loskutova functional-state metrics block -->
        ${testType === 'svmr' ? `
        <div id="functional-stats-group" class="grid grid-cols-3 lg:col-span-3 bg-base-100 rounded-box border border-base-300 shadow divide-x divide-base-300 w-full overflow-hidden">
          <!-- Functional Level -->
          <div class="stat p-1 sm:p-2 place-items-center text-center">
            <div class="stat-title text-xs font-medium" data-localize="statFunctionalLevel">Count</div>
            <div class="stat-value text-base sm:text-lg font-bold">${functionalLevelVal ? functionalLevelVal.toFixed(2) : "N/A"} <span data-localize="au"></span></div>
            ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => formatNullableStatistic(stats.calculateFunctionalLevel()))}
          </div>
          
          <!-- Reaction Stability -->
          <div class="stat p-1 sm:p-2 place-items-center text-center">
            <div class="stat-title text-xs font-medium" data-localize="statReactionStability">Count</div>
            <div class="stat-value text-base sm:text-lg font-bold">${reactionStability ? reactionStability.toFixed(2) : "N/A"} <span data-localize="au"></span></div>
            ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => formatNullableStatistic(stats.calculateReactionStability()))}
          </div>
          
          <!-- Functional Capabilities -->
          <div class="stat p-1 sm:p-2 place-items-center text-center">
            <div class="stat-title text-xs font-medium" data-localize="statFunctionalCapabilities">Count</div>
            <div class="stat-value text-base sm:text-lg font-bold">${functionalCapabilities ? functionalCapabilities.toFixed(2) : "N/A"} <span data-localize="au"></span></div>
            ${handBreakdownDescHtmlForStats(multiHandStats.left, multiHandStats.right, showHandBreakdown, (stats) => formatNullableStatistic(stats.calculateFunctionalCapabilities()))}
          </div>
        </div>
        ` : ''}
      </div>

      ${isRhythmSession ? rhythmTable(blocks, testSettings.exposureTime, "results") : ""}
      <!-- Exposure history for feedback; frequency distribution for optimal tests. -->
      <div class="flex-1 min-h-[220px] grid grid-cols-1 gap-3">
      <div id="results-chart-container" class="relative min-h-[220px] min-w-0 w-full p-4 bg-base-100 rounded-box shadow overflow-hidden">
        ${isFeedbackSession
          ? '<canvas id="exposureTimeChart" role="img" data-localize-aria="exposureTimeChartTitle"></canvas>'
          : '<canvas id="frequencyChart" class="w-full h-full max-w-full max-h-full"></canvas>'}
      </div>
      </div>
    </div>
  `;

  setupHeader(appContainer);
  setupRhythmScroll(appContainer);
  const save = createTestSaveHandler(reactionTimes);
  setupFooter(appContainer, footerHtml(nextTestRecommendation, canSave), [
    {buttonFn: () => document.querySelector<HTMLButtonElement>("#dont-save-and-quit-btn")!, callback: () => Router.navigate("/settings")},
    ...canSave ? [{
      buttonFn: () => document.querySelector<HTMLButtonElement>("#save-results-btn")!, callback: () => save({kind: "profile"}),
    }] : [],
  ]);
  if (nextTestRecommendation.kind === 'next-test') {
    appContainer.querySelector<HTMLButtonElement>('#save-and-next-test-btn')!.addEventListener('click', () => {
      void save({kind: 'next-test-settings', settings: nextTestRecommendation.settings});
    });
  }
   let destroyChart = () => {};
  if (isFeedbackSession) {
    const canvas = appContainer.querySelector<HTMLCanvasElement>('#exposureTimeChart')!;
    const adjustmentStep = feedbackTuning(testSettings).adjustmentStep;
    let chart = drawExposureTimeChart(canvas, trialResults, adjustmentStep);
    destroyChart = () => chart.destroy();
    appContainer.querySelector('#language-toggle')?.addEventListener('change', () => {
      chart.destroy();
      chart = drawExposureTimeChart(canvas, trialResults, adjustmentStep);
    });
  } else {
    const histogram = reactionTimeStats.drawHistogram(appContainer.querySelector<HTMLCanvasElement>('#frequencyChart')!);
    destroyChart = () => histogram.destroy();
  }
  updateLanguageUI();

  if (features.advancedAnalysis && testType === "crt2-3") {
    // Rendering the rest of the results must not wait on IndexedDB; the CPI card
    // owns its loading and failure states while the baseline query completes.
    void loadAndDisplayCpi(appContainer, reactionTimeStats, testType, testSettings.testMode);
  }
  return () => {
    destroyChart();
  };
}

async function loadAndDisplayCpi(
  appContainer: HTMLElement,
  crtStats: ReactionTimeStats,
  crtType: CrtTestType,
  testMode: TestMode
): Promise<void> {
  const valueEl = appContainer.querySelector<HTMLElement>('#cpi-result-value');
  const descEl = appContainer.querySelector<HTMLElement>('#cpi-result-desc');
  if (!valueEl) throw new Error('Required element #cpi-result-value is missing from the results screen');
  if (!descEl) throw new Error('Required element #cpi-result-desc is missing from the results screen');

  try {
    const appContext = AppContextManager.getContext();
    const { firstName, lastName } = appContext.personalData;
    const getTestsResult = await getTestsForUser(firstName, lastName, testMode);
    if (getTestsResult._tag === 'Failure') {
      // A storage failure is operationally different from a user who has never
      // completed SVMR, so do not let it fall through to the "no baseline" UI.
      const dbError = getTestsResult.error;
      const detail = 'error' in dbError ? `: ${String(dbError.error)}` : '';
      // noinspection ExceptionCaughtLocallyJS
      throw new Error(`Failed to read CPI baseline tests (${dbError._tag})${detail}`);
    }

    // get latest pzmr result
    const pzmrTests = getTestsResult.value
      .filter((t) => t.testSettings.testType === 'svmr' && t.testSettings.testMode === testMode)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const baselinePzmr: TestRecord | null = pzmrTests[0] ?? null;

    if (!baselinePzmr) {
      valueEl.innerHTML = `<span class="badge badge-warning badge-outline text-xs" data-localize="cpiNoBaseline">${localize('cpiNoBaseline')}</span>`;
      descEl.textContent = '';
      updateLanguageUI(valueEl);
      return;
    }

    const pzmrStats = getTestStats(baselinePzmr);
    const result = calculateCpiFromStats({
      crtStats,
      pzmrStats,
      crtType,
      pzmrDate: baselinePzmr.date,
      pzmrTestId: baselinePzmr.id,
    });

    if (result.kind === 'Available') {
      const crtShortKey = 'testTypeRV23Short';
      valueEl.innerHTML = `<span class="font-mono font-semibold">${result.valueMs.toFixed(2)}</span> <span class="text-xs font-normal font-sans" data-localize="ms"></span>`;
      descEl.innerHTML = `<span class="font-mono whitespace-normal">μ(<span data-localize="${crtShortKey}"></span>) ${result.crtMeanMs.toFixed(2)} <span data-localize="ms"></span> − μ(<span data-localize="testTypePzmrShort"></span>) ${result.pzmrMeanMs.toFixed(2)} <span data-localize="ms"></span></span>`;
    } else if (result.kind === 'NoValidSamples') {
      valueEl.innerHTML = `<span class="badge badge-error badge-outline text-xs" data-localize="cpiNoValidData">${localize('cpiNoValidData')}</span>`;
      descEl.textContent = '';
    } else {
      valueEl.innerHTML = `<span class="badge badge-warning badge-outline text-xs" data-localize="cpiNoBaseline">${localize('cpiNoBaseline')}</span>`;
      descEl.textContent = '';
    }
    updateLanguageUI(valueEl);
    updateLanguageUI(descEl);
  } catch (err) {
    console.error('Failed to load CPI baseline for results screen', err);
    // Keep the failed-read state visible to the user instead of leaving the
    // loading spinner in place or presenting the failure as missing data.
    valueEl.innerHTML = '<span class="badge badge-error badge-outline text-xs" data-localize="cpiLoadError"></span>';
    descEl.textContent = '';
    updateLanguageUI(valueEl);
  }
}

function filteredCountHtml(filteredCount: number): string {
  return filteredCount > 0
    ? ` <span class="text-error" title="Filtered reactions">(${filteredCount})</span>`
    : "";
}

function formatNullableStatistic(value: number | null): string {
  return value === null ? 'N/A' : `${value.toFixed(2)} ${localize('au')}`;
}

function formatMotorComponentHtml(stats: ReactionTimeStats): string {
  if (stats.motorComponent.kind === "NotRecorded") {
    return `<span data-localize="notRecorded"></span>`;
  }
  if (stats.motorComponent.kind === "NoValidSamples") {
    return `<span data-localize="noValidMotorData"></span>`;
  }
  return `${stats.motorComponent.meanMs.toFixed(2)} <span data-localize="ms"></span>`;
}

function formatMotorComponentText(stats: ReactionTimeStats): string {
  if (stats.motorComponent.kind === "NotRecorded") {
    return localize("notRecorded");
  }
  if (stats.motorComponent.kind === "NoValidSamples") {
    return localize("noValidMotorData");
  }
  return `${stats.motorComponent.meanMs.toFixed(2)} ${localize("ms")}`;
}

function formatSensoryComponentHtml(stats: ReactionTimeStats): string {
  if (stats.sensoryComponent.kind === "NotRecorded") {
    return `<span data-localize="notRecorded"></span>`;
  }
  if (stats.sensoryComponent.kind === "NoValidMotorData") {
    return `<span data-localize="noValidMotorData"></span>`;
  }
  if (stats.sensoryComponent.kind === "NoValidReactionData" || stats.sensoryComponent.kind === "InvalidComponentOrder") {
    return `<span data-localize="noValidSensoryData"></span>`;
  }
  return `${stats.sensoryComponent.valueMs.toFixed(2)} <span data-localize="ms"></span>`;
}

/**
 * Feedback-only results block: minimum exposure reached, when it was reached
 * (trial number), and the exposure-dynamics curve (doc §2.1/§2.2 "дод.
 * результати"). Hidden entirely for optimal-protocol sessions.
 */
function feedbackExposureStatsHtml(trialResults: readonly TrialResult[], settings: FeedbackMobilitySettings | FeedbackStrengthSettings): string {
  const summary = summarizeExposure(trialResults, settings.feedback.pause);
  if (!summary) return "";

  return `
    <div id="feedback-stats-row" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-primary/20 divide-y sm:divide-y-0 sm:divide-x divide-primary/20 w-full">
      <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
        <div class="stat-title whitespace-normal text-xs font-medium" data-localize="statMinExposure"></div>
        <div class="stat-value text-base sm:text-lg font-bold">${summary.minExposureMs} ${localize("ms")}</div>
      </div>
      <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
        <div class="stat-title whitespace-normal text-xs font-medium" data-localize="statMinExposureTrial"></div>
        <div class="stat-value text-base sm:text-lg font-bold">#${summary.reachedAfterTrial}</div>
      </div>
      <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
        <div class="stat-title whitespace-normal text-xs font-medium" data-localize="statTimeToMinExposure"></div>
        <div class="stat-value whitespace-normal text-base sm:text-lg font-bold">${summary.timeToMinimum.kind === "Unavailable" ? `<span class="text-warning text-sm" data-localize="exposureTimingUnavailable"></span>` : `${(summary.timeToMinimum.valueMs / 1000).toFixed(2)} <span data-localize="secondsUnit"></span>`}</div>
      </div>
      <div class="stat min-w-0 p-2 sm:p-3 place-items-center text-center">
        <div class="stat-title whitespace-normal text-xs font-medium" data-localize="${settings.protocolMode === 'feedback-strength' ? 'statStimuliProcessed' : 'statTotalTestTime'}"></div>
        <div class="stat-value whitespace-normal text-base sm:text-lg font-bold">${settings.protocolMode === 'feedback-strength'
          ? summary.processedCount
          : summary.totalTime.kind === 'Available'
            ? `${(summary.totalTime.valueMs / 1000).toFixed(2)} <span data-localize="secondsUnit"></span>`
            : `<span class="text-warning text-sm" data-localize="exposureTimingUnavailable"></span>`}</div>
      </div>
    </div>`;
}

function errorAndRejectionStatsHtml(multiHandStats: MultiHandReactionTimeStats, showHandBreakdown: boolean): string {
  return ERRORS_AND_CORRECT_REJECTIONS.map((outcome) => {
    const leftCount = multiHandStats.left.outcomeCountsByOutcome[outcome];
    const rightCount = multiHandStats.right.outcomeCountsByOutcome[outcome];
    // Correct rejection records NONE/NONE, so assigning it to either hand would fabricate data.
    const handBreakdown = handBreakdownDescHtml(
      leftCount,
      rightCount,
      showHandBreakdown && outcome !== "CorrectRejection",
    );

    return `
      <div class="stat p-1 sm:p-2 place-items-center text-center">
        <div class="stat-title whitespace-normal text-xs leading-tight font-medium" data-localize="${getTrialOutcomeLocalizationKey(outcome)}"></div>
        <div class="stat-value text-base sm:text-lg font-bold">${multiHandStats.total.outcomeCountsByOutcome[outcome]}</div>
        ${handBreakdown}
      </div>
    `;
  }).join("");
}

function handBreakdownDescHtml(
  leftValue: number,
  rightValue: number,
  showHandBreakdown: boolean,
  formatValue: (value: number) => string = (value) => value.toString()
): string {
  if (!showHandBreakdown) return "";

  return `
    <div class="stat-desc flex flex-wrap justify-center gap-x-1">
      <span class="whitespace-nowrap"><span title="${localize('statLeftHand')}">L</span>: ${formatValue(leftValue)}</span>
      <span class="whitespace-nowrap">· <span title="${localize('statRightHand')}">R</span>: ${formatValue(rightValue)}</span>
    </div>
  `;
}

function handBreakdownDescHtmlForStats(
  leftStats: ReactionTimeStats,
  rightStats: ReactionTimeStats,
  showHandBreakdown: boolean,
  formatValue: (stats: ReactionTimeStats) => string
): string {
  if (!showHandBreakdown || (leftStats.count === 0 && rightStats.count === 0)) return "";

  return `
    <div class="stat-desc flex flex-wrap justify-center gap-x-1">
      <span class="whitespace-nowrap"><span title="${localize('statLeftHand')}">L</span>: ${leftStats.count > 0 ? formatValue(leftStats) : "N/A"}</span>
      <span class="whitespace-nowrap">· <span title="${localize('statRightHand')}">R</span>: ${rightStats.count > 0 ? formatValue(rightStats) : "N/A"}</span>
    </div>
  `;
}

function getTrialOutcomeLocalizationKey(outcome: keyof ReactionTimeStats["outcomeCountsByOutcome"]): string {
  return `trialOutcome${outcome}`;
}

// Both buttons save the same test. Ignore extra clicks until the database
// finishes so a double click cannot create two records for one session.
function createTestSaveHandler(reactionTimes: Map<number, TrialResult>) {
  let saving = false;
  return async (destination: SaveDestination) => {
    if (saving) return;
    saving = true;
    try {
      await saveResultsAndSetupNextScreen(reactionTimes, destination);
    } finally {
      saving = false;
    }
  };
}

async function saveResultsAndSetupNextScreen(
  reactionTimes: Map<number, TrialResult>,
  destination: SaveDestination
) {
  const appContext = AppContextManager.getContext();
  const trialResults = Array.from(reactionTimes.values());

  try {
    const upsertResult = await upsertUser({
      firstName: appContext.personalData.firstName,
      lastName: appContext.personalData.lastName,
      gender: appContext.personalData.gender,
      age: appContext.personalData.age
    });

    if (upsertResult._tag === 'Failure') {
      console.error("Error saving user", upsertResult.error);
      return;
    }

    const user = upsertResult.value;
    console.log(`User saved: ${JSON.stringify(user)}`);

    // Save the test linked to this user
    const saveResult = await saveTestRecord(user, appContext.testSettings, trialResults);
    if (saveResult._tag === 'Failure') {
      console.error("Error saving test record", saveResult.error);
      return;
    }

    const testId = saveResult.value;
    console.log(`Test saved with ID: ${testId}`);

    if (destination.kind === 'next-test-settings') {
      AppContextManager.setContext({...appContext, testSettings: destination.settings});
      Router.navigate('/settings');
      return;
    }

    const getTestsResult = await getTestsForUser(user.firstName, user.lastName);
    if (getTestsResult._tag === 'Failure') {
      console.error("Error retrieving tests", getTestsResult.error);
      return;
    }

    const tests = getTestsResult.value;

    // Navigate to the user profile screen
    Router.navigate('/profile', {user, tests});
  } catch (err) {
    console.error("Error in saveResultsAndSetupNextScreen", err);
  }
}


function footerHtml(recommendation: NextTestRecommendation, canSave: boolean): string {
  return `
    <footer id="results-screen-footer" class="navbar bg-base-100 px-4 py-2 border-t border-base-300">
      <div class="flex-1"></div>
      <div class="flex space-x-2">
        <button id="dont-save-and-quit-btn" class="btn btn-outline btn-error" data-localize="dontSaveAndQuit"></button>
        ${canSave ? '<button id="save-results-btn" class="btn btn-success" data-localize="saveResults"></button>' : ''}
        ${recommendation.kind === 'next-test' ? `<button id="save-and-next-test-btn" class="btn btn-success"><span data-localize="saveAndNextTest"></span>: <span data-localize="${recommendation.settings.testType === 'crt1-3' ? 'testTypeRV13Short' : 'testTypeRV23Short'}"></span></button>` : ''}
      </div>
    </footer>
  `;
}
