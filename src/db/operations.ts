// src/db/operations.ts
import {db, User, TestRecord} from './db';
import {TestMode, TestSettings, TrialResult} from "../config/domain.ts";
import { Result, success, failure } from "../util/result.ts";

export type DbError = 
  | { readonly _tag: 'UserNotFoundError'; readonly firstName: string; readonly lastName: string }
  | { readonly _tag: 'DatabaseWriteError'; readonly error: unknown }
  | { readonly _tag: 'DatabaseReadError'; readonly error: unknown };

export async function upsertUser(user: User): Promise<Result<User, DbError>> {
  try {
    const savedUser = await db.transaction('rw', db.users, async () => {
      const existingUser = await db.users.get([user.firstName, user.lastName]);
      const nextUser: User = existingUser === undefined
        ? user
        : {...existingUser, gender: user.gender, age: user.age};
      await db.users.put(nextUser);
      return db.users.get([user.firstName, user.lastName]);
    });
    if (savedUser !== undefined) return success(savedUser);
    return failure({ _tag: 'DatabaseReadError', error: 'Failed to retrieve user after write' });
  } catch (error) {
    return failure({ _tag: 'DatabaseWriteError', error });
  }
}

export async function saveTestRecord(
  user: User,
  testSettings: TestSettings,
  trialResults: TrialResult[]
): Promise<Result<number, DbError>> {
  try {
    const userKey = `${user.firstName}|${user.lastName}`;
    const testRecord: TestRecord = {
      userKey,
      testSettings,
      trials: trialResults,
      date: new Date().toISOString()
    };
    const id = await db.tests.add(testRecord);
    return success(id);
  } catch (error) {
    return failure({ _tag: 'DatabaseWriteError', error });
  }
}

export async function getTestsForUser(firstName: string, lastName: string, testMode?: TestMode): Promise<Result<TestRecord[], DbError>> {
  try {
    const userKey = `${firstName}|${lastName}`;
    const query = db.tests.where('userKey').equals(userKey);
    const tests = await (testMode === undefined ? query : query.filter((test) => test.testSettings.testMode === testMode)).toArray();
    return success(tests);
  } catch (error) {
    return failure({ _tag: 'DatabaseReadError', error });
  }
}

export type TestSummary = {count: number; latest?: number};

export async function getTestSummaries() {
  const summaries = new Map<string, TestSummary>();
  await db.tests.each(({userKey, date}) => {
    const summary = summaries.get(userKey) ?? {count: 0};
    summary.count++;
    const time = Date.parse(date);
    if (Number.isFinite(time) && (summary.latest === undefined || time > summary.latest)) {
      summary.latest = time;
    }
    summaries.set(userKey, summary);
  });
  return summaries;
}

export async function getAllUsers(): Promise<Result<User[], DbError>> {
  try {
    const users = await db.users.toArray();
    return success(users);
  } catch (error) {
    return failure({ _tag: 'DatabaseReadError', error });
  }
}

export async function deleteUserAndTests(firstName: string, lastName: string): Promise<Result<void, DbError>> {
  try {
    const userKey = `${firstName}|${lastName}`;
    await db.transaction('rw', db.users, db.tests, async () => {
      await db.users.delete([firstName, lastName]);
      await db.tests.where('userKey').equals(userKey).delete();
    });
    return success(undefined);
  } catch (error) {
    return failure({_tag: 'DatabaseWriteError', error});
  }
}
