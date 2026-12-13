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

    let score = 0;
    for (const token of tokens) {
      if (title.includes(token)) score += 6;
      if (tags.includes(token)) score += 5;
      if (body.includes(token)) score += 2;
    }
    return { article, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.article);
}
