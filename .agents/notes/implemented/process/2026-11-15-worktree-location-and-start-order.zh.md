# Agent Note: worktree 位置与启动顺序

Status: implemented

[English](2026-11-15-worktree-location-and-start-order.md) | 中文

## Problem

多个 worktree 可能包含未完成的任务和待评审的工作。Git 状态干净只说明本地文件没有改动，不能说明任务或评审已完成。在这些工作仍未结束时开始另一项任务，会增加未完成工作并使责任更难追踪。

## Decision

所有新 worktree 只能建在 `C:\Users\Biyocon\worktrees` 下。开始另一项任务或创建另一 worktree 之前，必须完成现有 worktree 中正在进行的工作。判断工作是否完成时必须考虑评审状态；仅凭本地状态干净并不足够。

## Alternatives considered

在旧任务仍未结束时为每项新任务创建新 worktree，虽然能隔离任务，却会增加未完成工作。把干净的 worktree 视为已完成，则会遗漏待评审工作和其他未达成的结果。

## Consequences

新任务必须等现有 worktree 中正在进行的工作完成后才能开始。已完成工作的 worktree 可以保留在磁盘上；本决策不授权删除 worktree、合并 PR 或将评审标记为 ready。
