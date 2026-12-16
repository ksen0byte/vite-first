import {blockSize, failedBlock, rhythmBlocks, rhythmDelay} from "../domain/forced-rhythm.ts";
import {showBlockBreak} from "../components/rhythm-results.ts";
// test-screen.ts
import {AppContext, ForcedRhythmSettings, DebugMode, HandAction, TrialOutcome, TrialResult, isFeedback, isFeedbackStrength, isForcedRhythm, isOptimal, type RhythmTrial} from "../config/domain.ts";
import {localize, updateLanguageUI} from "../localization/localization.ts";
import {logWithTime} from "../util/util.ts";
import {BrowserScheduler, Scheduler} from "../util/scheduleTimeout.ts";
import {StimulusManager} from "../components/StimulusManager.ts";
import {StimuliCounter} from "../components/StimuliCounter.ts";
import {TimerManager} from "../components/Timer.ts";
import {Countdown} from "../components/Countdown.ts";
import AppContextManager from "../config/AppContextManager.ts";
import Router from "../routing/router.ts";
import {features} from '../config/features.ts';
import {
  TestState,
  toIdle,
  toCountingDown,
  toDelayed,
  toShowingStimulus,
  toSpamDetected,
  toFinished,
  getNextDelay
} from "../domain/test-state.ts";
import {Stimulus} from "../domain/types.ts";
import {classifyResponse, getExpectedAction, isAcceptedTrialInput, mapInputCode} from "../domain/test-response.ts";

export class TestScreen {
  private readonly appContainer: HTMLElement;
  private readonly appContext: AppContext;

  /** Recorded trials keyed by stimulus index (read-only view for tests/diagnostics). */
  public getTrials(): readonly TrialResult[] {
    return [...this.reactionTimes.values()].sort((a, b) => a.trialIndex - b.trialIndex);
  }

  /** Current adaptive exposure in ms (equals initialExposure outside feedback mode). */
  public getCurrentExposureMs(): number {
    return this.feedbackExposure;
  }

  // DOM elements
  private stimulusContainer!: HTMLElement;
  private retryButton!: HTMLButtonElement;
  private homeButton!: HTMLButtonElement;

  // Managers
  private countdown!: Countdown;
  private stimulusManager!: StimulusManager;
  private timerManager!: TimerManager;
  private stimuliCounter!: StimuliCounter;

  // event listeners
  private readonly handleKeyDownBound: (event: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (event: KeyboardEvent) => void;
  // Keyup can arrive after the state machine has advanced, so retain the trial
  // identity captured at keydown rather than reading mutable current state later.
  private readonly pendingKeyUps = new Map<string, { readonly trialIndex: number; readonly keyDownTime: number }>();

  // State
  private state: TestState = toIdle();
  private reactionTimes: Map<number, TrialResult> = new Map();
  private isDestroyed = false;
  private readonly scheduler: Scheduler;

  // spam prevention
  private readonly spamPreventionConfig = {clickAllowedFromMs: 100, maxInputsPerStimulus: 3};
  private spamInputCount: number = 0;
  private speed = 0;
  private blockStart = 0;
  private feedbackExposure: number;
  /** Exposure (ms) in force for the currently shown stimulus; recorded on its trial. */
  private currentTrialExposureMs: number | undefined;
  /** Scheduler timestamp of runTest(): anchor for the strength-submode deadline. */
  private testStartedAtMs: number = 0;
  /** True between stimulus expiry and the late-answer window close. */
  private stimulusExpired: boolean = false;
  /** Trial indexes whose current record is provisional (may be replaced by one late answer). */
  private readonly provisionalTrials = new Set<number>();

  constructor(appContainer: HTMLElement, scheduler: Scheduler = new BrowserScheduler()) {
    this.appContainer = appContainer;
    this.appContext = AppContextManager.getContext();
    this.scheduler = scheduler;
    const ts = this.appContext.testSettings;
    this.feedbackExposure = isFeedback(ts) ? ts.feedback.initialExposure : ts.exposureTime;

    // Store the bound reference
    this.handleKeyDownBound = this.handleAppKeyDown.bind(this);
    this.handleKeyUpBound = this.handleAppKeyUp.bind(this);
  }

  /**
   * Set up the Test Screen UI and initialize all logic (countdown, timers, events).
   */
  public setupScreen(): void {
    if ((isForcedRhythm(this.appContext.testSettings) && !features.forcedRhythm) ||
        (isFeedback(this.appContext.testSettings) && !features.feedbackModes)) {
      Router.navigate('/settings');
      return;
    }
    this.isDestroyed = false;
    this.stopTest(); // Ensure a clean state if re-initializing
    this.renderUI(this.appContext.debugMode);
    this.getElements();
    this.createManagers();
    this.attachEventListeners();
    this.startTest();
    updateLanguageUI();
  }

  /**
   * Call this if you need to tear down the screen (for single-page apps or routing).
   * Clears timers, event listeners, etc.
   */
  public destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    document.removeEventListener("keydown", this.handleKeyDownBound);
    document.removeEventListener("keyup", this.handleKeyUpBound);
    this.pendingKeyUps.clear();
    this.timerManager?.stopAndReset();
    this.scheduler.cancelAll();
  }

  private transitionTo(newState: TestState): void {
    this.state = newState;
    console.log(`Transitioned to state: ${newState._tag}`);
  }

  /**
   * Builds the screen’s HTML structure.
   */
  private renderUI(debugMode: DebugMode): void {
    const testType = this.appContext.testSettings.testType;
    const kbdLocalizationKey = testType === "svmr" ? "testScreenTestPZMRActionButtonRight" : "testScreenTestCRTActionButtonRight";
    this.appContainer.innerHTML = `
      <div id="test-screen" class="flex flex-col flex-grow bg-black text-white">
        <!-- Top bar: back/home and retry (hidden in prod) -->
        <div class="flex-grow-0 flex flex-row-reverse justify-between items-end p-4">
          <button id="retry-btn" class="btn btn-ghost ${debugMode === "prod" ? "hidden" : ""}">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
            </svg>
          </button>      
          <button id="home-btn" class="btn btn-ghost ${debugMode === "prod" ? "hidden" : ""}">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
              <path stroke-linecap="round" stroke-linejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
            </svg>
            <span class="ml-2" data-localize="backToMainPage"></span>
          </button>      
        </div>
        <!-- Main test content -->
        <div id="test-stimulus-container" class="flex items-center justify-center flex-grow text-8xl font-bold"></div>

        <!-- Bottom bar: timer (left), counter (right) -->
        <div class="${debugMode === "prod" ? "hidden" : ""} flex-grow-0 flex justify-between items-end p-4">
          <!-- Timer (bottom-left) -->
          <div id="timer-container">
            <div id="timer-display" class="text-3xl font-mono text-gray-400">0.000${localize("s")}</div>
          </div>

          <!-- Center: kbd -->
          <div class="hidden sm:block">
            <div>
                <span class="font-mono text-gray-400" data-localize="testScreenTestPZMRActionButtonLeft">Press </span>
                <kbd data-theme="light" class="kbd" data-localize="testScreenTestPZMRActionButtonName">Space</kbd>
                <span class="font-mono text-gray-400" data-localize="${kbdLocalizationKey}"> once a stimulus appears</span>
            </div>          
          </div>

          <!-- Right side: counter -->
          <div class="flex items-center space-x-4">
            <div id="stimuli-counter" class="text-4xl font-mono text-gray-500">
              0
            </div>
          </div>
        </div>
        
      </div>
    `;
  }

  /**
   * Get references to key elements inserted by `renderUI`.
   */
  private getElements(): void {
    this.stimulusContainer = document.getElementById("test-stimulus-container")!;
    this.retryButton = document.getElementById("retry-btn") as HTMLButtonElement;
    this.homeButton = document.getElementById("home-btn") as HTMLButtonElement;
  }

  /**
   * Initialize Stimulus, Timer, and Counter managers.
   */
  private createManagers(): void {
    this.stimulusManager = new StimulusManager(this.stimulusContainer, this.appContext);
    this.timerManager = new TimerManager(document.getElementById("timer-display")!);
    this.stimuliCounter = new StimuliCounter(document.getElementById("stimuli-counter")!, this.appContext);

    // Configure the countdown
    this.countdown = new Countdown(
      this.stimulusContainer,
      ["3", "2", "1", localize("testScreenTestStart")],
      1000,
      () => this.runTest(),
      this.scheduler,
    );
  }

  /**
   * Attach the event listeners (e.g., retry button, click for reaction times).
   */
  private attachEventListeners(): void {
    this.retryButton.addEventListener("click", () => this.handleRetry());
    this.homeButton.addEventListener("click", () => this.handleHome());
    // Listen for keydown and keyup to simulate and measure user input
    document.removeEventListener("keydown", this.handleKeyDownBound);
    document.addEventListener("keydown", this.handleKeyDownBound);
    document.removeEventListener("keyup", this.handleKeyUpBound);
    document.addEventListener("keyup", this.handleKeyUpBound);
  }

  /**
   * Start the countdown to begin the actual test sequence.
   */
  private startTest(): void {
    this.transitionTo(toCountingDown(3));
    this.countdown.show();
  }

  private stopTest(): void {
    this.timerManager?.stopAndReset();
    this.scheduler.cancelAll();
    this.reactionTimes.clear();
    this.blockStart = 0;
    this.speed = isForcedRhythm(this.appContext.testSettings) ? this.appContext.testSettings.initialSpeed : 0;
    this.pendingKeyUps.clear();
    const ts = this.appContext.testSettings;
    this.feedbackExposure = isFeedback(ts) ? ts.feedback.initialExposure : ts.exposureTime;
    this.spamInputCount = 0;
    this.currentTrialExposureMs = undefined;
    this.testStartedAtMs = 0;
    this.stimulusExpired = false;
    this.provisionalTrials.clear();
    this.stimuliCounter?.reset();
    this.transitionTo(toIdle());
  }

  /**
   * Called when the user clicks “Retry”.
   * Resets all counters, timers, and clears old timeouts.
   */
  private handleRetry(): void {
    this.setupScreen();
  }

  private handleHome(): void {
    this.destroy();
    Router.navigate("/");
  }

  private handleAppKeyDown(event: KeyboardEvent): void {
    if (event.code === "Escape") {
      this.handleHome();
      return;
    }
    // Auto-repeat is not a new physical press and would overwrite attribution or
    // trigger spam handling while the participant is still holding one key.
    if (event.repeat) return;
    const testType = this.appContext.testSettings.testType;
    if (isAcceptedTrialInput(testType, event.code)) {
      this.handleUserInput(mapInputCode(event.code), event.code);
    }
  }

  private handleAppKeyUp(event: KeyboardEvent): void {
    const pending = this.pendingKeyUps.get(event.code);
    if (!pending) return;
    this.pendingKeyUps.delete(event.code);

    const motorComponent = this.scheduler.now() - pending.keyDownTime;
    const existingTrial = this.reactionTimes.get(pending.trialIndex);
    // A late keyup must enrich the recorded outcome, never replace an existing
    // motor measurement if duplicate browser events are delivered.
    if (existingTrial && (existingTrial.motorComponent === undefined || existingTrial.motorComponent === null)) {
      this.reactionTimes.set(pending.trialIndex, {
        ...existingTrial,
        motorComponent,
      });
    }
  }

  /**
   * Main test logic: called after the countdown finishes.
   * Repeatedly displays stimuli, tracks reaction times, and completes on finishing all stimuli.
   */
  private runTest(): void {
    if (this.isDestroyed) return;
    this.stimulusManager.clearContainer();
    // Preserve the session clock when the countdown starts a subsequent block.
    if (this.blockStart === 0) this.testStartedAtMs = this.scheduler.now();
    this.scheduleNextStimulus(this.blockStart);
  }

  private advanceRhythm(settings: ForcedRhythmSettings, nextTrialIndex: number): void {
    const completedTrials = nextTrialIndex - this.blockStart;
    if (completedTrials < blockSize(settings, this.speed)) {
      // The response window already included the delay.
      this.transitionTo(toDelayed(nextTrialIndex, 0));
      this.showStimulus(nextTrialIndex);
    } else {
      this.evaluateCompletedBlock(settings, nextTrialIndex);
    }
  }

  private evaluateCompletedBlock(settings: ForcedRhythmSettings, nextTrialIndex: number): void {
    const blocks = rhythmBlocks([...this.reactionTimes.values()]);
    if (settings.training || failedBlock(blocks[blocks.length - 1])) {
      this.onTestComplete();
    } else {
      this.transitionTo({_tag: "BetweenBlocks"});
      const nextSpeed = this.speed + settings.acceleration;
      showBlockBreak(this.stimulusContainer, blocks, settings.exposureTime, nextSpeed, {
        abort: () => this.handleHome(),
        resume: () => {
          this.speed = nextSpeed;
          this.blockStart = nextTrialIndex;
          this.stimuliCounter.reset();
          this.startTest();
        },
      });
    }
  }

  private scheduleNextStimulus(index: number): void {
    const settings = this.appContext.testSettings;
    if (isForcedRhythm(settings)) {
      this.advanceRhythm(settings, index);
    } else if (isFeedbackStrength(settings)
      ? this.scheduler.now() - this.testStartedAtMs >= settings.feedback.duration * 1000
      : index >= settings.stimulusCount) {
      this.onTestComplete();
    } else {
      // Feedback includes the pause in each response window after the first trial.
      const delay = isFeedback(settings)
        ? (index === 0 ? settings.feedback.pause : 0)
        : getNextDelay(settings, index);
      this.transitionTo(toDelayed(index, delay));
      this.scheduler.schedule(() => this.showStimulus(index), delay);
    }
  }

  private showStimulus(index: number): void {
    if (this.isDestroyed) return;
    if (this.state._tag !== 'Delayed' || this.state.stimulusIndex !== index) return;
    const ts = this.appContext.testSettings;
    this.stimuliCounter.set(index - this.blockStart + 1);
    const stimulus: Stimulus = this.stimulusManager.showStimulus(index);
    this.timerManager.restart();
    // In feedback mode the pause doubles as the late-answer window, so the
    // exposure in force here may differ from the previous trial's.
    this.currentTrialExposureMs = isFeedback(ts)
      ? this.feedbackExposure
      : isForcedRhythm(ts) ? ts.exposureTime : undefined;
    const onsetTime = this.scheduler.now();
    this.transitionTo(toShowingStimulus(index, onsetTime, stimulus));
    // False starts already have a record, but their eventual onset is still observed.
    const existingTrial = this.reactionTimes.get(index);
    if (existingTrial) this.reactionTimes.set(index, {
      ...existingTrial,
      stimulusOnsetMs: {kind: "Recorded", timestampMs: onsetTime - this.testStartedAtMs},
    });
    this.stimulusExpired = false;

    const exposure = isFeedback(ts)
      ? this.feedbackExposure
      : ts.exposureTime;

    this.scheduler.schedule(() => {
      this.onStimulusTimeout(index);
    }, exposure);

    // The blank interval begins when the stimulus disappears. Keep accepting
    // responses for this trial until that interval ends.
    if (!isOptimal(ts)) {
      const pause = isFeedback(ts) ? ts.feedback.pause : rhythmDelay(this.speed);
      this.scheduler.schedule(() => {
        this.onWindowClosed(index);
      }, exposure + pause);
    }
  }

  private onStimulusTimeout(index: number): void {
    if (this.isDestroyed) return;
    if (this.state._tag !== 'ShowingStimulus' || this.state.stimulusIndex !== index) return;
    if (!isOptimal(this.appContext.testSettings)) {
      this.onExposureExpiry(index);
      return;
    }

    // Optimal mode: resolve an unanswered trial immediately.
    const hasReacted = this.reactionTimes.has(this.state.stimulusIndex);
    if (!hasReacted) {
      const stimulus = this.state.stimulusValue;
      const expectedAction = getExpectedAction(stimulus, this.appContext.testSettings.testType);
      const shouldHaveReacted = expectedAction !== "NONE";
      this.recordReactionTime(stimulus, -1,
        shouldHaveReacted ? "Miss" : "CorrectRejection",
        expectedAction, "NONE");
    }

    this.closeTrialAndContinue(index);
  }

  /**
   * Feedback and forced rhythm: the stimulus visually expires but the trial stays open for
   * one pause-length window so late answers can still be attributed to it.
   */
  private onExposureExpiry(index: number): void {
    if (this.state._tag !== 'ShowingStimulus' || this.state.stimulusIndex !== index) return;

    // Visual expiry: the stimulus disappears, but the trial stays open for one
    // pause-length window so late answers can still be attributed to it.
    this.stimulusManager.clearContainer();
    this.timerManager.stop();

    const hasReacted = this.reactionTimes.has(index);

    if (!hasReacted) {
      const stimulus = this.state.stimulusValue;
      const expectedAction = getExpectedAction(stimulus, this.appContext.testSettings.testType);
      const shouldHaveReacted = expectedAction !== "NONE";
      this.recordReactionTime(stimulus,
        -1,
        shouldHaveReacted ? "Miss" : "CorrectRejection",
        expectedAction,
        "NONE",
        true); // provisional: a late answer may still replace it
      this.provisionalTrials.add(this.state.stimulusIndex);
    }
    this.stimulusExpired = true;
  }

  /**
   * End of the late-answer window. Applies feedback adaptation exactly
   * once per trial, then continues to the next stimulus.
   */
  private onWindowClosed(index: number): void {
    if (this.isDestroyed) return;
    if (this.state._tag !== 'ShowingStimulus' || this.state.stimulusIndex !== index) return;
    this.updateFeedbackExposure(index);
    this.stimulusExpired = false;
    this.provisionalTrials.delete(index);
    this.closeTrialAndContinue(index);
  }

  /** Shared tail of a finished trial: clear UI, reset spam counter, advance. */
  private closeTrialAndContinue(index: number): void {
    this.scheduler.cancelAll();
    this.stimulusManager.clearContainer();
    this.timerManager.stop();
    this.spamInputCount = 0;
    this.scheduleNextStimulus(index + 1);
  }

  private updateFeedbackExposure(index: number): void {
    const ts = this.appContext.testSettings;
    if (!isFeedback(ts)) return;
    const result = this.reactionTimes.get(index);
    if (!result) return;
    const {adjustmentStep, minExposure, maxExposure} = ts.feedback;
    const correct = result.outcome === "Success" || result.outcome === "CorrectRejection";
    this.feedbackExposure = Math.max(minExposure, Math.min(maxExposure,
      this.feedbackExposure + (correct ? -adjustmentStep : adjustmentStep)));
  }

  private handleUserInput(actualAction: HandAction, inputCode: string): void {
    // 1. Immediate Guard: Exit if state is invalid
    const invalidStates = ['SpamDetected', 'Finished', 'CountingDown', 'BetweenBlocks'];
    if (invalidStates.includes(this.state._tag)) return;

    // 2. Spam Prevention: Isolated logic
    if (++this.spamInputCount > this.spamPreventionConfig.maxInputsPerStimulus) {
      return this.onSpamDetected();
    }

    // 3. State Guards
    if (this.state._tag === 'Delayed') {
      this.pendingKeyUps.set(inputCode, { trialIndex: this.state.stimulusIndex, keyDownTime: this.scheduler.now() });
      this.recordReactionTime("none", -1, "FalseStart", "NONE", actualAction); // We don't have stimulus yet, but we want to record the trial index
      return;
    }

    if (this.state._tag !== 'ShowingStimulus') return;

    // 3a. Late-answer window: stimulus already expired, but presses
    // still count as answers to THIS trial until the window closes. The true
    // elapsed time is recorded (it is a valid, if slow, reaction).
    if (!isOptimal(this.appContext.testSettings) && this.stimulusExpired) {
      if (!this.provisionalTrials.has(this.state.stimulusIndex)) {
        return; // already answered during exposure: further presses are ignored
      }
      const lateReactionTime = this.scheduler.now() - this.state.startTime;
      this.pendingKeyUps.set(inputCode, { trialIndex: this.state.stimulusIndex, keyDownTime: this.scheduler.now() });
      this.processTestResponse(this.state.stimulusValue, lateReactionTime, actualAction, true);
      return;
    }

    // 4. Threshold Guard
    const reactionTime = this.scheduler.now() - this.state.startTime;
    if (reactionTime < this.spamPreventionConfig.clickAllowedFromMs) {
      console.warn(`Input ignored: RT ${reactionTime}ms below threshold.`);
      return;
    }

    // 5. Functional Dispatch
    this.pendingKeyUps.set(inputCode, { trialIndex: this.state.stimulusIndex, keyDownTime: this.scheduler.now() });
    this.processTestResponse(this.state.stimulusValue, reactionTime, actualAction);
    this.timerManager.stop();
  }

  private processTestResponse(stimulus: Stimulus, rt: number, actualAction: HandAction, allowReplace = false): void {
    const {testType} = this.appContext.testSettings;

    const expectedAction = getExpectedAction(stimulus, testType);
    const outcome = classifyResponse(testType, expectedAction, actualAction);

    console.log(`${outcome}: ${stimulus} (expected: ${expectedAction}, actual: ${actualAction})`);
    this.recordReactionTime(stimulus, rt, outcome, expectedAction, actualAction, allowReplace);
  }

  private recordReactionTime(
    stimulus: Stimulus,
    reactionTime: number,
    outcome: TrialOutcome,
    expectedAction: HandAction,
    actualAction: HandAction,
    allowReplace = false,
  ) {
    if (this.state._tag !== 'ShowingStimulus' && this.state._tag !== 'Delayed') throw new Error("Reaction time can only be recorded when a stimulus is being shown or delayed.");
    if (this.reactionTimes.has(this.state.stimulusIndex)) {
      if (!allowReplace) {
        console.warn(`Reaction time already recorded for trial ${this.state.stimulusIndex}.`);
        return;
      }
      // Feedback late answer replacing the provisional Miss/CorrectRejection.
      const previous = this.reactionTimes.get(this.state.stimulusIndex)!;
      if (previous.outcome !== "Miss" && previous.outcome !== "CorrectRejection") return;
      this.provisionalTrials.delete(this.state.stimulusIndex);
    } else if (allowReplace) {
      this.provisionalTrials.add(this.state.stimulusIndex);
    }

    const trialResult: TrialResult = {
      trialIndex: this.state.stimulusIndex,
      stimulus: stimulus,
      reactionTime: reactionTime,
      stimulusOnsetMs: this.state._tag === 'ShowingStimulus'
        ? {kind: "Recorded", timestampMs: this.state.startTime - this.testStartedAtMs}
        : {kind: "NotPresented"},
      responseTimestampMs: actualAction === "NONE" ? {kind: "NoResponse"}
        : {kind: "Recorded", timestampMs:
          this.state._tag === 'ShowingStimulus' && reactionTime >= 0
            ? this.state.startTime + reactionTime - this.testStartedAtMs
            : this.scheduler.now() - this.testStartedAtMs},
      outcome: outcome,
      expectedAction: expectedAction,
      actualAction: actualAction,
      ...(this.currentTrialExposureMs !== undefined ? {exposureMs: this.currentTrialExposureMs} : {}),
    }

    const recordedTrial = isForcedRhythm(this.appContext.testSettings)
      ? {...trialResult, rhythmSpeed: this.speed} satisfies RhythmTrial
      : trialResult;
    this.reactionTimes.set(this.state.stimulusIndex, recordedTrial);
  }

  private onSpamDetected(): void {
    this.transitionTo(toSpamDetected());
    this.timerManager.stopAndReset();
    this.scheduler.cancelAll();
    this.destroy();
    Router.navigate("/spam-warning");
  }

  private onTestComplete(): void {
    this.transitionTo(toFinished(this.reactionTimes));
    this.stimulusManager.clearContainer();

    this.stimulusContainer.innerHTML = `
      <div class="flex flex-col items-center space-y-4">
        <div class="text-3xl mb-4" data-localize="testScreenTestCompleteMessage"></div>
        <div class="flex space-x-4">
          <button id="end-retry-btn" class="btn btn-soft sm:btn-xl btn-warning"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6"> <path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /> </svg><span data-localize="testScreenTestBtnRetry">Retry</span></button>
          <button id="end-finish-btn" class="btn btn-soft sm:btn-xl btn-success"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6"> <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /> </svg> <span data-localize="testScreenTestBtnFinish">Finish</span></button>
        </div>
      </div>
    `;
    updateLanguageUI();

    const endRetryBtn = document.getElementById("end-retry-btn") as HTMLButtonElement;
    const endFinishBtn = document.getElementById("end-finish-btn") as HTMLButtonElement;

    // On "Retry", reset test
    endRetryBtn.addEventListener("click", () => {
      logWithTime("End screen Retry clicked.");
      // Re-setup screen to restore UI and listeners
      this.setupScreen();
    });

    // On "Finish", go to the results screen
    endFinishBtn.addEventListener("click", () => {
      logWithTime("End screen Finish clicked. Showing results.");
      this.destroy();
      Router.navigate("/results", {reactionTimes: this.reactionTimes});
    });
  }
}
