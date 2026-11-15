# Agent Note：与已安装的 Conductor profile 共享宿主包

Status: implemented

[English](2026-11-15-conductor-profile-shared-package-identity.md) | 中文

## 问题

通过 `dsh plugin --profile web add` 安装 rc.7 Conductor 宿主 bundle 时，profile 内出现了宿主包的第二份物理副本。profile 使用的 hoisted linker 只能在该安装内部去重，无法与已安装 CLI 共享模块实例。profile 内的 `dsh-scope` 使用不同的私有 scope 符号，因而会话创建拒绝宿主 Agent 的 scope。仅共享此模块后，`dsh-tools` 中的同类问题显现：Conductor 工具调用时，宿主 registry 中没有 profile 副本的私有 scheduler 符号。只读历史回放不会经过这两条路径。

## 决策

[宿主 bundle](../../../../packages/conductor/conductor-host-rc7/README.md)仅直接安装 `dsh-conductor`、`dsh-tool-conductor` 和 `dsh-conductor-presets`。宿主已经提供的包声明为对等依赖，其中包括 preset 包导入的 `dsh-scope`、`dsh-skill-filesystem` 和 `schemastery`，以及工具包导入的 `schemastery`。生成的 profile 保留 `autoInstallPeers: false`；Node 通过安装已有的 `profiles/node_modules` 后备目录解析这些对等依赖，该目录指向宿主的包实例。缺少兼容对等依赖的宿主无法运行此 bundle。

## 考虑过的替代方案

**安装后改写 profile 的 `node_modules`。** 用 junction 替换包管理器的输出使诊断运行通过，但后续 `pnpm` 操作会重新生成副本，而且修复依赖文件系统权限与修改顺序。

**将私有符号改为全局符号。** 修改 `dsh-scope` 和 `dsh-tools` 的符号会把两个模块实例视为一个，但它们的其他进程内状态仍分离。同类包身份问题也可能在其他服务中重现。

**将所有宿主能力作为 bundle 的直接依赖安装。** 这会给 profile 一棵完整依赖树，但运行中的应用已经拥有这些服务。Pnpm 在单个 profile 内去重，不会把它们并入应用的模块缓存。

## 后果

Conductor 包要求兼容的 rc.7 宿主对等依赖，以及不会自动安装这些依赖的 profile。由于隔离的 profile 项目并未建模运行时后备目录，Pnpm 可能发出对等依赖警告；警告本身不能证明宿主是否提供了这些包。缺少或不兼容的宿主能力应由组合过程与固定版本上游兼容性门禁拒绝，不能静默改用另一个副本。顶层 `verify-conductor-pack` 门禁会拒绝宿主 bundle 及其三个 Conductor 包对共享宿主包的直接依赖。

一次干净的 tarball 验证在新 profile 中安装了 bundle 及其三个 Conductor 依赖，未在 profile 内复制共享的 `@deepseek-ai` 包。无密钥 Web 运行创建了 Conductor 会话、完成 Gate A 所有者问题、在页面重载后保留已接受答案，并在冷启动后读取同六个会话文件，哈希未变化，也未再次派发该运行。这验证了 rc.7 打包安装的所有者回答路径；较新的上游宿主仍需独立的固定版本兼容性测试。
