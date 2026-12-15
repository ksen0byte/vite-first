import {settings} from "../config/settings.ts";
import {LanguageManager} from "./LanguageManager.ts";
import katex from 'katex';
import {WORD_SEQUENCE_EN, WORD_SEQUENCE_UA} from "../domain/stimulus-sequences.ts";
import {getRepresentativeWord, type WordCategory} from "../components/Words.ts";

export function updateLanguageUI(root: ParentNode = document): void {
  const currentLanguage = LanguageManager.getCurrentLanguage();
  if (root === document) {
    document.documentElement.lang = currentLanguage;
    document.title = localize(import.meta.env.MODE === 'bioage' ? 'screenBiologicalAgeCalculatorTitle' : 'appTitle');
  }

  const localizableElements = root.querySelectorAll<HTMLElement>("[data-localize]");
  localizableElements.forEach((element) => {
    const key = element.dataset.localize!;
    const textContent = localize(key);
    if (element.tagName === "INPUT") {
      element.setAttribute("placeholder", textContent);
      element.setAttribute("aria-label", textContent);
    } else {
      element.textContent = textContent;
    }
  });

  const htmlLocalizableElements = root.querySelectorAll<HTMLElement>("[data-localize-html]");
  htmlLocalizableElements.forEach((element) => {
    const key = element.dataset.localizeHtml!;
    element.innerHTML = localize(key);
  });

  const instructionElements = root.querySelectorAll<HTMLElement>("[data-instruction-task][data-instruction-protocol]");
  instructionElements.forEach((element) => {
    element.innerHTML = `${localize(element.dataset.instructionTask!)}${localize(element.dataset.instructionProtocol!)}`;
  });

  const wordCategoryElements = root.querySelectorAll<HTMLElement>("[data-localize-word-category]");
  wordCategoryElements.forEach((element) => {
    const category = element.dataset.localizeWordCategory! as WordCategory;
    element.textContent = getRepresentativeWord(getLocalizedVar("randomWords"), category);
  });

  // Native options cannot contain localized child spans. Rebuild their date
  // and optional suffix together whenever the language changes.
  root.querySelectorAll<HTMLElement>('[data-localize-date]').forEach((element) => {
    const date = new Date(element.dataset.localizeDate!);
    const suffix = element.dataset.localizeDateSuffix;
    element.textContent = date.toLocaleString(currentLanguage === 'uk' ? 'uk-UA' : 'en-US')
      + (suffix ? ` · ${localize(suffix)}` : '');
  });

  const ariaLocalizableElements = root.querySelectorAll<HTMLElement>('[data-localize-aria]');
  ariaLocalizableElements.forEach((element) => {
    element.setAttribute('aria-label', localize(element.dataset.localizeAria!));
  });

  const titleLocalizableElements = root.querySelectorAll<HTMLElement>('[data-localize-title]');
  titleLocalizableElements.forEach((element) => {
    element.setAttribute('title', localize(element.dataset.localizeTitle!));
  });

  const tipLocalizableElements = root.querySelectorAll<HTMLElement>('[data-localize-tip]');
  tipLocalizableElements.forEach((element) => {
    element.setAttribute('data-tip', localize(element.dataset.localizeTip!));
  });

  const mathElements = root.querySelectorAll<HTMLElement>("[data-localize-math]");
  mathElements.forEach((element) => {
    const key = element.dataset.localizeMath!;
    const latexString = localize(key);

    try {
      katex.render(latexString, element, {
        strict: "ignore",
        throwOnError: false,
        displayMode: false // або true, якщо треба блоком
      });
    } catch (e) {
      console.error(e);
      element.textContent = latexString; // Fallback
    }
  });
}

type LocalizationKeys = {
  [key: string]: { [language: string]: string };
};

export function localize(key: string): string {
  const currentLanguage = LanguageManager.getCurrentLanguage();
  return localization[key]?.[currentLanguage] || localization[key]?.[settings.default.language] || key;
}

const localization: LocalizationKeys = {
  protocolLabel: {en: "Protocol", uk: "Протокол"},
  regimeLabel: {en: "Regime", uk: "Режим"},
  submodeLabel: {en: "Submode", uk: "Підрежим"},
  stimulusTypeLabel: {en: "Stimulus type", uk: "Вид подразника"},
  genderLabel: {en: "Gender", uk: "Стать"},
  handLabel: {en: "Hand", uk: "Рука"},
  rightHand: {en: "Right hand", uk: "Права рука"},
  leftHand: {en: "Left hand", uk: "Ліва рука"},
  optimalProtocol: {en: "Optimal protocol", uk: "Оптимальний протокол"},
  rhythmProtocol: {en: "Forced rhythm", uk: "Нав’язаний ритм"},
  rhythmSpeed: {en: "Speed", uk: "Швидкість"},
  acceleration: {en: "Acceleration", uk: "Приріст швидкості"},
  blockDuration: {en: "Block duration", uk: "Тривалість серії"},
  rhythmSpeedUnit: {en: "stimuli/min", uk: "подр./хв"},
  rhythmHint: {
    en: "Nominal speed sets the blank interval (60,000 ÷ speed in ms). Including exposure, the actual rate is",
    uk: "Номінальна швидкість визначає паузу (60 000 ÷ швидкість у мс). З урахуванням експозиції фактична частота становить"
  },
  rhythmInstruction: {en: " Each block runs at a fixed pace. Continue at a faster pace after each successful block.", uk: " Темп у межах серії сталий. Після успішної серії переходьте до вищого темпу."},
  rhythmTraining: {en: "Training (one block, unsaved)", uk: "Тренування (одна серія без збереження)"},
  rhythmAbort: {en: "Abort", uk: "Перервати"},
  rhythmPassed: {en: "Block passed", uk: "Серію пройдено"},
  rhythmRest: {en: "Take a moment to rest. Start the next block when you’re ready.", uk: "Зробіть невелику перерву. Коли будете готові, почніть наступну серію."},
  rhythmContinue: {en: "Start next block", uk: "Почати наступну серію"},
  rhythmNextSpeed: {en: "Next speed", uk: "Швидкість наступної серії"},
  rhythmRateUnit: {en: "stimuli/s", uk: "подр./с"},
  rhythmErrorRate: {en: "Error rate", uk: "Частка помилок"},
  rhythmTotal: {en: "Total", uk: "Разом"},
  rhythmScroll: {en: "Scrollable block results", uk: "Результати серій із прокручуванням"},
  rhythmBlock: {en: "Block", uk: "Серія"},
  rhythmErrors: {en: "Errors", uk: "Помилки"},
  rhythmMobilityHelp: {
    en: "The highest speed at which you made fewer than 5.5% errors. A dash means no block was passed.",
    uk: "Найвища швидкість, за якої частка помилок була меншою за 5,5 %. Прочерк означає, що не пройдено жодної серії."
  },
  rhythmStrengthHelp: {
    en: "Errors as a percentage of all stimuli across all blocks, including the failed block. Lower is better.",
    uk: "Відсоток помилок від загальної кількості подразників у всіх серіях, включно з непройденою. Що менше помилок, то вищий показник сили нервових процесів."
  },
  feedbackProtocol: {en: "Feedback protocol", uk: "Протокол зворотного зв’язку"},
  feedbackInitialExposure: {en: "Initial exposure", uk: "Початкова експозиція"},
  feedbackAdjustmentStep: {en: "Adjustment step", uk: "Крок зміни"},
  feedbackMinExposure: {en: "Minimum exposure", uk: "Мінімальна експозиція"},
  feedbackMaxExposure: {en: "Maximum exposure", uk: "Максимальна експозиція"},
  feedbackPause: {en: "Pause between stimuli", uk: "Пауза між подразниками"},
  feedbackDuration: {en: "Test duration", uk: "Тривалість тесту"},
  testSettingsTitle: {en: "Test settings", uk: "Налаштування тесту"},
  instructionTitle: {en: "Preview and instruction", uk: "Попередній перегляд та інструкція"},
  previewPauseState: {en: "pause", uk: "пауза"},
  previewStimulusState: {en: "stimulus", uk: "подразник"},
  previewIgnore: {en: "ignore", uk: "ігнорувати"},
  previewAdaptationState: {en: "adapt", uk: "адаптація"},
  statMinExposure: {en: "Minimum exposure reached", uk: "Досягнута мінімальна експозиція"},
  statMinExposureTrial: {en: "Minimum exposure reached after trial", uk: "Мінімальної експозиції досягнуто після спроби"},
  statStimuliProcessed: {en: "Stimuli processed", uk: "Опрацьовано подразників"},
  statTimeToMinExposure: {en: "Time to reach minimum exposure", uk: "Час досягнення мінімальної експозиції"},
  secondsUnit: {en: "s", uk: "с"},
  statTotalTestTime: {en: "Total test time", uk: "Загальний час тесту"},
  exposureTimingUnavailable: {en: "Cannot calculate: incomplete or invalid timing data", uk: "Неможливо обчислити: неповні або некоректні дані часу"},
  exposureCurveTitle: {en: "Exposure dynamics", uk: "Динаміка експозиції"},
  units: {en: "pcs", uk: "од."},
  exposureDelayMinLabel: {en: "Minimum exposure delay", uk: "Мінімальна затримка експозиції"},
  exposureDelayMaxLabel: {en: "Maximum exposure delay", uk: "Максимальна затримка експозиції"},
  feedbackMobility: {en: "Functional mobility", uk: "Функціональна рухливість"},
  feedbackStrength: {en: "Nervous process strength", uk: "Сила нервових процесів"},
  optimalMode: {en: "Fixed exposure", uk: "Фіксована експозиція"},
  languageSelector: {en: "Language", uk: "Мова"},
  languageEN: {en: "EN", uk: "АНГЛ."}, // Localized label for "EN"
  languageUA: {en: "UA", uk: "УКР."},  // Localized label for "UA"

  // desktop licensing / activation
  activationTitle: {en: "Activate CNS Test", uk: "Активація CNS Test"},
  activationIntro: {en: "This copy of the application must be activated before use. Activation works fully offline.", uk: "Перед використанням цю копію застосунку потрібно активувати. Активація відбувається повністю офлайн."},
  activationStep1: {en: "1. Send the activation request below to your distributor (copy it and paste it into an e-mail or message).", uk: "1. Надішліть наведений нижче запит на активацію вашому постачальнику (скопіюйте його та вставте в електронний лист або повідомлення)."},
  activationStep2: {en: "2. You will receive a license code (CNS-LIC1:…) issued for this computer.", uk: "2. Ви отримаєте код ліцензії (CNS-LIC1:…), виданий для цього комп’ютера."},
  activationStep3: {en: "3. Paste the license code below and press Activate.", uk: "3. Вставте код ліцензії нижче й натисніть «Активувати»."},
  installationIdLabel: {en: "Installation ID", uk: "Ідентифікатор інсталяції"},
  activationRequestLabel: {en: "Activation request", uk: "Запит на активацію"},
  activationCopy: {en: "Copy", uk: "Копіювати"},
  activationCopied: {en: "Copied", uk: "Скопійовано"},
  licenseInputLabel: {en: "License", uk: "Ліцензія"},
  activationActivate: {en: "Activate", uk: "Активувати"},
  activationEmptyInput: {en: "Paste the license code first.", uk: "Спочатку вставте код ліцензії."},
  activationStoredInvalid: {en: "The saved license is no longer valid.", uk: "Збережена ліцензія більше не дійсна."},
  activationSaveFailed: {en: "The license is valid but could not be saved on this computer.", uk: "Ліцензія дійсна, але її не вдалося зберегти на цьому комп’ютері."},
  licensingUnavailable: {en: "Licensing is unavailable on this computer. Please contact your distributor.", uk: "Ліцензування недоступне на цьому комп’ютері. Зверніться до вашого постачальника."},
  rejectionMalformed: {en: "This is not a valid CNS Test license, or it was damaged while copying.", uk: "Це не дійсна ліцензія CNS Test, або її пошкоджено під час копіювання."},
  rejectionBadSignature: {en: "The license signature is invalid: it was not issued by the distributor or has been modified.", uk: "Підпис ліцензії недійсний: її видав не постачальник або її було змінено."},
  rejectionWrongInstallation: {en: "This license was issued for another installation. Licenses cannot be moved between computers; request a license for this installation.", uk: "Цю ліцензію видано для іншої інсталяції. Ліцензії не можна переносити між комп’ютерами; запросіть ліцензію для цієї інсталяції."},
  rejectionExpired: {en: "This license has expired. Last valid day:", uk: "Термін дії цієї ліцензії закінчився. Останній день дії:"},
  licensedTo: {en: "Licensed to", uk: "Ліцензовано для"},
  licenseValidThrough: {en: "valid through", uk: "діє до"},
  licensePerpetual: {en: "perpetual license", uk: "безстрокова ліцензія"},

  // keys for theme names
  theme_light: {en: "Light", uk: "Світла"},
  theme_dark: {en: "Dark", uk: "Темна"},
  theme_cupcake: {en: "Cupcake", uk: "Пончик"},
  theme_bumblebee: {en: "Bumblebee", uk: "Джміль"},
  theme_emerald: {en: "Emerald", uk: "Смарагд"},
  theme_corporate: {en: "Corporate", uk: "Корпоративна"},
  theme_caramelatte: {en: "Caramelatte", uk: "Карамеллате"},
  theme_retro: {en: "Retro", uk: "Ретро"},
  theme_valentine: {en: "Valentine", uk: "Валентин"},
  theme_halloween: {en: "Halloween", uk: "Геловін"},
  theme_garden: {en: "Garden", uk: "Сад"},
  theme_forest: {en: "Forest", uk: "Ліс"},
  theme_aqua: {en: "Aqua", uk: "Вода"},
  theme_lofi: {en: "Lofi", uk: "Лофі"},
  theme_pastel: {en: "Pastel", uk: "Пастель"},
  theme_dracula: {en: "Dracula", uk: "Дракула"},
  theme_business: {en: "Business", uk: "Бізнес"},
  theme_night: {en: "Night", uk: "Ніч"},
  theme_coffee: {en: "Coffee", uk: "Кава"},
  theme_winter: {en: "Winter", uk: "Зима"},
  theme_dim: {en: "Dim", uk: "Приглушена"},
  theme_sunset: {en: "Sunset", uk: "Захід"},
  theme_abyss: {en: "Abyss", uk: "Безодня"},
  themeToggle: {en: "Theme", uk: "Тема"},

  // settings screen
  appTitle: {en: "Assessment of Human CNS Functional State", uk: "Визначення функціонального стану ЦНС людини"},
  nameLabel: {en: "Name", uk: "Ім’я"},
  surnameLabel: {en: "Last Name", uk: "Прізвище"},
  lastTestLabel: {en: "Last test", uk: "Останній тест"},
  testCountLabel: {en: "Total tests", uk: "Кількість тестів"},
  userActions: {en: "Actions", uk: "Дії"},
  noTestsYet: {en: "No tests yet", uk: "Тестів ще немає"},
  ageLabel: {en: "Age", uk: "Вік"},
  selectGender: {en: "Gender", uk: "Стать"},
  allowedRangeHint: {en: "Allowed range:", uk: "Допустимий діапазон:"},
  delayMinExceedsMaxError: {en: "Minimum delay cannot exceed maximum delay", uk: "Мінімальна затримка не може перевищувати максимальну"},
  exposureMinExceedsMaxError: {en: "Minimum exposure cannot exceed maximum exposure", uk: "Мінімальна експозиція не може перевищувати максимальну"},
  male: {en: "Male", uk: "Чоловіча"},
  female: {en: "Female", uk: "Жіноча"},
  savedTestsBtnLabel: {en: "Saved Tests", uk: "Збережені Тести"},

  // dashboard
  dashboardHeaderTitle: {en: "Tools and Services", uk: "Інструменти та сервіси"},
  dashboardReactionDesc: {
    en: "Start testing to measure CNS functional state.",
    uk: "Почати тестування для оцінки функціонального стану ЦНС."
  },
  dashboardBioAgeDesc: {
    en: "Calculate Biological Age using a known mean reaction time.",
    uk: "Розрахуйте біологічний вік за відомим середнім часом реакції."
  },
  dashboardProfilesDesc: {
    en: "Manage user profiles and view saved tests.",
    uk: "Керуйте профілями користувачів та переглядайте збережені тести."
  },
  dashboardOptimalMode: {
    en: "Assessment of Sensorimotor Reactivity",
    uk: "Тести сенсомоторної реактивності"
  },
  open: {en: "Open", uk: "Відкрити"},

  // units
  mm: {en: "mm", uk: "мм"},
  ms: {en: "ms", uk: "мс"},
  s: {en: "s", uk: "с"},
  au: {en: "arb. u.", uk: "ум. од."},

  // Test mode
  testModeLabel: {en: "Test Mode", uk: "Вид подразника"},
  shapesOption: {en: "🔴 Geometrical Shapes", uk: "🔴 Геометричні Фігури"},
  wordsOption: {en: "🔤 Words", uk: "🔤 Слова"},
  colorsOption: {en: "🎨 Colors", uk: "🎨 Кольори"},
  combinedOption: {en: "🔀 Combined Stimuli", uk: "🔀 Комбіновані Стимули"},

  // Test settings
  exposureTimeLabel: {en: "Stimulus Exposure", uk: "Експозиція подразника"},
  stimulusCountLabel: {en: "Number of Stimuli", uk: "Кількість подразників"},

  // Footer
  resetSettings: {en: "Reset Settings", uk: "Скинути налаштування"},
  startTest: {en: "Start Test", uk: "Розпочати Тест"},
  back: {en: "Back", uk: "Назад"},
  next: {en: "Next", uk: "Далі"},
  exportData: {en: "Export Data", uk: "Експорт Даних"},
  exportAllData: {en: "Export All Users Data", uk: "Експорт Даних Всіх Користувачів"},
  importAllData: {en: "Import Data", uk: "Імпорт Даних"},
  importSuccess: {en: "Import completed: %u users, %t tests.", uk: "Імпорт завершено: %u користувачів, %t тестів."},
  importError: {en: "Error importing data. Please check the file and try again.", uk: "Помилка імпорту даних. Перевірте файл і спробуйте ще раз."},

  // Test Type
  selectTestType: {en: "Select Test Type", uk: "Оберіть тип тестування"},
  testTypePzmrShort: {en: "SVMR", uk: "ПЗМР"},
  testTypeRV13Short: {en: "CRT 1-3", uk: "РВ 1-3"},
  testTypeRV23Short: {en: "CRT 2-3", uk: "РВ 2-3"},
  testTypePzmrLong: {en: "Simple visual-motor reaction", uk: "Проста зорово-моторна реакція"},
  testTypeRV13Long: {en: "Reaction to the choice of one out of three signals", uk: "Реакція вибору одного із трьох сигналів"},
  testTypeRV23Long: {en: "Reaction to the choice of two out of three signals", uk: "Реакція вибору двох із трьох сигналів"},
  instructionPreviewSpace: {en: "Space", uk: "Пробіл"},

  // Test instructions | modes -> "shapes" | "words" | "colors" | "combined"
  instructionSvmr: {
    en: "<p>When <b>any stimulus</b> appears on the screen, press <kbd class='kbd'>Space</kbd> as quickly as possible.</p>",
    uk: "<p>Коли на екрані з'являється <b>будь-який подразник</b>, якнайшвидше натискайте клавішу <kbd class='kbd'>Пробіл</kbd>.</p>"
  },
  instructionOptimal: {
    en: "<p>Respond as quickly and accurately as possible. If you make a mistake or miss a stimulus, do not stop; refocus and continue following the rules.</p><p>Continue until the <b>TEST FINISHED</b> message appears.</p>",
    uk: "<p>Відповідайте якомога швидше й точніше. Якщо Ви помилилися або пропустили подразник, не зупиняйтеся: зосередьтеся та продовжуйте виконувати завдання за правилами.</p><p>Виконуйте тест до появи напису <b>ТЕСТ ЗАВЕРШЕНО</b>.</p>"
  },
  instructionFeedback: {
    en: "<p>After a correct response, the next stimulus is presented <b>faster</b>; after an error, it is presented <b>slower</b>. Your goal is to reach the highest presentation speed you can and maintain it for as long as possible.</p><p>A response given shortly after a stimulus disappears is still counted as correct and is not treated as an error. If you make a mistake or miss a stimulus, do not stop; refocus and continue following the rules.</p><p>Continue until the <b>TEST FINISHED</b> message appears.</p>",
    uk: "<p>Після правильної відповіді наступний подразник подається <b>швидше</b>, а після помилки — <b>повільніше</b>. Ваше завдання — вийти на максимально можливу швидкість подачі подразників і утримувати її якомога довше.</p><p>Відповідь, надана невдовзі після зникнення подразника, також зараховується як правильна й не вважається помилкою. Якщо Ви помилилися або пропустили подразник, не зупиняйтеся: зосередьтеся та продовжуйте виконувати завдання за правилами.</p><p>Виконуйте тест до появи напису <b>ТЕСТ ЗАВЕРШЕНО</b>.</p>"
  },
  // en: "Press the <kbd class='kbd'>Space</kbd> key as quickly as possible when a target stimulus (Red, Square, or Animal) appears. Ignore other stimuli.",
  // uk: "Натискайте клавішу <kbd class='kbd'>Пробіл</kbd> якнайшвидше, коли з'явиться цільовий подразник (Червоний, Квадрат або Тварина). Ігноруйте інші подразники."
  instructionCRT13_shapes: {
    en: "<p>When a <b>square</b> appears, press <kbd class='kbd'>Space</kbd> as quickly as possible. Do not press anything for a circle or triangle.</p>",
    uk: "<p>Коли з'являється <b>квадрат</b>, якнайшвидше натискайте клавішу <kbd class='kbd'>Пробіл</kbd>. Коли з'являється коло або трикутник, нічого не натискайте.</p>"
  },
  instructionCRT13_words: {
    en: "<p>When an <b>animal</b> word appears, press <kbd class='kbd'>Space</kbd> as quickly as possible. Do not press anything for plant or non-living-object words.</p>",
    uk: "<p>Коли з'являється слово, що позначає <b>тварину</b>, якнайшвидше натискайте клавішу <kbd class='kbd'>Пробіл</kbd>. Для слів, що позначають рослини або неживі предмети, нічого не натискайте.</p>"
  },
  instructionCRT13_colors: {
    en: "<p>When a <b>red</b> stimulus appears, press <kbd class='kbd'>Space</kbd> as quickly as possible. Do not press anything for green or yellow stimuli.</p>",
    uk: "<p>Коли з'являється <b>червоний</b> подразник, якнайшвидше натискайте клавішу <kbd class='kbd'>Пробіл</kbd>. Для зелених і жовтих подразників нічого не натискайте.</p>"
  },
  instructionCRT13_combined: {
    en: "<p>Press <kbd class='kbd'>Space</kbd> as quickly as possible when the stimulus is <b>red, a square, or an animal word</b>. Do not press anything when it is green, a circle, or a plant word, or when it is yellow, a triangle, or a non-living-object word.</p>",
    uk: "<p>Якнайшвидше натискайте клавішу <kbd class='kbd'>Пробіл</kbd>, якщо подразник є <b>червоним, квадратом або словом, що позначає тварину</b>. Нічого не натискайте, якщо це зелений колір, коло чи слово-назва рослини або жовтий колір, трикутник чи слово-назва неживого предмета.</p>"
  },
  instructionCRT23_shapes: {
    en: "<p>For a <b>circle</b>, press a left-hand key (<kbd class='kbd'>←</kbd>, left <kbd class='kbd'>Shift</kbd>, or left <kbd class='kbd'>Ctrl</kbd>). For a <b>square</b>, press a right-hand key (<kbd class='kbd'>→</kbd>, right <kbd class='kbd'>Shift</kbd>, or right <kbd class='kbd'>Ctrl</kbd>). Press as quickly as possible. For a <b>triangle</b>, do not press anything.</p>",
    uk: "<p>Для <b>кола</b> натискайте клавішу лівою рукою: <kbd class='kbd'>←</kbd>, ліву <kbd class='kbd'>Shift</kbd> або ліву <kbd class='kbd'>Ctrl</kbd>. Для <b>квадрата</b> натискайте клавішу правою рукою: <kbd class='kbd'>→</kbd>, праву <kbd class='kbd'>Shift</kbd> або праву <kbd class='kbd'>Ctrl</kbd>. Реагуйте якнайшвидше. Для <b>трикутника</b> нічого не натискайте.</p>"
  },
  instructionCRT23_words: {
    en: "<p>For a <b>plant</b> word, press a left-hand key (<kbd class='kbd'>←</kbd>, left <kbd class='kbd'>Shift</kbd>, or left <kbd class='kbd'>Ctrl</kbd>). For an <b>animal</b> word, press a right-hand key (<kbd class='kbd'>→</kbd>, right <kbd class='kbd'>Shift</kbd>, or right <kbd class='kbd'>Ctrl</kbd>). Press as quickly as possible. For a <b>non-living-object</b> word, do not press anything.</p>",
    uk: "<p>Для слова, що позначає <b>рослину</b>, натискайте клавішу лівою рукою: <kbd class='kbd'>←</kbd>, ліву <kbd class='kbd'>Shift</kbd> або ліву <kbd class='kbd'>Ctrl</kbd>. Для слова, що позначає <b>тварину</b>, натискайте клавішу правою рукою: <kbd class='kbd'>→</kbd>, праву <kbd class='kbd'>Shift</kbd> або праву <kbd class='kbd'>Ctrl</kbd>. Реагуйте якнайшвидше. Для слова, що позначає <b>неживий предмет</b>, нічого не натискайте.</p>"
  },
  instructionCRT23_colors: {
    en: "<p>For a <b>green</b> stimulus, press a left-hand key (<kbd class='kbd'>←</kbd>, left <kbd class='kbd'>Shift</kbd>, or left <kbd class='kbd'>Ctrl</kbd>). For a <b>red</b> stimulus, press a right-hand key (<kbd class='kbd'>→</kbd>, right <kbd class='kbd'>Shift</kbd>, or right <kbd class='kbd'>Ctrl</kbd>). Press as quickly as possible. For a <b>yellow</b> stimulus, do not press anything.</p>",
    uk: "<p>Для <b>зеленого</b> подразника натискайте клавішу лівою рукою: <kbd class='kbd'>←</kbd>, ліву <kbd class='kbd'>Shift</kbd> або ліву <kbd class='kbd'>Ctrl</kbd>. Для <b>червоного</b> подразника натискайте клавішу правою рукою: <kbd class='kbd'>→</kbd>, праву <kbd class='kbd'>Shift</kbd> або праву <kbd class='kbd'>Ctrl</kbd>. Реагуйте якнайшвидше. Для <b>жовтого</b> подразника нічого не натискайте.</p>"
  },
  instructionCRT23_combined: {
    en: "<p>For <b>green, a circle, or a plant word</b>, press a left-hand key (<kbd class='kbd'>←</kbd>, left <kbd class='kbd'>Shift</kbd>, or left <kbd class='kbd'>Ctrl</kbd>). For <b>red, a square, or an animal word</b>, press a right-hand key (<kbd class='kbd'>→</kbd>, right <kbd class='kbd'>Shift</kbd>, or right <kbd class='kbd'>Ctrl</kbd>). Press as quickly as possible. For <b>yellow, a triangle, or a non-living-object word</b>, do not press anything.</p>",
    uk: "<p>Для <b>зеленого кольору, кола або слова-назви рослини</b> натискайте клавішу лівою рукою: <kbd class='kbd'>←</kbd>, ліву <kbd class='kbd'>Shift</kbd> або ліву <kbd class='kbd'>Ctrl</kbd>. Для <b>червоного кольору, квадрата або слова-назви тварини</b> натискайте клавішу правою рукою: <kbd class='kbd'>→</kbd>, праву <kbd class='kbd'>Shift</kbd> або праву <kbd class='kbd'>Ctrl</kbd>. Реагуйте якнайшвидше. Для <b>жовтого кольору, трикутника або слова-назви неживого предмета</b> нічого не натискайте.</p>"
  },

  // Biological Age calculator
  screenBiologicalAgeCalculatorTitle: {en: "Biological Age Calculator", uk: "Калькулятор біологічного віку"},
  labelBiologicalAgeMeanSensorimotorReactionMilliseconds: {en: "Mean Reaction Time (ms)", uk: "Середній час реакції (мс)"},
  buttonBiologicalAgeCalculate: {en: "Calculate", uk: "Розрахувати"},
  labelBiologicalAgeInterpretationStatus: {en: "Status", uk: "Статус"},
  // Use full terminology, with abbreviation in parentheses for clarity
  biologicalAgeInterpretationAccelerated: {en: "Biological age is younger than chronological", uk: "Біологічний вік менший за хронологічний"},
  biologicalAgeInterpretationNormal: {en: "Biological and chronological ages correspond", uk: "Біологічний та хронологічний вік відповідають"},
  biologicalAgeInterpretationDelayed: {en: "Biological age is older than chronological", uk: "Біологічний вік більший за хронологічний"},
  errorBiologicalAgeInvalidInput: {en: "Invalid input or age out of range (7–16).", uk: "Некоректні дані або вік поза діапазоном (7–16)."},

  // Biological Age: Normative table and formulas
  headingBiologicalAgeNormativeSensorimotorValues: {en: "Normative values (ms)", uk: "Належні значення (мс)"},
  columnNormativeSensorimotorAgeYears: {en: "Age (years)", uk: "Вік (роки)"},
  columnNormativeSensorimotorBoysMs: {en: "Boys (ms)", uk: "Хлопчики (мс)"},
  columnNormativeSensorimotorGirlsMs: {en: "Girls (ms)", uk: "Дівчата (мс)"},
  // --- FORMULAS (LaTeX only) ---
  formulaTempoOfBiologicalDevelopmentText: {
    en: "\\text{TBD} = \\frac{\\text{SR}_{act}}{\\text{SR}_{norm}}",
    uk: "\\text{ТБР} = \\frac{\\text{СР}_{\\text{ф}}}{\\text{СР}_{\\text{т}}}"
  },
  formulaBiologicalAgeText: {
    en: "\\text{BA} = \\frac{\\text{CA}}{\\text{TBD}}",
    uk: "\\text{БВ} = \\frac{\\text{ПВ}}{\\text{ТБР}}"
  },

  // --- HEADERS ---
  headingBiologicalAgeFormulasUsed: {en: "Formulas Used", uk: "Використані формули"},
  headingBiologicalAgeTempoInterpretation: {en: "Interpretation of TBD", uk: "Інтерпретація ТБР"},

  // --- VARIABLE DESCRIPTIONS ---
  // Actual SR
  variableActualSensorimotorReaction: {en: "\\text{SR}_{act}", uk: "СР_ф"},
  descriptionActualSensorimotorReaction: {en: "Actual Sensorimotor Reaction", uk: "Фактичне значення сенсомоторного реагування"},

  // Normative SR
  variableNormativeSensorimotorReaction: {en: "\\text{SR}_{norm}", uk: "СР_т"},
  descriptionNormativeSensorimotorReaction: {en: "Normative Sensorimotor Reaction", uk: "Табличне належне значення сенсомоторного реагування"},

  // Biological age
  variableBiologicalAge: {en: "BA", uk: "БВ"},
  descriptionBiologicalAge: {en: "Biological Age", uk: "Біологічний вік"},

  // Tempo of Biological Development
  variableTempoOfBiologicalDevelopment: {en: "TBD", uk: "ТБР"},
  descriptionTempoOfBiologicalDevelopment: {en: "Tempo of Biological Development", uk: "Темп біологічного розвитку (ТБР)"},

  // Child passport age
  variableChildPassportAge: {en: "CA", uk: "ПВ"},
  descriptionChildPassportAge: {en: "Chronological Age", uk: "Паспортний вік"},

  // --- INTERPRETATION CONDITIONS (Mathematical conditions) ---
  conditionBiologicalAgeAcceleratedDevelopment: {en: "TBD < 0.95", uk: "ТБР < 0.95"},
  conditionBiologicalAgeNormalDevelopment: {en: "0.95 ≤ TBD ≤ 1.10", uk: "0.95 ≤ ТБР ≤ 1.10"},
  conditionBiologicalAgeDelayedDevelopment: {en: "TBD > 1.10", uk: "ТБР > 1.10"},

  // --- INTERPRETATION DESCRIPTIONS (Human readable text) ---
  descriptionBiologicalAgeAcceleratedDevelopment: {en: "Accelerated development", uk: "Розвиток прискорений"},
  descriptionBiologicalAgeNormalDevelopment: {en: "Normal development", uk: "Розвиток у нормі"},
  descriptionBiologicalAgeDelayedDevelopment: {en: "Delayed development", uk: "Розвиток уповільнений"},


  // begin test screen
  appContextSummaryFirstName: {en: "First Name", uk: "Ім’я"},
  appContextSummaryLastName: {en: "Last Name", uk: "Прізвище"},
  appContextSummaryGender: {en: "Gender", uk: "Стать"},
  appContextSummaryAge: {en: "Age", uk: "Вік"},
  appContextSummaryTestMode: {en: "Test Mode", uk: "Вид подразника"},
  appContextSummaryStimulusSize: {en: "Stimulus Size", uk: "Розмір подразника"},
  appContextSummaryExposureTime: {en: "Exposure Time", uk: "Експозиція подразника"},
  appContextSummaryExposureDelay: {en: "Exposure Delay", uk: "Затримка експозиції"},
  appContextSummaryStimulusCount: {en: "Stimulus Count", uk: "Кількість подразників"},
  durationLabel: {en: "Duration", uk: "Тривалість"},
  appContextSummaryTestType: {en: "Test Type", uk: "Тип тестування"},

  // test screen
  testScreenTestStart: {en: "Start!", uk: "Старт!"},
  testScreenTestBtnRetry: {en: "Retry", uk: "Заново"},
  testScreenTestBtnFinish: {en: "Finish", uk: "Закінчити"},
  testScreenTestPZMRActionButtonLeft: {en: "Press", uk: "Натисніть "},
  testScreenTestPZMRActionButtonName: {en: "Space", uk: "Пробіл"},
  testScreenTestPZMRActionButtonRight: {en: "once a stimulus appears", uk: "одразу, коли з'явиться подразник"},
  testScreenTestCRTActionButtonRight: {en: "once a target stimulus appears", uk: "одразу, коли з'явиться цільовий подразник"},
  spamWarningTitle: {
    en: "Too many inputs detected",
    uk: "Виявлено забагато натискань"
  },
  spamWarningMessage: {
    en: "Please avoid repeated key presses during the test. Spamming can distort reaction-time measurements and produce incorrect results. Start the test again when you are ready to continue.",
    uk: "Будь ласка, уникайте повторних натискань під час тесту. Спам може спотворити вимірювання часу реакції та призвести до некоректних результатів. Розпочніть тест знову, коли будете готові продовжити."
  },
  spamWarningStartAgainButton: {
    en: "Start Test Again",
    uk: "Почати тест знову"
  },
  testScreenTestCompleteMessage: {
    en: "Congratulations! You have completed the test.",
    uk: "Вітаємо! Ви завершили тест."
  },

  // stats
  noReactionTimes: {en: "No Reaction Times", uk: "Немає результатів реакції"},
  testResultsTitle: {en: "Test Results", uk: "Результати тесту"},
  frequencyDistributionTitle: {en: "Frequency Distribution", uk: "Частотний Розподіл"},
  exposureTimeChartTitle: {en: "Exposure Time by Trial", uk: "Час експозиції за спробами"},
  trialNumberLabel: {en: "Trial number", uk: "Номер спроби"},
  minimumExposureLabel: {en: "Minimum exposure", uk: "Мінімальна експозиція"},
  noExposureTimes: {en: "No exposure times recorded", uk: "Немає записаних значень часу експозиції"},
  statLeftHand: {en: "Left Hand", uk: "Ліва рука"},
  statRightHand: {en: "Right Hand", uk: "Права рука"},
  dontSaveAndQuit: {en: "Don't Save and Quit", uk: "Не зберігати"},
  saveResults: {en: "Save", uk: "Зберегти"},

  statFunctionalLevel: {en: "SFL", uk: "ФРС"},
  statReactionStability: {en: "RS", uk: "СР"},
  statFunctionalCapabilities: {en: "FCL", uk: "РФМ"},
  statMotorComponent: {en: "Motor Component", uk: "Моторний компонент"},
  motorComponentLabel: {en: "Motor Component", uk: "Моторний компонент"},
  statSensoryComponent: {en: "Sensory Component", uk: "Сенсорний компонент"},
  sensoryComponentLabel: {en: "Sensory Component", uk: "Сенсорний компонент"},
  statCpi: {en: "Central Processing (CPI)", uk: "Центральна обробка (МЦОІ)"},
  statCpi23: {en: "CPI 2-3", uk: "МЦОІ 2-3"},
  cpiCardRowLabel: {en: "Central Processing (CPI)", uk: "Центральна обробка (МЦОІ)"},
  cpiBaselineHelp: {
    en: "Central Information Processing time according to Donders method: difference between CRT 2-3 and SVMR mean reaction times for the same test mode.",
    uk: "Час центральної обробки інформації за методом Дондерса: різниця середнього часу РВ 2-3 і ПЗМР із тим самим видом подразника."
  },
  centralProcessingSummaryTitle: {en: "Central Information Processing Summary (CPI)", uk: "Зведена оцінка часу центральної обробки інформації (МЦОІ)"},
  centralProcessingSummaryDesc: {
    en: "Estimated cognitive processing time calculated by Donders subtraction method (CRT 2-3 mean − SVMR mean). Tests are paired by stimulus mode.",
    uk: "Оцінка часу центральних когнітивних процесів за методом віднімання Дондерса (середнє РВ 2-3 − середнє ПЗМР). Тести зіставляються за видом подразника."
  },
  profileModeShapes: {en: "Geometrical Shapes", uk: "Геометричні Фігури"},
  profileModeWords: {en: "Words", uk: "Слова"},
  profileModeColors: {en: "Colors", uk: "Кольори"},
  profileModeCombined: {en: "Combined Stimuli", uk: "Комбіновані Стимули"},
  cpi23Label: {en: "CPI 2-3 (Choice 2 of 3)", uk: "МЦОІ 2-3 (Вибір 2 з 3)"},
  cpiPzmrBaseline: {en: "Baseline SVMR", uk: "Базовий ПЗМР"},
  cpiTargetCrt23: {en: "Comparison CRT 2-3", uk: "Порівнюваний РВ 2-3"},
  cpiNoBaseline: {en: "SVMR baseline of the same test mode required", uk: "Потрібен тест ПЗМР із тим самим видом подразника"},
  cpiNoCrt23: {en: "No CRT 2-3 tests recorded", uk: "Немає збережених тестів РВ 2-3"},
  cpiFormulaHint: {en: "CPI = Mean(CRT 2-3) − Mean(SVMR)", uk: "МЦОІ = Середнє(РВ 2-3) − Середнє(ПЗМР)"},
  cpiLatestAuto: {en: "Latest (Auto)", uk: "Останній (Авто)"},
  cpiNoValidData: {en: "No valid reaction data in tests", uk: "Немає валідних даних реакції"},
  notRecorded: {en: "Not recorded", uk: "Не зафіксовано"},
  noValidMotorData: {en: "No valid data (10–500 ms)", uk: "Немає валідних даних (10–500 мс)"},
  noValidSensoryData: {en: "No valid sensory data", uk: "Немає валідних сенсорних даних"},
  cpiLoadError: {en: "Failed to load baseline", uk: "Не вдалося завантажити базовий результат"},
  motorComponentHelp: {
    en: "Time between key press (keydown) and key release (keyup) during successful reactions (filtered to 10–500 ms)",
    uk: "Час між натисканням (keydown) та відпусканням (keyup) клавіші під час успішних реакцій (фільтрація 10–500 мс)"
  },
  sensoryComponentHelp: {
    en: "Sensory processing time calculated as mean reaction time minus motor component",
    uk: "Час сенсорної обробки, розрахований як середній час реакції мінус моторний компонент"
  },
  statErrorsTotal: {en: "Errors Total", uk: "Помилок Всього"},
  statErrorsPercentage: {en: "Error Rate", uk: "Частота Помилок"},
  trialOutcomeMiss: {en: "Miss", uk: "Пропуск"},
  trialOutcomeFalseAlarm: {en: "False Alarm", uk: "Хибна реакція"},
  trialOutcomeFalseStart: {en: "False Start", uk: "Передчасна реакція"},
  trialOutcomeMixUp: {en: "Wrong Action", uk: "Неправильна дія"},
  trialOutcomeCorrectRejection: {en: "Correct Rejection", uk: "Правильне ігнорування"},
  statCount: {en: "Count 🧮", uk: "Кількість 🧮"},
  statMean: {en: "μ Mean", uk: "μ Мат. сподівання"},
  statMode: {en: "Mo Mode", uk: "Mo Мода"},
  statStdDev: {en: "σ Std Dev", uk: "σ Сер. Квадр. Відхилення"},
  statCV: {en: "Coefficient of Variation", uk: "Коефіцієнт Варіації"},
  statEntropy: {en: "Shannon Entropy", uk: "Ентропія Шеннона"},
  bits: {en: "bits", uk: "біти"},
  statP50: {en: "↗ p50", uk: "↗ p50"},
  statP90: {en: "↗ p90", uk: "↗ p90"},

  usePregeneratedDelay: {en: "Use pregenerated exposure delays", uk: "Використовувати заздалегідь визначені затримки експозиції"},
  usePregeneratedDelayHint: {en: "Reuses the same delay order for every run.", uk: "Повторно використовує однаковий (табличний) порядок затримок для кожного запуску."},
  pregeneratedDelayActive: {en: "Using pregenerated delays", uk: "Використовуються заздалегідь визначені затримки"},
  usePregeneratedStimuli: {en: "Use pregenerated stimulus sequence", uk: "Використовувати заздалегідь визначену послідовність стимулів"},
  usePregeneratedStimuliHint: {en: "Reuses the same stimulus order for every run.", uk: "Повторно використовує однаковий (табличний) порядок стимулів для кожного запуску."},
  pregeneratedLabel: {en: "pregenerated", uk: "попередньо визначені"},

  binMs: {en: "Bin (ms)", uk: "Інтервали (мс)"},
  frequency: {en: "Frequency", uk: "Частота"},

  // user-profile-screen
  // Test Card Localization
  testCardTitle: {en: "Test", uk: "Тест"},
  testSettingLabel: {en: "Test Setting", uk: "Налаштування Тесту"},
  testSettingValueLabel: {en: "Value", uk: "Значення"},
  statLabel: {en: "Stat", uk: "Статистика"},
  valueLabel: {en: "Value", uk: "Значення"},
  countLabel: {en: "Count", uk: "Кількість"},
  meanLabel: {en: "Mean", uk: "Середнє"},
  statisticalModeLabel: {en: "Mode", uk: "Мода"},
  stdevLabel: {en: "Std. Deviation", uk: "Стандартне Відхилення"},
  cvLabel: {en: "Coefficient of Variation", uk: "Коефіцієнт Варіації"},
  entropyLabel: {en: "Shannon Entropy", uk: "Ентропія Шеннона"},
  stimulusSizeLabel: {en: "Stimulus Size", uk: "Розмір подразника"},
  exposureDelayMinMaxLabel: {en: "Exposure Delay (min-max)", uk: "Затримка експозиції (мін-макс)"},
  testTypeLabel: {en: "Test Type", uk: "Тип тесту"},
  medianLabel: {en: "P50 (Median)", uk: "П50 (Медіана)"},
  p90Label: {en: "P90", uk: "П90"},
  p97Label: {en: "P97", uk: "П97"},
  backToMainPage: {en: "Back to Main Page", uk: "На головну"},
  saveAndNextTest: {en: "Save & next test", uk: "Зберегти та наступний тест"},
  printButton: {en: "Print", uk: "Друк"},
  printReportTitle: {en: "Test Results Report", uk: "Звіт про результати тестування"},
  printReportDate: {en: "Report Date", uk: "Дата звіту"},

  // user-profiles-screen
  viewProfileButton: {en: "View Profile", uk: "Відкрити профіль"},
  deleteButton: {en: "Delete", uk: "Видалити"},
  deleteConfirmation: {
    en: "Are you sure you want to delete user %s? This will also delete all associated test records.",
    uk: "Ви впевнені, що хочете видалити користувача %s? Це також видалить усі пов'язані записи тестів."
  },
  deleteError: {en: "An error occurred during user deletion. Please try again.", uk: "Сталася помилка під час видалення користувача. Спробуйте ще раз."}

};


type LocalizationVars = { randomWords: { en: readonly string[]; uk: readonly string[] } }
type LanguageKey = "uk" | "en"

export function getLocalizedVar(key: keyof LocalizationVars): readonly string[] {
  const currentLanguage = LanguageManager.getCurrentLanguage();

  const lang = currentLanguage as LanguageKey || settings.default.language as LanguageKey;
  const result = localizationVars[key]?.[lang] || localizationVars[key]?.[lang];
  if (!result) {
    throw new Error(`Unknown language key: ${key}`);
  }
  return result;
}

const localizationVars: LocalizationVars = {
  randomWords: {
    en: WORD_SEQUENCE_EN,
    uk: WORD_SEQUENCE_UA,
  }
}
