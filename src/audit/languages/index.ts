import type { AuditContext } from '../context.types.js';
import { cppRule } from './cpp/rule.js';
import { defaultRule } from './default/rule.js';
import { goRule } from './go/rule.js';
import { javaRule } from './java/rule.js';
import { makefileRule } from './makefile/rule.js';
import { nodeRule } from './node/rule.js';
import { phpRule } from './php/rule.js';
import { pythonRule } from './python/rule.js';
import type { LanguageAuditRule, StackAuditRule } from './rule.types.js';
import { rustRule } from './rust/rule.js';
import { shellRule } from './shell/rule.js';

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
