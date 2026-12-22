---
title: "AI Agent 入门笔记"
date: 2026-12-20
description: "从零理解 AI Agent 的基本组成：模型、工具、记忆与规划。"
tags: ["Agent", "AI"]
---

AI Agent 可以理解为「会自己决定下一步做什么的 AI 程序」。和普通对话模型相比，它会围绕目标循环地观察、思考、行动。

## 基本组成

- **模型**：负责理解与决策
- **工具**：让 Agent 可以搜索、读写文件、调用接口
- **记忆**：保存上下文和中间结果
- **规划**：把大目标拆成可以执行的小步骤

## 一个最简单的循环

```ts
async function runAgent(goal: string) {
  const plan = await think(goal);
  const result = await act(plan);
  return await evaluate(goal, result);
}
```

## 什么时候适合用 Agent

适合步骤不完全固定、需要根据中间结果调整策略的任务。如果流程非常固定，普通的脚本或工作流可能更可靠。
