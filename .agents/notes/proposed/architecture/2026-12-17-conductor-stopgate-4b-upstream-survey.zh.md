# Agent Note: Stopgate 4b survey against upstream dsh 0.3.0-rc.4

Status: proposed

[English](2026-12-17-conductor-stopgate-4b-upstream-survey.md) | 中文

## Problem

[可移植 bundle 提案](2026-11-11-portable-conductor-bundle.md)中的 stopgate 4b 要在一个固定版本的较新上游 Harness 上重复无密钥安装、回放和缺少 bundle 检查。仅安装包不能证明兼容。在构建上游轻量宿主 bundle 和离线试验之前，必须先把目标的宿主服务与 Conductor 当前使用的能力进行比较，后者列在[核心依赖清单](2026-11-05-conductor-core-dependencies.md)中。

## Proposal

固定上游标签 `dsh-v0.3.0-rc.4`，即 2026 年 12 月 17 日发布的 [`22a53e17f6`](https://github.com/deepseek-ai/deepseek-harness/tree/22a53e17f6b4c38096bfa655da76c46f2f9887b3)。它比 fork 基点 `99f6f02fec`（0.1.0-rc.7 发布合并）多出 19,648 个提交。以下调查只阅读了固定的源码；没有构建、安装或运行任何内容，也没有模型调用。

| Conductor 需求 | Biyocon rc.7 宿主 | 上游 0.3.0-rc.4 | 结果 |
|---|---|---|---|
| 四个 Conductor 包的包身份 | 所有依赖都在 workspace 中解析。 | 27 个第一方依赖中有 25 个存在，版本为 0.3.0-rc.4 或为内置的 vendor 包。`dsh-client-runtime` 和 `dsh-invariants` 不存在。`dsh-tool-ralph` 移到了 `packages/experimental`。内置 Cordis 为 4.2.1，而非 4.0.1。 | 缺口 |
| 会话日志格式与必需的 Conductor 事件 (#115) | 会话格式 0。bundle 范围的准入在回放前注册七种 `conductor/*` 事件。 | 会话格式 4，带从 0 开始的相邻迁移链。[存储契约](https://github.com/deepseek-ai/deepseek-harness/tree/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/session/session-persistence/src)（`storage-contract.ts`）拒绝静态已知集合之外且未标记为可忽略的任何事件类型。插件记录使用独立的 `plugin:` 命名空间（[`PluginRecordMap`](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/core/session/src/types.ts)），位于已发布 schema 之外，没有 bundle 范围的准入。 | 缺口：Conductor 事件会被拒绝 |
| 预留子会话身份与累计输出上限 (#64) | 激活前的 `reservedSessionId`；跨调用的输出上限，包括推理。 | [`SubagentStartRequest`](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/subagent/subagent/src/types.ts) 提供 `agentPreset`、`agentOptions`（模型与输出 token 覆盖）、`outputSchema` 和 `maxDepth`。本地子会话可通过 `SubagentActivationSpec.childId` 和 [`SubagentRuntime.startActivation`](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/subagent/subagent/src/index.ts) 使用预留身份。未找到包括推理在内的跨调用上限。 | 身份已有；累计上限是缺口 |
| 受信任的子会话工具守卫与 workflow 到子会话的组合 (#5, #6) | 子会话工具守卫，以及通过 workflow worker 宿主的能力传递。 | 在 subagent、workflow 和 agent 包中按标识符搜索未找到。workflow 包已重构，没有 worker-thread 宿主。 | 可能是缺口；需在试验中确认 |
| 类型化的所有者回答 (#54, #71) | 带持久接受与 RPC 验证的所有者意图和回答。 | [用户问题](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/interaction/user-questions/src/types.ts)有带标签的展示 `intent`，只改变展示，从不改变协议。 | 部分：所有者卡片可使用 intent，但持久的所有者回答验证没有接缝 |
| preset 安装 (#112) | 包内 preset 根目录。 | `dsh.bundle.patch` 中的声明式 preset 行；`presetRoot` 已移除。 | 机制不同，符合预期；由轻量宿主 bundle 适配 |
| 依赖工具的 prompt 段落 (#99) | system prompt 中的 `PromptSection.requiresTools`。 | system-prompt 包中未找到等价物。 | 可能是缺口 |
| Windows 修复 (#121–#123) | 已合并。 | 按标识符未找到；JSONL 存储有自己的根目录规则。 | 未知；需在试验中检查 |

结论：在 0.3.0-rc.4 上进行打包安装与回放试验会在回放前失败，因为会话层拒绝 Conductor 的必需事件，critic 也会失去其输出预算保证。仅靠轻量宿主 bundle，stopgate 4b 无法在该上游版本上通过。所有者已决定不向上游贡献 Conductor，因此不能指望上游提供这些通用接缝。现在运行离线试验只会确认此表。

在继续 4b 工作之前，所有者选择一条路径：

1. **留在 Biyocon 宿主线。** Conductor 继续作为 rc.7 平台的套件发布。4b 记录为在 0.3.0-rc.4 上未通过，并在以后的上游版本上重新检查。
2. **构建与上游兼容的 Conductor 线。** 把 Conductor 记录存为带所有者验证的 `plugin:conductor/*` 记录，并从现有格式 0 会话迁移；在 Conductor 内部强制子会话预算和工具守卫；把所有者卡片适配到展示 intent。这会改变记录格式，并将并入或跟随 v6。
3. **固定另一个上游版本**，等其提供缺失的接缝。

## Alternatives considered

**先运行完整离线试验。** 否决：源码已表明回放会被拒绝，客户机试验只会花时间确认已知失败。选定路径后再进行试验。

**把 Biyocon 的核心改动复制到上游 checkout。** 否决：这会产生第二个 fork，而不是证明可移植性，正是[清单](2026-11-05-conductor-core-dependencies.md)所警告的。

## Acceptance criteria

每一行都标明 Biyocon 的决定或 PR，以及与之比较的上游源码。所有者能看出哪些需求是已确认的缺口，哪些尚未确认、需要试验。本调查不包括上游安装、付费调用或对运行中应用的改动。

## Risks

标识符搜索可能漏掉上游以其他名称提供的能力；标为"可能"或"未知"的行在其上构建路径之前需要试验确认。上游变化很快，因此此表只对固定的提交有效。
