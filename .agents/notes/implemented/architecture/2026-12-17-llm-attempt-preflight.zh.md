# Agent Note: Run a host preflight before every actual provider send

Status: implemented

[English](2026-12-17-llm-attempt-preflight.md) | 中文

## Problem

[v6 设计](../../proposed/feature/2026-11-11-conductor-v6-evidence-verification-and-budgets.md)要求在每次实际模型调用之前预留预算，并且必须描述实际发送的确切请求。现有钩子做不到这一点。`llm/stream` waterfall 在适配器构建最终请求体之前看到请求，而 dsh-llm-retry 每次重试都会再次穿过它，因此没有任何钩子能以最终字节观察每一次发送。G0 测量在关闭重试的情况下统计了发送，这对运行中的宿主不能证明任何事情。没有位于适配器传输边界的钩子，预算就无法在发送前预留，也无法把记录的请求与报告的 usage 对应起来。

## Decision

在 dsh-llm 中新增通用、仅供宿主使用的 `GenerateOptions.attemptPreflight`。支持它的适配器在每次实际提供方发送时调用一次：在最终请求体生成之后、传输之前。它传入冻结的非秘密 `LlmAttemptRequest` 事实：提供方路由、wire 模型、端点 origin 与路径、序列化器标识、请求体字节长度与 SHA-256、输出上限、reasoning 设置、消息数和工具数。它从不传入 header、凭据或请求文本。拒绝会阻止该次发送；DeepSeek 适配器把非 `LlmError` 的拒绝包装为 `ATTEMPT_REFUSED`，并保留 `LlmError` 自身的代码。

- **能力。** 确切路由声明 `supportsAttemptPreflight: true`。当路由未声明该能力或其提供方重试策略为 `always` 时，`LlmRuntime` 在到达适配器之前以 `UNSUPPORTED_ATTEMPT_PREFLIGHT` 拒绝携带该钩子的调用。
- **DeepSeek。** 适配器对每个端点都声明该能力，因为每次发送都经过其唯一的 `request()` 路径。摘要覆盖的正是 `fetch` 发送的同一 UTF-8 字节。经过 preflight 的发送遇到任何重定向都会失败，因为跟随 307 或 308 会在没有 preflight 的情况下把请求体重新发往另一个端点。
- **pi-ai。** 适配器拒绝该钩子，因为其库可能在适配器之下重试或改写请求。受预算约束的 profile 使用它之前，需要单独的设计和 G0。
- **重试。** 到达适配器的重试是一次新的发送，会再次调用钩子。尝试序号和预留由钩子所有者分配；dsh-llm 不保存预算状态。

核心不导入任何 Conductor 代码。[核心依赖清单](../../proposed/architecture/2026-11-05-conductor-core-dependencies.md)列出了改动的文件。

## Alternatives considered

- **新的 `llm/stream` 监听器。** 否决：它在序列化之前、位于 dsh-llm-retry 之上运行，因此看不到最终字节，也看不到每次重试。
- **像 G0 harness 那样包装全局 `fetch`。** 对运行中的宿主否决：它作用于整个进程，无法区分一次发送属于哪个调用。
- **在不支持的路由上静默忽略钩子。** 否决：预算会误以为发送已预留，而实际上并没有。

## Consequences

下一个前置项把钩子接入 agent loop，并在会话日志中记录每次尝试，包括其事件声明、目录和两个 SDK 投影；该变更还会端到端证明重试。在此之前宿主中没有任何地方设置该钩子，因此行为不变。无密钥测试覆盖：事实与本地服务器收到的字节一致、拒绝时不发出任何请求、每次发送一次调用，以及运行时拒绝不支持的路由和无限重试。
