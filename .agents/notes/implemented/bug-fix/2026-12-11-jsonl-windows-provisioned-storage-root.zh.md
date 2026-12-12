# Agent Note: Anchor Windows JSONL storage at a provisioned root

Status: implemented

[English](2026-12-11-jsonl-windows-provisioned-storage-root.md) | 中文

## Problem

在 Windows 上，JSONL 后端以持久方式创建存储根目录、项目目录和会话目录：它从盘符根目录开始逐级探测每个路径组件，再用 `MoveFileExW(..., MOVEFILE_WRITE_THROUGH)` 发布每个缺失的目录。若宿主在权限模型下运行 Node，且读取权限仅限其自身安装目录，就无法读取盘符根目录。在离线 Windows 客户机中运行的打包 rc.7 验收中，第一次会话写入因此以 `ERR_ACCESS_DENIED` 失败，没有保存任何会话。授予对 `C:\` 的读取权限并不能解决问题：Node 24 把被授权的目录视为对其内容的访问权，进程因此可以列出整个盘符。

## Decision

`session-persistence-jsonl` 接受 `windowsRequireExistingRoot`（默认 `false`，在其他平台上忽略）。在 Windows 上启用后，由受信任的启动器在 Node 启动前创建并验证存储根目录及其上级目录，后端只检查根目录及其下级目录。插件加载时，根目录必须是现有的、可列出的目录，且本身不能是目录链接；缺失的根目录以 `ENOENT` 失败，且不会被创建。实体化使用 `lstat`，拒绝根目录之外的目标，并在创建任何暂存目录之前以 `ENOTDIR` 拒绝根目录处或其下的目录链接。暂存同级目录与 write-through 发布方式保持不变。未启用该选项时，目录创建（包括跟随目录链接）的行为与之前完全相同。

## Alternatives considered

**授予 Node 对盘符根目录的读取权限。** 被否决，因为 Node 的目录授权同时允许列出和读取整个盘符，这会使受限配置失去意义。

**用递归 `mkdir` 创建目录。** 被否决，因为 Node 在 Windows 上不提供父目录 fsync；正是暂存加 `MoveFileExW` 的路径使新目录项具有持久性。

**跟随预置根目录之下的目录链接。** 被否决，因为启动器只验证固定的上级目录链；根目录之下的 junction 可能把会话写入重定向到已验证的目录树之外。

**默认启用该行为。** 被否决，因为普通的首次运行会创建缺失的根目录；要求启动器会破坏所有现有的 Windows 安装。

## Consequences

设置该选项的启动器负责创建根目录并验证其上级目录，且必须在进程启动前完成；缺失的根目录在加载时失败，而不是在第一次写入时失败。根目录内的 junction 会被拒绝用于新的实体化，因此以 junction 创建的项目别名目录仍可读取，但不能接收新会话。`win32.spec.ts` 在所有宿主上覆盖：预置路径、不探测上级目录、缺失的根目录、根目录处及其下的链接、仍会跟随链接的默认路径、根目录之外的目标、根目录验证，以及检查错误的传播。`jsonl.spec.ts` 中的原生 Windows 用例覆盖加载失败、在新后端中持久化并重新加载，以及拒绝 junction。离线 Hyper-V 客户机中的打包 rc.7 验收在 `compression: none` 下通过了分析、重启后读回，以及缺少 Conductor bundle 时的拒绝；该选项尚未在默认的 `zstd` 压缩下验证。
