import kbData from '@/data/auHealthKb.json';

export interface HealthArticle {
  id: string;
  title: string;
  source: string;
  url: string;
  fetchedDate: string;
  tags: string[];
  summary: string;
  bullets: string[];
  whenToSeekHelp: string;
}

const ARTICLES: HealthArticle[] = kbData as HealthArticle[];

export function getAllHealthArticles(): HealthArticle[] {
  return ARTICLES;
}

export function searchHealthArticles(query: string): HealthArticle[] {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return ARTICLES;

  const tokens = cleaned
    .split(/[^a-z0-9°]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return ARTICLES;

  const scored = ARTICLES.map((article) => {
    const title = article.title.toLowerCase();
    const tags = article.tags.join(' ').toLowerCase();
    const body = `${article.summary} ${article.bullets.join(' ')} ${article.whenToSeekHelp}`.toLowerCase();

    let titleScore = 0;
    if (title.includes(cleaned)) titleScore += 20;
    for (const token of tokens) {
      if (title.includes(token)) titleScore += 10;
    }

    let contentScore = 0;
    if (body.includes(cleaned)) contentScore += 8;
    if (tags.includes(cleaned)) contentScore += 6;
    for (const token of tokens) {
      if (body.includes(token)) contentScore += 3;
      if (tags.includes(token)) contentScore += 2;
    }

    return { article, hasTitleMatch: titleScore > 0, titleScore, contentScore };
  });

  return scored
    .filter((item) => item.titleScore > 0 || item.contentScore > 0)
    .sort((a, b) => {
      // 1. Always show title matches before content-only keyword matches
      if (a.hasTitleMatch !== b.hasTitleMatch) return a.hasTitleMatch ? -1 : 1;
      // 2. Within title matches, rank by title relevance first
      if (b.titleScore !== a.titleScore) return b.titleScore - a.titleScore;
      // 3. Then rank by keyword matches in article contents / tags
      return b.contentScore - a.contentScore;
    })
    .map((item) => item.article);
}
