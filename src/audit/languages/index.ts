import type { AuditContext } from '../types.js';
import { cppRule } from './cpp.js';
import { defaultRule, makefileRule } from './fallback.js';
import { goRule } from './go.js';
import { javaRule } from './java.js';
import { nodeRule } from './node.js';
import { phpRule } from './php.js';
import { pythonRule } from './python.js';
import { rustRule } from './rust.js';
import { shellRule } from './shell.js';
import type { LanguageAuditRule, StackAuditRule } from './types.js';

export * from './types.js';

/** The rules of a known stack, in priority order; a project matching none gets `defaultRule`. */
const STACK_RULES: readonly StackAuditRule[] = [
  nodeRule,
  rustRule,
  goRule,
  pythonRule,
  javaRule,
  cppRule,
  phpRule,
  shellRule,
  makefileRule,
];

export const LANGUAGE_RULES: readonly LanguageAuditRule[] = [...STACK_RULES, defaultRule];

export function resolveLanguageRule(ctx: AuditContext): LanguageAuditRule {
  return STACK_RULES.find((rule) => rule.match(ctx)) ?? defaultRule;
}

export function resolveAllMatchingRules(ctx: AuditContext): LanguageAuditRule[] {
  const matched = STACK_RULES.filter((rule) => rule.match(ctx));
  return matched.length > 0 ? matched : [defaultRule];
}
