# Agent Note: Superseded Codex branches

Status: implemented

English | [中文](2026-12-14-superseded-codex-branches.zh.md)

## Problem

Several Codex branches were built on other Codex branches or on an older master. Their changes now exist on master as fresh commits that keep Codex's authorship, after conflict resolution and review fixes. The original branches still exist on the fork. Reopening their pull requests, rebasing them or recreating their changes in a new branch would duplicate work that is already on master or reintroduce text and code that review replaced.

## Decision

The branches below are superseded. They remain on the fork only as history. Do not reopen, rebase, merge or recreate them; start new work from current master.

| Branch | Where its content is now |
| --- | --- |
| `codex/web-fixture-json-escaping` | Master: JSON escaping of seeded Windows paths in browser fixtures. |
| `codex/subagent-late-membership` | Master: catalog refresh after a late child identity, limited to newer projection values. |
| `codex/web-instruction-isolation` | Master: workspace-bounded preset instructions in web tests, asserted at the model request. |
| `codex/critic-catalog-settlement` | Master: its browser test landed separately; the held-response evidence lives in the [analysis critic note](../feature/2026-10-28-conductor-analysis-critic.md). |
| `codex/prompt-tool-requirements` | Master: tool guidance only for tools in the effective scope. |
| `codex/acp-persisted-wait-diagnostics` | Master: the persisted-wait diagnostics fix only. |
| `codex/native-fixture-isolation` | Master: bounded instruction and skill project discovery in test fixtures. |
| `codex/locale-independent-ordering` | Master: ordinal replay identities and isolated ACP snapshot workspaces. |
| `codex/acp-goal-startup-diagnostics` | Master: SQLite startup diagnostics pinned in ACP goal snapshots. |
| `codex/subagent-settlement-diagnostics` | Master: subagent settlement assertions that stay inspectable when they fail. |
| `codex/subagent-control-fixture-lifecycle` | Master: subagent-control fixtures close their owners before scratch data is removed. |
| `codex/rescope-check-ci` | Master: the rescope check tells Cordis runtime identities apart from package names. |
| `codex/launcher-home-warning` | Master: the launcher pins `DSH_HOME` and warns about the official desktop app. |
| `codex/skill-fixture-portable-paths` | Master: seeded skill display paths stay portable. |
| `codex/question-composer-coverage` | Master: the generic question editor no longer needs a coverage exemption. |
| `codex/api-proxy-coverage` | Master: the API proxy no longer needs a coverage exemption, and preset switches queue per session. |

The owner decided two exceptions. The Detective search pages and saved-capture index that were merged into `codex/acp-persisted-wait-diagnostics` are not on master; they wait for the shared v6 design together with the Detective token budget, and no branch may land them before that design is approved. `codex/conductor-cost-benchmark` holds measurement evidence only; its pull request is closed, and the branch is kept because the v6 design reuses its figures.

The owner also closed `codex/ci-bubblewrap-mirrors` (#110) on 15 December 2026. The mirror failure it worked around had not returned in the 60 CI runs since 9 December. The branch is kept; if the failure returns, a new branch recreates the change after the owner agrees.

## Alternatives considered

**Rely on the closing comments.** A comment is visible on the pull request, not to an agent that starts from the branch list or the repository.

**Delete the branches.** Deletion would remove the authorship trail and the evidence that the v6 design reuses.

## Consequences

An agent that finds one of these branches treats it as history, not as pending work. Follow-up work on the same topic starts from master and its existing notes. The fork keeps every listed branch, so evidence and authorship remain inspectable.