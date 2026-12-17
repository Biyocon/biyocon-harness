# Agent Note: Measure the Conductor v6 G0 gate with a guarded harness

Status: implemented

[English](2026-12-17-conductor-g0-measurement-harness.md) | 中文

## Problem

[v6 设计](../../proposed/feature/2026-11-11-conductor-v6-evidence-verification-and-budgets.md)在两条固定 DeepSeek 路由上完成 provider 可行性 G0 测量之前，不冻结 schema，也不宣称硬预算。所有者于 2026 年 12 月 15 日批准付费 G0 调用，合计硬上限 5 美元，且仅在非高峰时段执行。若测量超出上限、进入高峰时段、记录请求文本或密钥，或静默重试，就会违反该批准，结果也不能作为可信证据。

## Decision

新增 [`scripts/conductor-g0.ts`](../../../../scripts/conductor-g0.ts)，纯辅助函数位于 [`conductor-g0-lib.ts`](../../../../scripts/conductor-g0-lib.ts)，测试位于 [`conductor-g0.spec.ts`](../../../../scripts/conductor-g0.spec.ts)。harness 驱动真实的 `LlmRuntime` 和 DeepSeek adapter，不加载重试插件，因此每个用例只发送一次。它仅在运行期间替换全局 `fetch`，结束后恢复。

- **两种模式。** `keyless` 使用合成 SSE transport，不需要密钥。`paid` 需要批准字符串、`DEEPSEEK_API_KEY` 中的密钥以及非高峰时段启动；只检查密钥是否存在，绝不读入报告。
- **费用守卫。** 每次发送前，守卫按该请求的最坏价格累加（全部输入按缓存未命中、16 个输出 token、2026 年 12 月 15 日读取的非高峰价格）。它拒绝高于已批准 5 美元的上限，并在会超出上限的发送之前停止。费用按 provider 报告的 usage 结算。
- **高峰守卫。** 距高峰时段 15 分钟以内不启动付费运行。每次付费发送还带有一个绝对中止截止时间，在下一个高峰开始前一分钟中止，因此缓慢或保持连接的流不会进入高峰计价。
- **报告。** JSON 报告包含每个用例的字节数、发送次数、报告的 usage、费用、截止时间和错误，以及每条路由的字节上界汇总。它绝不包含请求或响应文本、header 或密钥。`g0Pass` 始终为 `false`：报告是供 review 的证据，不是门禁决定。

每条路由的 48 个用例覆盖 Unicode、转义 JSON、工具定义、历史、缓存命中重复，以及六个 32 至 512 KiB 的长上下文，由带种子的生成器构建，因此重跑发送相同请求。

## Alternatives considered

- **手动临时调用进行测量。** 否决：没有任何机制强制上限、非高峰窗口或不记录文本的规则，结果也不可重复。
- **加载 `dsh-llm-retry`。** G0 中否决：重试会掩盖 G0 必须观察的逐次发送费用和字节数。重试路径改由无密钥测试覆盖。
- **仅在发送时检查。** review 后否决：在非高峰开始的发送仍可能流入高峰时段。绝对截止时间弥补了这一缺口。

## Consequences

付费运行是一条命令，达到上限或高峰前停止并给出部分报告；之后的运行只能使用剩余上限。冻结 v6 schema 前，报告需经 review。离线 tokenizer 比较报告为不可用，因此在固定 tokenizer 之前字节上界保持保守。
