import { getCollection, type CollectionEntry } from "astro:content";
import fs from "node:fs";
import path from "node:path";

export interface Post {
  entry: CollectionEntry<"posts">;
  id: string;
  category: string;
  title: string;
  date: Date;
  description: string;
  tags: string[];
  readingTime: number;
  titleFromH1: boolean;
}

export interface Category {
  name: string;
  posts: Post[];
  latestDate: Date;
}

const UNCATEGORIZED = "未分类";

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]/g, "")
    .trim();
}

function extractFirstH1(body: string): string | null {
  let inFence = false;
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^#\s+(.+?)\s*#*$/.exec(line);
    if (match) return stripInlineMarkdown(match[1]);
  }
  return null;
}

function fileNameFromId(id: string): string {
  const last = id.split("/").filter(Boolean).pop() ?? id;
  return last.replace(/[-_]+/g, " ").trim() || UNCATEGORIZED;
}

function makeExcerpt(body: string, maxLength = 120): string {
  const text = body
    .replace(/\r\n/g, "\n")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/^#{1,6}\s+.*$/gm, " ")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]/g, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";
  return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}…` : text;
}

function getFileDate(filePath: string | undefined, id: string): Date {
  const candidates = [
    filePath ? path.resolve(process.cwd(), filePath) : null,
    path.resolve(process.cwd(), "content", `${id}.md`),
  ].filter((item): item is string => Boolean(item));

  for (const candidate of candidates) {
    try {
      return fs.statSync(candidate).mtime;
    } catch {
      // Try the next candidate.
    }
  }
  return new Date(0);
}

function getReadingTime(body: string): number {
  const chars = body.replace(/\s+/g, "").length;
  return Math.max(1, Math.ceil(chars / 350));
}

function toPost(entry: CollectionEntry<"posts">): Post {
  const body = entry.body ?? "";
  const h1 = extractFirstH1(body);
  const title = entry.data.title?.trim() || h1 || fileNameFromId(entry.id);
  const titleFromH1 = !entry.data.title?.trim() && Boolean(h1);
  const category = entry.id.includes("/") ? entry.id.split("/")[0] : UNCATEGORIZED;
  const date = entry.data.date ?? getFileDate(entry.filePath, entry.id);
  const description = entry.data.description?.trim() || makeExcerpt(body);

  return {
    entry,
    id: entry.id,
    category,
    title,
    date,
    description,
    tags: entry.data.tags ?? [],
    readingTime: getReadingTime(body),
    titleFromH1,
  };
}

export async function getPosts(options: { includeDrafts?: boolean } = {}): Promise<Post[]> {
  const { includeDrafts = false } = options;
  const entries = await getCollection("posts", (entry) => includeDrafts || !entry.data.draft);

  return entries
    .map(toPost)
    .sort((a, b) => {
      const diff = b.date.valueOf() - a.date.valueOf();
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
}

export function getCategories(posts: Post[]): Category[] {
  const groups = new Map<string, Post[]>();

  for (const post of posts) {
    const existing = groups.get(post.category);
    if (existing) {
      existing.push(post);
    } else {
      groups.set(post.category, [post]);
    }
  }

  return [...groups.entries()]
    .map(([name, categoryPosts]) => ({
      name,
      posts: categoryPosts,
      latestDate: categoryPosts[0]?.date ?? new Date(0),
    }))
    .sort((a, b) => {
      const diff = b.latestDate.valueOf() - a.latestDate.valueOf();
      return diff !== 0 ? diff : a.name.localeCompare(b.name, "zh-CN");
    });
}

export function getPostUrl(id: string): string {
  return `/posts/${id}/`;
}

export function getCategoryUrl(name: string): string {
  return `/categories/${name}/`;
}

export function getAdjacentPosts(
  posts: Post[],
  id: string,
): { newer: Post | null; older: Post | null } {
  const index = posts.findIndex((post) => post.id === id);
  if (index === -1) return { newer: null, older: null };
  return {
    newer: posts[index - 1] ?? null,
    older: posts[index + 1] ?? null,
  };
}

export function formatDate(date: Date): string {
  if (Number.isNaN(date.valueOf())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
