# Rainbow An Astro 博客实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在新仓库 `rainbow-an-blog` 中用 Astro 7 + Tailwind CSS v4 重写 Rainbow An 个人博客，内容放在 `content/<分类>/*.md` 自动展示，暗色 + 青蓝风格，部署到 `rainbowan.blog`。

**Architecture:** Astro 静态站点（`output: "static"`）。`src/content.config.ts` 用 `glob` loader 扫描仓库根目录 `content/`；`src/lib/posts.ts` 做标题/日期/摘要回退补全、分类、排序、阅读时间和前后篇；页面由 Astro 静态路由生成；Hero 动效为原创 Canvas 脚本；静态产物 `dist/` 由 Wrangler 以 Workers Static Assets 部署到新 Worker `rainbow-an-blog`，再切换 `rainbowan.blog/*` 路由。

**Tech Stack:** Astro 7.5.3, Tailwind CSS 4.3.5 + `@tailwindcss/vite`, TypeScript 6 + `@astrojs/check`, `@astrojs/rss`, `@astrojs/sitemap`, `@fontsource-variable/outfit`, `@fontsource-variable/jetbrains-mono`, Wrangler 4.176.0.

**Design spec:** `docs/superpowers/specs/2026-12-22-rainbow-an-blog-design.md`

---

## File Map

| Path | Action | Responsibility |
| --- | --- | --- |
| `package.json` | Create | 依赖与脚本（dev/build/preview/check/deploy） |
| `astro.config.mjs` | Create | site、Tailwind Vite 插件、sitemap 集成、Markdown Shiki 配置 |
| `tsconfig.json` | Create | 继承 `astro/tsconfigs/strict` |
| `.gitignore` | Create | 忽略 `node_modules/`, `dist/`, `.astro/`, `.wrangler/` 等 |
| `src/env.d.ts` | Create | Astro 类型引用 |
| `src/content.config.ts` | Create | `posts` 集合：glob 扫描 `./content/**/*.md`，可选 frontmatter schema |
| `src/lib/posts.ts` | Create | 读取/补全文章、分类、URL、排序、阅读时间、上下篇 |
| `src/styles/global.css` | Create | Tailwind v4 主题变量、字体、全局样式、`.prose` 文章样式、动画 |
| `src/layouts/BaseLayout.astro` | Create | HTML 头、SEO meta、RSS link、导航、主体、页脚 |
| `src/components/Header.astro` | Create | 悬浮胶囊导航（桌面顶部 / 移动端底部），滚动样式与当前页高亮 |
| `src/components/Footer.astro` | Create | 页脚信息与链接 |
| `src/components/HeroCanvas.astro` | Create | 原创 Canvas 青蓝粒子/连线动效 |
| `src/components/PostCard.astro` | Create | 文章卡片 |
| `src/components/CategoryCard.astro` | Create | 分类卡片 |
| `src/components/SectionHeading.astro` | Create | 区块标题（眉题 + 标题 + 描述） |
| `src/pages/index.astro` | Create | 首页：Hero + 最新文章 + 分类入口 |
| `src/pages/posts/index.astro` | Create | 全部文章 + 分类筛选 |
| `src/pages/posts/[...slug].astro` | Create | 文章详情（Markdown、TOC、元信息、上下篇） |
| `src/pages/categories/index.astro` | Create | 全部分类 |
| `src/pages/categories/[category].astro` | Create | 分类文章列表 |
| `src/pages/about.astro` | Create | 关于页 |
| `src/pages/rss.xml.ts` | Create | RSS |
| `src/pages/404.astro` | Create | 404 页面 |
| `public/favicon.svg` | Create | 站点图标 |
| `public/robots.txt` | Create | 爬虫规则与 sitemap 地址 |
| `content/安卓/安卓开发笔记.md` | Create | 无 frontmatter 示例（测试 H1/文件名回退） |
| `content/Agent/AI-Agent-入门.md` | Create | 带 frontmatter 示例 |
| `content/随笔/你好世界.md` | Create | 随笔示例 |
| `wrangler.jsonc` | Create | 新 Worker `rainbow-an-blog` 静态资源与路由配置 |
| `README.md` | Create | 中文写作与部署说明 |

---

### Task 1: 初始化 Astro + Tailwind 工程

**Files:** Create `package.json`, `astro.config.mjs`, `tsconfig.json`, `.gitignore`, `src/env.d.ts`, `src/styles/global.css`（基础版）

- [ ] Step 1: 写 `package.json`（`type: module`；dependencies: `astro@7.5.3`, `@astrojs/rss@4.0.20`, `@astrojs/sitemap@3.7.8`, `@fontsource-variable/outfit@5.3.1`, `@fontsource-variable/jetbrains-mono@5.3.1`；devDependencies: `@astrojs/check@0.9.12`, `@tailwindcss/vite@4.3.5`, `tailwindcss@4.3.5`, `typescript@6.0.3`, `wrangler@4.176.0`；scripts: `dev: astro dev`, `build: astro build`, `preview: astro preview`, `check: astro check`, `deploy: wrangler deploy`）
- [ ] Step 2: 写 `astro.config.mjs`：
  ```js
  import { defineConfig } from "astro/config";
  import sitemap from "@astrojs/sitemap";
  import tailwindcss from "@tailwindcss/vite";

  export default defineConfig({
    site: "https://rainbowan.blog/",
    output: "static",
    integrations: [sitemap()],
    markdown: {
      shikiConfig: { theme: "github-dark" },
    },
    vite: { plugins: [tailwindcss()] },
  });
  ```
- [ ] Step 3: 写 `tsconfig.json`（extends `astro/tsconfigs/strict`，include `.astro/types.d.ts`, `**/*`，exclude `dist`）、`src/env.d.ts`（`/// <reference types="astro/client" />`）、`.gitignore`（`node_modules/`, `dist/`, `.astro/`, `.wrangler/`, `.DS_Store`, `Thumbs.db`, `.env`）
- [ ] Step 4: 运行 `npm install --no-audit --no-fund`，预期 exit 0 且生成 `package-lock.json`
- [ ] Step 5: 确认 `node_modules/astro` 存在后检查其 Content Layer 类型（`glob` loader、entry 的 `filePath`/`body` 属性、`render` 导出），如 API 与预期不同，按实际类型调整后续代码
- [ ] Step 6: Commit `chore: scaffold Astro and Tailwind project`

---

### Task 2: 内容集合与文章数据辅助

**Files:** Create `src/content.config.ts`, `src/lib/posts.ts`, `content/安卓/安卓开发笔记.md`, `content/Agent/AI-Agent-入门.md`, `content/随笔/你好世界.md`

- [ ] Step 1: `src/content.config.ts`

  ```ts
  import { defineCollection, z } from "astro:content";
  import { glob } from "astro/loaders";

  const posts = defineCollection({
    loader: glob({
      pattern: "**/*.md",
      base: "./content",
      generateId: ({ entry }) => entry.replace(/\.md$/, ""),
    }),
    schema: z.object({
      title: z.string().optional(),
      date: z.coerce.date().optional(),
      description: z.string().optional(),
      tags: z.array(z.string()).default([]),
      draft: z.boolean().default(false),
    }),
  });

  export const collections = { posts };
  ```

- [ ] Step 2: `src/lib/posts.ts` 实现：
  - `export interface Post`：`id, category, title, date, description, tags, readingTime, body, titleFromH1, draft`
  - `getPosts({ includeDrafts = false } = {})`：`await getCollection("posts")` → 过滤 draft → 补全元信息 → 按 `date` 降序
  - 标题回退：frontmatter `title` → 正文第一个 `^#\s+(.+)$`（去掉行内 Markdown 标记）→ 文件名去 `.md` 并将 `[-_]+` 替换空格；`titleFromH1 = !data.title && 找到 H1`
  - 日期回退：frontmatter `date` → 尝试 `fs.statSync(path.resolve(process.cwd(), entry.filePath ?? \`content/${entry.id}.md\`)).mtime` → `new Date(0)`
  - 摘要回退：frontmatter `description` → 去除代码块/标题/图片/链接/标记后的首段，截断 120 字加 `…`
  - 阅读时间：非空白字符数 `/ 350`，向上取整，最少 1
  - `category`：`entry.id.split("/")[0]`（无子目录时为 `未分类`）
  - `getCategories(posts)`：返回 `{ name, posts }[]`，按该分类最新文章日期降序
  - `getPostUrl(id) => \`/posts/${id}/\``，`getCategoryUrl(name) => \`/categories/${name}/\``
  - `getAdjacentPosts(posts, id)` 返回 `{ newer, older }`

- [ ] Step 3: 示例内容
  - `content/安卓/安卓开发笔记.md`：**完全不写 frontmatter**，第一行 `# 安卓开发笔记`，正文含标题、列表、表格、代码块（测试自动标题/日期/摘要）
  - `content/Agent/AI-Agent-入门.md`：带 frontmatter（title/date/description/tags），正文含 `##` 小节便于生成目录，代码块
  - `content/随笔/你好世界.md`：带 frontmatter，简短中文随笔
- [ ] Step 4: Commit `feat: add content collection and sample posts`

---

### Task 3: 全局样式、布局与共享组件

**Files:** Create `src/styles/global.css`（完整版）、`src/layouts/BaseLayout.astro`、`src/components/Header.astro`、`Footer.astro`、`HeroCanvas.astro`、`PostCard.astro`、`CategoryCard.astro`、`SectionHeading.astro`

- [ ] Step 1: `src/styles/global.css`：
  - `@import "tailwindcss";`、`@import "@fontsource-variable/outfit";`、`@import "@fontsource-variable/jetbrains-mono";`
  - `@theme` 定义颜色 `--color-bg: #090b10`、`--color-surface: #11151d`、`--color-line: rgba(255,255,255,0.08)`、`--color-ink: #e8eef8`、`--color-muted: #8c98ab`、`--color-accent: #38bdf8`、`--color-accent-2: #22d3ee`、字体 `--font-sans`、`--font-mono`
  - 全局：`html { scroll-behavior: smooth }`、`body` 背景径向青蓝微光 + 近黑、选中色、滚动条、`.text-gradient`（青蓝渐变文字 + shine 动画）、`.card` 基础样式、`.reveal` 入场动画、`@media (prefers-reduced-motion: reduce)` 关闭动画
  - `.prose` 文章排版：标题、段落、链接、列表、引用、表格、图片、行内代码、`pre`（含 `.astro-code`）样式；`.prose > h1:first-child` 等由父级 `.hide-first-h1` 隐藏
- [ ] Step 2: `BaseLayout.astro`：props `title`、`description?`；`<html lang="zh-CN">`；meta description、canonical、og 标签、RSS link、favicon；引入 global.css；渲染 `Header`、`<main><slot /></main>`、`Footer`；`title = 页面标题 ? `${页面标题} :: Rainbow An` : "Rainbow An"`（首页特殊处理）
- [ ] Step 3: `Header.astro`：原创悬浮胶囊导航
  - 桌面：`fixed top-4 left-1/2 -translate-x-1/2 z-50`，胶囊圆角、backdrop blur、细边框；logo/站名 `Rainbow An` + 链接：首页 `/`、文章 `/posts/`、分类 `/categories/`、关于 `/about/`；按 `Astro.url.pathname` 高亮当前项
  - 移动端：底部固定圆角条（4 个导航项），页面底部留 padding
  - 原生脚本：滚动超过 24px 给 nav 加 `.is-scrolled` 改变背景/边框
- [ ] Step 4: `Footer.astro`：顶部细边框，站点名 + 简介、GitHub/RSS 文字链接、`© 2026 Yingzhao An`、`Built with Astro & Tailwind CSS`
- [ ] Step 5: `HeroCanvas.astro`：`<div class="relative ..."><canvas aria-hidden="true"></canvas></div>` + `is:inline` 原生脚本，原创实现：
  - 粒子数量随 canvas 面积自适应（约 35–70 个），青蓝色 `rgba(56,189,248,x)` / `rgba(34,211,238,x)`
  - 粒子缓慢漂移，距离 < 120px 的粒子间画低透明度连线，边缘反弹；`devicePixelRatio` 适配；容器尺寸变化用 `ResizeObserver` 重建
  - `prefers-reduced-motion: reduce` 时不运行动画（只画静态一帧）
- [ ] Step 6: `PostCard.astro`：props `post: Post`；`<article class="card group ...">` 内链接到 `getPostUrl(post.id)`，显示分类徽章、日期 `YYYY-MM-DD`、标题、摘要（2 行截断）、阅读时间与「阅读全文 →」；hover 边框青蓝、轻微上浮
- [ ] Step 7: `CategoryCard.astro`：props `name`、`count`、`latestDate?`；链接 `getCategoryUrl(name)`，显示文件夹图标（内联 SVG，自己写）、分类名、文章数、hover 效果
- [ ] Step 8: `SectionHeading.astro`：props `eyebrow`、`title`、`description?`；眉题用等宽青蓝小字，标题大号粗体
- [ ] Step 9: 写一个临时 `src/pages/index.astro` 占位以验证构建，运行 `npm run build` 通过后进入 Task 4；Commit `feat: add layout, styles and shared components`

---

### Task 4: 页面与路由

**Files:** Create `src/pages/index.astro`（正式版）、`posts/index.astro`、`posts/[...slug].astro`、`categories/index.astro`、`categories/[category].astro`、`about.astro`、`rss.xml.ts`、`404.astro`、`public/favicon.svg`、`public/robots.txt`

- [ ] Step 1: `index.astro`：`getPosts()`、`getCategories(posts)`；Hero 区（眉题 `你好，我是 Yingzhao An`、大标题 `记录技术与` + 渐变 `生活` 或 `Rainbow An` 风格标题、简介、按钮「浏览文章」「关于我」+ GitHub 图标、右侧 `HeroCanvas`）；最新文章（前 4 篇，`PostCard` 网格）；分类入口（`CategoryCard` 网格）；全部文章按钮
- [ ] Step 2: `posts/index.astro`：列出全部文章；顶部分类筛选按钮（`全部` + 各分类，`data-filter` 属性，原生脚本切换卡片 `hidden`，无 JS 也能显示全部）；空状态提示
- [ ] Step 3: `categories/index.astro`：分类卡片网格 + 各分类文章数
- [ ] Step 4: `categories/[category].astro`：`getStaticPaths` 遍历 `getCategories(posts)` 返回 `params: { category: name }, props: { posts }`；页面标题「分类：<name>」+ 数量 + `PostCard` 列表 + 返回全部分类链接
- [ ] Step 5: `posts/[...slug].astro`：`getStaticPaths` 遍历 `posts`，`params: { slug: post.id }`，props `{ post, newer, older }`；`const { Content, headings } = await render(post.entry)`（或实际 Astro 7 等价 API）；布局：
  - 返回文章列表链接、分类徽章、标题（若 `titleFromH1` 加 `hide-first-h1` 类隐藏正文重复 H1）、日期/阅读时间/标签
  - 桌面两栏：正文 `.prose`（`<Content />`）+ 右侧粘性目录（`headings.filter(h => h.depth >= 2 && h.depth <= 3)`；无标题时不显示）
  - 底部上一篇/下一篇卡片
- [ ] Step 6: `about.astro`：原创中文介绍、站点说明、内容目录规则简述、GitHub/RSS 按钮
- [ ] Step 7: `rss.xml.ts`：`@astrojs/rss` 生成，`site: context.site!`，items 来自 `getPosts()`（标题、pubDate、description、link）
- [ ] Step 8: `404.astro`：`BaseLayout` + 404 文案 + 返回首页按钮
- [ ] Step 9: `public/favicon.svg`（青蓝渐变圆角方块 + `R` 或简单几何图形，自己画）、`public/robots.txt`（`User-agent: *`、`Allow: /`、`Sitemap: https://rainbowan.blog/sitemap-index.xml`）
- [ ] Step 10: 运行 `npm run build` 和 `npm run check`，确保 exit 0；检查 `dist/` 存在首页、文章页（含中文路径）、分类页、about、rss.xml、sitemap-index.xml、404.html
- [ ] Step 11: 验证回退规则：确认 `content/安卓/安卓开发笔记.md` 在列表中显示标题「安卓开发笔记」和摘要；临时新增 `content/Agent/test-fallback.md`（仅内容 `# 自动标题测试\n\n自动摘要内容` 无 frontmatter），重新 build 检查生成页面并出现在列表，验证后删除该临时文件并重新 build
- [ ] Step 12: Commit `feat: add blog pages, categories, article view and RSS`

---

### Task 5: README、wrangler 配置与视觉验证

**Files:** Create `README.md`, `wrangler.jsonc`

- [ ] Step 1: `wrangler.jsonc`：`name: "rainbow-an-blog"`、`compatibility_date: "2026-12-22"`、`assets: { directory: "./dist", not_found_handling: "404-page" }`、`routes: [{ pattern: "rainbowan.blog/*", zone_name: "rainbowan.blog" }]`（首次部署到 workers.dev 验证时可用临时无 routes 配置或直接切换路由时再启用，避免覆盖旧站）
- [ ] Step 2: 中文 `README.md`：项目简介、技术栈、`npm install / dev / build / preview / check`、超清楚的内容写作说明（`content/<分类>/随便.md`、frontmatter 可选字段、回退规则、草稿、图片放 `public/images/` 用 `/images/...` 引用）、目录结构、部署说明（Cloudflare Workers 静态资源、域名 `rainbowan.blog`）
- [ ] Step 3: 启动 `npm run preview -- --host 127.0.0.1 --port 4321`（或 `astro dev`），用浏览器工具/HTTP 检查：首页、`/posts/`、`/categories/`、`/categories/安卓/`、文章页、`/about/`、`/rss.xml`、404；确认暗色青蓝风格、Canvas 动效存在、移动端布局、无控制台错误；截图确认视觉
- [ ] Step 4: 修正视觉/功能问题并重新验证；Commit `docs: add README and Cloudflare deploy config`

---

### Task 6: 推送新仓库、部署上线、切换域名

**Files:** 无新文件（可能按部署实际微调 `wrangler.jsonc`）

- [ ] Step 1: `git status` 干净、`git log` 确认提交；`git push -u origin main` 推送到 `https://github.com/anzixuan555/rainbow-an-blog.git`（网络不稳定时重试）
- [ ] Step 2: 先用 wrangler 将新 Worker 部署到 workers.dev（`npx wrangler deploy`，必要时临时不带 routes 或先只部署），记录 `https://rainbow-an-blog.<subdomain>.workers.dev` 并用 HTTP 验证首页/文章内容
- [ ] Step 3: 通过 Cloudflare API 查询 `rainbowan.blog` zone 下现有 Worker route（之前为 `rainbowan.blog/*` → `chanfana-openapi-template`），更新为新 Worker `rainbow-an-blog`；若路由配置在 `wrangler deploy` 时已自动切换则确认之
- [ ] Step 4: 验证 `https://rainbowan.blog/`：首页 200、含 `Rainbow An`/示例文章标题、青蓝样式，`/posts/`、`/categories/`、文章页（中文 URL）、`/about/`、`/rss.xml`、不存在路径 404 均正常；`Server: cloudflare`
- [ ] Step 5: 尝试为新仓库绑定 Cloudflare 自动部署（若 API 权限允许则创建/连接；否则给出 Dashboard 绑定步骤）；旧 Worker `chanfana-openapi-template` 在新站稳定后可删除
- [ ] Step 6: 提醒用户删除旧 GitHub 仓库 `anzixuan555/chanfana-openapi-template`（当前凭据无 `delete_repo` 权限），提供直达 Settings 链接
- [ ] Step 7: 最终报告：新仓库地址、线上域名验证结果、写作方式、旧仓库删除步骤
