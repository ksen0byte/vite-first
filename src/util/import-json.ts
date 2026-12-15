import {isCompleteAssessment} from "../domain/forced-rhythm.ts";
import {settings as appDefaults, isBlockDuration, isSpeedIncrement, parameters, type ParameterDefinition} from "../config/settings.ts";
import {Gender, TestMode, TestSettings, TestType, Hand, TrialResult, FeedbackTuning, StimulusOnsetMeasurement, ResponseTimestampMeasurement} from '../config/domain.ts';
import {User} from '../db/db.ts';
import {Result, failure, success} from './result.ts';

// Older forced rhythm exports allowed integer speeds and increments between UI steps.
function validParameter(value: unknown, definition: ParameterDefinition, step = definition.step): value is number {
  return typeof value === "number" && value >= definition.min && value <= definition.max &&
    (value - definition.min) % step === 0;
}

function parseStimulusOnset(value: unknown): StimulusOnsetMeasurement {
  if (isRecord(value)) {
    if (value.kind === 'Recorded' && typeof value.timestampMs === 'number' && Number.isFinite(value.timestampMs)) {
      return {kind: 'Recorded', timestampMs: value.timestampMs};
    }
    if (value.kind === 'NotPresented') return {kind: 'NotPresented'};
  }
  // Compatibility with earlier numeric exports and records without timing.
  if (typeof value === 'number' && Number.isFinite(value)) return {kind: 'Recorded', timestampMs: value};
  return value === null ? {kind: 'NotPresented'} : {kind: 'NotRecorded'};
}

function parseResponseTimestamp(value: unknown): ResponseTimestampMeasurement {
  if (isRecord(value)) {
    if (value.kind === 'Recorded' && typeof value.timestampMs === 'number' && Number.isFinite(value.timestampMs)) {
      return {kind: 'Recorded', timestampMs: value.timestampMs};
    }
    if (value.kind === 'NoResponse') return {kind: 'NoResponse'};
  }
  if (typeof value === 'number' && Number.isFinite(value)) return {kind: 'Recorded', timestampMs: value};
  return value === null ? {kind: 'NoResponse'} : {kind: 'NotRecorded'};
}

export type ImportError =
  | { readonly _tag: 'InvalidType'; readonly path: string; readonly expected: string }
  | { readonly _tag: 'InvalidValue'; readonly path: string; readonly expected: string };

export interface NormalizedImportTest {
  readonly sourceId?: number;
  readonly testSettings: TestSettings;
  readonly trials: readonly TrialResult[];
  readonly date: string;
}

export interface NormalizedImportBundle {
  readonly user: User;
  readonly tests: readonly NormalizedImportTest[];
}

export type NormalizedImport = readonly NormalizedImportBundle[];

export interface ExportEnvelopeV1 {
  readonly schemaVersion: 1;
  readonly exportedAt: string;
  readonly users: readonly unknown[];
}

const testModes: readonly TestMode[] = ['shapes', 'words', 'colors', 'combined'];
const testTypes: readonly TestType[] = ['svmr', 'crt1-3', 'crt2-3'];
const hands: readonly Hand[] = ['right', 'left'];
const genders: readonly Gender[] = ['male', 'female'];
const outcomes = ['Success', 'Miss', 'FalseAlarm', 'CorrectRejection', 'MixUp', 'FalseStart'] as const;
const actions = ['LEFT', 'RIGHT', 'DEFAULT', 'NONE'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isOneOf = <T extends string>(value: unknown, values: readonly T[]): value is T =>
  typeof value === 'string' && values.includes(value as T);

const invalidType = (path: string, expected: string): Result<never, ImportError> =>
  failure({ _tag: 'InvalidType', path, expected });

const invalidValue = (path: string, expected: string): Result<never, ImportError> =>
  failure({ _tag: 'InvalidValue', path, expected });

export function parseImportedJson(raw: unknown): Result<NormalizedImport, ImportError> {
  const bundlesResult = getImportBundles(raw);
  if (bundlesResult._tag === 'Failure') return bundlesResult;
  const sourceBundles = bundlesResult.value;
  const bundles: NormalizedImportBundle[] = [];

  for (let bundleIndex = 0; bundleIndex < sourceBundles.length; bundleIndex++) {
    const bundlePath = `$[${bundleIndex}]`;
    const bundle = sourceBundles[bundleIndex];
    if (!isRecord(bundle)) return invalidType(bundlePath, 'object');
    if (!isRecord(bundle.user)) return invalidType(`${bundlePath}.user`, 'object');
    const user = bundle.user;
    if (typeof user.firstName !== 'string') return invalidType(`${bundlePath}.user.firstName`, 'string');
    if (typeof user.lastName !== 'string') return invalidType(`${bundlePath}.user.lastName`, 'string');
    if (!isOneOf(user.gender, genders)) return invalidValue(`${bundlePath}.user.gender`, 'male or female');
    if (typeof user.age !== 'number' || !Number.isFinite(user.age)) return invalidValue(`${bundlePath}.user.age`, 'finite number');
    if (!Array.isArray(bundle.tests)) return invalidType(`${bundlePath}.tests`, 'array');

    const tests: NormalizedImportTest[] = [];
    for (let testIndex = 0; testIndex < bundle.tests.length; testIndex++) {
      const testPath = `${bundlePath}.tests[${testIndex}]`;
      const test = bundle.tests[testIndex];
      if (!isRecord(test) || !isRecord(test.testSettings)) return invalidType(testPath, 'test record');
      const parsed = test.testSettings;
      // `syllables` was the historical name for the word-based stimulus mode.
      const testMode: TestMode = parsed.testMode === 'syllables' ? 'words' : parsed.testMode as TestMode;
      if (!isOneOf(testMode, testModes)) return invalidValue(`${testPath}.testSettings.testMode`, 'test mode');
      if (!isOneOf(parsed.testType, testTypes)) return invalidValue(`${testPath}.testSettings.testType`, 'test type');
      if (parsed.hand !== undefined && !isOneOf(parsed.hand, hands)) return invalidValue(`${testPath}.testSettings.hand`, 'right or left');
      // Exports predating hand selection implicitly represented right-hand tests.
      const hand: Hand = (parsed.hand as Hand) ?? 'right';
      const fb = isRecord(parsed.feedback) ? parsed.feedback : undefined;
      const parsedMode = parsed.protocolMode;
      const submode = parsed.feedbackSubmode === 'strength' ? 'strength' : 'mobility';
      const isFeedbackArm =
        parsedMode === 'feedback-mobility' || parsedMode === 'feedback-strength'
        || (parsedMode === 'feedback' || (parsedMode !== 'optimal' && fb !== undefined));

      if (typeof parsed.stimulusSize !== 'number' || !Number.isFinite(parsed.stimulusSize)) return invalidValue(`${testPath}.testSettings.stimulusSize`, 'finite number');
      // Sessions exported before pregeneration controls were persisted used
      // pregenerated delays and stimuli implicitly.
      let usePregenerated = {exposureDelay: true, stimuli: true};
      if (parsed.usePregenerated !== undefined) {
        if (!isRecord(parsed.usePregenerated)) return invalidValue(`${testPath}.testSettings.usePregenerated`, 'boolean flags');
        if (parsed.usePregenerated.stimuli !== undefined && typeof parsed.usePregenerated.stimuli !== 'boolean') return invalidValue(`${testPath}.testSettings.usePregenerated.stimuli`, 'boolean');
        if (parsed.usePregenerated.exposureDelay !== undefined && typeof parsed.usePregenerated.exposureDelay !== 'boolean') return invalidValue(`${testPath}.testSettings.usePregenerated.exposureDelay`, 'boolean');
        usePregenerated = {
          exposureDelay: (parsed.usePregenerated.exposureDelay as boolean | undefined) ?? true,
          stimuli: (parsed.usePregenerated.stimuli as boolean | undefined) ?? true,
        };
      }
      let exposureDelay: [number, number] | undefined;
      if (!isFeedbackArm && parsedMode !== "forced-rhythm") {
        if (!Array.isArray(parsed.exposureDelay) || parsed.exposureDelay.length !== 2 || !parsed.exposureDelay.every((value) => typeof value === 'number' && Number.isFinite(value)) || parsed.exposureDelay[0] > parsed.exposureDelay[1]) return invalidValue(`${testPath}.testSettings.exposureDelay`, 'ordered finite pair');
        exposureDelay = [parsed.exposureDelay[0] as number, parsed.exposureDelay[1] as number];
        if (typeof parsed.exposureTime !== 'number' || !Number.isFinite(parsed.exposureTime)) return invalidValue(`${testPath}.testSettings.exposureTime`, 'finite number');
        if (typeof parsed.stimulusCount !== 'number' || !Number.isFinite(parsed.stimulusCount) || !Number.isInteger(parsed.stimulusCount)) return invalidValue(`${testPath}.testSettings.stimulusCount`, 'finite integer');
      } else if (isFeedbackArm && parsedMode !== 'feedback-strength' && submode !== 'strength' && !(fb !== undefined && typeof fb.duration === 'number')) {
        if (typeof parsed.stimulusCount !== 'number' || !Number.isFinite(parsed.stimulusCount) || !Number.isInteger(parsed.stimulusCount)) return invalidValue(`${testPath}.testSettings.stimulusCount`, 'finite integer');
      }
      if (typeof test.date !== 'string' || Number.isNaN(Date.parse(test.date))) return invalidValue(`${testPath}.date`, 'ISO date');
      const trials: TrialResult[] = [];
      if (Array.isArray(test.trials)) {
        for (let trialIndex = 0; trialIndex < test.trials.length; trialIndex++) {
        const trialPath = `${testPath}.trials[${trialIndex}]`;
        const trial = test.trials[trialIndex];
        if (!isRecord(trial) || typeof trial.trialIndex !== 'number' || !Number.isInteger(trial.trialIndex) || typeof trial.stimulus !== 'string' || typeof trial.reactionTime !== 'number' || !Number.isFinite(trial.reactionTime)) return invalidType(trialPath, 'trial record');
        if (!isOneOf(trial.outcome, outcomes)) return invalidValue(`${trialPath}.outcome`, 'trial outcome');
        const expectedAction = trial.expectedAction ?? 'DEFAULT';
        const actualAction = trial.actualAction ?? 'DEFAULT';
        if (!isOneOf(expectedAction, actions) || !isOneOf(actualAction, actions)) return invalidValue(`${trialPath}.action`, 'trial action');
        // Motor data is optional enrichment. Treat absent legacy values as not
        // recorded while the surrounding required trial fields remain strict.
        const motorComponent = typeof trial.motorComponent === 'number' && Number.isFinite(trial.motorComponent)
          ? trial.motorComponent
          : null;
        trials.push({
          ...(parsedMode === "forced-rhythm" && typeof trial.rhythmSpeed === "number" ? {rhythmSpeed: trial.rhythmSpeed} : {}),
          trialIndex: trial.trialIndex,
          stimulus: trial.stimulus,
          reactionTime: trial.reactionTime,
          outcome: trial.outcome,
          expectedAction,
          actualAction,
          ...(typeof trial.exposureMs === 'number' && Number.isFinite(trial.exposureMs) ? {exposureMs: trial.exposureMs} : {}),
          stimulusOnsetMs: parseStimulusOnset(trial.stimulusOnsetMs),
          responseTimestampMs: parseResponseTimestamp(trial.responseTimestampMs),
          motorComponent,
        });
        }
      } else if (Array.isArray(test.reactionTimes) && test.reactionTimes.every((value) => typeof value === 'number' && Number.isFinite(value))) {
        for (let trialIndex = 0; trialIndex < test.reactionTimes.length; trialIndex++) {
          trials.push({ trialIndex, stimulus: 'circle', reactionTime: test.reactionTimes[trialIndex] as number, outcome: 'Success', expectedAction: 'DEFAULT', actualAction: 'DEFAULT', motorComponent: null });
        }
      } else {
        return invalidType(`${testPath}.trials`, 'array');
      }
      const tuning: FeedbackTuning & { duration?: number } = fb && typeof fb.initialExposure === 'number'
        ? {
            initialExposure: fb.initialExposure as number,
            adjustmentStep: fb.adjustmentStep as number,
            minExposure: fb.minExposure as number,
            maxExposure: fb.maxExposure as number,
            pause: fb.pause as number,
            ...(typeof fb.duration === 'number' ? {duration: fb.duration as number} : {}),
          }
        : {
            initialExposure: appDefaults.default.feedback.initialExposure,
            adjustmentStep: appDefaults.default.feedback.adjustmentStep,
            minExposure: appDefaults.default.feedback.minExposure,
            maxExposure: appDefaults.default.feedback.maxExposure,
            pause: appDefaults.default.feedback.pause,
            duration: 300,
          };

      // Determine the real protocol arm. Older exports used a flat shape with a
      // `protocolMode` of 'optimal'|'feedback' plus an unconditional `feedback`
      // block and `feedbackSubmode`; newer exports already use the union literals.
      let testSettings: TestSettings;
      if (parsedMode === "forced-rhythm") {
        const {initialSpeed, acceleration, exposureTime, blockDuration, stimulusSize} = parsed;
        if (parsed.testType !== "crt2-3" || parsed.training !== false ||
          !validParameter(initialSpeed, parameters.initialSpeed) || !isSpeedIncrement(acceleration) ||
          !validParameter(stimulusSize, parameters.stimulusSize) || !validParameter(exposureTime, parameters.exposureTime) ||
          !isBlockDuration(blockDuration)) return invalidValue(testPath, "forced rhythm settings");
        testSettings = {protocolMode: parsedMode, testMode, hand, stimulusSize, testType: "crt2-3", training: false,
          initialSpeed, acceleration, exposureTime, blockDuration, usePregenerated: {stimuli: usePregenerated.stimuli}};
        if (!isCompleteAssessment(testSettings, trials)) return invalidValue(testPath, "complete forced rhythm session");
      } else if (!isFeedbackArm) {
        testSettings = {
          protocolMode: 'optimal',
          testMode,
          hand,
          stimulusSize: parsed.stimulusSize as number,
          exposureTime: parsed.exposureTime as number,
          exposureDelay: exposureDelay!,
          stimulusCount: parsed.stimulusCount as number,
          testType: parsed.testType,
          usePregenerated,
        };
      } else if (submode === 'strength' || parsedMode === 'feedback-strength' || (fb !== undefined && typeof fb.duration === 'number')) {
        testSettings = {
          protocolMode: 'feedback-strength',
          testMode,
          hand,
          stimulusSize: parsed.stimulusSize as number,
          testType: parsed.testType,
          usePregenerated: { stimuli: usePregenerated.stimuli },
          feedback: {
            initialExposure: tuning.initialExposure,
            adjustmentStep: tuning.adjustmentStep,
            minExposure: tuning.minExposure,
            maxExposure: tuning.maxExposure,
            pause: tuning.pause,
            duration: tuning.duration ?? 300,
          },
        };
      } else {
        testSettings = {
          protocolMode: 'feedback-mobility',
          testMode,
          hand,
          stimulusSize: parsed.stimulusSize as number,
          stimulusCount: parsed.stimulusCount as number,
          testType: parsed.testType,
          usePregenerated: { stimuli: usePregenerated.stimuli },
          feedback: {
            initialExposure: tuning.initialExposure,
            adjustmentStep: tuning.adjustmentStep,
            minExposure: tuning.minExposure,
            maxExposure: tuning.maxExposure,
            pause: tuning.pause,
          },
        };
      }

      tests.push({
        ...(typeof test.id === 'number' && Number.isInteger(test.id) ? {sourceId: test.id} : {}),
        testSettings,
        trials,
        date: test.date,
      });
    }
    bundles.push({ user: { firstName: user.firstName, lastName: user.lastName, gender: user.gender, age: user.age }, tests });
  }
  return success(bundles);
}

function getImportBundles(raw: unknown): Result<readonly unknown[], ImportError> {
  if (Array.isArray(raw)) return success(raw);
  if (!isRecord(raw)) return invalidType('$', 'array, bundle, or versioned envelope');
  if (!('schemaVersion' in raw)) return success([raw]);
  if (raw.schemaVersion !== 1) return invalidValue('$.schemaVersion', 'supported schema version 1');
  if (typeof raw.exportedAt !== 'string' || Number.isNaN(Date.parse(raw.exportedAt))) return invalidValue('$.exportedAt', 'ISO date');
  if (!Array.isArray(raw.users)) return invalidType('$.users', 'array');
  return success(raw.users);
}
