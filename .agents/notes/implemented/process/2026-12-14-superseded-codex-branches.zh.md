# Agent Note：已被取代的 Codex 分支

Status: implemented

[English](2026-12-14-superseded-codex-branches.md) | 中文

## Problem

若干 Codex 分支建立在其他 Codex 分支或较旧的 master 之上。它们的改动现已作为保留 Codex 作者身份的新提交进入 master，并经过冲突解决和审阅修正。原分支仍保留在 fork 上。重新打开其 pull request、对其变基或在新分支中重建其改动，会重复已在 master 上的工作，或重新引入审阅已替换的文本和代码。

## Decision

下列分支已被取代，仅作为历史保留在 fork 上。不要重新打开、变基、合并或重建它们；新工作从当前 master 开始。

| 分支 | 其内容现在所在位置 |
| --- | --- |
| `codex/web-fixture-json-escaping` | master：浏览器 fixture 中 Windows 路径的 JSON 转义。 |
| `codex/subagent-late-membership` | master：子会话身份延后到达时刷新目录，仅限更新的投影值。 |
| `codex/web-instruction-isolation` | master：Web 测试中受工作区限制的 preset 指令，并在模型请求处断言。 |
| `codex/critic-catalog-settlement` | master：其浏览器测试已单独合入；扣住响应的证据记录在[分析 critic 笔记](../feature/2026-10-28-conductor-analysis-critic.md)中。 |
| `codex/prompt-tool-requirements` | master：仅为有效作用域内的工具提供工具指引。 |
| `codex/acp-persisted-wait-diagnostics` | master：仅持久状态等待诊断修复。 |
| `codex/native-fixture-isolation` | master：测试 fixture 中有界的指令与技能项目发现。 |
| `codex/locale-independent-ordering` | master：序数回放标识与隔离的 ACP 快照工作区。 |
| `codex/acp-goal-startup-diagnostics` | master：ACP goal 快照中固定的 SQLite 启动诊断。 |
| `codex/subagent-settlement-diagnostics` | master：失败时仍可检查的子代理结算断言。 |
| `codex/subagent-control-fixture-lifecycle` | master：subagent-control fixture 在删除临时数据前先关闭其所有者。 |
| `codex/rescope-check-ci` | master：rescope 检查区分 Cordis 运行时标识与包名。 |
| `codex/launcher-home-warning` | master：启动器固定 `DSH_HOME`，并就官方桌面应用发出警告。 |
| `codex/skill-fixture-portable-paths` | master：预置技能的显示路径保持可移植。 |
| `codex/question-composer-coverage` | master：通用问题编辑器不再需要覆盖率豁免。 |
| `codex/api-proxy-coverage` | master：API 代理不再需要覆盖率豁免，preset 切换按会话排队。 |

所有者决定了两个例外。合入 `codex/acp-persisted-wait-diagnostics` 的 Detective 搜索分页和已保存捕获索引不在 master 上；它们与 Detective token 预算一起等待共享的 v6 设计，在该设计获批之前，任何分支都不得合入它们。`codex/conductor-cost-benchmark` 只包含测量证据；其 pull request 已关闭，因 v6 设计复用其数据而保留该分支。

所有者还于 2026 年 12 月 15 日关闭了 `codex/ci-bubblewrap-mirrors`（#110）。它所规避的镜像故障自 12 月 9 日以来的 60 次 CI 运行中未再出现。该分支予以保留；若故障再次出现，经所有者同意后在新分支上重建该改动。

## Alternatives considered

**只依赖关闭时的评论。** 评论只在 pull request 上可见，从分支列表或仓库出发的 agent 看不到。

**删除这些分支。** 删除会抹去作者身份记录以及 v6 设计复用的证据。

## Consequences

发现这些分支的 agent 应将其视为历史，而非待办工作。同一主题的后续工作从 master 及其现有笔记开始。fork 保留所有列出的分支，因此证据和作者身份仍可查阅。