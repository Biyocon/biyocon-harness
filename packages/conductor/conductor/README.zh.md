# @deepseek-ai/dsh-conductor

[English](README.md) | 中文

rc.7 宿主 bundle 在 manifest 声明本包七个必读事件名称。profile 宿主通过普通 SessionStore Config 准入它们；本包不在运行时注册这些名称。仅 `conductor-presentation` 挂载拥有 subagent／不可用运行两个投影，并只在注册后发布 `conductorPresentation`。bundle 使普通会话项在访问历史前依赖此可用性。缺少 bundle 时，在重构前拒绝 Conductor 历史；普通聊天仍可读取。启用 bundle 时，无效／不支持的运行保留不可用显示及严格操作拒绝。见[必读事件决策](../../../.agents/notes/implemented/architecture/2026-11-13-plugin-required-session-events.md)。

Conductor runtime 拥有 run 状态、A–G gate、按缺陷类别的 rework 路由、source/execution baseline 以及显式 closeout record。`SessionConductorRunStore` 在每次转换后向父 Session 日志追加完整的键控 checkpoint 并执行 flush；恢复只接受最后一个已记录 gate 的状态，并拒绝 terminal 或 escalated run。预发布 record 携带显式格式版本。不支持或无效的已保存 record 可只读显示为不可用 runId 和格式号，因此聊天仍可打开；恢复仍会拒绝，且不迁移。新运行使用不同 runId，不修改旧检查点。[此决策](../../../.agents/notes/implemented/bug-fix/2026-11-06-conductor-unsupported-record-history.md)拥有读取与操作的区分。

实现专家把 `SpecialistEnvelope` 返回给 Conductor，绝不自行选择下一个专家。Gate C 提议不可变 execution baseline，其中包含由部署解析的 quality-command binding 及其 definition hash。在 Gate C 通过之前，host 必须授权精确的 baseline hash 及其 effect profile：实施所需的 workspace write、存在绑定命令时的 catalog quality execution，以及无 external effect。拒绝授权或 approval provider 不可用都会在 Headsman 启动前阻塞 run。已授权 baseline 保留在 append-only history 中；scope 或 plan rework 只清除 active baseline 和 authorization，保留旧证据，但旧证据不能满足后续 baseline。

Headsman 与 Auditor 必须精确引用当前 dispatch 产生的持久化 `QualityExecutionRecord` id，而不能引用命令文本或旧证据。Gate D 与 Gate E 都要求对应 gate 绑定的每个命令具有全新的通过证据，且 Gate E 只接受其独立 Auditor cycle 产生的证据。Gate G 记录 Arbiter 决策；GO 会保持 `awaiting_authorization`，直到 mandate owner 通过 host-owned closeout API 提供 outcome evidence 与 traceability。Runtime 只记录 closeout，不执行 commit、push、merge 或 deploy。`ConductorAuthority` 仅标识 mandate owner，不授予 execution 或 external-action capability。

`maxReworkPerGate` 按各 `GateRecord.gate` 独立限制返工决策，默认值为 2。限制为 2 时，同一门禁第三次请求返工即升级；另一门禁的决策不消耗其预算。实质性分析批评耗尽预算时停放所有者问题；`answer_continue` 按已验证的类型化缺陷目标继续，生成新候选并重新批评，且不重置 Gate C 的自动返工计数。结构无效的 envelope、Arbiter 决策和 Gate C baseline 使用缺陷类别 `report` 返回报告角色；无效报告不保存为已验证的专家报告。身份、所评估 baseline、路由、证据或权限违规，以及宿主批准遭拒，立即升级。Ralph Round 保持自身独立且未变化的限制。

Gate C 提案只包含版本、rollback reference 和请求的质量命令 id，不包含路径字段。运行时从所有者授权的运行提供 `allowedPaths` 和 `excludedPaths`，并拒绝专家编写的路径。完整解析 baseline 仍须获得精确宿主批准。`SpecialistExecutionFailure` 在保存已完成宿主质量记录的检查点后传播基础设施故障，不伪造专家报告或门禁决策；批评者子会话已启动后失败时，改为将已知子会话、尝试编号及用量作为终止性 Gate C 权限阻塞保存检查点，而尚未创建子会话的启动失败不留下尝试。记录格式 5 保存不可变 intake、已评估/跳过历史、因果返工、报告版本和分析批评结果，以及实现证据；明确拒绝版本 4 及更旧记录，不做迁移。[门禁稳健性决策](../../../.agents/notes/implemented/bug-fix/2026-10-25-conductor-gate-robustness.md)记录验证分类及验证证据。

准入目的为 `implementation | analysis`，入口为 Detective、Strategist 或 Devil's Advocate。分析在创建及持久化加载时要求 `answer | recommendations` 和非空、已规范化且不重复的 `acceptanceCriteria` 字符串列表：每种交付物都经过已准入生产者 → Devil's Advocate 批评者 → Auditor → Arbiter；从 Detective 开始的建议还要求 Strategist 生成报告。Devil's Advocate 入口在 Gate C 使用不同的生产者和批评者子会话。已提供工作及不适用的 gate 记录为 `kind: skipped`，绝不是批准。返工返回缺失前提，再返回请求的 gate，重用逐 gate 预算。准入捕获当前用户文本和明确引用的工作区文本文件及内容哈希；恢复验证捕获路线和材料。实现从较晚入口开始时，若未明确提供源 baseline，运行时将其返工至 Detective；输入内容哈希绝不是源 baseline。宿主使用 `prepareRunRequest` 和 `admitRunRequest` 检查模型提供的运行请求，`conductor` 工具使用的也是这两个函数，因此缺少分析验收标准会在运行存在之前被拒绝。`analysisReworkTarget` 是决定分析返工返回位置的唯一规则。

分析保持空执行状态且不执行质量命令。版本化报告先经过新的 Devil's Advocate 批评者质疑，再经独立审计，Arbiter 返回 `accept | revise | blocked`；接受终止为 `reported`/`report-complete`，而非 GO 或 closeout。从不请求批准或到达 Headsman、Ralph、Integrator。[准入决策](../../../.agents/notes/implemented/feature/2026-10-25-conductor-intake-and-report-completion.md)记录来源；[批评者启用决策](../../../.agents/notes/implemented/feature/2026-10-28-conductor-analysis-critic.md)记录候选、批评与审计的顺序。

从包入口导出的纯函数会验证分析质疑结果及已捕获材料的行区间，基于行结束符规范化的摘录和专用的运行时身份字段确定性地构造受 token 上限约束的批评者输入，并且仅在包括先前结果的共享语义验证通过后计算质疑结果哈希。候选报告哈希会重新计算，材料 ID 使用品牌类型，批评者尝试编号在整个运行期间递增。启用的批评分派使用这些函数，在审计前将每个新候选绑定到新的批评结果。[批评者基础函数的决策](../../../.agents/notes/implemented/feature/2026-11-02-conductor-analysis-critic-primitives.md)说明此处的分离。

`conductorProcessModel()` 为绘制流程的宿主返回带版本的只读流程描述。它覆盖 purpose、entry 与 deliverable 的九个准入档案。每个档案包含其路线、显式跳过、报告产出者、每一步的 gate、模式和交付类型，以及一步可报告的每种缺陷类别在驱动器中的结果：带修复返回的返工目标，或上报。所有值都由驱动器使用的同一组路由和校验函数产生，测试还将跳过与实际驱动的运行比较。该描述写明 record format 5；它不作任何决定，也不授予任何权限。`conductorGateQuestions()` 按 purpose 给出每个 gate 回答的问题及其预期交付，提供英文、丹麦文和中文。`conductorIntakeContract()` 导出准入契约（D8）：选择 purpose、entry 与 deliverable 的指令文本、`admitIntake` 接受的选择字段，以及完整的新运行参数。`conductor` 工具由此生成其描述和参数。[rc.8 流程导出决策](../../../.agents/notes/implemented/feature/2026-12-14-conductor-rc8-process-exports.md)说明了设计。

`conductor/child` 是模型不可见的父事件，标识一个具体工作流子会话：运行时角色、按角色的尝试编号、可选的分析模式及运行级批评尝试、生命周期、派发历史偏移及可选的精确子会话门禁结果。`./child-types` 可安全导入客户端。将本包作为插件与 `sessionProjections` 一起挂载，即可独立于 agent 生命周期保留 `conductorChildren` 投影；可选 rc.7 宿主 bundle 已挂载。继承的种子子会话被清除。这些必读事件呈现精确的批评子会话，不改变检查点的权限语义。[子会话显示决策](../../../.agents/notes/implemented/bug-fix/2026-10-28-conductor-child-role-status.md)定义归属与重放语义。

所有者交互使用独立的只追加台账，绑定根会话、原始门禁、精确子会话尝试或宿主拥有的批评预算停止，以及报告哈希。单调递增的所有者修订号绑定完整回答和一次性重新评估计划；原始准入与历史 baseline 保持不变。`maxOwnerReassessmentsPerGate` 默认 2，与自动返工独立，并随运行持久化。同一门禁第三次所有者重新评估会终止升级。自由文本不授予权限；通过宿主能力检查的具体授权变更使当前批准失效，并要求新的 Gate C 批准。分析只接受只读澄清。待答问题不自动过期。[工具的生产所有者问题提供者](../tool-conductor/README.md)通过类型化浏览器卡片及限定作用域的宿主控制器收集完整答案；普通模型驱动恢复拒绝待答问题和待续回答。无密钥测试使用脚本化宿主回答覆盖同一控制器。五种 required-on-read 事件覆盖问题创建、回答、flush 后回答确认、继续执行消费和终止拒绝；均不可忽略。确认在宿主回答回合内证明回答检查点已成功 flush，避免仅凭推送的原始回答事实提前展示接受回执。解码验证事件与台账身份及传输绑定。检查点写入中断后，恢复协调完整的所有者事件，不重复应用回答或派发。已接受但未消费的计划在重启后要求显式宿主绑定继续，绝不重复记录回答或扣减重新评估额度。已消费的计划若没有后续门禁结算，不允许推测性恢复。台账与格式 5 的门禁历史保持分离，不授予分析执行权限。[所有者升级决策](../../../.agents/notes/implemented/feature/2026-10-30-conductor-owner-escalation-resumption.md)拥有问题、回答和恢复语义。

## 已知限制与延期工作

- 只有 host 挂载持久化 Session provider 时，checkpoint 才具备跨进程持久性；内存 Session 只在当前进程生命周期内保留记录。
- Conductor 记录已授权的外部 closeout 操作及其证据，但按设计不执行 release 操作。
