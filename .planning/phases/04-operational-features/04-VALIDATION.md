---
phase: 04
slug: operational-features
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-08
---

# Phase 04 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest |
| **Config file** | kb-tools/vitest.config.ts |
| **Quick run command** | `cd kb-tools && npx vitest run` |
| **Full suite command** | `cd kb-tools && npx vitest run` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd kb-tools && npx vitest run`
- **After every plan wave:** Run `cd kb-tools && npx vitest run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | QURY-01, QURY-02, QURY-03 | integration | `cd kb-tools && npx vitest run tests/query.test.ts` | ❌ W0 | ⬜ pending |
| 04-01-02 | 01 | 1 | QURY-04 | integration | `cd kb-tools && npx vitest run tests/query.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-01 | 02 | 2 | HLTH-01, HLTH-02, HLTH-03 | integration | `cd kb-tools && npx vitest run tests/lint.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-02 | 02 | 2 | HLTH-04, HLTH-05 | integration | `cd kb-tools && npx vitest run tests/lint.test.ts` | ❌ W0 | ⬜ pending |
| 04-03-01 | 03 | 3 | QURY-01, HLTH-01 | integration | `cd kb-tools && npx vitest run tests/query.test.ts tests/lint.test.ts` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `kb-tools/tests/query.test.ts` — stubs for QURY-01..04
- [ ] `kb-tools/tests/lint.test.ts` — stubs for HLTH-01..05

*Existing vitest infrastructure covers framework needs.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Query answer quality | QURY-01 | LLM output quality is subjective | Run `kb query <topic> "<question>"` on a compiled topic, verify answer is coherent and citations are present |
| Lint suggestions quality | HLTH-04 | LLM-generated suggestions are subjective | Run `kb lint <topic>` on a compiled topic, verify suggestions are actionable |
| Schema review quality | HLTH-05 | LLM semantic analysis is subjective | Run `kb lint <topic>`, check schema review section for reasonable suggestions |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
