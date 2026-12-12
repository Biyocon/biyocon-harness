# Agent Note: Prepared read-only profile boot

Status: implemented

[English](2026-12-11-prepared-read-only-profile-boot.md) | 中文

## Problem

每次 `dsh --profile` 启动都会在组合之前修复 profile：修复 `$DSH_HOME/profiles/node_modules` 回退链接，规范化安装自有的组合包元组，应用组合包迁移，重写空的根 `cordis.yml`，允许 Loader 回写配置树，并监视用户 patch 文件。若宿主以 Node 权限模型运行打包安装，对 profile 和会话存储只有只读权限，且没有实时重载，就不能允许其中任何写入。在打包 rc.7 验收中，为读回而进行的重启因此失败：CLI 试图创建已存在的目录并重写 `cordis.yml`。

## Decision

受信任的一次性启动器在进程环境中设置 `DSH_PROFILE_BOOT_MODE=prepared-read-only` 来选择该模式。CLI 在 `.env` 层填充 `process.env` 之前读取该变量，因此 `.env` 文件无法选择它；任何其他非空值都会在读取 profile 之前失败。在该模式下：

- `validateProfilesModuleFallback` 要求每个回退条目都是指向其确切目标的链接，且从不创建或替换条目。
- `loadProfile` 在 `preparedReadOnly: true` 时要求 manifest 已存在，其组合包列表是无需规范化的字符串数组，且已记录适用的迁移；否则抛出错误，且不重写 manifest。
- CLI 要求根 `cordis.yml` 与随发行版交付的空根完全一致，而不是重写它。
- `boot` 与 `mountRootInclude` 接受 `readOnly`，挂载一个 `write()` 会抛出错误的根 Include。
- 组合中存在 `hmr` 行时，CLI 会禁用它，并跳过用户 patch 监视。
- 在 Windows 上，组合包预设根目录通过 `realpathSync.native` 解析，使路径解析不读取包目录的任何上级目录。

普通启动路径保持不变。进程的文件系统权限由启动器负责；这些检查会拒绝未预置的 profile，但不能替代权限模型。

## Alternatives considered

**仅依赖权限模型。** 被否决，因为第一次被拒绝的写入会在启动后期、部分组合之后以无关的 `ERR_ACCESS_DENIED` 出现，而不是在任何插件挂载之前给出精确的预置错误。

**由启动器修复 profile，然后正常启动。** 被否决，因为普通启动每次仍会尝试同样的写入（包括 Loader 回写），只读 profile 因此永远无法启动。

**使用 CLI 标志而不是环境变量。** 被否决，因为该模式是由启动器拥有的进程状态，而不是用户选项；把它排除在 argv 之外，可使用户看到的启动器标志和应用参数边界保持不变。

**在 Windows 上对所有启动都使用 `realpathSync.native`。** 暂被否决，因为原生调用对映射驱动器和替代驱动器的拼写可能不同，会在受限宿主之外毫无必要地改变普通预设根目录的包含判断结果。

## Consequences

预置宿主必须在启动前用同一安装预置回退链接、迁移和根文件；安装升级后需要重新预置 profile。按设计，该模式下不提供实时重载和 Loader 持久化。测试覆盖：启动模式解析、只读根 Include 的回写拒绝、对缺失、外部和真实目录条目的回退验证、所有被拒绝的 manifest 情形均不重写、已记录的迁移，以及预置模式下的预设根目录解析。离线 Hyper-V 客户机中的打包 rc.7 验收以只读方式启动了预置的读回与对照 profile，profile 文件和会话存储均保持不变。
