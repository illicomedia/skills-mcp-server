import path from 'node:path';

const MAX_PATHS_PER_LIST = 256;
const MAX_NAMES_PER_LIST = 64;
const MAX_EXTENSIONS_PER_LIST = 32;
const LAST_C0_CONTROL = 0x1f;
const DEL_CONTROL = 0x7f;

const PROJECT_RELATIVE_PATH = /^(?!\/)(?!.*\\)(?!.*\/\/)(?!.*(?:^|\/)\.(?:\.?)(?:\/|$)).+[^/]$/u;
const SCRIPT_NAME = /^[a-zA-Z0-9][a-zA-Z0-9:._-]*$/u;
const FILE_EXTENSION = /^\.[A-Za-z0-9]+$/u;

function fail(relPath: string, detail: string): never {
  throw new Error(`Invalid markers catalog "${relPath}": ${detail}`);
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= LAST_C0_CONTROL || code === DEL_CONTROL) {
      return true;
    }
  }
  return false;
}

function isSortedUnique(list: readonly string[]): boolean {
  for (let i = 0; i < list.length; i += 1) {
    const current = list[i];
    const previous = i > 0 ? list[i - 1] : undefined;
    if (current === undefined || (previous !== undefined && !(previous < current))) {
      return false;
    }
  }
  return new Set(list).size === list.length;
}

function assertProjectPath(relPath: string, label: string, value: string): void {
  if (
    hasControlChars(value) ||
    !PROJECT_RELATIVE_PATH.test(value) ||
    path.posix.normalize(value) !== value
  ) {
    fail(relPath, `${label} is not a safe project-relative path (${JSON.stringify(value)})`);
  }
}

function assertSourceDir(relPath: string, label: string, value: string): void {
  if (value === '.') {
    return;
  }
  assertProjectPath(relPath, label, value);
}

/** A non-empty, sorted, unique list of project-relative paths. */
export function readPathList(
  relPath: string,
  label: string,
  value: unknown,
  allowDotDir: boolean,
): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PATHS_PER_LIST) {
    fail(relPath, `${label} must be a non-empty array of at most ${MAX_PATHS_PER_LIST} paths`);
  }
  const list: string[] = [];
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'string') {
      fail(relPath, `${label}[${index}] must be a string`);
    }
    if (allowDotDir) {
      assertSourceDir(relPath, `${label}[${index}]`, item);
    } else {
      assertProjectPath(relPath, `${label}[${index}]`, item);
    }
    list.push(item);
  }
  if (!isSortedUnique(list)) {
    fail(relPath, `${label} must be sorted (UTF-16) and hold no duplicates`);
  }
  return list;
}

/** A non-empty, sorted, unique list of script / key names. */
export function readNameList(relPath: string, label: string, value: unknown): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_NAMES_PER_LIST) {
    fail(relPath, `${label} must be a non-empty array of at most ${MAX_NAMES_PER_LIST} names`);
  }
  const list: string[] = [];
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'string' || !SCRIPT_NAME.test(item)) {
      fail(relPath, `${label}[${index}] is not a valid name`);
    }
    list.push(item);
  }
  if (!isSortedUnique(list)) {
    fail(relPath, `${label} must be sorted (UTF-16) and hold no duplicates`);
  }
  return list;
}

/** A non-empty, sorted, unique list of file extensions (".ext"). */
export function readExtensionList(
  relPath: string,
  label: string,
  value: unknown,
): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EXTENSIONS_PER_LIST) {
    fail(
      relPath,
      `${label} must be a non-empty array of at most ${MAX_EXTENSIONS_PER_LIST} extensions`,
    );
  }
  const list: string[] = [];
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'string' || !FILE_EXTENSION.test(item)) {
      fail(relPath, `${label}[${index}] is not a valid file extension`);
    }
    list.push(item);
  }
  if (!isSortedUnique(list)) {
    fail(relPath, `${label} must be sorted (UTF-16) and hold no duplicates`);
  }
  return list;
}

export function isFileExtension(value: string): boolean {
  return FILE_EXTENSION.test(value);
}

export function catalogFail(relPath: string, detail: string): never {
  return fail(relPath, detail);
}
