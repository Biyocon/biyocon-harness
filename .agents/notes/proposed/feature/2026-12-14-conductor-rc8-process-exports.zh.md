# Agent Note：Conductor rc.8 将流程描述作为引擎导出

Status: proposed

[English](2026-12-14-conductor-rc8-process-exports.md) | 中文

## Problem

承载 Conductor 的应用需要展示其流程：有哪些角色、对某个准入它们按什么顺序运行、每个角色回答哪个 gate、各自交付什么，以及返工回到哪里。目前这些知识分散在引擎函数、preset 文本和 `conductor` 工具描述中。应用只能手工复制，而引擎一变，副本就会偏离。Super-Desktop 已经内嵌了固定的起始阶段，因为让 The Conductor 选择入口的规则只存在于工具描述中。

[共享流程视图路线图](../architecture/2026-11-13-conductor-shared-process-view-and-rollout.md)计划为两个应用提供一个带版本的运行记录投影。该投影解释实时运行状态，但仍需要一个可供投影的静态流程描述，而这个描述在投影交付之前就已有用。

## Proposal

rc.8 在 `packages/conductor/conductor` 中新增只读、带版本的数据导出，均由引擎自身的表和函数推导。它们描述流程，从不决定 gate、授予权限或修改运行。Record format 5 保持不变，现有导出的含义也不改变。

### 流程档案

流程取决于准入，而不只取决于阶段。因此每个导出都以流程档案为键：一种被准入的 purpose、entry 与 deliverable 组合。共有九个档案，实施三个，分析六个。每个档案由一个合成准入通过 `admittedRoute` 和 `reportProducer` 构建，因此档案集合及其路线都来自引擎。

### 流程图（D7）

一个带独立 `processModel` 版本的流程描述导出。它为每个档案按规范顺序列出各 gated stage 及其回答的 gate、准入路线、记录为显式跳过的阶段、分析的报告产出者，以及在分析模式不同时作为产出者或批评者的 Devil's Advocate。Ralph 只作为 Headsman 的下属循环出现，不是 gated stage。

返工边来自驱动器，而不是缺陷到阶段的对照表。对档案路线上的每个阶段及该阶段可报告的每种缺陷类别，导出对处于该状态的合成运行应用驱动器自身的规则，并记录结果。实施步骤先经过 `routeGate`，再经过 `transitionRoute`。分析记录 gate 时不使用 `routeGate`，因此分析步骤依次经过专家信封与批评者的共享有效性规则、`analysisReworkTarget` 和 `transitionRoute`。结果是一个目标阶段及驱动器压入的修复返回，或是上报给所有者。因此 Gate G 上除报告缺陷以外的缺陷是上报，而 Auditor 或 Arbiter 处的分析缺陷以该档案的报告产出者为目标。驱动器拒绝的组合（例如分析中的执行类缺陷）没有边。分析返工目标、实施阶段的缺陷类别以及分析有效性规则都是共享函数，由驱动器、gate 记录、持久化历史解析器和导出共同调用。

### 交付类型，第一步（D3）

一个导出表为每个档案、阶段和分析模式命名交付类型。在分析中，报告产出者交付 `ReportCandidate`，作为批评者的 Devil's Advocate 交付 `AnalysisChallenge`，Auditor 和 Arbiter 交付对当前候选的决定。第一步只为展示和报告标签命名类型。按类型校验报告内容属于后续步骤，不在 rc.8 范围内。

### Gate 问题作为数据（D4）

一个导出表为每个 gate 和 purpose 保存所属阶段、该 gate 回答的问题和预期交付，提供英文、丹麦文和中文。含义取决于 purpose 的 gate 每个 purpose 各有一行。不在任何分析路线上的 gate 没有分析行。Harness 渲染和其他应用读取此表，而不维护各自的措辞。缺少翻译视为测试失败，而不是回退。

### Emperor 肖像（D5）

preset 在八个角色肖像之外新增第九个肖像档案，代表所有者 Emperor。它没有 skill、派发路径或权限，也从不作为执行者出现在子会话目录中。只有在所有者确认图片属于自己或可自由使用后才随包发布；未获确认则放弃这一部分。

### Conductor 准入契约（D8）

引擎导出 The Conductor 启动运行时使用的契约，分为两部分。

- 准入选择：选择 purpose、entry 与 deliverable 的指令文本，以及恰好由 `admitIntake` 接受的字段的 schema：purpose、entry、deliverable、rationale、scope sources、plan 和 plan sources。
- 运行请求：`conductor` 工具接受的完整新运行输入的 schema，在准入选择之外增加 objective、constraints、acceptance criteria 和 material files。一个导出的校验器执行工具目前在 `createRun` 之前执行的检查。它检查字段和材料引用，对已捕获材料调用 `admitIntake`，并调用 `requireAnalysisCriteria`，因此缺少可度量验收标准的分析在运行存在之前就被拒绝。

工具的新运行校验移入该校验器，工具由导出生成其描述和新运行参数，因此规则只有一份。恢复运行仍只属于工具。无法调用该工具的应用可以用同一契约询问 The Conductor，但在运行存在之前仍必须让结果通过校验器。

### 历史运行

rc.8 不持久化流程版本。运行的 record format 决定其流程描述。每个 `processModel` 版本写明它描述的 record format，引擎为每个仍能打开的 record format 保留对应描述。会改变现有运行解读方式的路由变更需要新的 record format，正如 v6 路线所计划的。rc.8 只描述 record format 5。

## 与其他提案的关系

这些导出是共享投影将使用的静态输入；它们不替代投影，也不增加运行解释。所有者问题的展示、NO-GO 所有者问题和按规模启动 Ralph 属于 [v6 设计](2026-11-05-conductor-analysis-claim-verification.md)及其唯一的新 record 版本。应用只通过固定且经过资格验证的引擎交付获得这些导出。

## Alternatives considered

**保留应用副本。** 每份副本起初成本很低，但会在下一次引擎变更时偏离，且没有任何机制能发现。

**等待完整的共享投影。** 它解决运行状态问题，但会让正确的流程视图和准入规则受制于无关的里程碑。

**只在文档中描述流程。** 文字无法在测试中与驱动器比较。

## Acceptance criteria

- 测试枚举全部九个档案、每条路线上的每个阶段和每种缺陷类别，并通过驱动器规则和 `transitionRoute` 推导每条返工边。所描述的跳过与实际驱动的分析运行及 `createRun` 一致。测试覆盖 Gate G 的上报，以及以报告产出者为目标的分析缺陷。
- 交付类型表和 gate 表对每个档案阶段、分析模式以及某个 purpose 使用的每个 gate 都有一行。
- 运行请求校验器与 `conductor` 工具在共享用例上接受和拒绝相同的新运行输入，包括缺少验收标准的分析。
- 每个导出结构及其版本都有 golden，只有在作出版本决定时才随之改变。
- 流程描述写明 record format 5；若 record format 改变而没有对应描述，测试会失败。
- `conductor` 工具的描述和新运行参数与导出一致。
- 所有 gate 问题行都具备英文、丹麦文和中文。
- Emperor 档案从不进入派发、子会话目录或权限检查。
- 打包的 rc.8 候选通过离线交付测试，包括回滚到 rc.7。

## Risks

v6 设计用 D1 这个标签指代与本计划不同的决定；引用时必须写明主题，而不只写标签。Emperor 图片取决于所有者的确认。Gate 问题的丹麦文翻译质量需要所有者审阅。将新运行校验和分析修订目标移入共享函数会触及驱动器和工具；两项移动都必须保持现有测试不变，且不得改变行为。