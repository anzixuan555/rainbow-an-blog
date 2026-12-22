import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { getPostUrl, getPosts } from "../lib/posts";

export async function GET(context: APIContext) {
  const posts = await getPosts();

  return rss({
    title: "Rainbow An",
    description: "记录技术与生活的地方",
    site: context.site ?? "https://rainbowan.blog/",
    items: posts.map((post) => ({
      title: post.title,
      pubDate: post.date,
      description: post.description,
      link: getPostUrl(post.id),
      categories: [post.category, ...post.tags],
    })),
    customData: "<language>zh-CN</language>",
  });
}
