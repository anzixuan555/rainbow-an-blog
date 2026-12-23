# 不靠任何 Agent 框架，100 行 Python 从零实现一个会调工具的 Agent

> 2026 年，Agent 框架层出不穷：LangGraph、Claude Agent SDK、OpenAI Agents SDK、CrewAI……
> 但剥开框架的外壳，一个 Agent 的核心其实只有三样东西：
> **LLM + 工具 + 一个 while 循环。**
>
> 本文不用任何第三方库（连 `openai` SDK 都不用，只用 Python 标准库 `urllib`），
> 带你从零实现一个能自己决定"要不要调工具、调哪个工具"的最小 Agent，
> 并把它跑通、调试、加工具、处理错误、加上多轮记忆。

---

## 你将学到什么

- 调用大模型到底发生了什么：一次 HTTP 请求 + 一段 JSON
- Tool Calling（函数调用）的完整协议：`tools` 说明书、`tool_calls`、`role: tool`
- 为什么说 **Agent = LLM + 工具 + while 循环**
- 如何安全地执行模型生成的表达式（AST 白名单，而不是 `eval`）
- Agent 的终止条件、步数上限、错误处理、多轮记忆


---

## 一、先搞清楚：Agent 的本质是什么

一句话：

> **Agent 是让 LLM 在「感知 → 推理 → 行动 → 观察」的循环里反复迭代，直到完成目标的系统。**

```
         ┌──────────────────────────────────────┐
         │                                      │
         ▼                                      │
用户目标 → 上下文/记忆 → LLM 推理规划 → 选择并调用工具 → 观察结果
                                      │                │
                                      └────写入状态/记忆──┘
                                               │
                                        完成? ──┤
                                               └─ 否 → 回到推理
```

这就是 **ReAct 模式**（Reason → Act → Observe）：

1. **Reason**：LLM 根据目标和当前状态决定下一步
2. **Act**：调用工具（读文件、查数据库、跑命令、发请求）
3. **Observe**：把工具结果放回上下文
4. 重复，直到满足终止条件或达到步数上限

普通聊天机器人只能输出文本；Agent 能**调用工具改变外部世界**，而且**由模型自己决定**要不要用工具、用哪个、用几次。

下面我们分三步把它手写出来。

---

## 二、项目结构

```
minDemo\
├── README.md              # 项目说明
├── .env.example           # 配置模板（含多家模型服务示例）
├── .env                   # 你自己的配置（含 API Key，已被 .gitignore 忽略）
├── .gitignore
├── config.py              # 读取 .env 和环境变量
├── llm.py                 # 第 1 步：调用 LLM（urllib）+ --mock 假模型
├── tools.py               # 第 2 步：工具说明书 + 安全计算器 + get_time
├── step1_chat.py          # 第 1 步可运行脚本：不带工具直接问
├── step2_single_pass.py   # 第 2 步可运行脚本：单轮工具调用
└── agent.py               # 第 3 步：完整 Agent 循环
```

设计原则：**每一步都能单独运行、单独验证**。

```powershell
cd minDemo

# 没有 API Key？加 --mock 用假模型跑通全流程
python step1_chat.py --mock
python step2_single_pass.py --mock
python agent.py --mock

# 有 API Key：真实调用
python agent.py "帮我算一下 (12 + 8) * 3 / 5"
```

`--mock` 只是把 `llm.py` 里联网那段换成假模型，循环逻辑和真实模式完全一样，非常适合离线学习和调试。

---

## 三、环境准备：配置与协议（附一个 404 踩坑）

### 3.1 配置读取

`config.py` 负责读取 `.env` 和环境变量，核心只有几十行：

```python
@dataclass
class Config:
    base_url: str
    model: str
    api_key: str
    mock: bool


def _load_dotenv() -> None:
    """把 .env 里的 KEY=VALUE 读进 os.environ；已存在的环境变量不覆盖。"""
    if not ENV_FILE.is_file():
        return
    for raw in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
```

另外两个小设计：

- `mock_requested()`：命令行任意位置出现 `--mock` 就设置 `LLM_MOCK=1`
- `sys.stdout.reconfigure(encoding="utf-8")`：避免 Windows 下中文输出乱码

### 3.2 `.env` 配置示例

```dotenv
# 任何兼容 OpenAI Chat Completions 协议的服务都可以用：
#   POST {LLM_BASE_URL}/chat/completions

# ---- DeepSeek ----
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
LLM_API_KEY=sk-你的key

# ---- 通义千问 DashScope ----
# LLM_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
# LLM_MODEL=qwen-plus
# LLM_API_KEY=sk-你的key

# ---- OpenAI ----
# LLM_BASE_URL=https://api.openai.com/v1
# LLM_MODEL=gpt-4o-mini
# LLM_API_KEY=sk-你的key

# ---- 阿里云百炼 Token Plan ----
# LLM_BASE_URL=https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1
# LLM_MODEL=glm-5.3
# LLM_API_KEY=你的key
```

### 3.3 踩坑实录：HTTP 404 与协议不匹配

最初我把阿里云百炼 Token Plan 的 **Anthropic 兼容地址** 填进了 `LLM_BASE_URL`：

```
LLM_BASE_URL=https://token-plan.cn-beijing.maas.aliyuncs.com/apps/anthropic
```

运行后得到：

```
调用模型失败： 模型接口返回 HTTP 404:
```

**原因**：`/apps/anthropic` 是 Anthropic 协议地址，提供的是 `/v1/messages`；而我们的代码发的是 `{base}/chat/completions`，这个路由不存在，响应体还是空的，所以 404 后面什么都没有。

**修复**：改用该服务的 OpenAI 兼容地址：

```
https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1
```

**协议匹配速查**：

| 协议 | Base URL 形式 | 请求路径 |
|---|---|---|
| OpenAI 兼容（本文使用） | `.../v1` 或 `.../compatible-mode/v1` | `{base}/chat/completions` |
| Anthropic | `.../apps/anthropic` | `{base}/v1/messages` |

> 注意：这不只是改路径的问题——Anthropic 的消息格式、工具调用格式（`tool_use` / `tool_result`）和 OpenAI（`tool_calls` / `role: tool`）完全不同。

因此我在 `llm.py` 里给 404 加了提示，直接打印实际请求的 URL：

```python
if e.code == 404:
    hint = (
        "\n  提示：请确认 LLM_BASE_URL 是 OpenAI 兼容地址（通常以 /v1 或 /compatible-mode/v1 结尾），"
        "而不是 Anthropic 协议的 /apps/anthropic 地址。"
        f"\n  本代码实际请求的是：{url}"
    )
```

---

## 四、第 1 步：调用 LLM = 发 JSON 收 JSON

### 4.1 请求长什么样

`llm.py` 的 `chat()` 本质就是：

```
POST {LLM_BASE_URL}/chat/completions
Content-Type: application/json
Authorization: Bearer <key>

{
  "model": "glm-5.3",
  "temperature": 0,
  "messages": [
    {"role": "system", "content": "你是一个简洁的助手。"},
    {"role": "user",   "content": "用一句话解释什么是 Agent"}
  ],
  "tools": [...]          // 可选
}
```

返回里取 `data["choices"][0]["message"]`。平时用的 `openai` SDK 只是把这段 HTTP 包了一层。

核心代码（只用标准库）：

```python
url = cfg.base_url.rstrip("/") + "/chat/completions"
payload = {"model": cfg.model, "messages": messages, "temperature": 0}
if tools:
    payload["tools"] = tools

req = urllib.request.Request(
    url,
    data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
    method="POST",
    headers={
        "Content-Type": "application/json",
        "Authorization": "Bearer " + cfg.api_key,
    },
)
with urllib.request.urlopen(req, timeout=120) as resp:
    data = json.loads(resp.read().decode("utf-8"))
return data["choices"][0]["message"]
```

### 4.2 `messages` 的四种 role

| role | 谁产生 | 含义 |
|---|---|---|
| `system` | 我们 | 设定角色、规则、输出要求 |
| `user` | 用户 / 我们 | 用户的问题 |
| `assistant` | 模型 | 模型的回答；需要调工具时带 `tool_calls` |
| `tool` | 我们 | 工具执行结果，必须带 `tool_call_id` |

**要记住的**：`messages` 是一份完整对话历史，每次请求都把整份历史发过去——模型本身没有记忆。

### 4.3 第 1 步运行

```powershell
python step1_chat.py --mock
# 模型回复： （Mock）你好，我是假模型，没联网。

python step1_chat.py "用一句话解释什么是 Agent"
# 模型回复： Agent（智能体）是一种能够自主感知环境、进行推理决策并调用工具执行行动，从而完成给定目标的智能系统。
```

---

## 五、第 2 步：工具调用与安全计算器

### 5.1 工具 = 说明书 + 实现

一个工具由两部分组成：

1. **给模型看的说明书**（JSON Schema：叫什么、干什么、参数是什么）
2. **给程序执行的函数**（真正干活的是你的代码，不是模型）

`tools.py` 里的说明书：

```python
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "calculate",
            "description": "计算一个只包含数字、括号和 + - * / % ** 的算术表达式，返回精确结果。遇到算术题时使用它，不要自己心算。",
            "parameters": {
                "type": "object",
                "properties": {
                    "expression": {
                        "type": "string",
                        "description": "要计算的算术表达式，例如 (12 + 8) * 3 / 5",
                    }
                },
                "required": ["expression"],
            },
        },
    }
]
```

> **经验之谈**：模型看不到你的实现，只能靠 `description` 判断什么时候调、参数怎么填。描述里要写清用途、适用时机、参数含义、返回格式。工具描述写不好，比代码 bug 更致命。

### 5.2 模型返回的 `tool_calls`

给模型 `tools` 后，它的回复可能是：

```json
{
  "role": "assistant",
  "content": null,
  "tool_calls": [{
    "id": "call_xxx",
    "type": "function",
    "function": {"name": "calculate", "arguments": "{\"expression\": \"(12 + 8) * 3 / 5\"}"}
  }]
}
```

注意：

- **模型不会执行工具**，它只会"说要调什么"
- `arguments` 是一个 **JSON 字符串**，需要 `json.loads` 解析
- 一次回复可以包含**多个** `tool_calls`

### 5.3 必须遵守的协议

1. 把这条带 `tool_calls` 的 `assistant` 消息放回 `messages`（必须先放回）
2. 执行工具，得到结果字符串
3. 追加 `{"role": "tool", "tool_call_id": "call_xxx", "content": "12"}`
4. `tool_call_id` 必须和 `tool_calls[].id` 一一对应
5. 再发一次请求，模型看到工具结果后才会给出最终回答

`step2_single_pass.py` 把这一轮流程单独演示出来：

```
问模型 -> 模型说"我要调 calculate" -> 我们执行 -> 把结果发回模型 -> 模型给出答案
```

运行 `python step2_single_pass.py --mock`：

```
1) 模型决定调用工具：
   - calculate {"expression": "(12 + 8) * 3 / 5"}
2) 我们执行工具，得到结果： 12
3) 模型拿到结果后的最终回答： （Mock）调用了工具，得到结果：12。
```

> **这还不是 Agent，只是 Agent 循环里的一轮。把它放进 while 就是 Agent。**

### 5.4 深入：为什么不用 `eval()`？用 AST 写一个安全计算器

表达式来自模型输出，属于不可信输入。`eval("__import__('os').system('...')")` 会直接执行任意代码。

所以我们用 Python 标准库 `ast` 把表达式解析成语法树，再按白名单递归求值。

#### `ast.parse(expression, mode="eval")` 是什么

- `ast` 是 Python 自带的标准库（Abstract Syntax Tree，抽象语法树），不用安装
- `ast.parse(...)` **是标准库里的函数**，作用是把字符串**解析**成一棵树，**不计算结果**
- `mode="eval"` 告诉解析器："这段字只是一个表达式，不是一整段程序语句"

```python
ast.parse("x = 1", mode="eval")   # SyntaxError: invalid syntax
ast.parse("x = 1", mode="exec")   # 正常，返回 Assign 节点
```

#### 语法树长什么样

`ast.parse("(12 + 8) * 3 / 5", mode="eval")` 的 `ast.dump` 输出：

```
Expression(
  body=BinOp(
    left=BinOp(
      left=BinOp(
        left=Constant(value=12),
        op=Add(),
        right=Constant(value=8)),
      op=Mult(),
      right=Constant(value=3)),
    op=Div(),
    right=Constant(value=5)))
```

- `BinOp` = 二元运算（left op right）
- `Constant` = 数字
- 括号不产生节点，只影响树的结构
- 运算优先级由树结构表达：先 `(12+8)`，再 `*3`，最后 `/5`

再拿最简单的 `1 + 2` 验证：

```python
import ast
tree = ast.parse("1 + 2", mode="eval")
tree.body.left.value   # 1
tree.body.right.value  # 2
type(tree.body.op)     # <class 'ast.Add'>
```

**这时还没有算出 3**，只是把"1+2"翻译成了结构。

#### `_eval()` 递归求值

`_eval` 是一个**递归函数 + 白名单**，只认识四类节点：

| 节点类型 | 处理 |
|---|---|
| `ast.Expression` | 继续求它的 `body` |
| `ast.Constant` 且值是 `int`/`float` | 直接返回这个数字（递归出口） |
| `ast.BinOp` 且运算符在白名单里 | 递归求 `left`、`right`，再用 `_BIN_OPS[type(node.op)]` 调用对应运算 |
| `ast.UnaryOp` 且是 `+x` / `-x` | 递归求操作数，取正/取负 |
| **其他任何节点** | `raise ValueError("只支持数字、括号和 + - * / % **")` |

```python
_BIN_OPS = {
    ast.Add: operator.add,      # +
    ast.Sub: operator.sub,      # -
    ast.Mult: operator.mul,     # *
    ast.Div: operator.truediv,  # /
    ast.Mod: operator.mod,      # %
    ast.Pow: operator.pow,      # **
}
_UNARY_OPS = {ast.UAdd: operator.pos, ast.USub: operator.neg}


def _eval(node):
    if isinstance(node, ast.Expression):
        return _eval(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _BIN_OPS:
        left, right = _eval(node.left), _eval(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 100:
            raise ValueError("指数太大")
        return _BIN_OPS[type(node.op)](left, right)
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_eval(node.operand))
    raise ValueError("只支持数字、括号和 + - * / % **")


def calculate(expression: str) -> str:
    value = _eval(ast.parse(expression, mode="eval"))
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value)
```

求值顺序（`(12 + 8) * 3 / 5`）：

```
_eval(整棵树)
  → 12 + 8 = 20
  → 20 * 3 = 60
  → 60 / 5 = 12.0
  → is_integer() → int(12.0) = 12
  → str(12) → "12"
```

#### 安全设计

- 只认数字、四则运算、括号、`%`、`**`；不认函数调用、变量名、属性访问、导入语句
- `__import__(1)` 会抛 `ValueError`，被 `execute_tool` 捕获后返回 `"计算失败：只支持数字、括号和 + - * / % **"`
- `abs(right) > 100` 的指数限制，防止 `9**9**9` 这种让程序卡死/吃光内存的表达式

**对比记忆**：

```python
eval("1 + 2")                # → 3，直接执行并返回结果
ast.parse("1 + 2", "eval")  # → 一棵树，不执行任何东西
```

一句话：**`ast.parse` 是标准库负责"把字符串变成结构"，`_eval` 是我们自己写的负责"按结构算数"。**

---

## 六、第 3 步：while 循环就是 Agent

### 6.1 核心代码（`agent.py`）

```python
MAX_STEPS = 10
SYSTEM_PROMPT = "你是一个会用工具的助手。需要算术计算时必须调用 calculate 工具，不要自己心算。获取当前时间必须调用 get_time 工具。用中文简洁回答。"


def run_agent(question: str) -> str:
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": question},
    ]

    for step in range(1, MAX_STEPS + 1):
        print(f"\n[第 {step} 轮] 把 {len(messages)} 条消息发给模型...")
        reply = chat(messages, tools=TOOLS)
        tool_calls = reply.get("tool_calls") or []

        if not tool_calls:
            # 模型不再要求调工具 -> 这就是最终答案
            return reply.get("content") or ""

        # 模型想调工具：先把它的"调用意图"放回对话历史，再逐个执行
        messages.append({
            "role": "assistant",
            "content": reply.get("content") or "",
            "tool_calls": tool_calls,
        })
        for tc in tool_calls:
            name = tc["function"]["name"]
            arguments = tc["function"]["arguments"]
            print(f"  -> 模型要调用 {name}({arguments})")
            result = execute_tool(name, arguments)
            print(f"  <- 工具返回 {result}")
            messages.append({
                "role": "tool",
                "tool_call_id": tc["id"],
                "content": result,
            })

    return f"达到最大步数 {MAX_STEPS}，停止（防止死循环）。"
```

### 6.2 四个关键点

1. **终止条件**：模型不再返回 `tool_calls` → 它的 `content` 就是最终答案，立刻 `return`
2. **意图回填**：把带 `tool_calls` 的 assistant 消息追加回 `messages`（协议要求）
3. **结果回灌**：每个工具结果以 `role: tool` + 对应 `tool_call_id` 追加回 `messages`
4. **防死循环**：超过 `MAX_STEPS` 强停，避免模型反复调工具/工具一直报错导致无限消耗 token

### 6.3 真实运行日志

```
用户问题： 帮我算一下 (12 + 8) * 3 / 5

[第 1 轮] 把 2 条消息发给模型...
  -> 模型要调用 calculate({"expression": "(12 + 8) * 3 / 5"})
  <- 工具返回 12

[第 2 轮] 把 4 条消息发给模型...

最终回答： (12 + 8) * 3 / 5 = **12**
```

消息数量变化：`2`（system + user）→ 追加 assistant(tool_calls) 和 tool 后变 `4` → 第 2 轮模型直接回答。

一次问两件事时，模型还会在同一轮里返回多个 `tool_calls`：

```
用户问题： 计算 (3+5)*2，然后告诉我现在几点

[第 1 轮] 把 2 条消息发给模型...
  -> 模型要调用 calculate({"expression": "(3+5)*2"})
  <- 工具返回 16
  -> 模型要调用 get_time({})
  <- 工具返回 2026-12-21 15:19:51 +0800

[第 2 轮] 把 5 条消息发给模型...

最终回答： 计算结果：(3+5)*2 = **16**
         当前时间：**2026年12月21日 15:19:51**（下午3点19分）
```

`for tc in tool_calls` 循环逐个执行、逐个追加 `tool` 消息，最后只发一次请求就拿到综合回答。

---

## 七、调试与踩坑记录

### 7.1 把 `MAX_STEPS` 改成 1 会发生什么？

把 `MAX_STEPS` 改成 1，再问"计算 (3+5)*2，然后告诉我现在几点"：

```
[第 1 轮] 把 2 条消息发给模型...
  -> 模型要调用 calculate({"expression": "(3+5)*2"})
  <- 工具返回 16
  -> 模型要调用 get_time({})
  <- 工具返回 2026-12-21 15:27:52 +0800

最终回答： 达到最大步数 1，停止（防止死循环）
```

**这正确吗？正确，完全符合设计。** 关键点：

- **`MAX_STEPS` 数的是"调用模型的轮数"，不是"工具调用的个数"**
- 这一轮里模型一次返回了 2 个 `tool_calls`，仍然只算 **1 步**
- `for step in range(1, MAX_STEPS + 1)` 只循环 1 次；循环体执行完工具后 `for` 就结束了，**没有机会进行第 2 轮**让模型看到工具结果并组织最终回答

**对照实验**：

| 条件 | 结果 |
|---|---|
| `MAX_STEPS=1` + 不需要工具的问题（"用一句话解释什么是 HTTP"） | 第 1 轮模型直接回答、无 `tool_calls` → 正常结束 |
| `MAX_STEPS=2` + "计算 (3+5)*2，然后告诉我现在几点" | 第 1 轮调两个工具，第 2 轮给出综合回答 → 正常完成 |

**三个结论**：

1. 一次"模型调用"消耗一步，不管这一步调用了几个工具
2. 工具调用会额外消耗步数：要调工具的问题至少需要 2 步
3. 步数上限是保险丝，防止死循环

### 7.2 为什么"用一句话解释什么是 HTTP"一轮就结束？

```python
tool_calls = reply.get("tool_calls") or []

if not tool_calls:
    # 模型不再要求调工具 -> 这就是最终答案
    return reply.get("content") or ""
```

模型判断这个问题不需要任何工具，直接返回回答，没有 `tool_calls` → 立刻 `return`。

| 问题 | 模型的决定 | 轮数 |
|---|---|---|
| 用一句话解释什么是 HTTP | 直接回答，不调工具 | 1 轮 |
| 帮我算 (12+8)*3/5 | 调 `calculate` → 拿到结果 → 再作答 | 2 轮 |
| 现在几点了 | 调 `get_time` → 拿到结果 → 再作答 | 2 轮 |
| 算 (3+5)*2 然后告诉我几点 | 一轮里同时调两个工具 → 第 2 轮综合回答 | 2 轮 |

**关键认知**：要不要用工具、用几次、用哪个，是**模型自己决定的**，不是代码写死的。一轮结束不代表它不是 Agent——**知道什么时候不需要用工具，正是 Agent 的正常行为**。

### 7.3 工具出错怎么办？——错误也是"观测"

运行 `python step2_single_pass.py "1 + 2 / 0"`：

```
1) 模型决定调用工具：
   - calculate {"expression": "1 + 2 / 0"}
2) 我们执行工具，得到结果： 计算失败：division by zero
3) 模型拿到结果后的最终回答： 计算失败了：**除以零错误（division by zero）**。

在数学中，除以零是没有定义的运算，所以 `1 + 2 / 0` 无法得出有效结果：
...
```

过程：

1. 模型调用 `calculate({"expression": "1 + 2 / 0"})`
2. `calculate` → `_eval` 执行 `operator.truediv(2, 0)`，Python 抛出 `ZeroDivisionError: division by zero`
3. `execute_tool` 里的 `except Exception as e` 接住，返回 `"计算失败：division by zero"`
4. 作为 `{"role": "tool", "tool_call_id": "...", "content": "计算失败：division by zero"}` 追加进 `messages`
5. 模型看到工具结果，理解到"除以零失败"，给出解释和替代建议

**为什么这样设计**：

- 不捕获异常 → 程序直接抛 traceback 挂掉，用户只看到报错
- 捕获但不告诉模型 → 模型不知道发生了什么，可能继续瞎编结果
- 把错误作为工具结果返回 → 模型有机会**自己决定下一步**：解释原因、建议换表达式、或重试

---

## 八、进阶：多轮记忆 = 保留消息历史

LLM 本身是**无状态**的：每次请求它都只看这次发过去的 `messages`，不记得上一次请求。所谓"记住前面聊过什么"，本质就是**你把整段对话历史每次都重新发一遍**。

当前 `agent.py` 每次调用都新建 `messages = [system, user]`，两次问题之间互不知道。改成多轮，就是把这个 `messages` 提到外面、整个会话只创建一次。

### 参考改造

```python
def run_agent(messages):
    """messages 由外部传入并跨问题保留。"""
    for step in range(1, MAX_STEPS + 1):
        reply = chat(messages, tools=TOOLS)
        tool_calls = reply.get("tool_calls") or []
        if not tool_calls:
            answer = reply.get("content") or ""
            messages.append({"role": "assistant", "content": answer})   # 关键：最终回答也追加
            return answer
        messages.append({
            "role": "assistant",
            "content": reply.get("content") or "",
            "tool_calls": tool_calls,
        })
        for tc in tool_calls:
            result = execute_tool(tc["function"]["name"], tc["function"]["arguments"])
            messages.append({
                "role": "tool",
                "tool_call_id": tc["id"],
                "content": result,
            })
    return f"达到最大步数 {MAX_STEPS}，停止（防止死循环）。"


def main():
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    while True:
        question = input("你> ").strip()
        if question in ("exit", "quit", "q"):
            break
        if not question:
            continue
        messages.append({"role": "user", "content": question})
        print("Agent>", run_agent(messages))
```

**容易漏的点**：最终回答也要追加回 `messages`（模型返回 `content`、没有 `tool_calls` 的那条 assistant 消息），否则下一轮模型不知道自己上一轮答了什么。

**效果**：

```
你> 帮我算 (12+8)*3/5
Agent> 12
你> 再乘以 2 呢？
Agent> 24
```

第二句"再乘以 2"能理解，是因为第 2 次请求时历史里带着第一轮的问答。

### 分清几种"记忆"

| 类型 | 做法 | 特点 |
|---|---|---|
| **会话内短期记忆** | 保留 `messages` 数组并重发 | 最简单、最常用；进程退出就没了；受上下文窗口限制 |
| **持久化记忆** | 把对话存 DB/SQLite，下次启动加载 | 跨进程/重启仍存在 |
| **长期记忆** | 把重要信息提取存向量库/知识库，需要时检索后塞进 prompt | 跨很多会话、容量大；需要检索和筛选 |
| **上下文压缩** | 历史过长时总结/截断旧消息 | 短期记忆的配套手段，否则 token 越滚越多 |

"记忆 = 消息历史"是理解后面所有记忆机制的地基。LangGraph 里的 checkpointer + `thread_id` 本质也就是替你把这份 `messages` 存到 SQLite/Postgres 里而已。

**两点提醒**：

1. 多轮之后历史越来越长，每次请求都要把全部历史发给模型，token 成本和延迟会增加
2. 工具调用相关的 `assistant(tool_calls)` 和 `tool` 消息也在历史里，同样会累积——这没问题，是协议的一部分

---

## 九、常见问题 FAQ

**Q1：报 `模型接口返回 HTTP 404:`**
`LLM_BASE_URL` 与协议不匹配。代码请求 `{base}/chat/completions`，所以必须是 OpenAI 兼容地址（`.../v1` 或 `.../compatible-mode/v1`），不能用 Anthropic 的 `/apps/anthropic`。

**Q2：终端中文乱码**
`config.py` 已加 `sys.stdout.reconfigure(encoding="utf-8", errors="replace")`；旧终端可先执行 `chcp 65001` 或使用 Windows Terminal。

**Q3：没有 API Key 怎么跑？**
加 `--mock`，走假模型，不联网。

**Q4：为什么模型不调用工具？**
检查三处：① `SYSTEM_PROMPT` 是否明确要求；② 工具 `description` 是否写清触发场景；③ 传入的 `tools` 是否非空。

**Q5：为什么模型调用了工具还要多一轮才回答？**
工具调用那一轮模型返回的是 `tool_calls`，还没有最终答案；把结果作为 `tool` 消息发回去后，模型下一轮才能基于结果组织回答。所以需要工具的问题至少 2 轮。

**Q6：`MAX_STEPS` 是限制工具调用次数吗？**
不是。它限制的是**调用模型的轮数**；一轮里模型可以返回多个 `tool_calls`，都只算 1 步。

**Q7：为什么工具出错不让程序抛异常？**
把错误字符串作为工具结果交还模型，模型可以解释/建议/重试；生产环境要避免把原始异常细节泄露给模型。

**Q8：为什么不能直接用 `eval()` 算表达式？**
模型输出属于不可信输入，`eval` 会执行任意代码。用 `ast.parse` + 白名单递归求值，只认数字和基本运算符。

**Q9：怎么添加第三个工具？**
在 `tools.py` 的 `TOOLS` 里加一个 `{"type": "function", "function": {...}}`（name / description / parameters），在 `execute_tool` 里加对应分支。`agent.py` 自动生效。

**Q10：API Key 放哪里安全？**
放 `.env`，`.gitignore` 已忽略它；不要把 key 写进代码或提交到 git。环境变量优先级高于 `.env`。

---

## 十、总结

回到开头那句话：**Agent = LLM + 工具 + while 循环**。

我们亲手验证了每个环节：

| 环节 | 核心要点 |
|---|---|
| 调用 LLM | POST `/chat/completions`，发 `messages` JSON，取 `choices[0].message` |
| 定义工具 | JSON Schema 说明书 + 你自己的执行函数；描述写清触发场景 |
| 工具调用协议 | assistant 带 `tool_calls` 回填 → 执行 → `role: tool` + `tool_call_id` 回灌 → 再请求 |
| Agent 循环 | 无 `tool_calls` 即终止；有则执行工具继续；`MAX_STEPS` 防死循环 |
| 安全 | 不对模型输出 `eval`，用 AST 白名单；生产环境注意异常信息脱敏 |
| 容错 | 工具错误作为 observation 交还模型；步数上限兜底 |
| 记忆 | 保留 `messages` 并每轮重发；记得把最终 assistant 回答也追加进去 |

用几十行标准库代码就能跑通这些，再回头看 LangGraph、Claude Agent SDK 这些框架，就不会觉得神秘了——它们无非是在这个循环外面加上了状态持久化、分支、重试、人工审批、子代理和可观测性。

**下一步可以做什么？**

1. 把 `agent.py` 改成交互式多轮，体会"记忆 = 消息历史"
2. 用 LangGraph 重写这个循环：

| 手写 minDemo | LangGraph |
|---|---|
| `messages` 列表 | `State`（如 `MessagesState`） |
| `for step in range(MAX_STEPS)` | 图节点 + 条件边 + recursion limit |
| `chat(messages, tools)` | 模型节点（绑定 tools） |
| `if not tool_calls: return` | 条件边：有 `tool_calls` → 工具节点；否则 → `END` |
| `for tc in tool_calls: execute_tool` | `ToolNode` |
| 把 assistant/tool 消息追加回 `messages` | `add_messages` reducer |
| 跨轮记忆（内存 list） | `checkpointer` + `thread_id` |
| 人工确认 | `interrupt()` + `Command(resume=...)` |

3. 加第三个工具（如 `word_count`）
4. 接 MCP、沙箱执行、长期记忆、可观测性

---

## 附录：完整源码

### `config.py`

```python
"""配置读取：.env 文件 + 环境变量（标准库实现，不依赖第三方包）。"""

import os
import sys
from dataclasses import dataclass
from pathlib import Path

ENV_FILE = Path(__file__).with_name(".env")

# 让中文输出在管道/重定向场景下也统一用 UTF-8（Windows 下默认可能是 GBK）
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


@dataclass
class Config:
    base_url: str
    model: str
    api_key: str
    mock: bool


def _load_dotenv() -> None:
    """把 .env 里的 KEY=VALUE 读进 os.environ；已存在的环境变量不覆盖（环境变量优先）。"""
    if not ENV_FILE.is_file():
        return
    for raw in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def mock_requested() -> bool:
    """支持在命令行任意位置加 --mock：不联网，用假模型跑通流程。"""
    if "--mock" in sys.argv:
        os.environ["LLM_MOCK"] = "1"
    return os.environ.get("LLM_MOCK") == "1"


def load_config() -> Config:
    _load_dotenv()
    mock = mock_requested()
    base_url = os.environ.get("LLM_BASE_URL", "https://api.deepseek.com/v1")
    model = os.environ.get("LLM_MODEL", "deepseek-chat")
    api_key = os.environ.get("LLM_API_KEY", "")
    if not mock and not api_key:
        raise SystemExit(
            "没有找到 LLM_API_KEY。\n"
            "  方式一：把同目录的 .env.example 复制成 .env，填入你的 key；\n"
            "  方式二：先加 --mock 用假模型跑通流程（不需要 key）。\n"
            "  也可以直接在环境变量里设置 LLM_API_KEY。"
        )
    return Config(base_url=base_url, model=model, api_key=api_key, mock=mock)
```

### `llm.py`

```python
"""第 1 步：调用大模型。

只用 Python 标准库 urllib 发 POST 到 OpenAI 兼容的 /chat/completions 接口，
目的就是让你看清：所谓"调用 LLM"本质上就是发一段 JSON、收一段 JSON。
"""

import json
import re
import urllib.error
import urllib.request

from config import load_config


class LLMError(RuntimeError):
    pass


def chat(messages, tools=None):
    """发送对话历史，返回模型的下一条消息（dict）。

    messages: [{"role": "system"|"user"|"assistant"|"tool", "content": ...}, ...]
    tools:    工具说明书列表（OpenAI function calling 格式），可为 None
    返回:     {"role": "assistant", "content": "...", "tool_calls": [...]?}
    """
    cfg = load_config()
    if cfg.mock:
        return _mock_chat(messages, tools)

    url = cfg.base_url.rstrip("/") + "/chat/completions"
    payload = {
        "model": cfg.model,
        "messages": messages,
        "temperature": 0,
    }
    if tools:
        payload["tools"] = tools

    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + cfg.api_key,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")
        hint = ""
        if e.code == 404:
            hint = (
                "\n  提示：请确认 LLM_BASE_URL 是 OpenAI 兼容地址（通常以 /v1 或 /compatible-mode/v1 结尾），"
                "而不是 Anthropic 协议的 /apps/anthropic 地址。"
                f"\n  本代码实际请求的是：{url}"
            )
        raise LLMError(f"模型接口返回 HTTP {e.code}: {detail[:500]}{hint}") from None
    except urllib.error.URLError as e:
        raise LLMError(f"网络错误，连不上 {url}: {e.reason}") from None

    return data["choices"][0]["message"]


# ---------- 以下是 --mock 用的假模型：不联网，模拟"先调工具、再作答" ----------

def _mock_chat(messages, tools):
    last = messages[-1]
    if last.get("role") == "tool":
        return {
            "role": "assistant",
            "content": f"（Mock）调用了工具，得到结果：{last['content']}。",
        }
    if tools:
        text = ""
        for m in reversed(messages):
            if m.get("role") == "user":
                text = m.get("content") or ""
                break
        if any(k in text.lower() for k in ("几点", "时间", "日期", "time")):
            return {
                "role": "assistant",
                "content": None,
                "tool_calls": [{
                    "id": "mock_call_002",
                    "type": "function",
                    "function": {"name": "get_time", "arguments": "{}"},
                }],
            }
        match = re.search(r"[(0-9][0-9+\-*/().\s]*", text)
        expr = match.group(0).strip() if match else "(12 + 8) * 3"
        return {
            "role": "assistant",
            "content": None,
            "tool_calls": [{
                "id": "mock_call_001",
                "type": "function",
                "function": {
                    "name": "calculate",
                    "arguments": json.dumps({"expression": expr}),
                },
            }],
        }
    return {"role": "assistant", "content": "（Mock）你好，我是假模型，没联网。"}
```

### `tools.py`

```python
"""第 2 步：定义工具。

一个工具 = 1) 给模型看的说明书（JSON Schema：叫什么、干什么、参数是什么）
         + 2) 给程序执行的函数（真正干活的是你的代码，不是模型）
"""

import ast
import json
import operator
from datetime import datetime

# 1) 工具说明书：会原样发给模型，模型靠它决定"要不要调、传什么参数"
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "calculate",
            "description": "计算一个只包含数字、括号和 + - * / % ** 的算术表达式，返回精确结果。遇到算术题时使用它，不要自己心算。",
            "parameters": {
                "type": "object",
                "properties": {
                    "expression": {
                        "type": "string",
                        "description": "要计算的算术表达式，例如 (12 + 8) * 3 / 5",
                    }
                },
                "required": ["expression"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_time",
            "description": "获取本机当前的日期和时间（本地时区）。当用户询问现在几点、今天日期或当前时间时调用。返回格式：YYYY-MM-DD HH:MM:SS +0800。",
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    }
]

# 2) 工具实现：用 ast 白名单求值，绝不对模型输出直接 eval()
_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY_OPS = {ast.UAdd: operator.pos, ast.USub: operator.neg}


def _eval(node):
    if isinstance(node, ast.Expression):
        return _eval(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _BIN_OPS:
        left, right = _eval(node.left), _eval(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 100:
            raise ValueError("指数太大")
        return _BIN_OPS[type(node.op)](left, right)
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_eval(node.operand))
    raise ValueError("只支持数字、括号和 + - * / % **")


def calculate(expression: str) -> str:
    value = _eval(ast.parse(expression, mode="eval"))
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value)


def get_time() -> str:
    """返回本机当前本地时间，附带时区偏移（如 +0800），避免模型猜时区。"""
    return datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %z")


def execute_tool(name: str, arguments_json: str) -> str:
    """执行模型指定的工具，返回结果字符串（出错也返回错误文本，让模型知道发生了什么）。"""
    try:
        args = json.loads(arguments_json or "{}")
    except json.JSONDecodeError as e:
        return f"工具参数不是合法 JSON：{e}"
    if name == "calculate":
        try:
            return calculate(str(args.get("expression", "")))
        except Exception as e:
            return f"计算失败：{e}"
    if name == "get_time":
        return get_time()
    return f"未知工具：{name}"
```

### `agent.py`

```python
"""第 3 步：最小 Agent —— LLM + 1 个工具 + while 循环。

运行：
    python agent.py --mock
    python agent.py "帮我算一下 (12 + 8) * 3 / 5"
    python agent.py "1+1 等于几？再用一句话解释为什么"

整个 Agent 的核心就是 run_agent() 里那个 for 循环：
  1. 把当前对话历史发给模型
  2. 模型若返回 tool_calls -> 执行工具 -> 把结果追加回历史 -> 下一轮
  3. 模型若不返回 tool_calls -> 它的 content 就是最终回答 -> 结束
  4. 超出 MAX_STEPS 强停，防止死循环
"""

import sys

from llm import LLMError, chat
from tools import TOOLS, execute_tool

MAX_STEPS = 10
SYSTEM_PROMPT = "你是一个会用工具的助手。需要算术计算时必须调用 calculate 工具，不要自己心算。获取当前时间必须调用 get_time 工具。用中文简洁回答。"


def run_agent(question: str) -> str:
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": question},
    ]

    for step in range(1, MAX_STEPS + 1):
        print(f"\n[第 {step} 轮] 把 {len(messages)} 条消息发给模型...")
        reply = chat(messages, tools=TOOLS)
        tool_calls = reply.get("tool_calls") or []

        if not tool_calls:
            # 模型不再要求调工具 -> 这就是最终答案
            return reply.get("content") or ""

        # 模型想调工具：先把它的"调用意图"放回对话历史，再逐个执行
        messages.append({
            "role": "assistant",
            "content": reply.get("content") or "",
            "tool_calls": tool_calls,
        })
        for tc in tool_calls:
            name = tc["function"]["name"]
            arguments = tc["function"]["arguments"]
            print(f"  -> 模型要调用 {name}({arguments})")
            result = execute_tool(name, arguments)
            print(f"  <- 工具返回 {result}")
            messages.append({
                "role": "tool",
                "tool_call_id": tc["id"],
                "content": result,
            })

    return f"达到最大步数 {MAX_STEPS}，停止（防止死循环）。"


def main():
    args = [a for a in sys.argv[1:] if a != "--mock"]
    question = " ".join(args) or "帮我算一下 (12 + 8) * 3 / 5"
    print("用户问题：", question)
    try:
        answer = run_agent(question)
    except LLMError as e:
        print("调用模型失败：", e)
        sys.exit(1)
    print("\n最终回答：", answer)


if __name__ == "__main__":
    main()
```

### `step1_chat.py`

```python
"""第 1 步动手：不带任何工具，直接问模型一个问题。

运行：
    python step1_chat.py --mock
    python step1_chat.py "用一句话解释什么是 Agent"
"""

import sys

from llm import chat


def main():
    question = " ".join(a for a in sys.argv[1:] if a != "--mock") or "用一句话解释什么是 Agent"
    messages = [
        {"role": "system", "content": "你是一个简洁的助手。"},
        {"role": "user", "content": question},
    ]
    reply = chat(messages)
    print("模型回复：", reply.get("content"))


if __name__ == "__main__":
    main()
```

### `step2_single_pass.py`

```python
"""第 2 步动手：执行一个"单轮"工具调用。

流程只走一次：问模型 -> 模型说"我要调 calculate" -> 我们执行 -> 把结果发回模型 -> 模型给出答案。
注意：这还不是 Agent，只是 Agent 循环里的一轮。把它放进 while 就是 Agent。
"""

import sys

from llm import chat
from tools import TOOLS, execute_tool


def main():
    question = " ".join(a for a in sys.argv[1:] if a != "--mock") or "帮我算一下 (12 + 8) * 3 / 5"
    messages = [
        {"role": "system", "content": "你是一个会用工具的助手。需要算术计算时调用 calculate 工具。需要获取当前时间调用 get_time 工具"},
        {"role": "user", "content": question},
    ]

    first = chat(messages, tools=TOOLS)
    tool_calls = first.get("tool_calls")
    if not tool_calls:
        print("模型没有调用工具，直接回答：", first.get("content"))
        return

    print("1) 模型决定调用工具：")
    for tc in tool_calls:
        print("   -", tc["function"]["name"], tc["function"]["arguments"])

    # 把"模型的调用意图"放回对话历史，这是协议要求
    messages.append({
        "role": "assistant",
        "content": first.get("content") or "",
        "tool_calls": tool_calls,
    })

    for tc in tool_calls:
        result = execute_tool(tc["function"]["name"], tc["function"]["arguments"])
        print("2) 我们执行工具，得到结果：", result)
        # 把工具结果以 role=tool 的消息交还给模型
        messages.append({"role": "tool", "tool_call_id": tc["id"], "content": result})

    final = chat(messages, tools=TOOLS)
    print("3) 模型拿到结果后的最终回答：", final.get("content"))


if __name__ == "__main__":
    main()
```

---

*如果你也在学 Agent，希望这篇从零实现能帮你把"框架魔法"还原成几段能看懂的代码。*
