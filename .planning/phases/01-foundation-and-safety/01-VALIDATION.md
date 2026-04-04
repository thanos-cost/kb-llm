---
phase: 1
slug: foundation-and-safety
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-04
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.2 |
| **Config file** | `kb-tools/vitest.config.ts` (Wave 0 — needs creation) |
| **Quick run command** | `npx vitest run --reporter=verbose` |
| **Full suite command** | `npx vitest run` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run --reporter=verbose`
- **After every plan wave:** Run `npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| TBD | 01 | 0 | FOUND-03 | unit | `npx vitest run tests/frontmatter.test.ts` | Wave 0 | pending |
| TBD | 01 | 0 | SAFE-01 | unit | `npx vitest run tests/safety.test.ts` | Wave 0 | pending |
| TBD | 01 | 0 | SAFE-02 | unit | `npx vitest run tests/safety.test.ts` | Wave 0 | pending |
| TBD | 01 | 0 | FOUND-04 | unit | `npx vitest run tests/state.test.ts` | Wave 0 | pending |
| TBD | 01 | 1 | FOUND-01 | integration | `npx vitest run tests/init.test.ts` | Wave 0 | pending |
| TBD | 01 | 1 | FOUND-02 | integration | `npx vitest run tests/init.test.ts` | Wave 0 | pending |

*Status: pending / green / red / flaky*

---

## Wave 0 Requirements

- [ ] `kb-tools/vitest.config.ts` — framework configuration
- [ ] `kb-tools/tsconfig.json` — TypeScript configuration
- [ ] `kb-tools/package.json` — project initialization with dependencies
- [ ] `kb-tools/tests/frontmatter.test.ts` — covers FOUND-03 (schema validation)
- [ ] `kb-tools/tests/safety.test.ts` — covers SAFE-01 (raw boundary) and SAFE-02 (atomic writes)
- [ ] `kb-tools/tests/state.test.ts` — covers FOUND-04 (compile state)
- [ ] `kb-tools/tests/init.test.ts` — covers FOUND-01, FOUND-02 (folder creation, README)
- [ ] `kb-tools/tests/config.test.ts` — covers config file operations

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| README.md content quality | FOUND-02 | Content quality is subjective — must verify the README reads correctly for LLM agents | Read `kb/README.md` after init and verify it describes all conventions, operations, and routing |

---

## Validation Sign-Off

- [ ] All tasks have automated verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
