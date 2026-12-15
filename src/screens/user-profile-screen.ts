import {reactionTimeUpperBoundMs} from "../stats/response-window.ts";
import {rhythmBlocks} from "../domain/forced-rhythm.ts";
import {rhythmProfileRows, rhythmTable} from "../components/rhythm-results.ts";
// src/screens/user-profile-screen.ts
import {setupHeader} from '../components/header';
import {setupFooter} from '../components/footer';
import {drawExposureTimeChart} from '../components/exposure-time-chart.ts';
import {updateLanguageUI} from '../localization/localization';
import {User, TestRecord} from "../db/db.ts";
import {MultiHandReactionTimeStats, ERRORS_AND_CORRECT_REJECTIONS, ErrorOrCorrectRejection, ReactionTimeStats} from "../stats/ReactionTimeStats.ts";
import {TestMode, isForcedRhythm, isFeedback, isFeedbackStrength, feedbackTuning, OptimalSettings, FeedbackMobilitySettings, FeedbackStrengthSettings} from "../config/domain.ts";
import {localize} from "../localization/localization";
import Router, {Cleanup} from "../routing/router.ts";
import {Chart} from "chart.js";
import {printConfig, getHandLocalizationKey} from "../config/settings.ts";
import {escapeHtml} from "../util/html.ts";
import {summarizeExposure} from "../stats/exposure-curve.ts";
import {features} from '../config/features.ts';
import {
  calculateCpiFromRecords,
  computeUserProfileCpiSummary,
  CentralProcessingSummary,
  CentralProcessingResult,
  CPI_TEST_MODES,
  ComputeCpiSummaryOptions,
} from "../stats/central-processing.ts";

let chartInstances: Chart[] = [];

export function setupProfileScreen(appContainer: HTMLElement, user: User, tests: TestRecord[]): Cleanup {
  const sortedTests = [...tests].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const selections: ComputeCpiSummaryOptions = {};
  let cpiSummary = computeUserProfileCpiSummary(sortedTests, selections);

  // Set CSS variables for print configuration
  document.documentElement.style.setProperty('--print-chart-width', `${printConfig.chart.width}px`);
  document.documentElement.style.setProperty('--print-chart-height', `${printConfig.chart.height}px`);
  document.documentElement.style.setProperty('--print-page-margin', printConfig.page.margin);
  document.documentElement.style.setProperty('--print-table-cell-height', printConfig.table.cellHeight);
  document.documentElement.style.setProperty('--print-font-size', printConfig.fontSize);
  document.documentElement.style.setProperty('--print-line-height', printConfig.lineHeight.toString());

  appContainer.innerHTML = `
    <div id="user-profile-screen" class="flex flex-col flex-grow bg-base-200 text-base-content p-4">
      ${printHeaderHtml(user)}
      <div class="flex-1 space-y-4">
          ${personalDataCardHtml(user)}
          <div id="cpi-summary-container">
            ${features.advancedAnalysis ? centralProcessingSummaryCardHtml(cpiSummary) : ''}
          </div>
          <!-- Test Cards -->
          ${sortedTests.map((test, index) => testCardHTML((sortedTests.length - index), test, cpiSummary[test.testSettings.testMode].selectedPzmrTest)).join("")}
      </div>
    </div>
  `;
  setupHeader(appContainer);

  const cpiSummaryContainer = appContainer.querySelector<HTMLElement>('#cpi-summary-container');
  if (!cpiSummaryContainer) throw new Error('Required element #cpi-summary-container is missing from the profile screen');

  const updateCpi = (): void => {
    cpiSummary = computeUserProfileCpiSummary(sortedTests, selections);

    cpiSummaryContainer.innerHTML = centralProcessingSummaryCardHtml(cpiSummary);
    updateLanguageUI(cpiSummaryContainer);

    // Refresh historical CR2-3 cards using the selected baseline for their mode.
    appContainer.querySelectorAll<HTMLElement>('.cpi-card-value').forEach((cell) => {
      const testIdValue = cell.dataset.testId;
      if (!testIdValue) throw new Error('A CPI test card is missing its required data-test-id');

      const testId = Number(testIdValue);
      if (!Number.isSafeInteger(testId)) throw new Error(`Invalid CPI test card ID: ${testIdValue}`);

      const testRecord = sortedTests.find((test) => test.id === testId);
      if (!testRecord) throw new Error(`No test record exists for CPI test card ID ${testId}`);

      cell.innerHTML = formatCpiForTestCard(testRecord, cpiSummary[testRecord.testSettings.testMode].selectedPzmrTest);
      updateLanguageUI(cell);
    });
  };

  // The stable parent keeps this listener alive when updateCpi replaces the
  // select elements inside it, avoiding recursive rebinding and nullable selects.
  const handleCpiSelectionChange = (event: Event): void => {
    if (!(event.target instanceof HTMLSelectElement)) return;

    const selectedId = Number(event.target.value);
    if (!Number.isSafeInteger(selectedId)) {
      throw new Error(`Invalid CPI selection value: ${event.target.value}`);
    }

    const mode = event.target.dataset.mode as TestMode;
    if (!CPI_TEST_MODES.includes(mode)) return;
    const field = event.target.dataset.selection;
    if (field !== 'selectedPzmrId' && field !== 'selectedCrt23Id') return;
    selections[mode] = {...selections[mode], [field]: selectedId};

    updateCpi();
  };
  if (features.advancedAnalysis) cpiSummaryContainer.addEventListener('change', handleCpiSelectionChange);

  setupFooter(appContainer, userProfileFooterHTML(), [
    {buttonFn: () => document.getElementById("users-page-btn")! as HTMLButtonElement, callback: () => Router.navigate("/users")},
    ...(features.dataTools ? [{buttonFn: () => document.getElementById("print-btn")! as HTMLButtonElement, callback: () => handlePrint(user)}] : []),
  ]);
  chartInstances = renderHistograms(sortedTests);
  const languageToggle = appContainer.querySelector('#language-toggle');
  const redrawCharts = () => {
    chartInstances.forEach(chart => chart.destroy());
    chartInstances = renderHistograms(sortedTests);
  };
  languageToggle?.addEventListener('change', redrawCharts);
  const cleanupPrintHandlers = features.dataTools ? setupPrintHandlers() : () => {};
  updateLanguageUI();

  return () => {
    languageToggle?.removeEventListener('change', redrawCharts);
    cpiSummaryContainer.removeEventListener('change', handleCpiSelectionChange);
    cleanupPrintHandlers();
    chartInstances.forEach((chart) => chart.destroy());
    chartInstances = [];
  };
}

function handlePrint(user: User): void {
  if (!features.dataTools) return;
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const timeStr = now.toTimeString().slice(0, 5).replace(/:/g, '');
  const filename = `${user.lastName}_${user.firstName}_${dateStr}_${timeStr}`;

  const originalTitle = document.title;
  document.title = filename;

  window.print();

  setTimeout(() => {
    document.title = originalTitle;
  }, 100);
}

function printHeaderHtml(user: User): string {
  const {firstName, lastName, gender, age} = user;
  const currentDate = new Date().toLocaleDateString();
  const genderText = gender === "male" ? `<span data-localize="male"></span>` : `<span data-localize="female"></span>`;

  return `
  <div id="print-header" class="hidden print:block mb-4">
    <h1 class="text-2xl font-bold mb-2" data-localize="printReportTitle"></h1>
    <div class="flex gap-4 text-sm">
      <span><strong data-localize="surnameLabel"></strong>: ${escapeHtml(lastName)}</span>
      <span><strong data-localize="nameLabel"></strong>: ${escapeHtml(firstName)}</span>
      <span><strong data-localize="ageLabel"></strong>: ${age}</span>
      <span><strong data-localize="selectGender"></strong>: ${genderText}</span>
      <span><strong data-localize="printReportDate"></strong>: ${currentDate}</span>
    </div>
    <hr class="my-2 border-black">
  </div>
  `;
}

function personalDataCardHtml(user: User) {
  const {firstName, lastName, gender, age} = user;
  return `
  <div class="card shadow-md bg-base-100 print:hidden">
    <div class="card-body">
      <div class="flex space-x-2">
        <p class="text-lg"><strong data-localize="surnameLabel"></strong>: <span>${escapeHtml(lastName)}</span></p>
        <p class="text-lg"><strong data-localize="nameLabel"></strong>: <span>${escapeHtml(firstName)}</span></p>
        <p class="text-lg"><strong data-localize="ageLabel"></strong>: <span>${age}</span></p>
        <p class="text-lg ${gender === "male" ? "" : "hidden"}"><strong data-localize="selectGender"></strong>: <span data-localize="male"></span></p>
        <p class="text-lg ${gender === "female" ? "" : "hidden"}"><strong data-localize="selectGender"></strong>: <span data-localize="female"></span></p>
      </div>
    </div>
  </div>
  `
}

function testCardHTML(index: number, test: TestRecord, baselinePzmr: TestRecord | null = null): string {
  const {testSettings, trials, date} = test;
  const {testMode, stimulusSize, testType} = testSettings;
  const isRhythmSession = isForcedRhythm(testSettings);
  const blocks = isRhythmSession ? rhythmBlocks(trials) : [];
  const isOptimalArm = testSettings.protocolMode === 'optimal';
  const isFeedbackSession = isFeedback(testSettings);
  const protocolKey = isRhythmSession ? 'rhythmProtocol' : testSettings.protocolMode === 'optimal' ? 'optimalProtocol' : 'feedbackProtocol';
  const submodeKey = testSettings.protocolMode === 'feedback-strength' ? 'feedbackStrength' : 'feedbackMobility';

  const rtUpperBound = reactionTimeUpperBoundMs(testSettings);
  const statsDebugLabel = `Profile test #${index} (${new Date(date).toLocaleString()}, ${testType})`;

  const showHandBreakdown = testType === "crt2-3";
  const multiHandStats = showHandBreakdown
    ? new MultiHandReactionTimeStats(trials, rtUpperBound, 100, statsDebugLabel, testType)
    : null;
  const stats = multiHandStats?.total ?? new ReactionTimeStats(trials, rtUpperBound, 100, testType, statsDebugLabel);
  const statsRight = multiHandStats?.right;
  const statsLeft = multiHandStats?.left;

  return `
    <div class="card shadow-md bg-base-100">
      <div class="card-body">
        <h2 class="card-title flex justify-between">
          <!-- Localized Test Card Title -->
          <div>
            <span data-localize="testCardTitle"></span>
            <span> #${index}</span>
          </div>
          <span>${new Date(date).toLocaleString()}</span>
        </h2>

        ${isRhythmSession ? rhythmTable(blocks, testSettings.exposureTime) : ""}
        <div class="flex justify-between">
          <!-- Test Settings -->
          <div class="overflow-x-auto mt-4 w-full">          
            <table class="table table-zebra table-md w-full">
              <thead>
                <tr class="text-center">
                  <th data-localize="testSettingLabel"></th>
                  <th data-localize="testSettingValueLabel"></th>
                </tr>
              </thead>
              <tr class="text-center">
                <td><strong data-localize="testModeLabel"></strong></td>
                <td><span data-localize="${getTestModeLocalizationKey(testMode)}"></span></td>
              </tr>
              <tr class="text-center">
                <td><strong data-localize="protocolLabel"></strong></td>
                <td><span data-localize="${protocolKey}"></span></td>
              </tr>
              ${isFeedbackSession ? `
              <tr class="text-center">
                <td><strong data-localize="submodeLabel"></strong></td>
                <td><span data-localize="${submodeKey}"></span></td>
              </tr>` : ""}
              <tr class="text-center">
                <td><strong data-localize="stimulusSizeLabel"></strong></td>
                <td>${Math.round(stimulusSize)} <span data-localize="mm"></span></td>
              </tr>
              ${isRhythmSession ? `
              <tr class="text-center"><td><strong data-localize="exposureTimeLabel"></strong></td><td>${testSettings.exposureTime} <span data-localize="ms"></span></td></tr>
              <tr class="text-center"><td><strong data-localize="rhythmSpeed"></strong></td><td>${testSettings.initialSpeed} <span data-localize="rhythmSpeedUnit"></span></td></tr>
              <tr class="text-center"><td><strong data-localize="acceleration"></strong></td><td>${testSettings.acceleration} <span data-localize="rhythmSpeedUnit"></span></td></tr>` : isOptimalArm ? `
              <tr class="text-center">
                <td><strong data-localize="exposureTimeLabel"></strong></td>
                <td>${Math.round(testSettings.exposureTime)} <span data-localize="ms"></span></td>
              </tr>
              <tr class="text-center">
                <td><strong data-localize="exposureDelayMinMaxLabel"></strong></td>
                <td>${Math.round(Math.min(...testSettings.exposureDelay))} <span data-localize="ms"></span> - ${Math.round(Math.max(...testSettings.exposureDelay))} <span data-localize="ms"></span></td>
              </tr>` : `
              <tr class="text-center">
                <td><strong data-localize="feedbackInitialExposure"></strong></td>
                <td>${Math.round(feedbackTuning(testSettings).initialExposure)} <span data-localize="ms"></span></td>
              </tr>
              <tr class="text-center">
                <td><strong data-localize="feedbackPause"></strong></td>
                <td>${Math.round(feedbackTuning(testSettings).pause)} <span data-localize="ms"></span></td>
              </tr>`}
              <tr class="text-center">
                <td><strong data-localize="${isRhythmSession ? "blockDuration" : isFeedbackStrength(testSettings) ? 'durationLabel' : 'stimulusCountLabel'}"></strong></td>
                <td>${isRhythmSession ? `${testSettings.blockDuration} ${localize("s")}` : isFeedbackStrength(testSettings) ? `${(testSettings as FeedbackStrengthSettings).feedback.duration} ${localize('s')}` : `${(testSettings as OptimalSettings | FeedbackMobilitySettings).stimulusCount}`}</td>
              </tr>
              <tr class="text-center">
                <td><strong data-localize="testTypeLabel"></strong></td>
                <td><span data-localize="${getTestTypeLocalizationKey(testType)}"></span></td>
              </tr>
              ${testType !== "crt2-3" ? `
              <tr class="text-center">
                <td><strong data-localize="handLabel"></strong></td>
                <td><span data-localize="${getHandLocalizationKey(testSettings.hand)}"></span></td>
              </tr>` : ""}
            </table>
          </div>
          <!-- Divider -->
          <div class="divider divider-horizontal"></div>
          <!-- Reaction Time Statistics Table -->
          <div class="overflow-x-auto mt-4 w-full">
            <table class="table table-zebra table-md w-full">
              <thead>
                <tr class="text-center">
                  <th data-localize="statLabel"></th>
                  <th data-localize="valueLabel"></th>
                </tr>
              </thead>
              <tbody>
                <!-- Table Rows Localized -->
                <tr class="text-center">
                  <td><strong data-localize="countLabel"></strong></td>
                  <td>
                    ${stats.count}${filteredCountHtml(stats.filteredCount)}
                    ${handBreakdownValueHtml(statsLeft?.count, statsRight?.count)}
                  </td>
                </tr>
                <tr class="text-center bg-primary/10 font-semibold">
                  <td><strong data-localize="meanLabel"></strong></td>
                  <td>
                    ${stats.meanVal.toFixed(2)} <span data-localize="ms"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.meanVal.toFixed(2)} <span data-localize="ms"></span>`)}
                  </td>
                </tr>
                ${isRhythmSession ? rhythmProfileRows(blocks, stats.errorPercentage) : ""}
                ${features.advancedAnalysis ? `<tr class="text-center bg-primary/10 font-semibold">
                  <td>
                    <div class="inline-flex items-center justify-center gap-1">
                      <strong data-localize="motorComponentLabel"></strong>
                      <span class="tooltip tooltip-right cursor-help text-xs opacity-70 hover:opacity-100" data-localize-tip="motorComponentHelp" data-tip="${localize('motorComponentHelp')}">(?)</span>
                    </div>
                  </td>
                  <td>
                    ${formatMotorComponent(stats)}
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => formatMotorComponent(handStats))}
                  </td>
                </tr>
                <tr class="text-center bg-primary/10 font-semibold">
                  <td>
                    <div class="inline-flex items-center justify-center gap-1">
                      <strong data-localize="sensoryComponentLabel"></strong>
                      <span class="tooltip tooltip-right cursor-help text-xs opacity-70 hover:opacity-100" data-localize-tip="sensoryComponentHelp" data-tip="${localize('sensoryComponentHelp')}">(?)</span>
                    </div>
                  </td>
                  <td>
                    ${formatSensoryComponent(stats)}
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, formatSensoryComponent)}
                  </td>
                </tr>
                ` : ''}
                ${features.advancedAnalysis && testType === "crt2-3" ? `
                <tr class="text-center bg-primary/10 font-semibold">
                  <td>
                    <div class="inline-flex items-center justify-center gap-1">
                      <strong data-localize="cpiCardRowLabel"></strong>
                    </div>
                  </td>
                  <td class="cpi-card-value" data-test-id="${test.id ?? ''}">
                    ${formatCpiForTestCard(test, baselinePzmr)}
                  </td>
                </tr>` : ""}
                <tr class="text-center">
                  <td><strong data-localize="statisticalModeLabel"></strong></td>
                  <td>
                    ${stats.modeVal ? stats.modeVal.toFixed(2) : "N/A"} <span data-localize="ms"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.modeVal ? handStats.modeVal.toFixed(2) : "N/A"} <span data-localize="ms"></span>`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="stdevLabel"></strong></td>
                  <td>
                    ${stats.stdevVal.toFixed(2)} <span data-localize="ms"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.stdevVal.toFixed(2)} <span data-localize="ms"></span>`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="cvLabel"></strong></td>
                  <td>
                    ${stats.cvVal.toFixed(2)}%
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.cvVal.toFixed(2)}%`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="entropyLabel"></strong></td>
                  <td>
                    ${stats.entropyVal.toFixed(3)} <span data-localize="bits"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.entropyVal.toFixed(3)} <span data-localize="bits"></span>`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="medianLabel"></strong></td>
                  <td>
                    ${stats.p50Val.toFixed(2)} <span data-localize="ms"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.p50Val.toFixed(2)} <span data-localize="ms"></span>`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="p90Label"></strong></td>
                  <td>
                    ${stats.p90Val.toFixed(2)} <span data-localize="ms"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.p90Val.toFixed(2)} <span data-localize="ms"></span>`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="p97Label"></strong></td>
                  <td>
                    ${stats.p97Val.toFixed(2)} <span data-localize="ms"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${handStats.p97Val.toFixed(2)} <span data-localize="ms"></span>`)}
                  </td>
                </tr>
                ${isFeedback(test.testSettings) ? feedbackStatsRowsHtml(trials, test.testSettings) : ""}
              </tbody>
            </table>
          </div>
          <!-- Divider -->
          <div class="divider divider-horizontal"></div>
          <!-- Reaction Time Advanced Statistics Table -->
          <div class="overflow-x-auto mt-4 w-full">
            <table class="table table-zebra table-md w-full">
              <thead>
                <tr class="text-center">
                  <th data-localize="statLabel"></th>
                  <th data-localize="valueLabel"></th>
                </tr>
              </thead>
              <tbody>
                <!-- Table Rows Localized -->
                <tr class="text-center">
                  <td><strong data-localize="statErrorsTotal"></strong></td>
                  <td>
                    ${stats.errorCount}
                    ${handBreakdownValueHtml(statsLeft?.errorCount, statsRight?.errorCount)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="statErrorsPercentage"></strong></td>
                  <td>
                    ${stats.errorPercentage.toFixed(2)}%
                    ${handBreakdownValueHtml(statsLeft?.errorPercentage, statsRight?.errorPercentage, (value) => `${value.toFixed(2)}%`)}
                  </td>
                </tr>
                ${errorAndRejectionRowsHtml(stats, multiHandStats)}
                ${testSettings.testType === 'svmr' ? `
                <tr class="text-center">
                  <td><strong data-localize="statFunctionalLevel"></strong></td>
                  <td>
                    ${formatStatistic(stats.calculateFunctionalLevel())} <span data-localize="au"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${formatStatistic(handStats.calculateFunctionalLevel())} <span data-localize="au"></span>`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="statReactionStability"></strong></td>
                  <td>
                    ${formatStatistic(stats.calculateReactionStability())} <span data-localize="au"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${formatStatistic(handStats.calculateReactionStability())} <span data-localize="au"></span>`)}
                  </td>
                </tr>
                <tr class="text-center">
                  <td><strong data-localize="statFunctionalCapabilities"></strong></td>
                  <td>
                    ${formatStatistic(stats.calculateFunctionalCapabilities())} <span data-localize="au"></span>
                    ${handBreakdownStatsValueHtml(statsLeft, statsRight, (handStats) => `${formatStatistic(handStats.calculateFunctionalCapabilities())} <span data-localize="au"></span>`)}
                  </td>
                </tr>
                ` : ''}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Chart -->
        <div class="grid grid-cols-1 gap-4">
        <div class="relative min-w-0 h-96 p-4">
          ${isFeedbackSession
            ? `<canvas id="exposure-${test.id!}" role="img" data-localize-aria="exposureTimeChartTitle"></canvas>`
            : `<canvas id="histogram-${test.id!}"></canvas>`}
        </div>
        </div>

      </div>
    </div>
  `;
}

/**
 * Feedback-only per-test rows: minimum exposure reached, when it was reached,
 * and how many stimuli carried an exposure stamp. Hidden for optimal sessions.
 */
function feedbackStatsRowsHtml(trials: TestRecord["trials"], settings: FeedbackMobilitySettings | FeedbackStrengthSettings): string {
  const summary = summarizeExposure(trials, settings.feedback.pause);
  if (!summary) return "";

  return `
    <tr class="text-center bg-primary/10 font-semibold">
      <td><strong data-localize="statMinExposure"></strong></td>
      <td>${summary.minExposureMs} <span data-localize="ms"></span></td>
    </tr>
    <tr class="text-center bg-primary/10 font-semibold">
      <td><strong data-localize="statMinExposureTrial"></strong></td>
      <td>#${summary.reachedAfterTrial}</td>
    </tr>
    <tr class="text-center bg-primary/10 font-semibold">
      <td><strong data-localize="statTimeToMinExposure"></strong></td>
      <td>${summary.timeToMinimum.kind === "Unavailable" ? `<span class="text-warning text-sm" data-localize="exposureTimingUnavailable"></span>` : `${(summary.timeToMinimum.valueMs / 1000).toFixed(2)} <span data-localize="secondsUnit"></span>`}</td>
    </tr>
    <tr class="text-center bg-primary/10 font-semibold">
      <td><strong data-localize="${settings.protocolMode === 'feedback-strength' ? 'statStimuliProcessed' : 'statTotalTestTime'}"></strong></td>
      <td>${settings.protocolMode === 'feedback-strength'
        ? summary.processedCount
        : summary.totalTime.kind === 'Available'
          ? `${(summary.totalTime.valueMs / 1000).toFixed(2)} <span data-localize="secondsUnit"></span>`
          : `<span class="text-warning text-sm" data-localize="exposureTimingUnavailable"></span>`}</td>
    </tr>`;
}

function filteredCountHtml(filteredCount: number): string {
  return filteredCount > 0
    ? ` <span class="text-error" title="Filtered reactions">(${filteredCount})</span>`
    : "";
}

function formatMotorComponent(stats: ReactionTimeStats): string {
  if (stats.motorComponent.kind === "NotRecorded") {
    return `<span data-localize="notRecorded"></span>`;
  }
  if (stats.motorComponent.kind === "NoValidSamples") {
    return `<span data-localize="noValidMotorData"></span>`;
  }
  return `${stats.motorComponent.meanMs.toFixed(2)} <span data-localize="ms"></span>`;
}

function formatSensoryComponent(stats: ReactionTimeStats): string {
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

function formatCpiForTestCard(test: TestRecord, baselinePzmr: TestRecord | null): string {
  if (!baselinePzmr) {
    return `<span class="text-xs opacity-60" data-localize="cpiNoBaseline"></span>`;
  }
  const result = calculateCpiFromRecords(test, baselinePzmr, "crt2-3");
  if (result.kind === "Available") {
    return `<span class="font-mono font-medium">${result.valueMs.toFixed(2)}</span> <span data-localize="ms"></span>`;
  }
  if (result.kind === "NoValidSamples") {
    return `<span class="text-xs opacity-60" data-localize="cpiNoValidData"></span>`;
  }
  return `<span class="text-xs opacity-60" data-localize="cpiNoBaseline"></span>`;
}

function centralProcessingSummaryCardHtml(summary: CentralProcessingSummary): string {
  const renderSelect = (mode: TestMode, field: 'selectedPzmrId' | 'selectedCrt23Id',
    tests: readonly TestRecord[], selected: TestRecord | null, labelKey: string, emptyKey: string): string => {
    if (!tests.length) return `<span class="text-xs opacity-60" data-localize="${emptyKey}"></span>`;
    const id = `cpi-${mode}-${field === 'selectedPzmrId' ? 'pzmr' : 'crt23'}-select`;
    return `<label class="sr-only" for="${id}"><span data-localize="${getTestModeLocalizationKey(mode)}"></span>: <span data-localize="${labelKey}"></span></label>
      <select id="${id}" data-mode="${mode}" data-selection="${field}" class="select select-bordered select-sm w-full min-w-0 print:hidden">
        ${tests.map((test, index) => `<option value="${test.id}" data-localize-date="${escapeHtml(test.date)}" ${index === 0 ? 'data-localize-date-suffix="cpiLatestAuto"' : ''} ${selected?.id === test.id ? 'selected' : ''}></option>`).join('')}
      </select>
      <span class="hidden print:inline" data-localize-date="${escapeHtml(selected!.date)}"></span>`;
  };

  const renderValue = (result: CentralProcessingResult): string => {
    if (result.kind === 'Available') return `<div class="font-mono font-semibold text-lg">${result.valueMs.toFixed(2)} <span data-localize="ms"></span></div>
      <div class="font-mono text-xs opacity-70">μ(<span data-localize="testTypeRV23Short"></span>) ${result.crtMeanMs.toFixed(2)} − μ(<span data-localize="testTypePzmrShort"></span>) ${result.pzmrMeanMs.toFixed(2)} <span data-localize="ms"></span></div>`;
    const key = result.kind === 'NoCrtTest' ? 'cpiNoCrt23'
      : result.kind === 'NoBaselinePzmr' ? 'cpiNoBaseline' : 'cpiNoValidData';
    return `<span class="text-xs opacity-70" data-localize="${key}"></span>`;
  };

  return `<div id="cpi-summary-card" class="card shadow-md bg-base-100">
    <div class="card-body">
      <h2 class="card-title text-lg" data-localize="centralProcessingSummaryTitle"></h2>
      <p class="text-xs opacity-70" data-localize="centralProcessingSummaryDesc"></p>
      <div class="overflow-x-auto">
        <table class="table table-sm table-fixed w-full" id="cpi-summary-table">
          <thead><tr>
            <th data-localize="testModeLabel"></th>
            <th data-localize="cpiPzmrBaseline"></th>
            <th data-localize="cpiTargetCrt23"></th>
            <th data-localize="statCpi"></th>
          </tr></thead>
          <tbody>${CPI_TEST_MODES.map((mode) => {
            const row = summary[mode];
            return `<tr data-cpi-mode="${mode}">
              <th scope="row" data-localize="${getTestModeLocalizationKey(mode)}"></th>
              <td>${renderSelect(mode, 'selectedPzmrId', row.availablePzmrTests, row.selectedPzmrTest, 'cpiPzmrBaseline', 'cpiNoBaseline')}</td>
              <td>${renderSelect(mode, 'selectedCrt23Id', row.availableCrt23Tests, row.selectedCrt23Test, 'cpiTargetCrt23', 'cpiNoCrt23')}</td>
              <td>${renderValue(row.cpi)}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>
    </div>
  </div>`;
}

function errorAndRejectionRowsHtml(stats: ReactionTimeStats, multiHandStats: MultiHandReactionTimeStats | null): string {
  return ERRORS_AND_CORRECT_REJECTIONS.map((outcome: ErrorOrCorrectRejection) => {
    const leftCount = multiHandStats?.left.outcomeCountsByOutcome[outcome];
    const rightCount = multiHandStats?.right.outcomeCountsByOutcome[outcome];
    // Correct rejection records NONE/NONE, so assigning it to either hand would fabricate data.
    const handBreakdown = outcome === "CorrectRejection" ? "" : handBreakdownValueHtml(leftCount, rightCount);

    return `
      <tr class="text-center">
        <td><strong data-localize="${getTrialOutcomeLocalizationKey(outcome)}"></strong></td>
        <td>
          <div>${stats.outcomeCountsByOutcome[outcome]}</div>
          ${handBreakdown}
        </td>
      </tr>
    `;
  }).join("");
}

function handBreakdownValueHtml(
  leftValue: number | undefined,
  rightValue: number | undefined,
  formatValue: (value: number) => string = (value) => value.toString()
): string {
  if (leftValue === undefined || rightValue === undefined) return "";

  return `
    <div class="text-xs opacity-70">
      <span data-localize="statLeftHand"></span>: ${formatValue(leftValue)}
      /
      <span data-localize="statRightHand"></span>: ${formatValue(rightValue)}
    </div>
  `;
}

function handBreakdownStatsValueHtml(
  leftStats: ReactionTimeStats | undefined,
  rightStats: ReactionTimeStats | undefined,
  formatValue: (stats: ReactionTimeStats) => string
): string {
  if (!leftStats || !rightStats || (leftStats.count === 0 && rightStats.count === 0)) return "";

  return `
    <div class="text-xs opacity-70">
      <span data-localize="statLeftHand"></span>: ${leftStats.count > 0 ? formatValue(leftStats) : "N/A"}
      /
      <span data-localize="statRightHand"></span>: ${rightStats.count > 0 ? formatValue(rightStats) : "N/A"}
    </div>
  `;
}

const formatStatistic = (value: number | null): string => value === null ? 'N/A' : value.toFixed(2);

function getTrialOutcomeLocalizationKey(outcome: keyof ReactionTimeStats["outcomeCountsByOutcome"]): string {
  return `trialOutcome${outcome}`;
}

function userProfileFooterHTML(): string {
  return `
    <footer id="user-profile-footer" class="navbar bg-base-100 px-4 py-2 border-t border-base-300">
      <div class="flex-1">
        <button id="users-page-btn" class="btn btn-outline btn-success" data-localize="back"></button>
      </div>
      <div class="flex flex-wrap gap-2">
        ${features.dataTools ? '<button id="print-btn" class="btn btn-outline btn-primary" data-localize="printButton"></button>' : ''}
      </div>
    </footer>
  `;
}

function getTestModeLocalizationKey(testMode: TestMode): string {
  switch (testMode) {
    case "shapes":
      return "profileModeShapes";
    case "words":
      return "profileModeWords";
    case "colors":
      return "profileModeColors";
    case "combined":
      return "profileModeCombined";
    default:
      throw new Error("Invalid test mode");
  }
}

function getTestTypeLocalizationKey(testType: string): string {
  switch (testType) {
    case "svmr":
      return "testTypePzmrLong";
    case "crt1-3":
      return "testTypeRV13Long";
    case "crt2-3":
      return "testTypeRV23Long";
    default:
      throw new Error("Invalid test type");
  }
}

function renderHistograms(tests: TestRecord[]): Chart[] {
  const charts: Chart[] = [];
  tests.forEach((test) => {
    if (isFeedback(test.testSettings)) {
      charts.push(drawExposureTimeChart(document.getElementById(`exposure-${test.id!}`)! as HTMLCanvasElement,
        test.trials, feedbackTuning(test.testSettings).adjustmentStep));
    } else {
      const stats = new ReactionTimeStats(test.trials, reactionTimeUpperBoundMs(test.testSettings), 100, test.testSettings.testType);
      charts.push(stats.drawHistogram(document.getElementById(`histogram-${test.id!}`)! as HTMLCanvasElement, false));
    }
  });
  return charts;
}

function setupPrintHandlers(): Cleanup {
  const beforePrintHandler = () => {
    chartInstances.forEach(chart => {
      chart.resize(printConfig.chart.width, printConfig.chart.height);
    });
  };

  let resizeTimeout: ReturnType<typeof setTimeout> | undefined;
  const afterPrintHandler = () => {
    resizeTimeout = setTimeout(() => {
      chartInstances.forEach(chart => {
        chart.resize();
      });
    }, printConfig.resize.timeoutAfterPrint)
  };

  window.addEventListener('beforeprint', beforePrintHandler);
  window.addEventListener('afterprint', afterPrintHandler);

  return () => {
    window.removeEventListener('beforeprint', beforePrintHandler);
    window.removeEventListener('afterprint', afterPrintHandler);
    if (resizeTimeout !== undefined) clearTimeout(resizeTimeout);
  };
}
