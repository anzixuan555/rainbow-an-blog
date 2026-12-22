# Rainbow An 新博客设计方案（Astro 重写版）

日期：2026-12-22
状态：已与用户确认

## 1. 目标

在全新 GitHub 仓库 `anzixuan555/rainbow-an-blog` 中重写个人博客网站：

- 参考 `https://github.com/nuonuo-888/portfolio` 的暗色极简视觉气质，但不复制其代码
- 视觉配色改为**暗色 + 青蓝强调色**
- 所有博客文档放在一个根目录 `content/` 下，按分类文件夹组织；把 `.md` 文档放进对应文件夹即可自动在网页展示
- 保留站点信息：站名 Rainbow An、作者 Yingzhao An、中文、简介「记录技术与生活的地方」
- 继续通过 `https://rainbowan.blog/` 对外访问
- 新站上线验证后删除旧仓库 `anzixuan555/chanfana-openapi-template`

## 2. 技术选型

- **Astro 7**（静态站点生成，`output: "static"`）
- **Tailwind CSS v4**（通过 `@tailwindcss/vite` 插件，主题变量写在 `src/styles/global.css`）
- **TypeScript** + `@astrojs/check` 做类型检查
- `@astrojs/rss` 生成 RSS，`@astrojs/sitemap` 生成站点地图
- 字体使用本地 npm 包 `@fontsource-variable/outfit`（拉丁/数字标题）与 `@fontsource-variable/jetbrains-mono`（代码/眉题），中文回退系统字体（PingFang SC / Microsoft YaHei / Noto Sans SC）
- Hero 动效使用原生 Canvas + 少量原生 JS 自己实现，不引入 React，也不复制参考仓库的 LetterGlitch 代码

## 3. 站点信息

| 项目 | 值 |
| --- | --- |
| 站点名 | Rainbow An |
| 作者 | Yingzhao An |
| 描述 | 记录技术与生活的地方 |
| 语言 | 简体中文（`zh-CN`） |
| 站点 URL | `https://rainbowan.blog/` |
| 强调色 | 青蓝（`#38bdf8` / `#22d3ee`） |
| 背景 | 近黑（`#0a0c10` / `#11151d`） |
| GitHub | `https://github.com/anzixuan555` |

## 4. 视觉与交互设计（原创实现）

参考气质：暗色极简、大字号排版、圆角卡片、悬浮胶囊导航、细边框图标按钮、渐变高光文字、充足留白。

具体实现：

- 顶部悬浮胶囊导航（桌面居中/靠上，带毛玻璃与细边框；滚动后背景更实），包含：首页、文章、分类、关于
- 移动端底部固定导航条或紧凑导航（保证小屏可用）
- 首页 Hero：小字眉题 `你好，我是 Yingzhao An`、大号标题（含青蓝渐变高光文字）、一句介绍、按钮（浏览文章 / 关于我）与 GitHub 图标按钮；右侧/背景为原创 Canvas 粒子连线/流动光点动效（青蓝色系），支持 `prefers-reduced-motion` 关闭动画
- 文章卡片：圆角 2xl、细边框、深色卡片底、hover 时边框变青蓝并轻微上浮/发光；展示分类徽章、日期、标题、摘要、阅读时间
- 分类入口：圆角卡片/胶囊，显示文件夹分类名与文章数量
- 全局：自定义选中文字颜色、细滚动条、平滑锚点、淡入动效（可选且尊重 reduced-motion）
- 无外部字体/图片 CDN 强依赖，首屏加载快

## 5. 页面与路由

| 路由 | 页面 | 内容 |
| --- | --- | --- |
| `/` | 首页 | Hero + 最新文章（最多 4 篇）+ 分类入口 + 页脚 |
| `/posts/` | 全部文章 | 按日期倒序的文章列表，分类筛选按钮（无 JS 时仍可读） |
| `/categories/` | 全部分类 | 分类卡片列表 |
| `/categories/<分类>/` | 分类页 | 该分类下全部文章 |
| `/posts/<分类>/<文档路径>/` | 文章详情 | Markdown 正文、代码高亮、目录、阅读时间、分类/日期/标签、上一篇/下一篇 |
| `/about/` | 关于 | 个人介绍、站点说明、GitHub / RSS 链接 |
| `/rss.xml` | RSS | 最新文章订阅源 |
| `/404` | 404 | 友好返回首页 |
| `/sitemap-index.xml` | Sitemap | 由 `@astrojs/sitemap` 自动生成 |

## 6. 内容目录与自动发现规则（核心需求）

### 目录结构

```text
content/
├─ 安卓/
│  └─ 安卓开发笔记.md
├─ Agent/
│  └─ AI-Agent-入门.md
└─ 随笔/
   └─ 你好世界.md
```

- 内容根目录为仓库根目录的 `content/`
- 第一级文件夹名 = 分类名（支持中文、英文、空格等，直接原样展示）；支持更深层子文件夹，文章 URL 保留子路径，分类仍取第一级文件夹
- 文件类型：`.md`（Markdown，支持 GFM 表格、任务列表等由 Astro 默认 Markdown 提供的能力）
- 直接把 `.md` 放进 `content/<分类>/` 就会出现在首页、文章列表、分类页；无需修改代码或注册

### Frontmatter（全部可选）

```yaml
---
title: 自定义标题
date: 2026-12-22
description: 文章摘要
tags: [Android]
draft: false
---
```

回退规则：

- `title`：frontmatter `title` → 正文第一个 `# 标题` → 文件名（去掉 `.md`，`-`/`_` 替换为空格）
- `date`：frontmatter `date` → 文件修改时间（构建时 `fs.statSync` 读取）
- `description`：frontmatter `description` → 正文首段纯文本（去除代码块、标题、Markdown 标记后截断约 120 字）
- `tags`：默认 `[]`
- `draft`：默认 `false`；`draft: true` 的文章不进入任何列表与页面（`npm run dev` 下是否显示可保持一致：默认全部过滤）
- 若标题来自正文首个 `#`，文章页标题区只显示一次（正文首个 `h1` 通过样式隐藏，避免重复）
- 阅读时间：按正文字符数估算（中文约 350 字/分钟，最少 1 分钟）
- 分类名：路径第一段；直接放在 `content/` 根目录的文件归入「未分类」
- 文件编码：UTF-8；文件名建议不含 `/ \ : * ? " < > |` 等非法字符

### 集合配置

`src/content.config.ts` 使用 `astro/loaders` 的 `glob` loader，`base: "./content"`、`pattern: "**/*.md"`，自定义 `generateId` 保留相对路径（去掉 `.md`）作为 `entry.id`；zod schema 校验可选 frontmatter 字段并给默认值。

`src/lib/posts.ts` 统一提供：

- `getPosts()`：读取已发布文章并生成补全后的 `Post` 对象（id、category、title、date、description、tags、readingTime、body、titleFromH1）
- `getCategories()`：分类 → 文章列表
- `getPostPath(id)` / `getCategoryPath(category)`：URL 辅助
- 排序与上下篇计算

## 7. 项目结构

```text
content/                      所有博客文档（按分类文件夹）
docs/superpowers/             设计文档与实现计划
public/                       favicon.svg、robots.txt
src/
  content.config.ts           内容集合定义（扫描 ./content）
  lib/posts.ts                文章数据补全、分类、排序、URL 辅助
  layouts/BaseLayout.astro    全局 HTML 头、导航、页脚、背景装饰
  components/
    Header.astro              悬浮胶囊导航
    Footer.astro              页脚
    HeroCanvas.astro          原创 Canvas 粒子动效
    PostCard.astro            文章卡片
    CategoryCard.astro        分类卡片
    SectionHeading.astro      区块标题（眉题 + 大标题）
  pages/
    index.astro               首页
    posts/index.astro         全部文章
    posts/[...slug].astro     文章详情
    categories/index.astro    全部分类
    categories/[category].astro 分类页
    about.astro               关于
    rss.xml.ts                RSS
    404.astro                 404
  styles/global.css           Tailwind v4 主题变量、全局样式、文章 .prose 样式
astro.config.mjs
package.json
package-lock.json
tsconfig.json
wrangler.jsonc                Cloudflare Workers 静态资源部署配置
.gitignore
README.md                    中文使用说明
```

## 8. 部署与旧仓库处理

- 构建命令：`npm run build`（`astro build`），输出目录 `dist/`
- 部署目标：新建 Cloudflare Worker `rainbow-an-blog`（Workers Static Assets）：
  - `wrangler.jsonc`：`name = "rainbow-an-blog"`、`assets.directory = "./dist"`、`not_found_handling = "404-page"`、最终路由 `rainbowan.blog/*`
- 上线顺序：
  1. 本地 `npm run build` 验证 + `astro preview` 视觉验证
  2. 推送到新 GitHub 仓库 `anzixuan555/rainbow-an-blog`（main）
  3. 先用 wrangler 将新 Worker 部署到 `rainbow-an-blog.<subdomain>.workers.dev` 并验证
  4. 将 `rainbowan.blog/*` 的 Worker Route 从旧 Worker `chanfana-openapi-template` 切换到新 Worker `rainbow-an-blog`，验证线上页面与资源全部正常
  5. 尝试为新仓库接入 Cloudflare 自动构建（若 API 权限不足，给出 Dashboard 绑定步骤）
  6. 清理旧 Worker 资源（确认新站稳定后）
- 旧仓库 `chanfana-openapi-template` 的删除需要 GitHub `delete_repo` 权限；当前登录凭据只有 `repo`、`workflow`、`gist` 权限，无法代删，需要用户在新站上线后到 GitHub 仓库 Settings → Danger Zone 删除（或提供授权）

## 9. 验证计划

- `npm run build` 无错误，`npm run check` 无类型错误
- 生成文件存在：`dist/index.html`、`dist/posts/index.html`、`dist/about/index.html`、`dist/rss.xml`、`dist/sitemap-index.xml`、各文章与分类页面（含中文路径）
- 无 frontmatter 的 `content/安卓/...md` 自动使用首个 `#` 标题/文件名、文件修改时间、自动摘要并出现在列表中
- 带 frontmatter 的文章按指定标题、日期、摘要、标签、草稿过滤工作
- 浏览器或 HTTP 验证：首页、文章列表、分类页、文章页、关于页、RSS、404、CSS/JS 均返回 200；交互与暗色青蓝视觉正常
- 线上 `https://rainbowan.blog/` 切换到新站后再次验证全部路由与静态资源
