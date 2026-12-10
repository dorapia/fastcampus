// 네이버 블로그 검색(NAVER API HUB) 결과를 그대로 보여주기 위한 서버 함수.
// 약관상 검색 결과를 AI 요약·학습에 쓰면 안 되므로 Claude에는 넘기지 않는다.
const ENDPOINT = 'https://naverapihub.apigw.ntruss.com/search/v1/blog';

const MESSAGES = {
  badRequest: '요청 내용을 확인해 주세요.',
  method: '허용되지 않는 요청이에요.',
  noKey: '블로그 후기를 쓰려면 네이버 API 키가 필요해요.',
  failed: '블로그 후기를 불러오지 못했어요.',
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
export function plainText(html = '') {
  return String(html)
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, code) => {
      if (code[0] === '#') {
        const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
      }
      return ENTITIES[code.toLowerCase()] ?? match;
    })
    .trim();
}

export function toReview(item) {
  const link = typeof item?.link === 'string' && /^https?:\/\//.test(item.link) ? item.link.replace(/^http:/, 'https:') : null;
  if (!link) return null;
  const date = /^\d{8}$/.test(item.postdate ?? '') ? `${item.postdate.slice(0, 4)}.${item.postdate.slice(4, 6)}.${item.postdate.slice(6)}` : '';
  return {
    title: plainText(item.title).slice(0, 120),
    description: plainText(item.description).slice(0, 300),
    blogger: plainText(item.bloggername).slice(0, 40),
    date,
    link,
  };
}

const reply = (status, body, cache = 'no-store') => Response.json(body, { status, headers: { 'Cache-Control': cache } });

export function createReviewsHandler({ clientId, clientSecret, fetchFn = fetch }) {
  return async request => {
    if (request.method !== 'GET') return reply(405, { error: MESSAGES.method });
    if (!clientId || !clientSecret) return reply(503, { error: MESSAGES.noKey });
    const query = (new URL(request.url).searchParams.get('q') ?? '').trim();
    if (query.length < 1 || query.length > 80) return reply(400, { error: MESSAGES.badRequest });

    const url = `${ENDPOINT}?${new URLSearchParams({ query, display: '3', sort: 'sim' })}`;
    let response;
    try {
      response = await fetchFn(url, {
        headers: { 'X-NCP-APIGW-API-KEY-ID': clientId, 'X-NCP-APIGW-API-KEY': clientSecret },
      });
    } catch {
      return reply(502, { error: MESSAGES.failed });
    }
    if (!response.ok) {
      console.error('naver search error', response.status);
      return reply(502, { error: MESSAGES.failed });
    }
    let data;
    try {
      data = await response.json();
    } catch {
      return reply(502, { error: MESSAGES.failed });
    }
    const items = (Array.isArray(data?.items) ? data.items : []).map(toReview).filter(Boolean).slice(0, 3);
    // 같은 가게는 하루 동안 Vercel 캐시에서 돌려줘 호출 수를 아낀다.
    return reply(200, { items, total: Number(data?.total) || 0 }, 'public, s-maxage=86400, max-age=600');
  };
}
