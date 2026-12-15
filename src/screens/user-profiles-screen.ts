import {setupHeader} from '../components/header';
import {setupFooter} from '../components/footer';
import {localize, updateLanguageUI} from '../localization/localization';
import {User, TestRecord} from "../db/db";
import {deleteUserAndTests, getTestSummaries, TestSummary, getAllUsers, getTestsForUser} from "../db/operations";
import Router from "../routing/router.ts";
import {exportDataAsJson, readJsonFile} from "../util/export-utils";
import {escapeHtml} from "../util/html.ts";
import {ExportEnvelopeV1, parseImportedJson} from '../util/import-json.ts';
import {importUsers} from '../application/import-users.ts';
import {dialogs} from '../platform/dialogs.ts';
import {features} from '../config/features.ts';

/**
 * Exports all users and their test data as a JSON file
 */
type ExportUserBundle = { user: User; tests: TestRecord[] };

async function exportAllUsersData(): Promise<void> {
  if (!features.dataTools) return;
  try {
    const usersResult = await getAllUsers();
    if (usersResult._tag === 'Failure') {
      throw usersResult.error;
    }
    const users = usersResult.value;

    const usersForExport: ExportUserBundle[] = [];

    for (const user of users) {
      const testsResult = await getTestsForUser(user.firstName, user.lastName);
      const tests = testsResult._tag === 'Success' ? testsResult.value : [];
      usersForExport.push({
        user,
        tests
      });
    }

    // Generate filename with current date and time
    const now = new Date();
    const date = now.toISOString().split('T')[0];
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const timestamp = `${date}_${hours}-${minutes}`;
    const filename = `users_data_${timestamp}.json`;

    // Export the data using the utility function
    const exportData: ExportEnvelopeV1 = {schemaVersion: 1, exportedAt: now.toISOString(), users: usersForExport};
    const outcome = await exportDataAsJson(exportData, filename);
    if (outcome._tag === 'Failed') {
      console.error('Error saving users data:', outcome.reason);
      await dialogs.notify(`Error exporting users data: ${outcome.reason}`, 'error');
    }
  } catch (error) {
    console.error('Error exporting users data:', error);
    await dialogs.notify('Error exporting users data. Please try again.', 'error');
  }
}

/**
 * Exports a specific user's data as a JSON file
 */
async function exportUserData(firstName: string, lastName: string): Promise<void> {
  if (!features.dataTools) return;
  try {
    const usersResult = await getAllUsers();
    if (usersResult._tag === 'Failure') {
      console.error("Error fetching users:", usersResult.error);
      return;
    }
    const user = usersResult.value.find(u => u.firstName === firstName && u.lastName === lastName);

    if (!user) {
      console.error("User not found!");
      return;
    }

    const testsResult = await getTestsForUser(firstName, lastName);
    const tests = testsResult._tag === 'Success' ? testsResult.value : [];

    const userForExport: ExportUserBundle = {
      user,
      tests
    };

    // Generate filename with current date and time
    const now = new Date();
    const date = now.toISOString().split('T')[0];
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const timestamp = `${date}_${hours}-${minutes}`;
    const filename = `user_data_${firstName}_${lastName}_${timestamp}.json`;

    // Export the data using the utility function
    const exportData: ExportEnvelopeV1 = {schemaVersion: 1, exportedAt: now.toISOString(), users: [userForExport]};
    const outcome = await exportDataAsJson(exportData, filename);
    if (outcome._tag === 'Failed') {
      console.error('Error saving user data:', outcome.reason);
      await dialogs.notify(`Error exporting user data: ${outcome.reason}`, 'error');
    }
  } catch (error) {
    console.error('Error exporting user data:', error);
    await dialogs.notify('Error exporting user data. Please try again.', 'error');
  }
}

const columns = {
  name: 'nameLabel',
  age: 'ageLabel',
  gender: 'genderLabel',
  count: 'testCountLabel',
  latest: 'lastTestLabel',
} as const;
type SortColumn = keyof typeof columns;
type UserRow = {user: User; summary?: TestSummary};

function compareRows(a: UserRow, b: UserRow, column: SortColumn, direction: number, collator: Intl.Collator) {
  const left = a.user;
  const right = b.user;
  switch (column) {
    case 'name':
      return direction * collator.compare(left.firstName + ' ' + left.lastName, right.firstName + ' ' + right.lastName);
    case 'age':
      return direction * (left.age - right.age);
    case 'gender':
      return direction * collator.compare(localize(left.gender), localize(right.gender));
    case 'count':
      return direction * ((a.summary?.count ?? 0) - (b.summary?.count ?? 0));
    case 'latest': {
      const first = a.summary?.latest;
      const second = b.summary?.latest;
      if (first === undefined) return second === undefined ? 0 : 1;
      if (second === undefined) return -1;
      return direction * (first - second);
    }
  }
}

export class UsersScreen {
  private sortColumn: SortColumn = 'latest';
  private direction = -1;
  private readonly appContainer: HTMLElement;
  private summaries = new Map<string, TestSummary>();
  private users: User[] = []; // Cached state for users
  private readonly handleContainerClickBound: (event: MouseEvent) => Promise<void>;

  constructor(appContainer: HTMLElement) {
    this.appContainer = appContainer;

    // Bind methods to ensure `this` context is preserved
    this.setupScreen = this.setupScreen.bind(this);
    this.viewUserProfile = this.viewUserProfile.bind(this);
    this.addUser = this.addUser.bind(this);
    this.handleContainerClickBound = this.handleContainerClick.bind(this);
  }

  /**
   * Renders the Users Screen.
   */
  public async setupScreen() {
    this.appContainer.innerHTML = '<p>Loading...</p>'; // Loading indicator

    try {
      const result = await getAllUsers(); // Fetch users and cache the result
      if (result._tag === 'Failure') {
        throw result.error;
      }
      this.summaries = await getTestSummaries();
      this.users = result.value;
      this.renderUsers(); // Render users

      // Set up the header
      setupHeader(this.appContainer);

      // Setup the footer with `main-page-btn` and `export-data-btn`
      setupFooter(
        this.appContainer,
        this.usersScreenFooterHTML(),
        [
          ...(features.dataTools ? [{
            buttonFn: () => document.getElementById("export-data-btn")! as HTMLButtonElement,
            callback: exportAllUsersData
          }, {
            buttonFn: () => document.getElementById("import-data-btn")! as HTMLButtonElement,
            callback: () => this.importAllUsersData()
          }] : []),
          {
            buttonFn: () => document.getElementById("main-page-btn")! as HTMLButtonElement,
            callback: () => this.navigateToMainPage()
          }
        ]
      );

      this.attachEventListeners();
      updateLanguageUI();
    } catch (error) {
      console.error("Error rendering the Users screen:", error);
      this.appContainer.innerHTML = '<p>Error loading users screen. Please try again.</p>';
    }
  }

  /**
   * Renders all user rows within the screen.
   */
  private renderUsers() {
    if (!this.appContainer.querySelector('.users-list')) {
      this.appContainer.innerHTML = `
        <div id="users-screen" class="flex flex-col flex-grow bg-base-200 text-base-content p-4">
          <div class="overflow-x-auto rounded-xl border border-base-300 bg-base-100">
            <table class="table whitespace-nowrap">
              <thead class="bg-base-200/50 text-base-content/70">
                <tr>
                  ${Object.entries(columns).map(([key, label]) => `
                    <th scope="col" class="${key === 'count' ? 'text-right' : ''}">
                      <button data-sort="${key}" class="inline-flex cursor-pointer items-center gap-1 py-2 hover:text-base-content">
                        <span data-localize="${label}"></span><span aria-hidden="true"></span>
                      </button>
                    </th>`).join('')}
                  <th scope="col" class="text-right" data-localize="userActions"></th>
                </tr>
              </thead>
              <tbody class="users-list"></tbody>
            </table>
          </div>
        </div>`;
      this.appContainer.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach(button => {
        const column = button.dataset.sort as SortColumn;
        button.addEventListener('click', () => {
          if (this.sortColumn === column) this.direction *= -1;
          else this.direction = column === 'latest' || column === 'count' ? -1 : 1;
          this.sortColumn = column;
          this.renderUsers();
        });
      });
    }

    this.appContainer.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach(button => {
      const active = button.dataset.sort === this.sortColumn;
      const header = button.closest('th')!;
      if (active) header.setAttribute('aria-sort', this.direction === 1 ? 'ascending' : 'descending');
      else header.removeAttribute('aria-sort');
      const icon = button.querySelector('[aria-hidden]')!;
      icon.textContent = active ? (this.direction === 1 ? '↑' : '↓') : '↕';
      icon.classList.toggle('opacity-50', !active);
    });
    const collator = new Intl.Collator(document.documentElement.lang || undefined, {sensitivity: 'base'});
    const list = this.appContainer.querySelector('.users-list')!;
    list.innerHTML = this.users.map(user => ({
      user,
      summary: this.summaries.get(user.firstName + '|' + user.lastName)
    })).sort((a, b) => compareRows(a, b, this.sortColumn, this.direction, collator))
      .map(({user, summary}) => this.userRowHTML(user, summary)).join('');
    updateLanguageUI(list);
  }

  /**
   * Generates the HTML for a user row.
   */
  private userRowHTML(user: User, summary?: TestSummary): string {
    const latest = summary?.latest;
    const date = latest === undefined
      ? summary ? '—' : '<span data-localize="noTestsYet"></span>'
      : new Date(latest).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});
    const {firstName, lastName, gender, age} = user;
    const escapedFirstName = escapeHtml(firstName);
    const escapedLastName = escapeHtml(lastName);

    return `
      <tr class="hover:bg-base-200/50">
        <th scope="row" class="font-medium text-base-content">${escapedFirstName} ${escapedLastName}</th>
        <td>${age ?? '-'}</td>
        <td data-localize="${gender === 'male' ? 'male' : 'female'}"></td>
        <td class="text-right tabular-nums">${summary?.count ?? 0}</td>
        <td class="tabular-nums">${date}</td>
        <td>
          <div class="flex justify-end gap-2">
                ${features.dataTools ? `<button class="btn btn-sm btn-ghost text-base-content/70 export-user-btn" data-first-name="${escapedFirstName}" data-last-name="${escapedLastName}">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-4"> <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /> </svg>
                  <span data-localize="exportData"></span>
                </button>` : ''}
                <button class="btn btn-sm btn-soft btn-primary view-profile-btn" data-first-name="${escapedFirstName}" data-last-name="${escapedLastName}">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-4"> <path stroke-linecap="round" stroke-linejoin="round" d="M17.982 18.725A7.488 7.488 0 0 0 12 15.75a7.488 7.488 0 0 0-5.982 2.975m11.963 0a9 9 0 1 0-11.963 0m11.963 0A8.966 8.966 0 0 1 12 21a8.966 8.966 0 0 1-5.982-2.275M15 9.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /> </svg>
                  <span data-localize="viewProfileButton"></span>
                </button>
                <button class="btn btn-sm btn-ghost text-error delete-user-btn" data-first-name="${escapedFirstName}" data-last-name="${escapedLastName}">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-4"> <path stroke-linecap="round" stroke-linejoin="round" d="m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /> </svg>
                  <span data-localize="deleteButton"></span>
                </button>
          </div>
        </td>
      </tr>
    `;
  }

  /**
   * Attaches event listeners to dynamically generated buttons.
   */
  private attachEventListeners() {
    this.appContainer.removeEventListener('click', this.handleContainerClickBound);
    this.appContainer.addEventListener('click', this.handleContainerClickBound);
  }

  public destroy(): void {
    this.appContainer.removeEventListener('click', this.handleContainerClickBound);
  }

  private async handleContainerClick(event: MouseEvent): Promise<void> {
    const target = event.target as HTMLElement;

    // Delegate the event strictly to the delete-user-btn
    const deleteButton = target.closest<HTMLButtonElement>('.delete-user-btn');
    if (deleteButton) {
      event.stopImmediatePropagation(); // Ensure the event is not processed multiple times

      const firstName = deleteButton.getAttribute('data-first-name')!;
      const lastName = deleteButton.getAttribute('data-last-name')!;
      await this.deleteUser(firstName, lastName);
      return;
    }

    // Delegate the event to the view-profile-btn
    const viewButton = target.closest<HTMLButtonElement>('.view-profile-btn');
    if (viewButton) {
      event.stopImmediatePropagation(); // Prevent duplicate or unintended event handlers

      const firstName = viewButton.getAttribute('data-first-name')!;
      const lastName = viewButton.getAttribute('data-last-name')!;
      await this.viewUserProfile(firstName, lastName);
      return;
    }

    // Delegate the event to the export-user-btn
    const exportButton = target.closest<HTMLButtonElement>('.export-user-btn');
    if (exportButton) {
      event.stopImmediatePropagation(); // Prevent duplicate or unintended event handlers

      const firstName = exportButton.getAttribute('data-first-name')!;
      const lastName = exportButton.getAttribute('data-last-name')!;
      await exportUserData(firstName, lastName);
    }
  }

  /**
   * Adds a user dynamically to the view without re-rendering all users.
   */
  public addUser(user: User) {
    this.users.push(user); // Update the state
    this.renderUsers();
  }

  /**
   * Deletes a user and their associated tests after confirmation.
   */
  private async deleteUser(firstName: string, lastName: string) {
    // Ask for confirmation before proceeding
    const confirmation = await dialogs.confirm(localize('deleteConfirmation').replace('%s', `${firstName} ${lastName}`));
    if (!confirmation) {
      return; // Exit if the user cancels
    }

    try {
      const result = await deleteUserAndTests(firstName, lastName);
      if (result._tag === 'Failure') throw result.error;

      // Remove the user visually from the list
      this.users = this.users.filter(u => !(u.firstName === firstName && u.lastName === lastName));
      this.renderUsers(); // Re-render the user list
      updateLanguageUI();
    } catch (error) {
      console.error('Error deleting user or associated tests:', error);
      await dialogs.notify(localize('deleteError'), 'error');
    }
  }

  /**
   * Generates the footer HTML for the screen.
   */
  private usersScreenFooterHTML(): string {
    return `
      <footer id="user-profile-footer" class="navbar bg-base-100 px-4 py-2 border-t border-base-300">
        <div class="flex-1">
          <button id="main-page-btn" class="btn btn-outline btn-success" data-localize="backToMainPage"></button>
        </div>
        ${features.dataTools ? `<button id="import-data-btn" class="btn btn-outline btn-secondary mr-2" data-localize="importAllData"></button>
        <button id="export-data-btn" class="btn btn-outline btn-primary mr-2" data-localize="exportAllData"></button>` : ''}
      </footer>
    `;
  }

  /**
   * Handles navigation to the user's profile.
   */
  public async viewUserProfile(firstName: string, lastName: string): Promise<void> {
    const usersResult = await getAllUsers();
    if (usersResult._tag === 'Failure') {
      console.error("Error fetching users:", usersResult.error);
      return;
    }
    const users = usersResult.value;
    const user = users.find(u => u.firstName === firstName && u.lastName === lastName);

    if (!user) {
      console.error("User not found!");
      return;
    }

    const testsResult = await getTestsForUser(firstName, lastName);
    const tests = testsResult._tag === 'Success' ? testsResult.value : [];

    Router.navigate('/profile', {user, tests}); // Pass user and tests to profile route
  }

  /**
   * Navigates back to the main page (e.g. dashboard screen).
   */
  private navigateToMainPage() {
    Router.navigate('/');
  }

  /**
   * Opens a file picker, reads exported JSON and imports users and tests.
   */
  private async importAllUsersData(): Promise<void> {
    if (!features.dataTools) return;
    // Create a hidden file input for JSON files
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const readResult = await readJsonFile(file);
        if (readResult._tag === 'Failure') {
          console.error('Error reading file:', readResult.error);
          await dialogs.notify(localize('importError'), 'error');
          return;
        }
        const parsed = parseImportedJson(readResult.value);
        if (parsed._tag === 'Failure') {
          console.error('Invalid import:', parsed.error);
          await dialogs.notify(localize('importError'), 'error');
          return;
        }
        const importResult = await importUsers(parsed.value);
        if (importResult._tag === 'Failure') throw importResult.error;

        // Refresh UI
        const usersResult = await getAllUsers();
        if (usersResult._tag === 'Success') {
          this.summaries = await getTestSummaries();
          this.users = usersResult.value;
        }
        this.renderUsers();
        updateLanguageUI();

        await dialogs.notify(localize('importSuccess')
          .replace('%u', String(importResult.value.importedUsers))
          .replace('%t', String(importResult.value.importedTests)), 'info');
      } catch (e) {
        console.error('Error importing data:', e);
        await dialogs.notify(localize('importError'), 'error');
      }
    };

    // Trigger file picker
    input.click();
  }
}
