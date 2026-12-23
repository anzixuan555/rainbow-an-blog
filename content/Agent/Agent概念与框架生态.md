# Agent 概念与框架生态

> 整理日期：2026-12-23

---

## 目录

- [一、什么是 Agent](#一什么是-agent)
  - [1.1 核心定义](#11-核心定义)
  - [1.2 ReAct 循环](#12-react-循环)
  - [1.3 Agent 与普通聊天机器人的区别](#13-agent-与普通聊天机器人的区别)
- [二、通用 Agent 架构](#二通用-agent-架构)
  - [2.1 七个必备组件](#21-七个必备组件)
  - [2.2 分层架构](#22-分层架构)
  - [2.3 常见架构模式](#23-常见架构模式)
  - [2.4 两个关键设计问题](#24-两个关键设计问题)
  - [2.5 最小伪代码](#25-最小伪代码)
- [三、2026 年 Agent 框架生态](#三2026-年-agent-框架生态)
  - [3.1 通用 Agent 框架](#31-通用-agent-框架)
  - [3.2 近年的关键变化](#32-近年的关键变化)
  - [3.3 各框架核心特点速查](#33-各框架核心特点速查)
  - [3.4 编程 Agent 专用 harness / SDK](#34-编程-agent-专用-harness--sdk)
  - [3.5 怎么选框架](#35-怎么选框架)
  - [3.6 现实提醒](#36-现实提醒)

---

# 一、什么是 Agent

## 1.1 核心定义

**Agent 是让 LLM 在「感知 → 推理 → 行动 → 观察」的循环里反复迭代，直到完成目标的系统。**

```
         ┌──────────────────────────────────────┐
         │                                      │
         ▼                                      │
用户目标 → 上下文/记忆 → LLM 推理规划 → 选择并调用工具 → 观察结果
                                      │                  │
                                      └────写入状态/记忆──┘
                                               │
                                        完成?──┤
                                               └─ 否 → 回到推理
```

- **LLM 是大脑**：负责推理、规划、决策下一步做什么
- **工具是手**：让模型能够操作外部世界（读文件、查数据库、跑命令、发请求）
- **循环是核心**：不是一问一答，而是根据观察结果不断调整，直到任务完成或达到终止条件

## 1.2 ReAct 循环

**ReAct = Reason → Act → Observe**，最基础也最常用的 Agent 模式：

1. **Reason（推理）**：LLM 根据目标和当前状态决定下一步
2. **Act（行动）**：调用工具（读文件、查数据库、跑命令、发请求）
3. **Observe（观察）**：把工具结果放回上下文
4. 重复以上步骤，直到满足终止条件或达到步数上限

**终止条件**通常有两种：

- 模型判断任务已完成，不再请求调用工具，直接输出最终回答
- 达到最大步数（如 `MAX_STEPS`），强制停止，防止死循环和 token 无限消耗

> 重要认知：**"要不要用工具、用哪个、用几次"是模型自己决定的**，不是代码写死的。模型判断不需要工具时直接回答就结束——这同样是 Agent 的正常行为，不代表它不是 Agent。

## 1.3 Agent 与普通聊天机器人的区别

| | 普通聊天机器人 | Agent |
|---|---|---|
| 输出 | 只生成文本 | 可以调用工具改变外部世界 |
| 决策 | 你写死流程 | 模型自己决定要不要用工具、用哪个、用几次 |
| 循环 | 一问一答 | 多轮"推理→行动→观察"直到完成 |
| 状态 | 只看当前请求 | 维护对话历史、工具结果、状态 |

---

# 二、通用 Agent 架构

## 2.1 七个必备组件

| 组件 | 作用 | 典型实现 |
|---|---|---|
| **模型（大脑）** | 推理、规划、决策 | Claude / GPT / GLM / 本地开源模型 |
| **指令 / 提示** | 定义角色、规则、可用工具、输出格式 | `system` prompt |
| **工具层（手）** | 让 Agent 能操作外部世界 | Function Calling / MCP / shell |
| **记忆** | 短期 = 上下文窗口；长期 = 跨会话存储 | conversation history / checkpoint / 向量库 |
| **状态管理** | 记录进度、变量、重试次数 | LangGraph 的 State / checkpointer |
| **执行环境** | 文件、浏览器、代码沙箱 | Docker / E2B / 本地工作区 |
| **治理层** | 权限、人工审批、护栏、追踪 | permission mode / `interrupt()` / hooks / LangSmith |

## 2.2 分层架构

```
┌─────────────────────────────────┐
│ 目标层     用户任务 / 上层系统    │
├─────────────────────────────────┤
│ 编排层     LangGraph / Agent SDK │ ← 谁控制循环
├─────────────────────────────────┤
│ 推理层     LLM + 提示 + 规划策略  │
├─────────────────────────────────┤
│ 能力层     工具 / MCP / RAG / 子代理│
├─────────────────────────────────┤
│ 执行层     沙箱 / 文件系统 / 浏览器│
├─────────────────────────────────┤
│ 治理层     权限 / HITL / 追踪 / 审计│
└─────────────────────────────────┘
```

- **编排层**决定谁来控制 Agent 循环：是框架显式定义（LangGraph），还是 harness 内置（Claude Agent SDK）
- **推理层**是模型 + 提示词 + 规划策略
- **能力层**是工具、MCP、RAG、子代理等具体能力
- **执行层**负责安全隔离（沙箱、文件系统、浏览器）
- **治理层**负责权限、人工审批（HITL）、追踪与审计

## 2.3 常见架构模式

| 模式 | 思路 | 适用 |
|---|---|---|
| **ReAct** | 边推理边行动，交替进行 | 通用 Agent，最基础 |
| **Plan-and-Execute** | 先整体规划，再逐步执行 | 复杂长任务 |
| **Reflection** | 执行后自我评审、修正 | 代码生成、写作 |
| **RAG** | 先检索资料再回答 | 基于私有知识问答 |
| **Multi-Agent** | 主管分配任务给专业子代理 | 大规模并行 / 角色分工 |
| **Tool-use / Workflow** | 固定流程里插入 LLM 决策点 | 业务自动化 |

## 2.4 两个关键设计问题

### 问题一：谁来拥有循环？

- **Harness**（如 Claude Agent SDK）：循环是厂商写好的，你配置工具 / hooks，循环内部相对封装
- **Framework**（如 LangGraph）：循环是你用图和状态显式定义的，每一步可见、可控制

### 问题二：状态怎么活下来？

- **短期**：上下文窗口，随对话增长、可能被压缩（compaction）
- **长期**：checkpointer（SQLite / Postgres）或向量库，支持断点续跑、跨会话记忆

## 2.5 最小伪代码

```python
state = {"goal": "...", "history": [], "steps": 0}

while not done and state["steps"] < MAX:
    # 1. 推理
    action = llm.decide(state["goal"], state["history"], tools)

    # 2. 人工审批（可选）
    if needs_approval(action):
        approve = interrupt()   # LangGraph: interrupt() / SDK: PreToolUse hook
        if not approve:
            break

    # 3. 执行
    result = execute(action)    # 沙箱里跑

    # 4. 观察 + 写回状态
    state["history"].append((action, result))
    state["steps"] += 1

    # 5. 判断完成
    done = llm.is_done(state)
```



---

# 三、2026 年 Agent 框架生态

> 以下版本号、Star 数、发布日期均来自 2026-12-20 的公开统计（MarkTechPost、Arcade.dev 等），仅作选型参考。Star 数只反映关注度，不代表质量。

## 3.1 通用 Agent 框架

| 框架 | 定位 | 语言 | 版本 / Star | 许可 |
|---|---|---|---|---|
| **LangGraph** | 生产级状态图、checkpoint、人工审批 | Python / TS | 1.3.5 / 46.5k | MIT |
| **CrewAI** | 角色化多智能体（研究员/写手/审核） | Python | 1.15.54 / 62k | MIT |
| **LlamaIndex** | 数据 / RAG 驱动 | Python | 0.14.26 / 53.3k | MIT |
| **OpenAI Agents SDK** | 极简多智能体 + 沙箱 | Python / TS | 0.28.0 / 31.4k | MIT |
| **smolagents** | 轻量、代码即动作 | Python | 1.26.1 / 30.9k | Apache 2.0 |
| **Mastra** | TypeScript 全栈首选 | TS | 1.91.0 / 30.3k | Apache 2.0（`ee/` 商用） |
| **Google ADK** | Gemini / GCP，有 Java/Kotlin 版 | Py/TS/Go/Java/Kotlin | 2.17.1 / 22.7k | Apache 2.0 |
| **Pydantic AI** | 类型安全的 Python Agent | Python | 2.83.0 / 21.8k | MIT |
| **Microsoft Agent Framework** | .NET / Azure，合并了 SK + AutoGen | Python / .NET | 1.29.0 | MIT |
| **Claude Agent SDK** | Claude Code 同款 agent loop | Python / TS | 0.2.200 / 8.8k | MIT |
| **Strands Agents** | AWS / Bedrock | Python / TS | 1.70.0 / 9.5k | Apache 2.0 |

## 3.2 近年的关键变化

- **AutoGen 已进入维护模式**（最后版本 0.7.5，2025-09-30），微软新项目统一走 Microsoft Agent Framework
- **LangGraph 1.x 已稳定**（2025-10 发布 1.0），是"生产级编排"的默认选择
- **OpenAI Agents SDK 虽然还是 0.x**，但生产使用很广；2026-04 加入原生沙箱 agent（Blaxel、Cloudflare、Daytona、E2B、Modal、Runloop、Vercel）
- **Google ADK 2.0** 在 2026-05 GA（Python），Java 版 2026-12-14 GA，带 graph Workflow Runtime + HITL
- **LangGraph 1.3.x 需要 Python 3.11+**（Python 3.10 只能停留在 1.2.x）
- **Mastra** 1.0 于 2026-01 发布；**Pydantic AI** 2.x 于 2026-06 发布

## 3.3 各框架核心特点速查

- **LangGraph**：显式状态图（nodes/edges/shared state）；`checkpointer` + `interrupt()`；`langchain-mcp-adapters` 接 MCP；最成熟但学习曲线最陡
- **OpenAI Agents SDK**：极简原语（Agents、Tools、Handoffs、Guardrails、Sessions、Tracing）；不绑定 OpenAI，支持 100+ 模型；durable 要配 Temporal
- **Pydantic AI**：端到端类型安全；`capability` 原语；支持 10 种持久化执行引擎；MCP 内建
- **Mastra**：TypeScript 全栈；workflows 图引擎、memory、本地 Studio；注意 `ee/` 目录商用需授权
- **CrewAI**：Crews（角色团队）+ Flows（事件驱动工作流）；业务自动化上手快
- **Google ADK**：Gemini / Google Cloud 最佳路径；有 Java/Kotlin 版；ADK 2.0 换了事件模型
- **Microsoft Agent Framework**：.NET / Azure 首选；合并 Semantic Kernel 与 AutoGen
- **smolagents**：核心 `agents.py` 不到 1000 行；`CodeAgent` 用 Python 代码当动作；内置 `LocalPythonExecutor` **不是安全沙箱**
- **Claude Agent SDK**：Claude Code 同款循环，内置文件 / shell / 权限 / hooks / MCP / 子代理；绑定 Claude 模型；不是通用图编排器
- **Strands Agents**：AWS 生态，模型驱动方式，支持 MCP / A2A

## 3.4 编程 Agent 专用 harness / SDK

| 类别 | 代表 |
|---|---|
| 成品编程 Agent（内置子代理） | Claude Code、OpenAI Codex、OpenCode |
| 多 Agent 工作区（分支隔离 / 并行） | Conductor、Nimbalyst、Orca、Gas Town |
| 可编程编程 Agent 框架 | **OpenHands SDK**、**Deep Agents SDK**（基于 LangChain/LangGraph）、LangGraph |

- **OpenHands SDK**：MIT；Local / Docker / RemoteAPI 三种工作区；可编程确认策略（AlwaysConfirm / NeverConfirm / ConfirmRisky）+ 风险分析器
- **Deep Agents SDK**：LangChain/LangGraph 生态的高层 harness，带规划工具、子代理委派、文件系统后端；目前包元数据标为 Beta
- **Claude Code**：Anthropic 的终端编程 Agent；原生 Windows 不支持其 shell sandbox，需要 WSL2
- **Codex**：OpenAI 的本地 + 云端编程 Agent；子代理继承父会话的沙箱与审批策略
- **OpenCode**：开源（MIT）多模型本地 harness；官方明确说**不做沙箱**，需要自己用 Docker/VM 隔离

## 3.5 怎么选框架

| 需求 | 推荐 |
|---|---|
| 想快速做出编程 Agent | Claude Agent SDK |
| 想用非 Claude 模型（含国产模型）+ 沙箱执行 | OpenAI Agents SDK |
| 想做开源、自托管、可定制工作区 | OpenHands SDK |
| 想学通用编排（长任务、断点续跑、人工审批） | LangGraph |
| 想理解 Agent 最小实现 | smolagents 或直接手写（本笔记的 minDemo） |
| 坚持 JVM 栈 | Google ADK（Java/Kotlin 版），但最佳路径绑 Gemini/GCP；否则补 Python 更划算 |
| 团队在 Azure / .NET | Microsoft Agent Framework |
| 团队在 AWS | Strands Agents |
| 前端 / 全栈 TypeScript | Mastra |

## 3.6 现实提醒

Agent 的质量主要取决于**模型、工具和提示词**，框架主要影响可靠性、控制力和开发速度。简单场景很多团队直接调模型 API 写个 while 循环，不上框架。


