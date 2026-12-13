# Agent Note：Conductor rc.8 将流程描述作为引擎导出

Status: proposed

[English](2026-12-14-conductor-rc8-process-exports.md) | 中文

## Problem

承载 Conductor 的应用需要展示其流程：有哪些角色、对某个准入它们按什么顺序运行、每个角色回答哪个 gate、各自交付什么，以及返工回到哪里。目前这些知识分散在引擎函数、preset 文本和 `conductor` 工具描述中。应用只能手工复制，而引擎一变，副本就会偏离。Super-Desktop 已经内嵌了固定的起始阶段，因为让 The Conductor 选择入口的规则只存在于工具描述中。

[共享流程视图路线图](../architecture/2026-11-13-conductor-shared-process-view-and-rollout.md)计划为两个应用提供一个带版本的运行记录投影。该投影解释实时运行状态，但仍需要一个可供投影的静态流程描述，而这个描述在投影交付之前就已有用。

## Proposal

rc.8 在 `packages/conductor/conductor` 中新增只读、带版本的数据导出，均由引擎自身的表和函数推导。它们描述流程，从不决定 gate、授予权限或修改运行。Record format 5 保持不变，现有导出的含义也不改变。

### 流程图（D7）

一个带独立 `processModel` 版本的流程描述导出。它按规范顺序列出各 gated stage 及其回答的 gate、每种 purpose、entry 与 deliverable 组合的准入路线、每个阶段每种缺陷类别的返工目标，以及每条路线记录为显式跳过的阶段。所有字段都由 `GATED_STAGES`、`admittedRoute`、`routeGate` 和 `reworkTarget` 计算得出，因此流程图不会与驱动器不一致。Ralph 只作为 Headsman 的下属循环出现，不是 gated stage。

### 每个阶段的交付类型，第一步（D3）

一个导出表把每个 gated stage 映射到它产生的交付类型，仅由阶段推导。第一步只为展示和报告标签命名类型。按类型校验报告内容属于后续步骤，不在 rc.8 范围内。

### Gate 问题作为数据（D4）

一个导出表为每个 gate 保存其所属阶段、该 gate 回答的问题和预期交付，提供英文、丹麦文和中文。Harness 渲染和其他应用读取此表，而不维护各自的措辞。缺少翻译视为测试失败，而不是回退。

### Emperor 肖像（D5）

preset 在八个角色肖像之外新增第九个肖像档案，代表所有者 Emperor。它没有 skill、派发路径或权限，也从不作为执行者出现在子会话目录中。只有在所有者确认图片属于自己或可自由使用后才随包发布；未获确认则放弃这一部分。

### Conductor 准入契约（D8）

引擎导出 The Conductor 启动运行时使用的准入契约：选择 purpose、entry 与 deliverable 的指令文本，purpose、entry、deliverable、rationale、material files、scope sources、plan 和 plan sources 的参数 schema，以及委托给 `admitIntake` 的校验器。`conductor` 工具由此导出生成其描述和参数，因此规则只有一份。无法调用该工具的应用可以用同一契约询问 The Conductor，但在运行存在之前仍必须让结果通过校验器。

## 与其他提案的关系

这些导出是共享投影将使用的静态输入；它们不替代投影，也不增加运行解释。所有者问题的展示、NO-GO 所有者问题和按规模启动 Ralph 属于 [v6 设计](2026-11-05-conductor-analysis-claim-verification.md)及其唯一的新 record 版本。应用只通过固定且经过资格验证的引擎交付获得这些导出。

## Alternatives considered

**保留应用副本。** 每份副本起初成本很低，但会在下一次引擎变更时偏离，且没有任何机制能发现。

**等待完整的共享投影。** 它解决运行状态问题，但会让正确的流程视图和准入规则受制于无关的里程碑。

**只在文档中描述流程。** 文字无法在测试中与驱动器比较。

## Acceptance criteria

- 测试由引擎函数推导流程图的每个字段，任何不一致都会失败，包括每条准入路线和每个返工目标。
- 每个导出结构及其版本都有 golden，只有在作出版本决定时才随之改变。
- `conductor` 工具的参数 schema 和描述与准入导出一致。
- 所有 gate 问题行都具备英文、丹麦文和中文。
- Emperor 档案从不进入派发、子会话目录或权限检查。
- 打包的 rc.8 候选通过离线交付测试，包括回滚到 rc.7。

## Risks

v6 设计用 D1 这个标签指代与本计划不同的决定；引用时必须写明主题，而不只写标签。Emperor 图片取决于所有者的确认。Gate 问题的丹麦文翻译质量需要所有者审阅。