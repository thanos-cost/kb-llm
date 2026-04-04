---
phase: 2
slug: core-compilation-pipeline
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-04
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.1.2 |
| **Config file** | `kb-tools/vitest.config.ts` |
| **Quick run command** | `cd kb-tools && npx vitest run --reporter=verbose` |
| **Full suite command** | `cd kb-tools && npx vitest run` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd kb-tools && npx vitest run --reporter=verbose`
- **After every plan wave:** Run `cd kb-tools && npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 0 | LINK-01, LINK-02, LINK-03, COMP-04, COMP-05 | unit | `npx vitest run tests/link-validator.test.ts` | ❌ W0 | ⬜ pending |
| 02-01-02 | 01 | 0 | COMP-07 | unit | `npx vitest run tests/index-generator.test.ts` | ❌ W0 | ⬜ pending |
| 02-01-03 | 01 | 0 | COMP-08 | unit | `npx vitest run tests/prompt-loader.test.ts` | ❌ W0 | ⬜ pending |
| 02-01-04 | 01 | 0 | COMP-01, COMP-02, COMP-03, COMP-06 | integration | `npx vitest run tests/compile.test.ts` | ❌ W0 | ⬜ pending |
| 02-01-05 | 01 | 0 | advisory | unit | `npx vitest run tests/token-counter.test.ts` | ❌ W0 | ⬜ pending |
| 02-02-01 | 02 | 1 | LINK-04 | unit | `npx vitest run tests/frontmatter.test.ts -t "wikilink"` | ✅ partial | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/link-validator.test.ts` — stubs for LINK-01, LINK-02, LINK-03, COMP-04, COMP-05
- [ ] `tests/index-generator.test.ts` — stubs for COMP-07
- [ ] `tests/prompt-loader.test.ts` — stubs for COMP-08
- [ ] `tests/compile.test.ts` — stubs for COMP-01, COMP-02, COMP-03, COMP-06 (mock `claude -p` subprocess)
- [ ] `tests/token-counter.test.ts` — stubs for context warning logic

*Integration tests for COMP-01/COMP-02/COMP-06 that invoke `claude -p` should mock the subprocess to avoid requiring a live Claude subscription in CI.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| LLM produces well-structured concept pages | COMP-02 | Output quality is subjective | Run `kb compile <topic>` on a test topic; verify pages are well-organized with concept boundaries |
| Prompt template produces good results | COMP-08 | Prompt effectiveness is empirical | Compile a diverse topic; check wiki page quality |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
