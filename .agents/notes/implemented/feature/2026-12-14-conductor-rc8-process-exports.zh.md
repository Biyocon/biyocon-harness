# Agent Note：Conductor rc.8 将流程描述作为引擎导出

Status: implemented

[English](2026-12-14-conductor-rc8-process-exports.md) | 中文

## Problem

承载 Conductor 的应用需要展示其流程：有哪些角色、对某个准入它们按什么顺序运行、每个角色回答哪个 gate、各自交付什么，以及返工回到哪里。目前这些知识分散在引擎函数、preset 文本和 `conductor` 工具描述中。应用只能手工复制，而引擎一变，副本就会偏离。Super-Desktop 已经内嵌了固定的起始阶段，因为让 The Conductor 选择入口的规则只存在于工具描述中。

[共享流程视图路线图](../../proposed/architecture/2026-11-13-conductor-shared-process-view-and-rollout.md)计划为两个应用提供一个带版本的运行记录投影。该投影解释实时运行状态，但仍需要一个可供投影的静态流程描述，而这个描述在投影交付之前就已有用。

## Decision

`packages/conductor/conductor` 导出只读、带版本的流程描述，均由引擎自身的表和函数推导。它们描述流程，从不决定 gate、授予权限或修改运行。Record format 5 保持不变，此前的导出含义也未改变。Conductor 插件 0.1.0-rc.8 包含这些导出。

### 流程档案

流程取决于准入，而不只取决于阶段，因此每个导出都以流程档案为键：一种被准入的 purpose、entry 与 deliverable 组合。`conductorProcessProfiles()` 列出九个档案，实施三个，分析六个。每个档案由一个合成准入经 `admittedRoute` 和 `reportProducer` 得出。

### 流程模型（D7）

`conductorProcessModel()` 返回带独立 `processModel` 版本的描述。它为每个档案按运行顺序列出各 gated 步骤及其回答的 gate、准入路线、记录为显式跳过的阶段及原因、分析的报告产出者，以及在分析模式不同时作为产出者或批评者的 Devil's Advocate。Ralph 只作为 Headsman 的下属循环出现。

返工边来自驱动器的规则。对每个步骤及其可报告的每种缺陷类别，导出对处于该状态的合成运行应用这些规则，并记录结果：一个目标阶段及驱动器压入的修复返回，或上报给所有者。实施步骤依次经过 `stageDefectClass`、`routeGate` 和 `transitionRoute`，因此 Gate G 上除报告缺陷以外的缺陷是上报。分析记录 gate 时不使用 `routeGate`；分析步骤依次经过 `analysisDefectProblem` 与 `criticDefectProblem`、`analysisReworkTarget` 和 `transitionRoute`，因此 Auditor 或 Arbiter 处的分析缺陷以该档案的报告产出者为目标。驱动器、gate 记录、持久化历史解析器和导出调用的是同一组共享函数。结构无效的输出作为报告缺陷返回其所在阶段；耗尽逐 gate 返工上限或批评者给出严重发现时，运行会上报而不沿返工边走；模型对所有档案统一说明这两点。

### 交付类型（D3 第一步）

每个步骤命名其产生的交付类型，以档案、阶段和分析模式为键。在分析中，报告产出者交付报告候选，作为批评者的 Devil's Advocate 交付分析质疑，Auditor 和 Arbiter 交付对当前候选的决定。该类型只是展示标签；按类型校验报告内容属于后续步骤。

### Gate 问题（D4）

`conductorGateQuestions()` 为档案使用的每个 gate 和 purpose 返回所属阶段、该 gate 回答的问题和预期交付，提供英文、丹麦文和中文。不在任何分析路线上的 gate 没有分析行。所有者已审阅丹麦文措辞。

### 所有者肖像（D5）

preset 将第九个档案，即显示为 The Emperor 的运行所有者，映射到其肖像。它没有 skill 文件，因此没有派发路径、子会话目录条目或权限。所有者已确认该图片可以分发。

### 准入契约（D8）

`conductorIntakeContract()` 返回选择 purpose、entry 与 deliverable 的指令文本、`admitIntake` 接受的选择字段，以及完整的新运行参数。`conductor` 工具由此生成其描述和新运行参数，模型看到的文本保持不变。`prepareRunRequest` 和 `admitRunRequest` 包含工具的新运行检查，包括 `requireAnalysisCriteria`，因此任何宿主都会在运行存在之前拒绝缺少验收标准的分析。校验器检查标准存在、已规范化且不重复；准入指令要求可度量的标准，但没有代码判断其是否可度量。恢复运行仍只属于工具。

### 历史运行

不持久化流程版本。运行的 record format 决定其流程描述：模型写明 record format 5；会改变现有运行解读方式的路由变更需要新的 record format，正如 v6 路线所计划的。

## 与其他提案的关系

这些导出是[共享流程视图](../../proposed/architecture/2026-11-13-conductor-shared-process-view-and-rollout.md)的静态输入；它们不增加运行解释。所有者问题的展示、NO-GO 所有者问题和按规模启动 Ralph 属于 [v6 设计](../../proposed/feature/2026-11-05-conductor-analysis-claim-verification.md)及其唯一的新 record 版本。应用只通过固定且经过资格验证的引擎交付获得这些导出。

## Alternatives considered

**保留应用副本。** 每份副本起初成本很低，但会在下一次引擎变更时偏离，且没有任何机制能发现。

**等待完整的共享投影。** 它解决运行状态问题，但会让正确的流程视图和准入规则受制于无关的里程碑。

**只在文档中描述流程。** 文字无法在测试中与驱动器比较。

## Testing

引擎测试枚举九个档案，并通过驱动器规则推导每条返工边。所描述的跳过与实际驱动的分析运行及 `createRun` 一致，并由快照固定整个模型。Gate 问题测试要求恰好覆盖每个 purpose 使用的 gate，且每段文本都具备三种语言。准入契约测试将选择字段与 `admitIntake` 核对，将完整请求与共享校验器核对，并检查已审阅的指令条款；工具测试将工具完整的 JSON schema 与契约比较。一项 preset 测试固定 filesystem provider 不为所有者档案提供 skill。打包的 0.1.0-rc.8 候选在隔离的 Windows 客户机中通过离线交付验收，包括回滚到 rc.7 安装；[发布套件说明](../process/2026-12-13-conductor-plugin-release-kit.md)记录了这一点。

## Consequences

宿主从同一个引擎导出读取流程、gate 措辞和准入规则，因此固定版本的引擎更新会让它们一起变化。v6 设计用 D1 这个标签指代与本说明不同的决定；引用时写明主题，而不只写标签。