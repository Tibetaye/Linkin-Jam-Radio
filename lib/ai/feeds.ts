import "server-only";

// Free news gathering: the outlets' own public RSS feeds. Used on the free Gemini route,
// where Google Search through Gemini is not included.
export type FeedKind = "news" | "culture" | "knowledge";

const FEEDS: Record<FeedKind, { outlet: string; url: string }[]> = {
  news: [
    { outlet: "BBC Amharic", url: "https://feeds.bbci.co.uk/amharic/rss.xml" },
    { outlet: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" },
    { outlet: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    { outlet: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    { outlet: "DW Amharic", url: "https://rss.dw.com/rdf/rss-amh-all" },
    { outlet: "DW", url: "https://rss.dw.com/rdf/rss-en-world" },
    { outlet: "Addis Standard", url: "https://addisstandard.com/feed/" },
    { outlet: "The Reporter Ethiopia", url: "https://www.thereporterethiopia.com/feed/" },
    { outlet: "Africanews", url: "https://www.africanews.com/feed/rss" },
  ],
  culture: [
    { outlet: "BBC Amharic", url: "https://feeds.bbci.co.uk/amharic/rss.xml" },
    { outlet: "BBC Entertainment", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml" },
    { outlet: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
    { outlet: "Africanews", url: "https://www.africanews.com/feed/rss" },
    { outlet: "Addis Standard", url: "https://addisstandard.com/feed/" },
    { outlet: "DW Amharic", url: "https://rss.dw.com/rdf/rss-amh-all" },
  ],
  knowledge: [
    { outlet: "BBC Science", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml" },
    { outlet: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
    { outlet: "BBC Health", url: "https://feeds.bbci.co.uk/news/health/rss.xml" },
    { outlet: "BBC Amharic", url: "https://feeds.bbci.co.uk/amharic/rss.xml" },
  ],
};

export type FeedItem = { outlet: string; title: string; summary: string; link: string; date: string };

function clean(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function tag(block: string, names: string[]) {
  for (const n of names) {
    const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i"));
    if (m) return clean(m[1]);
  }
  return "";
}

function parse(xml: string, outlet: string): FeedItem[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  return blocks.map((b) => {
    const href = b.match(/<link[^>]*href="([^"]+)"/i)?.[1];
    return {
      outlet,
      title: tag(b, ["title"]),
      summary: tag(b, ["description", "summary", "content:encoded"]).slice(0, 280),
      link: href ?? tag(b, ["link", "guid"]),
      date: tag(b, ["pubDate", "dc:date", "updated", "published"]),
    };
  });
}

async function fetchFeed(f: { outlet: string; url: string }): Promise<FeedItem[]> {
  try {
    const res = await fetch(f.url, {
      headers: { "User-Agent": "Mozilla/5.0 (radio program news reader)", Accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    return parse(await res.text(), f.outlet);
  } catch {
    return [];
  }
}

// Stories from the past `days` days, newest first, up to `max`.
export async function gatherFeeds(kind: FeedKind, days = 7, max = 90): Promise<{ items: FeedItem[]; outlets: string[] }> {
  const lists = await Promise.all(FEEDS[kind].map(fetchFeed));
  const since = Date.now() - days * 86400_000;
  const seen = new Set<string>();
  const items = lists
    .flat()
    .filter((i) => i.title && i.link)
    .filter((i) => {
      const t = Date.parse(i.date);
      return Number.isNaN(t) || t >= since;
    })
    .filter((i) => (seen.has(i.link) ? false : (seen.add(i.link), true)))
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  // Keep a fair share from every outlet, so one busy feed doesn't crowd out the rest.
  const per = Math.max(8, Math.ceil(max / FEEDS[kind].length));
  const count: Record<string, number> = {};
  const picked = items.filter((i) => (count[i.outlet] = (count[i.outlet] ?? 0) + 1) <= per).slice(0, max);
  return { items: picked, outlets: [...new Set(picked.map((i) => i.outlet))] };
}

export function feedsAsText(items: FeedItem[]) {
  return items
    .map((i, n) => `${n + 1}. [${i.outlet}] ${i.title}${i.date ? ` (${i.date})` : ""}\n   ${i.summary}\n   ${i.link}`)
    .join("\n");
}
