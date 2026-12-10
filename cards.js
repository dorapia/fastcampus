// 결과 카드, 블로그 후기, 공유 링크, 투표 화면. 브라우저 전용.
import { regionOf } from './lib/places-core.js';
import { MAX_SHARED, encodeShare, decodeShare } from './lib/share-core.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const placeInfo = place => `${place.category.split('>').pop().trim() || '음식점'} · ${place.distance}m`;
export const mapUrl = place => place.url.replace(/^http:/, 'https:');

function link(href, text) {
  const a = el('a', 'button small', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

/* 블로그 후기 */
const reviewCache = new Map();

async function fetchReviews(place) {
  const query = `${place.name} ${regionOf(place.address)}`.trim().slice(0, 80);
  if (!reviewCache.has(query)) {
    reviewCache.set(query, fetch(`/api/reviews?q=${encodeURIComponent(query)}`).then(async response => {
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || '블로그 후기를 불러오지 못했어요.');
      return body;
    }));
  }
  try {
    return await reviewCache.get(query);
  } catch (error) {
    reviewCache.delete(query); // 실패한 요청은 다음에 다시 시도한다
    throw error;
  }
}

function reviewButton(place, box) {
  const button = el('button', 'small', '📝 블로그 후기');
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', async () => {
    const open = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!open));
    box.hidden = open;
    if (open || box.dataset.loaded) return;
    box.replaceChildren(el('p', 'hint', '불러오는 중…'));
    try {
      const { items } = await fetchReviews(place);
      box.dataset.loaded = '1';
      if (!items.length) {
        box.replaceChildren(el('p', 'hint', '검색된 블로그 후기가 없어요.'));
        return;
      }
      const list = el('ul', 'reviews');
      for (const item of items) {
        const li = el('li');
        const a = link(item.link, item.title || '(제목 없음)');
        a.className = 'review-title';
        li.append(a, el('p', 'review-desc', item.description), el('p', 'hint', [item.blogger, item.date].filter(Boolean).join(' · ')));
        list.append(li);
      }
      box.replaceChildren(list, el('p', 'hint source', '네이버 블로그 검색 결과 · 광고·협찬 글일 수 있어요'));
    } catch (error) {
      box.replaceChildren(el('p', 'hint', error.message));
    }
  });
  return button;
}

// 가게 카드 하나. vote가 있으면 투표 버튼을 단다: { count, mine, leader, onVote }
export function placeCard(place, { reason = place.reason, vote } = {}) {
  const li = el('li', 'card');
  const head = el('div', 'card-head');
  head.append(el('strong', '', place.name), el('span', 'hint', placeInfo(place)));
  li.append(head);
  if (reason) li.append(el('p', 'reason', reason));
  const actions = el('div', 'card-actions');
  const box = el('div', 'review-box');
  box.hidden = true;
  if (vote) {
    const button = el('button', 'vote small', `👍 ${vote.count}`);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(vote.mine));
    button.setAttribute('aria-label', `${place.name}에 투표 (${vote.count}표)`);
    button.addEventListener('click', () => vote.onVote(button));
    actions.append(button);
    if (vote.leader) li.classList.add('leader');
  }
  actions.append(link(mapUrl(place), '🗺️ 지도·별점'), reviewButton(place, box));
  li.append(actions, box);
  return li;
}

/* 공유 */
export function sharePayload(title, places) {
  return {
    title: title.slice(0, 60),
    places: places.slice(0, MAX_SHARED).map(p => ({
      id: p.id,
      name: p.name.slice(0, 60),
      category: p.category.slice(0, 80),
      distance: p.distance,
      url: p.url,
      reason: (p.reason || '').slice(0, 300),
      address: (p.address || '').slice(0, 100),
    })),
  };
}

const pageUrl = query => `${location.origin}${location.pathname}?${query}`;

// 투표 저장소가 있으면 투표 링크, 없으면 결과만 담은 링크를 만든다.
export async function createShareLink(payload) {
  try {
    const response = await fetch('/api/polls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (response.ok) {
      const { id } = await response.json();
      return { url: pageUrl(`poll=${encodeURIComponent(id)}`), voting: true };
    }
  } catch {
    // 아래의 결과만 담은 링크로 넘어간다
  }
  return { url: pageUrl(`s=${encodeShare(payload)}`), voting: false };
}

// 휴대폰은 공유창, 아니면 클립보드. 둘 다 안 되면 false.
export async function sendLink(url, title) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text: `${title} — 어디 갈지 골라줘!`, url });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'manual';
  }
}

/* 공유받은 화면 */
function voterId(storage) {
  const KEY = 'lunch.voter';
  try {
    const saved = storage?.getItem(KEY);
    if (saved && /^[A-Za-z0-9-]{8,40}$/.test(saved)) return saved;
  } catch { /* 저장이 막혀 있으면 이번 방문 동안만 쓴다 */ }
  const id = crypto.randomUUID();
  try { storage?.setItem(KEY, id); } catch { /* 위와 같음 */ }
  return id;
}

export function startSharedView(params, storage) {
  const $ = id => document.getElementById(id);
  const pollId = params.get('poll');
  const encoded = params.get('s');
  if (!pollId && !encoded) return false;

  for (const id of ['tabs', 'tab-nearby', 'tab-menu']) $(id).hidden = true;
  $('shared').hidden = false;
  const setStatus = text => { $('shared-status').textContent = text; };

  $('shared-copy').addEventListener('click', async () => {
    const result = await sendLink(location.href, $('shared-title').textContent || '점심 뭐 먹지');
    setStatus({ shared: '', cancelled: '', copied: '링크를 복사했어요.', manual: `이 주소를 복사해 주세요: ${location.href}` }[result]);
  });

  if (!pollId) {
    const share = decodeShare(encoded);
    if (!share) {
      $('shared-title').textContent = '링크를 읽을 수 없어요';
      $('shared-info').textContent = '주소가 잘렸거나 잘못된 링크예요.';
      return true;
    }
    document.title = share.title || '점심 후보';
    $('shared-title').textContent = share.title || '점심 후보';
    $('shared-info').textContent = `${share.places.length}곳 · 이 링크는 결과만 보여주고 투표는 할 수 없어요.`;
    $('shared-list').replaceChildren(...share.places.map(place => placeCard(place)));
    return true;
  }

  const voter = voterId(storage);
  let busy = false;
  let mine = null;
  const buttons = new Map(); // 가게 id → 투표 버튼. 갱신할 때 카드를 다시 만들지 않아 펼친 후기가 유지된다.

  function render(poll) {
    mine = poll.mine;
    const max = Math.max(0, ...Object.values(poll.counts));
    $('shared-info').textContent = `${poll.places.length}곳 중 마음에 드는 곳 하나에 👍 · ${poll.voters}명 참여 · 7일 동안 열려 있어요`;
    if (!buttons.size) {
      document.title = poll.title || '점심 투표';
      $('shared-title').textContent = poll.title || '점심 투표';
      $('shared-list').replaceChildren(...poll.places.map(place => {
        const card = placeCard(place, {
          vote: { count: 0, mine: false, leader: false, onVote: () => vote(mine === place.id ? null : place.id) },
        });
        buttons.set(place.id, card.querySelector('.vote'));
        return card;
      }));
      $('shared-refresh').hidden = false;
    }
    for (const place of poll.places) {
      const button = buttons.get(place.id);
      const count = poll.counts[place.id] ?? 0;
      button.textContent = `👍 ${count}`;
      button.setAttribute('aria-pressed', String(mine === place.id));
      button.setAttribute('aria-label', `${place.name}에 투표 (${count}표)`);
      button.closest('.card').classList.toggle('leader', max > 0 && count === max);
    }
  }

  async function load() {
    if (busy) return;
    try {
      const response = await fetch(`/api/polls?id=${encodeURIComponent(pollId)}&voter=${encodeURIComponent(voter)}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || '투표를 불러오지 못했어요.');
      render(body);
      setStatus('');
    } catch (error) {
      if (!$('shared-list').children.length) $('shared-title').textContent = '투표를 열 수 없어요';
      setStatus(error.message);
    }
  }

  async function vote(placeId) {
    if (busy) return;
    busy = true;
    setStatus('투표하는 중…');
    try {
      const response = await fetch('/api/polls', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: pollId, voter, placeId }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || '투표하지 못했어요.');
      render(body);
      setStatus(placeId ? '투표했어요. 다시 누르면 취소돼요.' : '투표를 취소했어요.');
    } catch (error) {
      setStatus(error.message);
    } finally {
      busy = false;
    }
  }

  $('shared-refresh').addEventListener('click', load);
  // 다른 사람이 투표한 결과가 보이도록, 화면을 보고 있는 동안 15초마다 갱신한다.
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  $('shared-title').textContent = '불러오는 중…';
  load();
  return true;
}
