# Agent Note: Bound the Conductor Ralph protocol to what the host enforces

Status: implemented

[English](2026-12-13-conductor-ralph-protocol-boundaries.md) | 中文

## Problem

[`conductor-ralph`](../../../skills/conductor-ralph/SKILL.md) 协议既由 Biyocon Harness 宿主中的 Headsman 阅读，也由在没有宿主的其他仓库（例如 Iqra RAG）中复用该 skill 的代理阅读。一次为后一种情况编写的更新加入了同会话回退、带交接的 `failed` 轮次状态、预算耗尽与重复失败时的停止规则、更宽的禁止操作列表，以及在没有 `conductor_quality_check` 时运行质量命令的指引。对照宿主审查后发现，其中三项承诺运行时并不兑现。`runRalphWorkflow` 会拒绝任何非全新的子代理提供方，因此宿主无法回退到同一会话。在产生结构化报告之前失败的轮次会以抛出的派发错误呈现，因此不存在可以携带 `failed` 的轮次记录。而宿主外指引允许 Headsman 以代理所拥有的任意文件系统和网络权限运行派发中指定的命令。

## Decision

协议保留该更新中的停止与安全规则：禁止操作 `scope_change`、`commit`、`push`、`merge`、`release`、`publish` 和 `deploy`；被跳过或未运行的检查不算通过；预算耗尽时记录 `max_rounds` 及剩余工作，既不重启也不提高预算；没有新证据的重复相同失败返回给 Conductor。现在协议明确写出宿主边界。在宿主中，Ralph 需要支持结构化输出的全新提供方，缺少时派发失败；各轮只报告 `continue`、`complete` 或 `blocked`；预算耗尽即宿主的 `budget-limited`，对应 `max_rounds`；在产生报告之前失败的轮次是致命的派发错误。同会话回退和 `failed` 状态仅适用于宿主之外。在宿主之外，只有当环境强制禁止网络并把文件系统访问限制在工作目录内时，才可运行质量命令；否则该命令记录为未运行，不算通过，本轮返回 `blocked`。

## Alternatives considered

**在宿主中实现同会话回退。** 被否决，因为全新提供方的要求是有意为之：继承父上下文的提供方会把每一轮变成同一对话中未经审查的延续，而 [fresh-agent Ralph workflow tool](../feature/2026-07-19-fresh-agent-ralph-workflow-tool.md) 正是为防止这一点而存在。

**让 `runRalphWorkflow` 返回结构化的失败轮次。** 本次变更未采用，因为这会改变该工具的结果契约以及 [Conductor runtime layer](../feature/2026-09-11-conductor-runtime-layer.md) 的派发路径；协议改为记录当前的致命行为。

**派发中指定命令时，允许宿主外命令在无约束下运行。** 被否决，因为派发或仓库测试脚本可能受攻击者控制，而宿主路径在没有网络禁令和完整沙箱强制时已经拒绝质量执行。

## Consequences

宿主中的 Headsman 不再把协议理解为允许在同一会话中继续，或报告运行时无法产生的 `failed` 轮次。宿主外的代理会改为阻塞，而不是运行无约束的命令。rc.7 宿主包附带该 skill 的逐字节副本，因此 `packages/conductor/conductor-host-rc7/presets/conductor/skills/protocols/conductor-ralph/` 下的副本及其在 `assets.manifest.json` 中的 SHA-256 随之变化；`verify-conductor-resources` 和 Conductor preset 测试覆盖二者的一致性。
