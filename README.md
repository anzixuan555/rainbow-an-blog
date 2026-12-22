# Rainbow An

Yingzhao An 的个人博客，使用 **Astro 7 + Tailwind CSS v4** 构建，暗色 + 青蓝配色，部署在 Cloudflare。

- 站点地址：<https://rainbowan.blog/>
- 作者：Yingzhao An

## 技术栈

- [Astro](https://astro.build/) 7（静态站点生成）
- [Tailwind CSS](https://tailwindcss.com/) v4
- TypeScript
- Cloudflare Workers Static Assets

## 本地开发

```bash
npm install
npm run dev
```

打开终端提示的本地地址（默认 <http://localhost:4321>）。

其他命令：

```bash
npm run build    # 构建静态站点到 dist/
npm run preview  # 本地预览构建结果
npm run check    # Astro / TypeScript 类型检查
npm run deploy   # 用 Wrangler 部署到 Cloudflare
```

## 写文章（核心）

所有博客内容都放在仓库根目录的 **`content/`** 下，**第一级文件夹名就是分类名**：

```text
content/
├─ 安卓/
│  └─ 安卓开发笔记.md
├─ Agent/
│  └─ AI-Agent-入门.md
└─ 随笔/
   └─ 你好世界.md
```

直接把 Markdown 文档放进对应文件夹，提交并推送后，网站会自动生成：

- 首页的「最新文章」
- 「文章」页面的文章列表和分类筛选
- 「分类」页面以及对应的分类页 `/categories/<文件夹名>/`
- 文章详情页 `/posts/<文件夹名>/<文件名>/`
- RSS 和 sitemap

不需要改任何代码或手动注册文章。支持更深层的子文件夹（分类仍取第一层文件夹名）。

### Frontmatter 完全可选

什么都不写也能正常显示；想自定义时可以加：

```yaml
---
title: "自定义标题"
date: 2026-12-22
description: "文章摘要"
tags: ["Android"]
draft: false
---
```

| 字段 | 是否必填 | 不写时的默认行为 |
| --- | --- | --- |
| `title` | 否 | 取正文第一个 `# 标题`；没有则用文件名（`-`/`_` 会替换为空格） |
| `date` | 否 | 取文件的修改时间 |
| `description` | 否 | 自动截取正文开头约 120 字 |
| `tags` | 否 | 空数组，显示为文章标签 |
| `draft` | 否 | `false`；设为 `true` 时不会出现在网站上 |

### 注意事项

- 文件使用 UTF-8 编码，扩展名 `.md`
- 文件名建议不要包含 `/ \ : * ? " < > |` 等特殊字符；中文文件名可以正常使用
- 图片可以放到 `public/images/` 下，在 Markdown 中用 `![说明](/images/xxx.png)` 引用
- 改了文件名等于改了文章 URL，旧链接会失效

## 项目结构

```text
content/                    所有博客文档（按分类文件夹）
docs/superpowers/           设计文档与实现计划
public/                     favicon、robots.txt、图片等静态资源
src/
  content.config.ts         扫描 content/ 的内容集合配置
  lib/posts.ts              标题/日期/摘要回退、分类、阅读时间、上下篇
  layouts/BaseLayout.astro  全局 HTML 头、导航、页脚
  components/               导航、页脚、Canvas 动效、文章卡片等
  pages/                    首页、文章列表、文章页、分类页、关于、RSS、404
  styles/global.css         Tailwind 主题变量、全局样式、文章排版
wrangler.jsonc              Cloudflare Workers 部署配置
```

## 部署

推送到 `main` 分支后由 Cloudflare 自动构建部署；也可以本地手动部署：

```bash
npm run build
npx wrangler login
npm run deploy
```

Cloudflare 上对应的 Worker 名称为 `rainbow-an-blog`，通过 `wrangler.jsonc` 中的路由 `rainbowan.blog/*` 绑定域名 `https://rainbowan.blog/`。

如果手动配置 Cloudflare Workers Builds：

| 配置项 | 值 |
| --- | --- |
| 构建命令（Build command） | `npm run build` |
| 部署命令（Deploy command） | `npm run deploy` |
| 根目录（Root directory） | `/` |
| 环境变量 | `NODE_VERSION=24`（可选） |

> 部署前确保 Cloudflare 构建环境里的 Node.js 版本 ≥ 22.23.4（Astro 7 的要求）。
