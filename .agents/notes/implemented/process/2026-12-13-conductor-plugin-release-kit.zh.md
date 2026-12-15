# Agent Note: Release the Conductor plugin as a private installer kit

Status: implemented

[English](2026-12-13-conductor-plugin-release-kit.md) | 中文

## 问题

Conductor 插件已通过 [portable-bundle 提案](../../proposed/architecture/2026-11-11-portable-conductor-bundle.md) 的 stopgate 4a，以及基于 `e7f3918e214e509a9e8e453e751bd9e085407c2d` 构建的干净候选版本的离线交付验收，但它还没有发行方式。它的四个包依赖 27 个 Harness 核心包，每个包都使用 Biyocon 在 npm 上并不拥有的 `@deepseek-ai/*` 名称，而且它的 Windows 存储、只读配置启动、客户端构建路径和 `conductor-ralph` 协议修复只存在于本分叉中。所有者决定插件独立发布，从单独的插件仓库发布，而不是向上游 deepseek-harness 提交；CustomAgents 等其他项目应适配 Conductor 的公开接口，而不是反过来。

## 决策

Conductor 0.1.0-rc.7 作为预发布版本发布在私有仓库 [Biyocon/conductor-plugin](https://github.com/Biyocon/conductor-plugin) 中。源代码、测试和 CI 仍保留在本仓库的 `packages/conductor/` 下；发布仓库只包含 README、发布说明、许可证、安装程序、套件构建脚本和验收记录。

发布资产是一个 Windows x64 套件，逐字节复现已验收的安装。它包含已验收候选版本的 539 个归档（200 个由合并提交重新构建，339 个外部归档保持不变）、回环 registry 的索引与服务端、随附的 pnpm 11.7.0，以及作为模板的安装锁文件和配置文件锁文件，其中只有安装根目录和 registry 地址是占位符。安装程序依据 `SHA256SUMS.txt` 校验套件中的每个文件，通过仅限回环的 registry 提供归档，以冻结锁文件和 `--ignore-scripts` 进行安装，用打包的 CLI 预置 `conductor-4a` 配置，并写出一个启动器，为插件设置独立的 `DSH_HOME` 并禁用遥测。它不下载任何内容，也从不触碰默认的 `~/.dsh`。插件的 dsh home 位于安装目录的 `dsh-home` 子目录中，因为已验收的配置锁文件以相对于它的路径引用套件归档。

Windows x64 受支持。Linux 为实验性，仅由 CI 覆盖：它尚未通过端到端验收，质量命令的 Landlock 沙箱路径也未在隔离机器中验证。macOS 不受支持。[Council 建议回执提案](../../proposed/feature/2026-12-06-conductor-atomic-council-advice-receipts.md) 不属于本次发布。与 4a 的预置文件相比，恰好有两个预置文件不同，即已限定边界的 `conductor-ralph` 协议及其资产清单；交付接收端只接受这两个文件及其已提交的哈希。

Conductor 0.1.0-rc.8 以同样方式从 master `3756a4953d074f2f39ccd02a7884b827128a7a46` 发布，包含[流程导出](../feature/2026-12-14-conductor-rc8-process-exports.md)和所有者肖像。其包保持 0.1.0-rc.7 版本：它们从不发布到任何 registry，套件以 SHA-256 和 SHA-512 完整性标识每个归档。全部 200 个本地归档都从该 commit 重新构建，339 个外部归档保持不变。候选首次即通过离线交付验收，包括回滚到 rc.7 安装；该安装原样重读了自己的 zstd 数据。与已审阅的 preset 相比，恰好只有经审阅的文件不同，其中包括新的所有者肖像。发布的 zip 的 SHA-256 为 `3810b364b59b39659a2f7c42fe24b8b0c53c2cd716a92131ccf59f5ef185039f`，从该 zip 安装重现了已验收的安装。

## 已考虑的替代方案

**通过 deepseek-harness 向上游发布。** 被所有者否决：插件必须能够独立发布，并可供其他宿主使用。

**以当前名称把这些包发布到 npm。** 不可行。本仓库继承自上游的发布工作流使用 `NPM_TOKEN` 把 `@deepseek-ai/*` 名称发布到公共 npm registry；本分叉没有该密钥，也没有向这个归 DeepSeek 所有的作用域发布的权限，而且仅存在于分叉中的修复与那里发布的上游版本不一致。

**把所有包重命名到自有作用域并发布到 npm。** 推迟。这涉及 30 多个包并需要新的验收，而且 portable-bundle 提案把公开发布与自有名称、许可证、来源与密钥审计以及宿主兼容性矩阵绑定在一起。

**把 Conductor 源代码迁移到独立仓库。** 在其所依赖的 Harness 核心以 Biyocon 拥有的名称发布之前，此方案受阻。

## 后果

用户通过套件安装，而不是 `npm install`；每个候选版本都需要用发布仓库中的 `scripts/build-release-kit.py`，从其已验收的接收端重新构建套件。从已发布的 zip 安装到空目录，复现了已验收的 540 个包存储目录、逐字节相同的 CLI 以及相同的回环 registry 请求模式，启动器以退出码 0 运行；下载的资产与测试过的 zip 一致（SHA-256 `ef8ef00b42d32a96f79d4c0415854fbc414310cd9367d290bbdf0e896453406b`）。这是私有预发布版本，而不是 portable-bundle 提案所描述的公开发布：stopgate 4b、自有包名称、各项审计和兼容性矩阵仍未完成，该提案继续保持 proposed 状态。
