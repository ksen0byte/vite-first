import {reactionTimeUpperBoundMs} from "../../src/stats/response-window.ts";
// @vitest-environment happy-dom
import {expect, it, afterEach, vi} from "vitest";
import {TestScreen} from "../../src/screens/test-screen.ts";
import {DeterministicScheduler} from "../support/deterministic-scheduler.ts";
import AppContextManager from "../../src/config/AppContextManager.ts";
import type {ForcedRhythmSettings} from "../../src/config/domain.ts";
import {isCompleteAssessment, failedBlock, rhythmBlocks} from "../../src/domain/forced-rhythm.ts";
import {SHAPE_SEQUENCE} from "../../src/domain/stimulus-sequences.ts";
import {MultiHandReactionTimeStats} from "../../src/stats/ReactionTimeStats.ts";
import {calculateCpiFromStats, getTestStats} from "../../src/stats/central-processing.ts";
import {parseImportedJson} from "../../src/util/import-json.ts";
import Router from "../../src/routing/router.ts";

const user = {firstName: "Ada", lastName: "Test", gender: "female", age: 34} as const;
const settings: ForcedRhythmSettings = {
  protocolMode: "forced-rhythm", testType: "crt2-3", testMode: "shapes", hand: "right",
  usePregenerated: {stimuli: true}, stimulusSize: 50, blockDuration: 30, initialSpeed: 30,
  acceleration: 10, exposureTime: 700, training: false,
};
let screen: TestScreen;
afterEach(() => {
  screen.destroy();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function passFirstBlock(overrides: Partial<ForcedRhythmSettings> = {}) {
  const config = {...settings, ...overrides};
  AppContextManager.setContext({personalData: user, debugMode: "debug", testSettings: config});
  const clock = new DeterministicScheduler();
  const root = document.createElement("div");
  document.body.append(root);
  screen = new TestScreen(root, clock);
  screen.setupScreen();
  clock.advanceBy(4000);
  const cycle = config.initialSpeed === 150 ? 1100 : 2700;
  for (const shape of SHAPE_SEQUENCE.slice(0, Math.floor(30000 / cycle))) {
    clock.advanceBy(800);
    if (shape !== "triangle") {
      const code = shape === "circle" ? "ArrowLeft" : "ArrowRight";
      document.dispatchEvent(new KeyboardEvent("keydown", {code}));
      clock.advanceBy(50);
      document.dispatchEvent(new KeyboardEvent("keyup", {code}));
    } else clock.advanceBy(50);
    clock.advanceBy(cycle - 850);
  }
  return clock;
}

it("keeps late responses, hand stats and timing through a break, failure and JSON round trip", () => {
  const clock = passFirstBlock();
  clock.advanceBy(5000);
  expect(screen.getTrials()).toHaveLength(11);
  document.querySelector<HTMLButtonElement>("#rhythm-continue")?.click();
  for (const digit of ["3", "2", "1"]) {
    expect(document.querySelector("#test-stimulus-container")?.textContent).toBe(digit);
    expect(screen.getTrials()).toHaveLength(11);
    clock.advanceBy(1000);
  }
  clock.advanceBy(31000);
  const trials = [...screen.getTrials()];
  expect(trials[1]).toMatchObject({reactionTime: 800, motorComponent: 50, exposureMs: 700, outcome: "Success"});
  expect(trials[11].stimulusOnsetMs).toEqual({kind: "Recorded", timestampMs: 38700});
  expect(rhythmBlocks(trials)).toEqual([{speed: 30, count: 11, errors: 0}, {speed: 40, count: 13, errors: 10}]);
  expect(isCompleteAssessment(settings, trials)).toBe(true);
  const test = {testSettings: settings, trials, date: new Date().toISOString()};
  const result = parseImportedJson(JSON.parse(JSON.stringify({user, tests: [test]})));
  if (result._tag === "Failure") throw Error(JSON.stringify(result.error));
  const restored = result.value[0].tests[0];
  const stats = new MultiHandReactionTimeStats(restored.trials, reactionTimeUpperBoundMs(restored.testSettings));
  expect(stats.total.errorPercentage).toBeCloseTo(1000 / 24);
  expect(stats.left.count).toBe(4);
  expect(stats.right.count).toBe(3);
  expect(stats.total.meanVal).toBe(800);
  expect(stats.total.motorComponentVal).toBe(50);
  expect(restored.trials[1]).toMatchObject(trials[1]);

  const record = {...restored, userKey: "Ada|Test"};
  const crtStats = getTestStats(record);
  const comparison = new MultiHandReactionTimeStats(restored.trials, 2700);
  expect(crtStats.meanVal).toBe(comparison.total.meanVal);
  expect(crtStats.outcomeCountsByOutcome).toEqual(comparison.total.outcomeCountsByOutcome);
  expect(crtStats.sensoryComponent).toEqual(comparison.total.sensoryComponent);
  const params = {crtStats, crtType: settings.testType, crtDate: test.date, pzmrDate: test.date};
  expect(calculateCpiFromStats({...params, pzmrStats: null}).kind).toBe("NoBaselinePzmr");
  const pzmrStats = getTestStats({...record,
    testSettings: {protocolMode: "optimal", testMode: "shapes", testType: "svmr", stimulusSize: 50, hand: "right",
      exposureTime: 700, exposureDelay: [500, 1900], stimulusCount: 1, usePregenerated: {stimuli: true, exposureDelay: true}},
    trials: [{...trials[1], trialIndex: 0, reactionTime: 300}],
  });
  expect(calculateCpiFromStats({...params, pzmrStats})).toMatchObject({kind: "Available", valueMs: 500});
  const invalidAcceleration = {...test, testSettings: {...settings, acceleration: 7}};
  const missingSpeed = {...test, trials: [{...trials[0], rhythmSpeed: undefined}, ...trials.slice(1)]};
  const reordered = {...test, trials: [trials[1], trials[0], ...trials.slice(2)]};
  for (const invalid of [invalidAcceleration, missingSpeed, reordered]) {
    expect(parseImportedJson({user, tests: [invalid]})._tag).toBe("Failure");
  }
  const partial = {...test, trials: trials.slice(0, 11)};
  expect(parseImportedJson({user, tests: [partial]})._tag).toBe("Failure");
});

it("allows speeds above 150 and aborts without sending partial results", () => {
  const navigate = vi.spyOn(Router, "navigate").mockImplementation(() => {});
  const clock = passFirstBlock({initialSpeed: 150});
  expect(document.querySelector("#test-stimulus-container strong")?.textContent).toContain("160");
  document.querySelector<HTMLButtonElement>("#rhythm-abort")?.click();
  clock.advanceBy(60000);
  expect(navigate).toHaveBeenCalledExactlyOnceWith("/");
  expect(isCompleteAssessment({...settings, initialSpeed: 150}, screen.getTrials())).toBe(false);
});

it("ends training after a successful block and uses the inclusive failure threshold", () => {
  passFirstBlock({training: true});
  expect(document.querySelector("#end-finish-btn")).toBeTruthy();
  expect(isCompleteAssessment({...settings, training: true}, screen.getTrials())).toBe(false);
  expect([10, 11, 12].map(errors => failedBlock({speed: 40, count: 200, errors}))).toEqual([false, true, true]);
});
