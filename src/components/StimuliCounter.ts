import {AppContext, isOptimal, isFeedbackMobility} from "../config/domain.ts";

export class StimuliCounter {
  private container: HTMLElement;
  private readonly appContext: AppContext;
  private count: number = 0;

  constructor(container: HTMLElement, appContext: AppContext) {
    this.container = container;
    this.appContext = appContext;
    this.render();
  }

  private render(): void {
    const settings = this.appContext.testSettings;
    this.container.textContent = isOptimal(settings) || isFeedbackMobility(settings)
      ? `${this.count}/${settings.stimulusCount}`
      : String(this.count);
  }

  public get(): number {
    return this.count;
  }

  public set(count: number): void {
    this.count = count;
    this.render();
  }

  public inc(): void {
    this.set(this.count + 1);
  }

  public reset(): void {
    this.count = 0;
    this.render();
  }

}

