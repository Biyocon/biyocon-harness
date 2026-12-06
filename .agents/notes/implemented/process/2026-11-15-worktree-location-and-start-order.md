# Agent Note: Worktree location and start order

Status: implemented

English | [中文](2026-11-15-worktree-location-and-start-order.zh.md)

## Problem

Multiple worktrees can hold unfinished tasks and pending reviews. A clean Git status only describes local file changes; it does not show whether the task or its review is complete. Starting another task while those remain open expands unfinished work and makes ownership harder to track.

## Decision

Every new worktree is created only under `C:\Users\Biyocon\worktrees`. Work already in progress in existing worktrees is finished before another task or worktree is started. Review state is part of determining whether the work is finished; local cleanliness alone is insufficient.

## Alternatives considered

Creating a fresh worktree for each new task while prior tasks remain open would preserve task isolation but increase unfinished work. Treating clean worktrees as complete would overlook pending reviews and other outstanding outcomes.

## Consequences

New tasks wait for ongoing work in existing worktrees to finish. Finished worktrees may remain on disk; this decision does not authorize deleting them, merging pull requests, or marking reviews ready.
