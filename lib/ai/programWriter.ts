import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { COMPANY } from "../company";
import { SHOWS, type ShowCode } from "../shows";
import { formatGregorian } from "../dates";
import { formatEthiopian } from "../ethiopian";
import { geminiConfigured, geminiStructured } from "./gemini";
import { feedsAsText, gatherFeeds, type FeedKind } from "./feeds";

const claudeKey = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const MODEL = "claude-opus-5-5";

// Outlets Tata named for the Saturday news show, plus wire services that meet the same bar.
export const NEWS_DOMAINS = [
  "bbc.com", "cnn.com", "aljazeera.com", "fanamc.com", "fanabc.com", "ena.et", "ebc.et",
  "addisstandard.com", "thereporterethiopia.com", "amharic.voanews.com", "voanews.com", "dw.com",
  "reuters.com", "apnews.com", "africanews.com", "theeastafrican.co.ke",
];

const SHOW_BRIEF: Record<ShowCode, string> = {
  SAT: "News interpretation and analysis: the week's hottest stories explained calmly, with background, what it means for listeners in Hawassa and Shashemene, and balanced views. About 25% Ethiopian, 25% African and 50% international news.",
  TUE: "Entertainment and culture: music, film, art, fashion, sport personalities, festivals and Ethiopian traditions, told in a lively, warm way.",
  THU: "General knowledge: science, health, history, geography, technology and how things work, explained simply with surprising facts listeners can share.",
};

const HOUSE_RULES = `You write for ${COMPANY.program} on ${COMPANY.station}, made by ${COMPANY.name} in Hawassa, Ethiopia. Each show is one hour: 4 topics of up to 10 minutes, each followed by an ad break.
Rules:
- Spoken text is natural, everyday Amharic (Ge'ez script) that listeners in Hawassa and Shashemene follow easily.
- Never invent facts, figures, quotes or names. Attribute news to its outlet ("BBC reports…"). If something is uncertain or disputed, say so on air.
- Be fair and calm on politics and conflict: give context and more than one view, avoid inflammatory language, and do not take sides.
- Health and legal topics: general information only, and advise listeners to see a professional.
- Write the program's name in Amharic as "ሊንኪን ጃም ራዲዮ ፕሮግራም". ${COMPANY.name} is the company that makes the program, not a person: never use it as the presenter's name, and do not invent a presenter name.
- Use only Ge'ez (Ethiopic) script for Amharic words, with Latin letters only for names that are usually written that way (e.g. IMF, BBC). Never use any other alphabet.`;

export function programAiConfigured() {
  return claudeKey() || geminiConfigured() || process.env.AI_MOCK === "1";
}

const mock = () => process.env.AI_MOCK === "1";

function describeDate(iso: string) {
  return `${formatGregorian(iso, true)} (${formatEthiopian(iso, "en")} in the Ethiopian calendar)`;
}

type Fail = { error: string };

function apiError(e: unknown): Fail {
  if (e instanceof Anthropic.AuthenticationError) return { error: "The Anthropic API key is missing or wrong." };
  if (e instanceof Anthropic.RateLimitError) return { error: "Too many requests right now. Wait a minute and try again." };
  if (e instanceof Anthropic.APIError) return { error: `Claude API error (${e.status ?? "network"}). Please try again.` };
  throw e;
}

// ---------- 1. Research with web search (returns plain notes with links) ----------

// Free route: instead of web search, read the outlets' own RSS feeds. The article list is handed
// straight to the next step (one Gemini request instead of two), which keeps each step short.
async function feedResearch(prompt: string, kind: FeedKind): Promise<string | Fail> {
  const { items, outlets } = await gatherFeeds(kind, 7, 70);
  if (items.length < 5) return { error: "Could not read enough news feeds right now. Please try again in a few minutes." };
  return `${prompt}

There is no web search. These are ${items.length} articles published in the past week by ${outlets.join(", ")}. Choose from these articles only: do not add facts that are not in them, and give each story's outlet and exact link from the list.

${feedsAsText(items)}`;
}

async function research(prompt: string, domains: string[] | null, maxSearches: number, kind: FeedKind = "news"): Promise<string | Fail> {
  if (!claudeKey()) return feedResearch(prompt, kind);
  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: prompt }];
  try {
    for (let turn = 0; turn < 5; turn++) {
      const res = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: HOUSE_RULES,
        tools: [
          {
            type: "web_search_20260318",
            name: "web_search",
            max_uses: maxSearches,
            ...(domains ? { allowed_domains: domains } : {}),
          },
        ],
        messages,
      });
      if (res.stop_reason === "refusal") return { error: "Claude declined this research request." };
      messages.push({ role: "assistant", content: res.content });
      if (res.stop_reason === "pause_turn") continue;
      const text = res.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return text || { error: "The search came back empty. Please try again." };
    }
    return { error: "The search took too long. Please try again." };
  } catch (e) {
    return apiError(e);
  }
}

// ---------- 2. Turn notes into structured data ----------

async function structure<T extends z.ZodType>(schema: T, instruction: string, effort: "low" | "medium" | "high", maxTokens = 16000): Promise<z.infer<T> | Fail> {
  if (!claudeKey()) return geminiStructured(schema, HOUSE_RULES, [{ text: instruction }]);
  const client = new Anthropic();
  try {
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort, format: betaZodOutputFormat(schema) },
      system: HOUSE_RULES,
      messages: [{ role: "user", content: instruction }],
    });
    if (res.stop_reason === "refusal") return { error: "Claude declined this request. Check the topic and try again." };
    if (res.stop_reason === "max_tokens" || !res.parsed_output) return { error: "The answer came back incomplete. Please try again." };
    return res.parsed_output as z.infer<T>;
  } catch (e) {
    return apiError(e);
  }
}

// ---------- News gathering (Saturday) ----------

const Story = z.object({
  title: z.string().describe("Short headline in English"),
  summary: z.string().describe("Three or four sentences in English: what happened, when, and why it matters"),
  source: z.string().describe("Outlet name, e.g. BBC Amharic, Addis Standard"),
  url: z.string().describe("Link to the article, or empty if none"),
  region: z.enum(["ETHIOPIA", "AFRICA", "WORLD"]),
  why: z.string().describe("One sentence on why listeners in southern Ethiopia would care"),
});
const StorySet = z.object({ stories: z.array(Story) });
export type FoundStory = z.infer<typeof Story>;

export async function findNews(airDate: string): Promise<{ stories: FoundStory[] } | Fail> {
  if (mock()) return { stories: mockStories() };
  const notes = await research(
    `Today the team is preparing the Saturday news analysis show airing ${describeDate(airDate)}.
Search the outlets available to you for the hottest, most-discussed stories of the past 7 days.
Find 12 candidate stories: about 3 Ethiopian, 3 African (outside Ethiopia) and 6 international. Prefer stories with real consequences for ordinary people (prices, jobs, health, safety, education, sport, technology). Skip rumours and single-source claims.
For each, give the headline, a 3–4 sentence factual summary with dates, the outlet and the article link, and why it matters to listeners in Hawassa and Shashemene.`,
    NEWS_DOMAINS,
    12,
    "news",
  );
  if (typeof notes !== "string") return notes;
  const res = await structure(StorySet, `Turn these research notes into the list of stories. Keep only facts in the notes; keep the links exactly.\n\n${notes}`, "low");
  if ("error" in res) return res;
  return { stories: res.stories.slice(0, 15) };
}

// ---------- This week's 5 or 6 topics, for any of the three shows ----------

const WeeklyTopic = z.object({
  title: z.string().describe("Short headline in English"),
  summary: z.string().describe("Four to six sentences in English: the facts, dates, who is involved, and why it matters now"),
  sources: z.string().describe("Outlets and links used, separated by ' · '"),
  region: z.enum(["ETHIOPIA", "AFRICA", "WORLD"]),
});
const WeeklySet = z.object({ topics: z.array(WeeklyTopic) });
export type WeeklyPick = z.infer<typeof WeeklyTopic>;

const WEEKLY_SEARCH: Record<ShowCode, string> = {
  SAT: "Search mainstream and other credible news sources (for example BBC and BBC Amharic, CNN, Al Jazeera, Reuters, AP, VOA Amharic, DW Amharic, Fana, ENA, EBC, Addis Standard, The Reporter, Africanews) for the hottest stories of the past 7 days that need public attention. Pick 6: 2 Ethiopian, 1 or 2 African (outside Ethiopia), 2 or 3 international. Prefer stories with real consequences for ordinary people; skip rumours and single-source claims; confirm each with at least one reputable outlet.",
  TUE: "Search for this week's most talked-about entertainment and culture stories: Ethiopian music, film, artists, fashion, festivals and traditions, plus big African and international entertainment news. Pick 6: about 3 Ethiopian, 1 African, 2 international.",
  THU: "Find 6 interesting general-knowledge subjects for this week: tie some to recent discoveries or news in science, health, technology, history or geography (search for them), and some to dates around this week. Mix Ethiopian and international subjects.",
};

export async function findWeeklyTopics(show: ShowCode, airDate: string): Promise<{ topics: WeeklyPick[] } | Fail> {
  if (mock()) {
    return {
      topics: mockStories().slice(0, 6).map((st, i) => ({
        title: `Sample ${show === "SAT" ? "news" : show === "TUE" ? "culture" : "knowledge"} topic ${i + 1} (test mode)`,
        summary: st.summary,
        sources: st.source,
        region: st.region,
      })),
    };
  }
  const notes = await research(
    `The team is preparing the ${SHOWS[show].name} show airing ${describeDate(airDate)}.
Show: ${SHOW_BRIEF[show]}
${WEEKLY_SEARCH[show]}
For each topic give a headline, a factual summary with dates, why it matters to listeners in Hawassa and Shashemene, and the outlets with links.`,
    null,
    14,
    show === "SAT" ? "news" : show === "TUE" ? "culture" : "knowledge",
  );
  if (typeof notes !== "string") return notes;
  const res = await structure(WeeklySet, `Turn these research notes into the list of 5 or 6 topics, in the order they should air (most important first). Keep only facts in the notes and keep links exactly.\n\n${notes}`, "low");
  if ("error" in res) return res;
  return { topics: res.topics.slice(0, 6) };
}

// ---------- Topic ideas (Tuesday and Thursday, or Saturday without news search) ----------

const Idea = z.object({
  title: z.string().describe("Short topic title in English"),
  brief: z.string().describe("Two or three sentences in English: the angle, what to cover, and why it suits this show and date"),
  source: z.string().describe("Where the information comes from, or 'general knowledge'"),
});
const IdeaSet = z.object({ ideas: z.array(Idea) });
export type TopicIdea = z.infer<typeof Idea>;

export async function suggestTopics(show: ShowCode, airDate: string, avoid: string[]): Promise<{ ideas: TopicIdea[] } | Fail> {
  if (mock()) return { ideas: mockIdeas(show) };
  const ask = `Suggest 8 topic ideas for the ${SHOWS[show].name} show airing ${describeDate(airDate)}.
Show: ${SHOW_BRIEF[show]}
Mix Ethiopian and international subjects, and connect to anything happening around this date (holidays, festivals, anniversaries, big releases or matches). Each topic must fill about 8 minutes of talk.
${avoid.length ? `Already covered recently, so avoid: ${avoid.join("; ")}.` : ""}`;
  if (show === "TUE") {
    // Culture news changes week to week, so look it up.
    const notes = await research(`${ask}\nSearch for this week's entertainment and culture news to ground at least half the ideas, and give a source for each.`, null, 6, "culture");
    if (typeof notes !== "string") return notes;
    const res = await structure(IdeaSet, `Turn these notes into the 8 topic ideas:\n\n${notes}`, "low");
    return "error" in res ? res : { ideas: res.ideas.slice(0, 10) };
  }
  const res = await structure(IdeaSet, ask, "medium");
  return "error" in res ? res : { ideas: res.ideas.slice(0, 10) };
}

// ---------- Writing one 10-minute segment ----------

const Segment = z.object({
  title_am: z.string().describe("The segment title in Amharic"),
  script: z.string().describe(
    "The full host script in Amharic. Separate paragraphs with blank lines. Put producer cues in square brackets in English, e.g. [music bed], [read slowly]. Start with a hook, end with a one-line hand-off to the ad break.",
  ),
  facts: z.array(z.object({ fact: z.string().describe("A key fact used, in English"), source: z.string().describe("Outlet or reference; write 'CHECK' if it should be verified before air") })),
  estimated_minutes: z.number().describe("Spoken length at a relaxed radio pace"),
});
export type WrittenSegment = z.infer<typeof Segment>;

export async function writeSegment(input: {
  show: ShowCode;
  airDate: string;
  position: number;
  title: string;
  brief: string | null;
  sourceNote: string | null;
  otherTitles: string[];
  total?: number;
}): Promise<WrittenSegment | Fail> {
  const total = input.total ?? 4;
  const minutes = total >= 6 ? "6 to 7 minutes when read aloud (about 650 to 800 Amharic words)" : total === 5 ? "7 to 8 minutes when read aloud (about 800 to 950 Amharic words)" : "8 to 9 minutes when read aloud (about 900 to 1,100 Amharic words)";
  const style =
    input.show === "SAT"
      ? "Structure: what happened (the facts, attributed to their sources), the background, analysis of causes and what may happen next, and an interpretation of what it means for ordinary Ethiopians and listeners in the south. Present different views fairly."
      : input.show === "TUE"
        ? "Structure: a lively hook, the story, the people behind it, its cultural meaning for Ethiopians, and a light closing thought."
        : "Structure: a surprising question as the hook, clear explanation in simple steps, two or three memorable facts, and what listeners can take away or share.";
  if (mock()) return mockSegment(input.title, input.position);
  return structure(
    Segment,
    `Write segment ${input.position} of ${total} for the ${SHOWS[input.show].name} show (${SHOWS[input.show].nameAm}) airing ${describeDate(input.airDate)}.
Show: ${SHOW_BRIEF[input.show]}
Topic: ${input.title}
${input.brief ? `What to cover: ${input.brief}` : ""}
${input.sourceNote ? `Source material: ${input.sourceNote}` : ""}
Other segments in this episode (don't repeat them): ${input.otherTitles.join("; ") || "none yet"}.

${style}
Length: ${minutes}, so all ${total} segments and the ad breaks fit the hour. ${input.position === 1 ? "As the first segment, open with a short welcome to the show." : ""}${input.position === total ? "As the last segment, close the show warmly after it." : ""}
Use only the facts given here and well-established general knowledge. List the key facts you used with their source; mark anything that needs checking with CHECK.`,
    "high",
    20000,
  );
}

// ---------- Test-mode stand-ins ----------

function mockStories(): FoundStory[] {
  const r: Array<[FoundStory["region"], string]> = [
    ["ETHIOPIA", "Addis Standard"], ["ETHIOPIA", "Fana"], ["ETHIOPIA", "ENA"],
    ["AFRICA", "BBC"], ["AFRICA", "Al Jazeera"], ["AFRICA", "DW Amharic"],
    ["WORLD", "CNN"], ["WORLD", "BBC"], ["WORLD", "Al Jazeera"], ["WORLD", "VOA Amharic"], ["WORLD", "DW"], ["WORLD", "The Reporter"],
  ];
  return r.map(([region, source], i) => ({
    title: `Sample ${region.toLowerCase()} story ${i + 1} (test mode)`,
    summary: "A test-mode stand-in. With the Anthropic key set, Claude searches the outlets you chose and writes a real summary here.",
    source,
    url: "",
    region,
    why: "Shows how stories are listed before you pick four.",
  }));
}

function mockIdeas(show: ShowCode): TopicIdea[] {
  return Array.from({ length: 8 }, (_, i) => ({
    title: `Sample ${show === "TUE" ? "culture" : show === "THU" ? "knowledge" : "news"} topic ${i + 1} (test mode)`,
    brief: "A test-mode stand-in. With the Anthropic key set, Claude suggests real topics for this show and date.",
    source: "test mode",
  }));
}

function mockSegment(title: string, position: number): WrittenSegment {
  return {
    title_am: `ርዕስ ${position}: ${title}`,
    script: `[music bed]\n\nውድ አድማጮች፣ እንኳን ደህና መጣችሁ። ይህ የሙከራ ጽሑፍ ነው።\n\nእውነተኛው ስክሪፕት የAnthropic ቁልፍ ሲገባ በClaude ይጻፋል።\n\n[hand-off] ከአጭር ማስታወቂያ በኋላ እንመለሳለን።`,
    facts: [{ fact: "Test-mode sample text", source: "CHECK" }],
    estimated_minutes: 8.5,
  };
}
