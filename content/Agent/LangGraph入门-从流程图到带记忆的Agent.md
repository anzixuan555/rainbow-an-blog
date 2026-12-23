# 从零学 LangGraph：把 while 循环画成图，给 Agent 加上记忆

> 上一篇《不靠任何 Agent 框架，100 行 Python 从零实现一个会调工具的 Agent》里，
> 我们手写了一个 while 循环版的 Agent。这一篇我们换一种写法：
> **用 LangGraph 把同样的 Agent 画成流程图**，再加上多轮记忆。
>
> 如果你没接触过 LangGraph，也没关系——本文不从术语出发，而是从"工厂流水线"讲起，
> 一步步带你写出 4 个可运行的文件，每个都能直接跑。

---

## 你将学到什么

- LangGraph 到底是什么：用画流程图的方式写程序
- `State`、节点、边、`START`/`END`、`compile()`、`invoke()` 一次讲清
- 条件边（`add_conditional_edges`）——流程图里的 if/else
- 用 `MessagesState` + 模型节点 + 工具节点 + 回边，重写手写版 Agent 循环
- 用 `checkpointer` + `thread_id` 给图加上多轮记忆，理解不同会话如何隔离

**运行环境**：Python 3.11+，实测版本：

- `langgraph 1.3.6`
- `langchain 1.7.1`
- `langchain-openai 1.8.11`
- 模型：阿里云百炼 Token Plan 的 GLM-5.3（OpenAI 兼容协议）

安装：

```powershell
python -m pip install --no-cache-dir -U langgraph langchain langchain-openai
```

> 这几个包下载约 12 MB、安装后约 42 MB，不包含本地模型权重，模型走远程 API，不需要 GPU。

---

## 一、LangGraph 是什么？

一句话：**LangGraph 就是"用画流程图的方式写程序"的库。**

你平时写 if/else、while 循环；LangGraph 让你把流程画成：

```
入口 → 步骤A → 步骤B → 出口
```

每个"步骤"是一个普通 Python 函数，LangGraph 负责按你画的图依次调用它们、传递数据。
**它本身不是模型，也不会思考**，只是一个"流程图执行器"。

### 用"工厂流水线"来理解

| LangGraph 概念 | 工厂里的东西 | 代码里是什么 |
|---|---|---|
| `State` | 一张在工位间传递的**工单** | 一个 `TypedDict`，比如 `{"text": "...", "steps": 0}` |
| 节点 node | 一个**工位**（一个函数） | `def node_a(state) -> dict` |
| 边 edge | 工位之间的**传送带** | `builder.add_edge("a", "b")` |
| `START` / `END` | 工厂入口 / 出口 | 固定常量 |
| `compile()` | 把流程图**组装好** | `builder.compile()` |
| `invoke()` | **把工单投进去，启动流水线** | `graph.invoke({...})` |
| 条件边 | 分拣员看标签决定去哪个工位 | `add_conditional_edges` |
| checkpointer | 存档员，记住每张工单的历史 | `InMemorySaver` / `SqliteSaver` |

---

## 二、第一个图：直线流水线

新建 `langgraph_step1.py`：

```python
from typing import TypedDict
from langgraph.graph import END, START, StateGraph


# 1) 定义工单格式：图里所有节点共享的数据
class State(TypedDict):
    text: str
    steps: int


# 2) 定义工位（节点）：接收当前工单，返回要修改的字段
def node_a(state: State) -> dict:
    print("  [node_a] 收到:", state)
    return {"text": state["text"] + " -> A", "steps": state["steps"] + 1}


def node_b(state: State) -> dict:
    print("  [node_b] 收到:", state)
    return {"text": state["text"] + " -> B", "steps": state["steps"] + 1}


# 3) 画流程图
builder = StateGraph(State)
builder.add_node("a", node_a)      # 放一个工位，名字叫 "a"
builder.add_node("b", node_b)
builder.add_edge(START, "a")       # 传送带：入口 → a
builder.add_edge("a", "b")         # 传送带：a → b
builder.add_edge("b", END)         # 传送带：b → 出口
graph = builder.compile()          # 组装好


# 4) 启动
result = graph.invoke({"text": "start", "steps": 0})
print("最终 State:", result)
```

运行：

```powershell
python langgraph_step1.py
```

输出：

```
  [node_a] 收到: {'text': 'start', 'steps': 0}
  [node_b] 收到: {'text': 'start -> A', 'steps': 1}
最终 State: {'text': 'start -> A -> B', 'steps': 2}
```

### 执行过程拆解

1. 初始工单 `{"text": "start", "steps": 0}` 从 `START` 进入
2. `node_a` 收到工单，返回修改单 `{"text": "start -> A", "steps": 1}`，LangGraph 合并回工单
3. `node_b` 收到更新后的工单，返回 `{"text": "start -> A -> B", "steps": 2}`
4. 到 `END`，`invoke()` 返回最终工单

> 注意：这里的 `State` 没有 reducer，节点返回的字段会**覆盖**旧值，所以节点自己拼好新值返回。
> 后面用 `MessagesState` 时，消息是**追加**的，因为内置了 `add_messages` reducer。

### 顺手验证一下 LangChain 调模型

在同一个环境里，用 `ChatOpenAI` 调你现有的 GLM-5.3：

```python
from langchain_openai import ChatOpenAI
from config import load_config

cfg = load_config()
llm = ChatOpenAI(
    model=cfg.model,
    base_url=cfg.base_url,
    api_key=cfg.api_key,
    temperature=0,
)
print(llm.invoke("用一句话解释什么是 Agent").content)
```

输出：

```
Agent（智能体）是以大模型为“大脑”，能自主理解目标、拆解任务、调用工具并根据反馈不断调整行动，最终完成任务的智能系统。
```

`config.py` 和 `.env` 沿用上一篇项目里的配置（OpenAI 兼容地址 + API Key）。

---

## 三、条件边：流程图里的 if/else

直线流水线是固定的；但 Agent 需要判断——"有没有工具调用？"决定下一步去哪。
这就用**条件边**。

新建 `langgraph_step2_conditional.py`：

```python
from typing import TypedDict
from langgraph.graph import END, START, StateGraph


class State(TypedDict):
    question: str
    result: str


# 判断工位：只负责打印
def route_node(state: State) -> dict:
    print("  [route] 收到问题:", state["question"])
    return {}


# 分拣规则：返回一个"标签"，LangGraph 根据标签把工单送到对应工位
def decide_next(state: State) -> str:
    if any(ch.isdigit() for ch in state["question"]):
        print("  [decide] 发现数字 -> 标签 math")
        return "math"
    print("  [decide] 没有数字 -> 标签 other")
    return "other"


def calculate_node(state: State) -> dict:
    print("  [calculate] 走数学分支")
    return {"result": "数学分支结果（示例）"}


def answer_node(state: State) -> dict:
    print("  [answer] 走普通回答分支")
    return {"result": "普通回答分支结果（示例）"}


builder = StateGraph(State)
builder.add_node("route", route_node)
builder.add_node("calculate", calculate_node)
builder.add_node("answer", answer_node)
builder.add_edge(START, "route")

# 关键：从 route 出发，用 decide_next 的返回值查表决定下一站
builder.add_conditional_edges(
    "route",
    decide_next,
    {"math": "calculate", "other": "answer"},
)

builder.add_edge("calculate", END)
builder.add_edge("answer", END)
graph = builder.compile()


print("=== 例子 1：有数字的问题 ===")
print("结果:", graph.invoke({"question": "帮我算 1+2", "result": ""}))

print("\n=== 例子 2：没有数字的问题 ===")
print("结果:", graph.invoke({"question": "什么是 HTTP", "result": ""}))
```

运行输出：

```
=== 例子 1：有数字的问题 ===
  [route] 收到问题: 帮我算 1+2
  [decide] 发现数字 -> 标签 math
  [calculate] 走数学分支
结果: {'question': '帮我算 1+2', 'result': '数学分支结果（示例）'}

=== 例子 2：没有数字的问题 ===
  [route] 收到问题: 什么是 HTTP
  [decide] 没有数字 -> 标签 other
  [answer] 走普通回答分支
结果: {'question': '什么是 HTTP', 'result': '普通回答分支结果（示例）'}
```

### 用"分拣员"来理解

```
START → route(判断工位) ──┬─ 标签 math  → calculate 工位 → END
                          └─ 标签 other → answer 工位    → END
```

三件事：

1. `decide_next(state)` 返回一个标签字符串（`"math"` 或 `"other"`），只负责判断
2. `add_conditional_edges("route", decide_next, {"math": "calculate", "other": "answer"})`
   告诉 LangGraph：拿 `decide_next` 的返回值查表，决定去哪个工位
3. 每次只会走其中一个分支，走完就到 `END`

它等价于手写：

```python
if any(ch.isdigit() for ch in question):
    result = calculate_node(state)
else:
    result = answer_node(state)
```

---

## 四、把 Agent 的 while 循环改写成图

回忆手写版 `agent.py` 的逻辑：

```python
if not tool_calls:
    return reply.get("content")   # 没工具调用 → 结束
else:
    执行工具 → 回到模型继续问     # 有工具调用 → 循环
```

翻译成 LangGraph 就是：

```
START → model(模型工位) ──┬─ 有 tool_calls → tools(工具工位) ──┐
                           │                                  │
                           │          （回到 model，形成循环）  │
                           │                                  │
                           └─ 没有 tool_calls → END ←─────────┘
```

新建 `langgraph_agent.py`：

```python
"""LangGraph 版最小 Agent：用图重写 agent.py 的 while 循环。"""

import json

from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI
from langgraph.graph import END, START, MessagesState, StateGraph

from config import load_config
from tools import TOOLS, execute_tool

SYSTEM_PROMPT = "你是一个会用工具的助手。需要算术计算时必须调用 calculate 工具，不要自己心算。获取当前时间必须调用 get_time 工具。用中文简洁回答。"

cfg = load_config()
llm = ChatOpenAI(
    model=cfg.model,
    base_url=cfg.base_url,
    api_key=cfg.api_key,
    temperature=0,
)
llm_with_tools = llm.bind_tools(TOOLS)


# ---------- 节点 1：模型工位 ----------
def call_model(state: MessagesState) -> dict:
    """把 system 提示 + 历史消息发给模型，返回模型的新消息。"""
    messages = [SystemMessage(content=SYSTEM_PROMPT)] + state["messages"]
    reply = llm_with_tools.invoke(messages)
    return {"messages": [reply]}


# ---------- 节点 2：工具工位 ----------
def run_tools(state: MessagesState) -> dict:
    """执行上一条 AIMessage 里的所有 tool_calls，返回 ToolMessage 列表。"""
    last = state["messages"][-1]
    results = []
    for tc in last.tool_calls:
        name = tc["name"]
        args_json = json.dumps(tc["args"], ensure_ascii=False)
        print(f"  -> 调用工具 {name}({args_json})")
        result = execute_tool(name, args_json)
        print(f"  <- 工具返回 {result}")
        results.append(
            ToolMessage(content=result, tool_call_id=tc["id"], name=name)
        )
    return {"messages": results}


# ---------- 条件边：决定模型之后往哪走 ----------
def should_continue(state: MessagesState) -> str:
    last = state["messages"][-1]
    if getattr(last, "tool_calls", None):
        return "tools"       # 有工具调用 -> 去工具工位
    return END               # 没有 -> 结束


def build_graph():
    builder = StateGraph(MessagesState)
    builder.add_node("model", call_model)
    builder.add_node("tools", run_tools)

    builder.add_edge(START, "model")
    builder.add_conditional_edges(
        "model",
        should_continue,
        {"tools": "tools", END: END},
    )
    builder.add_edge("tools", "model")   # 关键：工具执行完回到模型
    return builder.compile()


def ask(graph, question: str) -> str:
    print(f"\n用户问题： {question}")
    result = graph.invoke({"messages": [HumanMessage(content=question)]})
    return result["messages"][-1].content


def main():
    graph = build_graph()
    print("=== 1) 需要工具：算术 ===")
    print("最终回答：", ask(graph, "帮我算一下 (12 + 8) * 3 / 5"))

    print("\n=== 2) 需要工具：时间 ===")
    print("最终回答：", ask(graph, "现在几点了？"))

    print("\n=== 3) 不需要工具 ===")
    print("最终回答：", ask(graph, "用一句话解释什么是 HTTP"))


if __name__ == "__main__":
    main()
```

运行：

```powershell
python langgraph_agent.py
```

输出：

```
=== 1) 需要工具：算术 ===

用户问题： 帮我算一下 (12 + 8) * 3 / 5
  -> 调用工具 calculate({"expression": "(12 + 8) * 3 / 5"})
  <- 工具返回 12
最终回答： (12 + 8) * 3 / 5 = **12**

=== 2) 需要工具：时间 ===

用户问题： 现在几点了？
  -> 调用工具 get_time({})
  <- 工具返回 2026-12-23 13:33:08 +0800
最终回答： 现在是 2026年12月23日 13:33（下午1点33分）。

=== 3) 不需要工具 ===

用户问题： 用一句话解释什么是 HTTP
最终回答： HTTP（超文本传输协议）是一种基于请求-响应模式的应用层协议……
```

### 和手写版 `agent.py` 一一对应

| `agent.py`（手写 while） | `langgraph_agent.py`（图） |
|---|---|
| `messages = [...]` | `MessagesState`，返回的消息会自动**追加**（`add_messages` reducer） |
| `reply = chat(messages, tools=TOOLS)` | `call_model` 节点：`llm_with_tools.invoke(...)` |
| `for tc in tool_calls: execute_tool(...)` | `run_tools` 节点：遍历 `last.tool_calls`，返回 `ToolMessage` |
| `if not tool_calls: return` | `should_continue` 条件边：有 `tool_calls` 去 `tools`，否则去 `END` |
| `for step in range(MAX_STEPS)` 的下一轮 | `tools → model` 这条**回边**，让流程自动回到模型 |
| `MAX_STEPS` 防死循环 | 图的递归上限（LangGraph 默认 `recursion_limit=25`，可调） |

### 新出现的 4 个东西

1. **`MessagesState`**：LangGraph 内置的 State，里面就一个 `messages` 列表，并用 `add_messages` 做 reducer——节点返回的新消息是**追加**而不是覆盖
2. **`AIMessage.tool_calls`**：`llm.bind_tools(TOOLS)` 之后模型返回的消息，`tool_calls` 里的字段是 `name`、`args`（已经是 dict）、`id`
3. **`ToolMessage(content=..., tool_call_id=...)`**：工具结果的规范消息类型，和手写版里 `{"role": "tool", "tool_call_id": ...}` 是同一回事
4. **回边 `builder.add_edge("tools", "model")`**：这是整个图变成 Agent 的关键——工具执行完自动回到模型，形成 while 循环

这里没有手写 while 循环、没有手写消息追加，`graph.invoke(...)` 会按图自动跑到结束。

---

## 五、给图加上记忆：checkpointer + thread_id

上面的图每次 `invoke` 都是独立的，问完就忘。想多轮对话，只需要加两样东西：

1. 编译时传 `checkpointer`（存档员）
2. 调用时传 `config={"configurable": {"thread_id": "..."}}`（会话编号）

新建 `langgraph_agent_memory.py`：

```python
"""LangGraph 阶段 2：给 Agent 图加上记忆（checkpointer + thread_id）。"""

import json

from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, MessagesState, StateGraph

from config import load_config
from tools import TOOLS, execute_tool

SYSTEM_PROMPT = "你是一个会用工具的助手。需要算术计算时必须调用 calculate 工具，不要自己心算。获取当前时间必须调用 get_time 工具。用中文简洁回答。"

cfg = load_config()
llm = ChatOpenAI(
    model=cfg.model,
    base_url=cfg.base_url,
    api_key=cfg.api_key,
    temperature=0,
)
llm_with_tools = llm.bind_tools(TOOLS)


def call_model(state: MessagesState) -> dict:
    messages = [SystemMessage(content=SYSTEM_PROMPT)] + state["messages"]
    reply = llm_with_tools.invoke(messages)
    return {"messages": [reply]}


def run_tools(state: MessagesState) -> dict:
    last = state["messages"][-1]
    results = []
    for tc in last.tool_calls:
        name = tc["name"]
        args_json = json.dumps(tc["args"], ensure_ascii=False)
        print(f"  -> 调用工具 {name}({args_json})")
        result = execute_tool(name, args_json)
        print(f"  <- 工具返回 {result}")
        results.append(ToolMessage(content=result, tool_call_id=tc["id"], name=name))
    return {"messages": results}


def should_continue(state: MessagesState) -> str:
    last = state["messages"][-1]
    if getattr(last, "tool_calls", None):
        return "tools"
    return END


def build_graph(checkpointer):
    builder = StateGraph(MessagesState)
    builder.add_node("model", call_model)
    builder.add_node("tools", run_tools)
    builder.add_edge(START, "model")
    builder.add_conditional_edges(
        "model",
        should_continue,
        {"tools": "tools", END: END},
    )
    builder.add_edge("tools", "model")
    return builder.compile(checkpointer=checkpointer)


def main():
    checkpointer = InMemorySaver()
    graph = build_graph(checkpointer)

    # 会话 1：同一个 thread_id，第二轮能记住第一轮
    config_1 = {"configurable": {"thread_id": "user-1"}}

    print("=== 会话 user-1 第 1 轮 ===")
    r1 = graph.invoke(
        {"messages": [HumanMessage(content="帮我算一下 (12 + 8) * 3 / 5")]},
        config_1,
    )
    print("Agent>", r1["messages"][-1].content)
    print("当前历史消息数:", len(r1["messages"]))

    print("\n=== 会话 user-1 第 2 轮（依赖上一轮结果）===")
    r2 = graph.invoke(
        {"messages": [HumanMessage(content="把刚才的结果再乘以 2")]},
        config_1,
    )
    print("Agent>", r2["messages"][-1].content)
    print("当前历史消息数:", len(r2["messages"]))

    # 会话 2：换一个 thread_id，不共享历史
    config_2 = {"configurable": {"thread_id": "user-2"}}
    print("\n=== 会话 user-2 第 1 轮（全新会话，没有上面的历史）===")
    r3 = graph.invoke(
        {"messages": [HumanMessage(content="把刚才的结果再乘以 2")]},
        config_2,
    )
    print("Agent>", r3["messages"][-1].content)
    print("当前历史消息数:", len(r3["messages"]))

    # 会话 3：回到 config_1（user-1），继续沿用第 1、2 轮的历史
    print("\n=== 会话 user-1 第 3 轮（再次使用 config_1，依赖第 2 轮的结果）===")
    r4 = graph.invoke(
        {"messages": [HumanMessage(content="把刚才的结果再乘以 2")]},
        config_1,
    )
    print("Agent>", r4["messages"][-1].content)
    print("当前历史消息数:", len(r4["messages"]))


if __name__ == "__main__":
    main()
```

运行输出：

```
=== 会话 user-1 第 1 轮 ===
  -> 调用工具 calculate({"expression": "(12 + 8) * 3 / 5"})
  <- 工具返回 12
Agent> (12 + 8) * 3 / 5 = **12**
当前历史消息数: 4

=== 会话 user-1 第 2 轮（依赖上一轮结果）===
  -> 调用工具 calculate({"expression": "12 * 2"})
  <- 工具返回 24
Agent> 12 × 2 = **24**
当前历史消息数: 8

=== 会话 user-2 第 1 轮（全新会话，没有上面的历史）===
Agent> 抱歉，我没有看到之前的计算结果——这是我们对话的开始，之前没有进行过任何计算。

请告诉我您想乘以 2 的数值或算式，我来帮您计算。
当前历史消息数: 2

=== 会话 user-1 第 3 轮（再次使用 config_1，依赖第 2 轮的结果）===
  -> 调用工具 calculate({"expression": "24 * 2"})
  <- 工具返回 48
Agent> 24 × 2 = **48**
当前历史消息数: 12
```

### 这段输出说明了什么

- **`thread_id="user-1"` 的记忆一直在累积**：第 1 轮 12 → 第 2 轮 24 → 第 3 轮 48，历史消息数 `4 → 8 → 12`
- **不同 `thread_id` 互不干扰**：中间用 `user-2` 问同样的问题，它没有上下文，只能回答"没看到之前的计算结果"；再切回 `user-1` 时历史仍然完好
- 消息数为什么是 4 / 8 / 2：
  - 第 1 轮：user(1) + AI tool_calls(1) + ToolMessage(1) + AI 最终回答(1) = **4**
  - 第 2 轮：再追加 4 条 = **8**
  - 新会话：只有 user + AI 回答 = **2**
  - `system` 提示没有存进 `messages`（每次调用时临时拼在开头），所以不算在消息数里

### 和手写版 `agent.py` 对照

| `agent.py`（手写） | `langgraph_agent_memory.py` |
|---|---|
| 外层保留 `messages` 列表 | checkpointer 按 `thread_id` 自动保存 |
| 每次追加 user / assistant / tool 消息 | `add_messages` reducer 自动追加 |
| 进程退出记忆就没了 | `InMemorySaver` 也是进程内；换 `SqliteSaver` 可持久化 |

### 持久化记忆（下一步）

`InMemorySaver` 只存在内存里，进程退出就丢。要跨重启保留，换 `SqliteSaver`：

```powershell
python -m pip install -U langgraph-checkpoint-sqlite
```

```python
from langgraph.checkpoint.sqlite import SqliteSaver

with SqliteSaver.from_conn_string("checkpoints.sqlite") as checkpointer:
    graph = build_graph(checkpointer)
    # 之后用同一个 thread_id，重启进程也能接着聊
```

---

## 六、几个容易混淆的点

1. **普通 `State` vs `MessagesState`**
   - 普通 `State(TypedDict)`：节点返回的字段默认**覆盖**旧值
   - `MessagesState`：内置 `add_messages` reducer，节点返回的消息**追加**到 `messages`
2. **`bind_tools` 后的工具调用格式**
   - 手写版里是 OpenAI 原始格式：`tc["function"]["name"]`、`tc["function"]["arguments"]`（JSON 字符串）
   - LangChain/LangGraph 里是：`tc["name"]`、`tc["args"]`（已经是 dict）、`tc["id"]`
   - 所以 `run_tools` 里要 `json.dumps(tc["args"])` 再传给原来的 `execute_tool`
3. **回边 `tools → model` 就是 while 循环**
   - 没有这条边，图只会调一次工具就结束；有了它才能"工具结果回灌 → 模型继续思考"
4. **递归上限**
   - LangGraph 默认 `recursion_limit=25`，防止无限循环；调用时可以传 `config={"recursion_limit": 10}`


---

## 七、总结

从直线流水线到带记忆的 Agent 图，我们只做了四步：

| 文件 | 学到的内容 |
|---|---|
| `langgraph_step1.py` | `State`、节点、边、`START/END`、`compile()`、`invoke()` |
| `langgraph_step2_conditional.py` | 条件边 `add_conditional_edges` = 流程图里的 if/else |
| `langgraph_agent.py` | `MessagesState` + 模型节点 + 工具节点 + 回边 = Agent 图 |
| `langgraph_agent_memory.py` | `checkpointer` + `thread_id` = 多轮记忆与会话隔离 |

核心认知：**LangGraph 不是魔法，它只是把 while 循环、if/else 和 messages 列表换成了"画图 + 状态"的表达方式**。手写版帮你理解原理，LangGraph 帮你把这套结构标准化，方便后面加持久化、人工审批、子图和多 Agent。


---

## 附录：本文完整源码

### `langgraph_step1.py`

```python
from typing import TypedDict
from langgraph.graph import END, START, StateGraph


class State(TypedDict):
    text: str
    steps: int


def node_a(state: State) -> dict:
    print("  [node_a] 收到:", state)
    return {"text": state["text"] + " -> A", "steps": state["steps"] + 1}


def node_b(state: State) -> dict:
    print("  [node_b] 收到:", state)
    return {"text": state["text"] + " -> B", "steps": state["steps"] + 1}


builder = StateGraph(State)
builder.add_node("a", node_a)
builder.add_node("b", node_b)
builder.add_edge(START, "a")
builder.add_edge("a", "b")
builder.add_edge("b", END)
graph = builder.compile()

result = graph.invoke({"text": "start", "steps": 0})
print("最终 State:", result)
```

### `langgraph_step2_conditional.py`

```python
from typing import TypedDict
from langgraph.graph import END, START, StateGraph


class State(TypedDict):
    question: str
    result: str


def route_node(state: State) -> dict:
    print("  [route] 收到问题:", state["question"])
    return {}


def decide_next(state: State) -> str:
    if any(ch.isdigit() for ch in state["question"]):
        print("  [decide] 发现数字 -> 标签 math")
        return "math"
    print("  [decide] 没有数字 -> 标签 other")
    return "other"


def calculate_node(state: State) -> dict:
    print("  [calculate] 走数学分支")
    return {"result": "数学分支结果（示例）"}


def answer_node(state: State) -> dict:
    print("  [answer] 走普通回答分支")
    return {"result": "普通回答分支结果（示例）"}


builder = StateGraph(State)
builder.add_node("route", route_node)
builder.add_node("calculate", calculate_node)
builder.add_node("answer", answer_node)
builder.add_edge(START, "route")
builder.add_conditional_edges(
    "route",
    decide_next,
    {"math": "calculate", "other": "answer"},
)
builder.add_edge("calculate", END)
builder.add_edge("answer", END)
graph = builder.compile()


print("=== 例子 1：有数字的问题 ===")
print("结果:", graph.invoke({"question": "帮我算 1+2", "result": ""}))

print("\n=== 例子 2：没有数字的问题 ===")
print("结果:", graph.invoke({"question": "什么是 HTTP", "result": ""}))
```

### `langgraph_agent.py`

```python
"""LangGraph 版最小 Agent：用图重写 agent.py 的 while 循环。

图结构：
    START -> model(模型节点) ──┬─ 有 tool_calls -> tools(工具节点) -> 回到 model
                               └─ 没有 tool_calls -> END
"""

import json

from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI
from langgraph.graph import END, START, MessagesState, StateGraph

from config import load_config
from tools import TOOLS, execute_tool

SYSTEM_PROMPT = "你是一个会用工具的助手。需要算术计算时必须调用 calculate 工具，不要自己心算。获取当前时间必须调用 get_time 工具。用中文简洁回答。"

cfg = load_config()
llm = ChatOpenAI(
    model=cfg.model,
    base_url=cfg.base_url,
    api_key=cfg.api_key,
    temperature=0,
)
llm_with_tools = llm.bind_tools(TOOLS)


def call_model(state: MessagesState) -> dict:
    messages = [SystemMessage(content=SYSTEM_PROMPT)] + state["messages"]
    reply = llm_with_tools.invoke(messages)
    return {"messages": [reply]}


def run_tools(state: MessagesState) -> dict:
    last = state["messages"][-1]
    results = []
    for tc in last.tool_calls:
        name = tc["name"]
        args_json = json.dumps(tc["args"], ensure_ascii=False)
        print(f"  -> 调用工具 {name}({args_json})")
        result = execute_tool(name, args_json)
        print(f"  <- 工具返回 {result}")
        results.append(
            ToolMessage(content=result, tool_call_id=tc["id"], name=name)
        )
    return {"messages": results}


def should_continue(state: MessagesState) -> str:
    last = state["messages"][-1]
    if getattr(last, "tool_calls", None):
        return "tools"
    return END


def build_graph():
    builder = StateGraph(MessagesState)
    builder.add_node("model", call_model)
    builder.add_node("tools", run_tools)
    builder.add_edge(START, "model")
    builder.add_conditional_edges(
        "model",
        should_continue,
        {"tools": "tools", END: END},
    )
    builder.add_edge("tools", "model")
    return builder.compile()


def ask(graph, question: str) -> str:
    print(f"\n用户问题： {question}")
    result = graph.invoke({"messages": [HumanMessage(content=question)]})
    return result["messages"][-1].content


def main():
    graph = build_graph()
    print("=== 1) 需要工具：算术 ===")
    print("最终回答：", ask(graph, "帮我算一下 (12 + 8) * 3 / 5"))

    print("\n=== 2) 需要工具：时间 ===")
    print("最终回答：", ask(graph, "现在几点了？"))

    print("\n=== 3) 不需要工具 ===")
    print("最终回答：", ask(graph, "用一句话解释什么是 HTTP"))


if __name__ == "__main__":
    main()
```

### `langgraph_agent_memory.py`

```python
"""LangGraph 阶段 2：给 Agent 图加上记忆（checkpointer + thread_id）。

核心只有两处变化：
  1) builder.compile(checkpointer=InMemorySaver())
  2) invoke 时传 config={"configurable": {"thread_id": "..."}}
同一个 thread_id 共享消息历史；换一个 thread_id 就是全新会话。
"""

import json

from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, MessagesState, StateGraph

from config import load_config
from tools import TOOLS, execute_tool

SYSTEM_PROMPT = "你是一个会用工具的助手。需要算术计算时必须调用 calculate 工具，不要自己心算。获取当前时间必须调用 get_time 工具。用中文简洁回答。"

cfg = load_config()
llm = ChatOpenAI(
    model=cfg.model,
    base_url=cfg.base_url,
    api_key=cfg.api_key,
    temperature=0,
)
llm_with_tools = llm.bind_tools(TOOLS)


def call_model(state: MessagesState) -> dict:
    messages = [SystemMessage(content=SYSTEM_PROMPT)] + state["messages"]
    reply = llm_with_tools.invoke(messages)
    return {"messages": [reply]}


def run_tools(state: MessagesState) -> dict:
    last = state["messages"][-1]
    results = []
    for tc in last.tool_calls:
        name = tc["name"]
        args_json = json.dumps(tc["args"], ensure_ascii=False)
        print(f"  -> 调用工具 {name}({args_json})")
        result = execute_tool(name, args_json)
        print(f"  <- 工具返回 {result}")
        results.append(ToolMessage(content=result, tool_call_id=tc["id"], name=name))
    return {"messages": results}


def should_continue(state: MessagesState) -> str:
    last = state["messages"][-1]
    if getattr(last, "tool_calls", None):
        return "tools"
    return END


def build_graph(checkpointer):
    builder = StateGraph(MessagesState)
    builder.add_node("model", call_model)
    builder.add_node("tools", run_tools)
    builder.add_edge(START, "model")
    builder.add_conditional_edges(
        "model",
        should_continue,
        {"tools": "tools", END: END},
    )
    builder.add_edge("tools", "model")
    return builder.compile(checkpointer=checkpointer)


def main():
    checkpointer = InMemorySaver()
    graph = build_graph(checkpointer)

    config_1 = {"configurable": {"thread_id": "user-1"}}

    print("=== 会话 user-1 第 1 轮 ===")
    r1 = graph.invoke(
        {"messages": [HumanMessage(content="帮我算一下 (12 + 8) * 3 / 5")]},
        config_1,
    )
    print("Agent>", r1["messages"][-1].content)
    print("当前历史消息数:", len(r1["messages"]))

    print("\n=== 会话 user-1 第 2 轮（依赖上一轮结果）===")
    r2 = graph.invoke(
        {"messages": [HumanMessage(content="把刚才的结果再乘以 2")]},
        config_1,
    )
    print("Agent>", r2["messages"][-1].content)
    print("当前历史消息数:", len(r2["messages"]))

    config_2 = {"configurable": {"thread_id": "user-2"}}
    print("\n=== 会话 user-2 第 1 轮（全新会话，没有上面的历史）===")
    r3 = graph.invoke(
        {"messages": [HumanMessage(content="把刚才的结果再乘以 2")]},
        config_2,
    )
    print("Agent>", r3["messages"][-1].content)
    print("当前历史消息数:", len(r3["messages"]))

    print("\n=== 会话 user-1 第 3 轮（再次使用 config_1，依赖第 2 轮的结果）===")
    r4 = graph.invoke(
        {"messages": [HumanMessage(content="把刚才的结果再乘以 2")]},
        config_1,
    )
    print("Agent>", r4["messages"][-1].content)
    print("当前历史消息数:", len(r4["messages"]))


if __name__ == "__main__":
    main()
```

---

*如果这篇对你有帮助，可以对照上一篇《不靠任何 Agent 框架，100 行 Python 从零实现一个会调工具的 Agent》一起看：先手写循环理解原理，再用 LangGraph 把同样的循环画成图。*
