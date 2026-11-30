import { GoogleGenAI } from "@google/genai";

export interface AcademicSourceItem {
  title: string;
  url: string;
  publisher: string;
  snippet: string;
  sourceType: "wikipedia" | "web";
}

export interface AcademicSearchResponse {
  found: boolean;
  query: string;
  sources: AcademicSourceItem[];
  groundedBrief: string;
  usedGoogleGrounding: boolean;
  creditsBlocked?: boolean;
}

const WIKI_USER_AGENT =
  "NolanVoiceStudio/1.0 (https://nolan.assistant.local; educational-research-helper)";

const FILLER_PREFIX_REGEX =
  /^(?:ช่วย|รบกวน|อยากทราบว่า|อยากรู้ว่า|ถามหน่อยว่า|ขอข้อมูล|ข้อมูลทางวิชาการ(?:เรื่อง|เกี่ยวกับ)?|ข้อมูล(?:เรื่อง|เกี่ยวกับ)?|ช่วยหาข้อมูล(?:เรื่อง|เกี่ยวกับ)?|ช่วยค้นหา(?:เรื่อง|เกี่ยวกับ)?|ค้นหา(?:เรื่อง|เกี่ยวกับ)?|อธิบาย(?:เรื่อง|เกี่ยวกับ)?|เล่าเรื่อง|ความรู้เรื่อง|please\s+explain|can\s+you\s+explain|tell\s+me\s+about|what\s+is|what\s+are|who\s+is|who\s+was|search\s+for|look\s+up)\s+/gi;

const FILLER_SUFFIX_REGEX =
  /\s*(?:คืออะไร|หมายถึงอะไร|หมายความว่ายังไง|เป็นอย่างไร|เป็นยังไง|ในวิกิพีเดีย|จากวิกิพีเดีย|วิกิพีเดีย|ตามอินเทอร์เน็ต|พร้อมอ้างอิง|และอ้างอิง|อ้างอิงด้วย|หน่อยครับ|หน่อยค่ะ|หน่อย|ให้หน่อย|ทีครับ|ด้วยครับ|นะครับ|นะค่ะ|ครับ|ค่ะ|on\s+wikipedia|from\s+wikipedia|with\s+sources?|with\s+citations?)+$/gi;

interface CachedEntry {
  expiresAt: number;
  value: AcademicSearchResponse;
}

const searchCache = new Map<string, CachedEntry>();
const CACHE_TTL_MS = 120_000;

export function cleanAcademicTopicQuery(raw: string): string {
  let q = raw.trim().replace(/[?!."“”'()]+/g, " ").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) {
    q = q.replace(FILLER_PREFIX_REGEX, "").replace(FILLER_SUFFIX_REGEX, "").trim();
  }
  return q || raw.trim();
}

function cleanWikiExtract(text: string, maxChars = 520): string {
  const normalized = text
    .replace(/\([^)]*\)/g, (m) => (m.length > 45 ? "" : m))
    .replace(/\s+/g, " ")
    .trim();
  if (normalized.length <= maxChars) return normalized;
  const sliced = normalized.slice(0, maxChars);
  const lastPeriod = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf(" "));
  return (lastPeriod > 140 ? sliced.slice(0, lastPeriod) : sliced).trim();
}

async function queryWikipediaLang(
  wikiLang: "th" | "en",
  query: string
): Promise<AcademicSourceItem[]> {
  const cleaned = cleanAcademicTopicQuery(query);
  if (!cleaned) return [];

  const searchUrl = new URL(`https://${wikiLang}.wikipedia.org/w/api.php`);
  searchUrl.searchParams.set("action", "query");
  searchUrl.searchParams.set("list", "search");
  searchUrl.searchParams.set("srsearch", cleaned);
  searchUrl.searchParams.set("srlimit", "3");
  searchUrl.searchParams.set("format", "json");
  searchUrl.searchParams.set("utf8", "1");

  const searchRes = await fetch(searchUrl.toString(), {
    headers: { "User-Agent": WIKI_USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(4200),
  });
  if (!searchRes.ok) return [];

  const searchJson = (await searchRes.json()) as {
    query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
  };
  const hits = searchJson.query?.search ?? [];
  if (hits.length === 0) return [];

  const pageIds = hits.slice(0, 2).map((h) => String(h.pageid)).join("|");
  const extractUrl = new URL(`https://${wikiLang}.wikipedia.org/w/api.php`);
  extractUrl.searchParams.set("action", "query");
  extractUrl.searchParams.set("prop", "extracts|info");
  extractUrl.searchParams.set("inprop", "url");
  extractUrl.searchParams.set("exintro", "1");
  extractUrl.searchParams.set("explaintext", "1");
  extractUrl.searchParams.set("exsentences", "4");
  extractUrl.searchParams.set("pageids", pageIds);
  extractUrl.searchParams.set("format", "json");
  extractUrl.searchParams.set("utf8", "1");

  const extractRes = await fetch(extractUrl.toString(), {
    headers: { "User-Agent": WIKI_USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(4200),
  });
  if (!extractRes.ok) return [];

  const extractJson = (await extractRes.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          title?: string;
          extract?: string;
          fullurl?: string;
        }
      >;
    };
  };

  const pages = extractJson.query?.pages ?? {};
  const results: AcademicSourceItem[] = [];
  for (const hit of hits.slice(0, 2)) {
    const page = pages[String(hit.pageid)];
    const title = page?.title || hit.title;
    const rawSnippet =
      page?.extract ||
      (hit.snippet ? hit.snippet.replace(/<[^>]+>/g, "") : "");
    const snippet = cleanWikiExtract(rawSnippet);
    if (!title || !snippet) continue;
    const canonicalUrl =
      page?.fullurl ||
      `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(
        title.replace(/\s+/g, "_")
      )}`;
    results.push({
      title,
      url: canonicalUrl,
      publisher: wikiLang === "th" ? "วิกิพีเดีย (Wikipedia TH)" : "Wikipedia",
      snippet,
      sourceType: "wikipedia",
    });
  }
  return results;
}

async function queryGeminiSearchGrounding(
  query: string,
  language: "th" | "en"
): Promise<{
  brief: string;
  sources: AcademicSourceItem[];
  creditsBlocked?: boolean;
}> {
  const rawKey = process.env.GEMINI_API_KEY || "";
  const apiKey = rawKey.trim().replace(/^["']|["']$/g, "");
  if (!apiKey) {
    return { brief: "", sources: [] };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const prompt =
      language === "th"
        ? `ค้นหาข้อมูลเชิงวิชาการหรือข้อเท็จจริงที่เชื่อถือได้เพื่อตอบคำถาม: "${query}" สรุปเป็นภาษาไทยที่กระชับ ชัดเจน ถูกต้อง 2-3 ประโยค พร้อมระบุชื่อแหล่งอ้างอิงหลัก (เช่น วิกิพีเดีย สถาบันวิชาการ หรือแหล่งข้อมูลทางการ) ห้ามใช้ Markdown หรืออ่าน URL ยาวๆ`
        : `Search reliable academic and encyclopedic sources to answer: "${query}". Summarize accurately in 2-3 clear spoken English sentences and name the main reference source (such as Wikipedia or an academic institution). Do not use Markdown or raw URLs.`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const brief = (response.text || "").trim();
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    const webSources: AcademicSourceItem[] = [];

    if (Array.isArray(chunks)) {
      for (const chunk of chunks) {
        const uri = chunk?.web?.uri;
        const title = chunk?.web?.title;
        if (!uri || !title) continue;
        let publisher = "Web Source";
        let sourceType: "wikipedia" | "web" = "web";
        try {
          const parsed = new URL(uri);
          const host = parsed.hostname.replace(/^www\./, "");
          if (host.includes("wikipedia.org")) {
            sourceType = "wikipedia";
            publisher = host.startsWith("th.")
              ? "วิกิพีเดีย (Wikipedia TH)"
              : "Wikipedia";
          } else {
            publisher = host;
          }
        } catch {
          // ignore malformed host
        }
        webSources.push({
          title: title.trim(),
          url: uri,
          publisher,
          snippet: brief.slice(0, 220),
          sourceType,
        });
      }
    }

    return {
      brief,
      sources: webSources.slice(0, 4),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    const isBlocked =
      msg.includes("prepayment credits") ||
      msg.includes("credits are depleted") ||
      msg.includes("resource_exhausted") ||
      msg.includes("quota") ||
      msg.includes("api key not valid") ||
      msg.includes("permission_denied");
    return {
      brief: "",
      sources: [],
      creditsBlocked: isBlocked,
    };
  }
}

export async function searchAcademicSources(params: {
  query: string;
  englishQuery?: string;
  language: "th" | "en";
  allowGoogleGrounding?: boolean;
}): Promise<AcademicSearchResponse> {
  const { query, englishQuery, language, allowGoogleGrounding = true } = params;
  const cleanedTopic = cleanAcademicTopicQuery(query);
  const cleanedEnTopic = englishQuery ? cleanAcademicTopicQuery(englishQuery) : "";
  const cacheKey = `${language}::${cleanedTopic.toLowerCase()}::${cleanedEnTopic.toLowerCase()}`;

  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const hasThaiChars = /[\u0E00-\u0E7F]/.test(cleanedTopic);

  const [thWikiRes, enWikiRes, groundingRes] = await Promise.allSettled([
    language === "th" || hasThaiChars
      ? queryWikipediaLang("th", cleanedTopic)
      : Promise.resolve<AcademicSourceItem[]>([]),
    queryWikipediaLang("en", cleanedEnTopic || cleanedTopic),
    allowGoogleGrounding
      ? queryGeminiSearchGrounding(query, language)
      : Promise.resolve({ brief: "", sources: [] as AcademicSourceItem[], creditsBlocked: false }),
  ]);

  const thWiki = thWikiRes.status === "fulfilled" ? thWikiRes.value : [];
  const enWiki = enWikiRes.status === "fulfilled" ? enWikiRes.value : [];
  const grounding =
    groundingRes.status === "fulfilled"
      ? groundingRes.value
      : { brief: "", sources: [] as AcademicSourceItem[], creditsBlocked: false };

  const seenUrls = new Set<string>();
  const combinedSources: AcademicSourceItem[] = [];
  const pushUnique = (item: AcademicSourceItem) => {
    const normUrl = item.url.replace(/\/$/, "").toLowerCase();
    const normTitle = item.title.toLowerCase();
    if (seenUrls.has(normUrl) || seenUrls.has(normTitle)) return;
    seenUrls.add(normUrl);
    seenUrls.add(normTitle);
    combinedSources.push(item);
  };

  for (const s of thWiki) pushUnique(s);
  for (const s of enWiki) pushUnique(s);
  for (const s of grounding.sources) pushUnique(s);

  const primarySnippet =
    grounding.brief ||
    thWiki[0]?.snippet ||
    enWiki[0]?.snippet ||
    "";

  const result: AcademicSearchResponse = {
    found: combinedSources.length > 0 || Boolean(primarySnippet),
    query: cleanedTopic,
    sources: combinedSources.slice(0, 4),
    groundedBrief: primarySnippet,
    usedGoogleGrounding: Boolean(grounding.brief),
    creditsBlocked: grounding.creditsBlocked,
  };

  if (result.found) {
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      value: result,
    });
  }

  return result;
}
