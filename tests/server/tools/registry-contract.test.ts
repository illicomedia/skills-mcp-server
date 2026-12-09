import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { describe, test } from 'node:test';
import { MODERN_TOOLS } from '../../../dist/server/tools/registry.js';
import { REPO_ROOT } from '../../helpers/paths.ts';
import { contractBreaks, contractOf, type ToolsContract } from '../../helpers/tools-contract.ts';

const CONTRACT_FILE = path.join(REPO_ROOT, 'tests', 'fixtures', 'tools-contract.json');
const REFRESH = 'FQA_UPDATE_TOOLS_CONTRACT';

const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
  version: string;
};
const MAJOR = Number(pkg.version.split('.')[0]);
const built = contractOf(MODERN_TOOLS, MAJOR);

if (process.env[REFRESH] === '1') {
  writeFileSync(CONTRACT_FILE, `${JSON.stringify(built, null, 2)}\n`);
}
type Schema = Readonly<Record<string, unknown>>;

const recorded = JSON.parse(readFileSync(CONTRACT_FILE, 'utf8')) as ToolsContract;

/** A one-tool contract, to test a rule on a small schema. */
function one(inputSchema: Schema, outputSchema?: Schema): ToolsContract {
  const tool = outputSchema === undefined ? { inputSchema } : { inputSchema, outputSchema };
  return { major: 1, tools: { t: tool } };
}

const OPEN = { type: 'object', properties: {} };

/** The breaks of an output change from `before` to `after`. */
function outputBreaks(before: Schema, after: Schema): string[] {
  return contractBreaks(one(OPEN, before), one(OPEN, after));
}

/** The breaks of an input change from `before` to `after`. */
function inputBreaks(before: Schema, after: Schema): string[] {
  return contractBreaks(one(before), one(after));
}

describe('server › tools › registry-contract', () => {
  test('the build keeps every promise of the recorded contract of its major', () => {
    assert.equal(
      recorded.major,
      MAJOR,
      `a new major: record its contract with ${REFRESH}=1 pnpm test, and review the diff`,
    );
    assert.deepEqual(contractBreaks(recorded, built), [], 'a breaking change needs a new major');
  });

  test('the recorded contract is the build: a compatible change is recorded on purpose', () => {
    assert.deepEqual(
      built,
      recorded,
      `the contract changed compatibly: record it with ${REFRESH}=1 pnpm test, and review the diff`,
    );
  });

  test('output: a new optional field, a narrower type or fewer enum values keep callers working', () => {
    const before = {
      type: 'object',
      properties: { a: { type: ['string', 'null'] }, s: { type: 'string', enum: ['x', 'y'] } },
      required: ['a'],
    };
    const after = {
      type: 'object',
      properties: {
        a: { type: 'string' },
        s: { type: 'string', enum: ['x'] },
        n: { type: 'integer' },
      },
      required: ['a', 's'],
    };
    assert.deepEqual(outputBreaks(before, after), []);
  });

  test('output: a removed field, a field no longer always sent, a wider type or a new enum value break', () => {
    const before = {
      type: 'object',
      properties: {
        gone: { type: 'string' },
        kept: { type: 'string' },
        num: { type: 'integer' },
        tier: { type: 'string', enum: ['FREE', 'PRO'] },
        open: { type: 'string', enum: ['a'] },
        typed: { type: 'string' },
        list: { type: 'array', items: { type: 'string' } },
      },
      required: ['gone', 'kept'],
    };
    const after = {
      type: 'object',
      properties: {
        kept: { type: 'string' },
        num: { type: ['integer', 'null'] },
        tier: { type: 'string', enum: ['FREE', 'PRO', 'TEAM'] },
        open: { type: 'string' },
        typed: {},
        list: { type: 'array', items: { type: 'integer' } },
      },
      required: [],
    };
    assert.deepEqual(outputBreaks(before, after), [
      't output.gone: removed',
      't output.num: type integer became integer|null',
      't output.tier: enum gained TEAM',
      't output.open: enum gained any value',
      't output.typed: type string became any',
      't output.list[]: type string became integer',
      't output.kept: no longer always sent',
    ]);
  });

  test('input: a new optional parameter, a wider type or more enum values keep callers working', () => {
    const before = {
      type: 'object',
      properties: { a: { type: 'string', enum: ['x'] } },
      required: ['a'],
      additionalProperties: false,
    };
    const after = {
      type: 'object',
      properties: { a: { type: ['string', 'null'], enum: ['x', 'y'] }, b: { type: 'boolean' } },
      required: [],
      additionalProperties: false,
    };
    assert.deepEqual(inputBreaks(before, after), []);
  });

  test('input: a removed parameter, a new required one, a narrower type or a lost enum value break', () => {
    const before = {
      type: 'object',
      properties: {
        gone: { type: 'string' },
        any: {},
        cat: { type: 'string', enum: ['core', 'quality'] },
        free: { type: 'string' },
      },
    };
    const after = {
      type: 'object',
      properties: {
        any: { type: 'string' },
        cat: { type: 'string', enum: ['core'] },
        free: { type: 'string', enum: ['only'] },
        must: { type: 'string' },
      },
      required: ['must'],
      additionalProperties: false,
    };
    assert.deepEqual(inputBreaks(before, after), [
      't input.gone: removed',
      't input.any: type any became string',
      't input.cat: enum lost quality',
      't input.free: enum lost any value',
      't input.must: now required',
      't input: now refuses unknown properties',
    ]);
  });

  test('a removed tool or a removed output schema breaks; a new tool does not', () => {
    const before: ToolsContract = {
      major: 1,
      tools: { kept: { inputSchema: OPEN, outputSchema: OPEN }, gone: { inputSchema: OPEN } },
    };
    const after: ToolsContract = {
      major: 1,
      tools: { kept: { inputSchema: OPEN }, added: { inputSchema: OPEN } },
    };
    assert.deepEqual(contractBreaks(before, after), [
      'kept output: schema removed',
      'gone: tool removed',
    ]);
  });

  test('descriptions are left out of the contract, a field named "description" is kept', () => {
    const tools = [
      {
        name: 't',
        inputSchema: { type: 'object', description: 'free text', properties: {} },
        outputSchema: {
          type: 'object',
          properties: { description: { type: 'string', description: 'free text' } },
        },
      },
    ];
    assert.deepEqual(contractOf(tools, 2), {
      major: 2,
      tools: {
        t: {
          inputSchema: { type: 'object', properties: {} },
          outputSchema: { type: 'object', properties: { description: { type: 'string' } } },
        },
      },
    });
  });
});
