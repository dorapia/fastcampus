import { cleanShare, tally } from './share-core.js';

export const POLL_TTL = 7 * 24 * 60 * 60; // 7일 뒤 자동 삭제
const ID = /^[A-Za-z0-9]{10}$/;
const VOTER = /^[A-Za-z0-9-]{8,40}$/;

const MESSAGES = {
  badRequest: '요청 내용을 확인해 주세요.',
  method: '허용되지 않는 요청이에요.',
  noStore: '투표 저장소가 설정되지 않았어요.',
  notFound: '투표를 찾을 수 없어요. 7일이 지나 사라졌을 수 있어요.',
  failed: '투표 저장소에 연결하지 못했어요.',
};

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export function newId(random = crypto.getRandomValues.bind(crypto)) {
  const bytes = random(new Uint8Array(10));
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('');
}

const reply = (status, body, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const failure = (status, error) => reply(status, { error });

async function readJson(request) {
  try {
    return JSON.parse(await request.text());
  } catch {
    return null;
  }
}

// store: { get, setPoll, getVotes, setVote, removeVote } — lib/redis-store.js 참고. 없으면 null.
export function createPollsHandler(store, makeId = newId) {
  async function load(id) {
    const raw = await store.get(`poll:${id}`);
    return raw ? JSON.parse(raw) : null;
  }

  async function view(id, voter, poll) {
    const votes = await store.getVotes(id);
    return {
      id,
      title: poll.title,
      places: poll.places,
      counts: tally(votes, poll.places),
      voters: Object.keys(votes).length,
      mine: voter ? votes[voter] ?? null : null,
    };
  }

  return async request => {
    if (!store) return failure(503, MESSAGES.noStore);
    const url = new URL(request.url);
    try {
      if (request.method === 'POST') {
        const share = cleanShare(await readJson(request));
        if (!share) return failure(400, MESSAGES.badRequest);
        const id = makeId();
        await store.setPoll(id, JSON.stringify({ ...share, createdAt: Date.now() }), POLL_TTL);
        return reply(201, { id });
      }

      if (request.method === 'GET') {
        const id = url.searchParams.get('id') ?? '';
        const voter = url.searchParams.get('voter') ?? '';
        if (!ID.test(id) || (voter && !VOTER.test(voter))) return failure(400, MESSAGES.badRequest);
        const poll = await load(id);
        if (!poll) return failure(404, MESSAGES.notFound);
        return reply(200, await view(id, voter, poll));
      }

      if (request.method === 'PUT') {
        const body = await readJson(request);
        const { id, voter, placeId } = body ?? {};
        if (typeof id !== 'string' || !ID.test(id) || typeof voter !== 'string' || !VOTER.test(voter)) {
          return failure(400, MESSAGES.badRequest);
        }
        if (placeId !== null && typeof placeId !== 'string') return failure(400, MESSAGES.badRequest);
        const poll = await load(id);
        if (!poll) return failure(404, MESSAGES.notFound);
        if (placeId === null) await store.removeVote(id, voter);
        else if (poll.places.some(p => p.id === placeId)) await store.setVote(id, voter, placeId, POLL_TTL);
        else return failure(400, MESSAGES.badRequest);
        return reply(200, await view(id, voter, poll));
      }

      return failure(405, MESSAGES.method);
    } catch (error) {
      console.error('poll store error', error?.message ?? 'unknown');
      return failure(502, MESSAGES.failed);
    }
  };
}

// 로컬 실행과 테스트용. 서버를 끄면 사라진다.
export function memoryStore() {
  const polls = new Map();
  const votes = new Map();
  return {
    get: async key => polls.get(key) ?? null,
    setPoll: async (id, value) => { polls.set(`poll:${id}`, value); },
    getVotes: async id => Object.fromEntries(votes.get(id) ?? []),
    setVote: async (id, voter, placeId) => {
      if (!votes.has(id)) votes.set(id, new Map());
      votes.get(id).set(voter, placeId);
    },
    removeVote: async (id, voter) => { votes.get(id)?.delete(voter); },
  };
}
