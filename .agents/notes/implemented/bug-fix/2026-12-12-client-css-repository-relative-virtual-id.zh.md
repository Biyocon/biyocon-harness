# Agent Note: Name client CSS modules by their repository-relative path

Status: implemented

[English](2026-12-12-client-css-repository-relative-virtual-id.md) | 中文

## Problem

`packages/client/tsdown.client.ts` 中的共享客户端预设通过虚拟模块编译 CSS Modules，该虚拟模块的 id 曾是样式表的绝对路径，即 `\0dsh-css:<absolute path>.mjs`。Rolldown 会把虚拟 id 原样写入打包产物的 `//#region` 注释，因此每个客户端归档都公开了构建它的机器上的检出位置。基于 `36e1966a29` 构建的交付候选在 30 个客户端归档的 76 处 region 注释中带有该路径，其中包括 Windows 用户目录。这些归档因此无法在不同检出之间复现，重新打包候选时还必须手动规范化这些注释。

## Decision

`dsh-css-modules-inline` 插件现在以相对仓库根目录、使用正斜杠的形式书写虚拟 id，即 `\0dsh-css:packages/client/<package>/src/.../X.module.css.mjs`；其 `load` 钩子先把该 id 相对仓库根目录解析回物理路径，再注册监听依赖并读取样式表。前缀以及使 id 避开 tsdown 自身 CSS 管线的 `.mjs` 后缀保持不变，编译出的类名映射、注入的 style 标签和 source map 路径转换也保持不变。位于仓库之外的样式表没有不含位置信息的写法（`../` 路径段，或另一个 Windows 盘符上的绝对路径），因此 `resolveId` 会以指明该文件的错误使构建失败；目前没有任何客户端包导入此类样式表。

## Alternatives considered

**从客户端打包产物中去掉 region 注释。** 被否决，因为这些注释有助于阅读已提供的打包产物，而泄露来自某一个 id，并非来自注释本身。

**在打包时对归档做后处理。** 被否决，因为这只是在构建之后修补症状，使本地构建与打包产物不一致，而且必须了解 id 可能出现的每一个位置。

**使用原始导入说明符作为 id。** 被否决，因为两个包可能以相同的相对说明符导入样式表；id 必须对每个物理文件保持唯一。

**以路径哈希命名仓库之外的样式表。** 被否决，因为该哈希仍随构建位置变化，而且没有任何客户端包导入此类样式表。

## Consequences

从不同检出构建的客户端打包产物带有相同的 region 注释。在 Windows 上重新构建全部 34 个客户端打包产物，得到 72 处 `dsh-css` region，均为仓库相对路径，且没有任何打包产物或 source map 包含检出路径。`scripts/client-bundle-css.spec.ts` 为一个真实样式表固定了仓库相对 id，检查 `load` 仍监听物理文件，并检查仓库之外的样式表会被拒绝；第一个测试在之前的预设下会失败。`client-bundle-purity.spec.ts` 中的监听图测试未经修改即通过。此前可以从仓库之外导入 CSS Module 的构建现在会失败，必须把样式表移入仓库。
