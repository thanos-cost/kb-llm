---
phase: 3
slug: incremental-ingestion
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-04-08
---

# Phase 3 — Validation Strategy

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
| 03-01-01 | 01 | 0 | INGS-01 | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "ingestTopic creates/updates wiki pages" -x` | ❌ W0 | ⬜ pending |
| 03-01-02 | 01 | 0 | INGS-02 | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "updates existing pages" -x` | ❌ W0 | ⬜ pending |
| 03-01-03 | 01 | 0 | INGS-03 | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "creates new pages" -x` | ❌ W0 | ⬜ pending |
| 03-01-04 | 01 | 0 | INGS-04 | integration | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "citations" -x` | ❌ W0 | ⬜ pending |
| 03-01-05 | 01 | 0 | INGS-05 | integration | `cd kb-tools && npx vitest run tests/compile.test.ts -x` | ✅ | ⬜ pending |
| 03-02-01 | 02 | 0 | LOG-01 | unit | `cd kb-tools && npx vitest run tests/activity-log.test.ts -t "append" -x` | ❌ W0 | ⬜ pending |
| 03-02-02 | 02 | 0 | LOG-02 | unit | `cd kb-tools && npx vitest run tests/activity-log.test.ts -t "entry format" -x` | ❌ W0 | ⬜ pending |
| 03-sup-01 | 01 | 0 | — | unit | `cd kb-tools && npx vitest run tests/change-detector.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-sup-02 | 01 | 0 | — | unit | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "state merge" -x` | ❌ W0 | ⬜ pending |
| 03-sup-03 | 01 | 0 | — | unit | `cd kb-tools && npx vitest run tests/ingest.test.ts -t "changelog" -x` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `kb-tools/tests/ingest.test.ts` — stubs for INGS-01, INGS-02, INGS-03, INGS-04 (integration tests with mocked LLM)
- [ ] `kb-tools/tests/activity-log.test.ts` — stubs for LOG-01, LOG-02
- [ ] `kb-tools/tests/change-detector.test.ts` — stubs for >30% change detection guardrail
- [ ] `npm install diff @types/diff` — new dependency for line diffing

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| LLM preserves existing content structure during ingestion | INGS-02 | Requires subjective evaluation of LLM output quality | Run `kb ingest <topic> <file>` with a known wiki, verify existing sections are preserved |
| Contradiction handling presents both views with citations | INGS-02 | Requires LLM to produce specific content patterns | Ingest a source that contradicts existing wiki, verify both views are presented |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
