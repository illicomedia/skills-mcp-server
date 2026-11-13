import type { AuditContext, AuditSeverity } from '../types.js';

/** The checks of one stack; the default rule applies when no stack rule matches. */
export interface LanguageAuditRule {
  id: string;
  name: string;
  getQaScript: (ctx: AuditContext) => { name: string; passed: boolean; details: string };
  getTypeCheck: (ctx: AuditContext) => { name: string; passed: boolean; details: string };
  getTestSuite: (ctx: AuditContext) => { passed: boolean; details: string };
  getLockfile: (ctx: AuditContext) => { passed: boolean; severity: AuditSeverity; details: string };
}

/** A rule for a recognised stack: it says whether a project uses that stack. */
export interface StackAuditRule extends LanguageAuditRule {
  match: (ctx: AuditContext) => boolean;
}
