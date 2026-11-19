// 3.x compatibility: 3.2.1 exported pythonRule from this path (tests/ci/dist-surface.test.ts).
// biome-ignore lint/performance/noBarrelFile: a 3.2.1 import path kept until 4.0.0, not a barrel.
export { pythonRule } from './python/rule.js';
