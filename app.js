import { loadList, saveList } from './lib/store.js';
import { addMenu, removeMenu, pickOne } from './lib/menu.js';
import { filterByTypes, pickPlaces, pushRecent } from './lib/places-core.js';
import { createLatest } from './lib/latest.js';
import { getMyLocation, searchSpots, searchRestaurants } from './places.js';
import { requestRecommendation } from './lib/ai-client.js';
import { locationMessage } from './lib/location.js';
import { placeCard, sharePayload, createShareLink, sendLink, startSharedView } from './cards.js';
import { MAX_SHARED } from './lib/share-core.js';

const $ = id => document.getElementById(id);

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/* 탭 */
for (const button of document.querySelectorAll('.tabs button')) {
  button.addEventListener('click', () => {
    for (const other of document.querySelectorAll('.tabs button')) {
      const selected = other === button;
      other.setAttribute('aria-pressed', String(selected));
      $(`tab-${other.dataset.tab}`).hidden = !selected;
    }
  });
}

/* 내 메뉴 */
const MENU_KEY = 'lunch.menus';
let menus = loadList(safeStorage(), MENU_KEY);
let lastMenu = null;

function renderMenus() {
  $('menu-list').replaceChildren(...menus.map(name => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '삭제';
    remove.addEventListener('click', () => updateMenus(removeMenu(menus, name)));
    item.append(label, remove);
    return item;
  }));
  $('menu-empty').hidden = menus.length > 0;
  $('menu-pick').disabled = menus.length === 0;
}

function updateMenus(next) {
  menus = next;
  saveList(safeStorage(), MENU_KEY, menus);
  if (!menus.includes(lastMenu)) $('menu-result').hidden = true;
  renderMenus();
}

$('menu-form').addEventListener('submit', event => {
  event.preventDefault();
  const next = addMenu(menus, $('menu-input').value);
  if (next === menus) return;
  $('menu-input').value = '';
  updateMenus(next);
});

$('menu-pick').addEventListener('click', () => {
  lastMenu = pickOne(menus, lastMenu);
  $('menu-result').textContent = `오늘은 ${lastMenu}!`;
  $('menu-result').hidden = false;
});

renderMenus();

/* 주변 식당 */
const RECENT_KEY = 'lunch.recent';
const RECENT_LIMIT = 15;
const MESSAGES = {
  empty: '조건에 맞는 식당이 없어요. 거리나 종류를 넓혀 보세요.',
  failed: '지도 검색에 실패했어요. 잠시 후 다시 시도해 주세요.',
  noKey: '지도를 쓰려면 config.js에 카카오 JavaScript 키를 넣어 주세요.',
  relaxed: '새로운 곳이 모자라서 최근에 뽑힌 곳도 넣었어요.',
  aiFailed: 'AI 추천에 실패했어요. 랜덤으로 골라볼까요?',
  filterFailed: 'AI로 거르지 못해서 전체 목록을 보여드려요.',
  noMatch: '적은 조건에 맞는 곳이 없어요. 조건을 바꾸거나 거리를 넓혀 보세요.',
};
const nextSearch = createLatest(); // 기준 위치·거리 검색
const nextSpots = createLatest(); // 장소 이름 검색
const nextAi = createLatest(); // AI 추천·거르기 요청

let center = null;
let places = [];
let shown = []; // 지금 화면에 보이는 결과 (공유할 대상)
let recent = loadList(safeStorage(), RECENT_KEY);

const setStatus = text => { $('status').textContent = text; };
// 위치 안내는 누른 버튼 바로 아래에 보여준다.
function setLocateStatus(text = '') {
  $('locate-status').textContent = text;
  $('locate-status').hidden = !text;
}
const errorMessage = error => (error.message === 'no-key' ? MESSAGES.noKey : MESSAGES.failed);
const radius = () => Number(document.querySelector('input[name="radius"]:checked').value);
const count = () => Number(document.querySelector('input[name="count"]:checked').value);
const selectedTypes = () => [...document.querySelectorAll('input[name="type"]:checked')].map(input => input.value);
const situation = () => $('situation').value.trim();

function getCandidates() {
  return filterByTypes(places, selectedTypes());
}

function freshCandidates() {
  const candidates = getCandidates();
  if (!$('exclude-recent').checked) return { pool: candidates, relaxed: false };
  const fresh = candidates.filter(place => !recent.includes(place.id));
  return fresh.length >= Math.min(count(), candidates.length)
    ? { pool: fresh, relaxed: false }
    : { pool: candidates, relaxed: true };
}

function clearResults() {
  $('results').hidden = true;
  $('ai-fallback').hidden = true;
  $('share-box').hidden = true;
  shown = [];
}

// 휴대폰에서는 결과가 화면 아래에 생기므로 보이는 곳까지 스크롤한다.
const reveal = element => element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

// 사용자가 다른 동작을 하면 진행 중이던 AI 응답은 버린다.
function cancelAi() {
  nextAi();
  setBusy(false);
  $('ai-fallback').hidden = true;
}

function setBusy(busy) {
  const enabled = !busy && getCandidates().length > 0;
  for (const id of ['ai-pick', 'random', 'show-list']) $(id).disabled = !enabled;
}

function setActionsEnabled(enabled) {
  nextAi(); // 조건이 바뀌면 진행 중이던 AI 응답은 버린다
  for (const id of ['ai-pick', 'random', 'show-list']) $(id).disabled = !enabled;
}

function refresh() {
  clearResults();
  const total = getCandidates().length;
  setActionsEnabled(total > 0);
  setStatus(total ? `후보 ${total}곳` : MESSAGES.empty);
}

function showCenter() {
  $('center-label').textContent = center ? `기준 위치: ${center.label}` : '기준 위치를 먼저 정해 주세요.';
}

function resetPlaces() {
  places = [];
  clearResults();
  setActionsEnabled(false);
}

async function load() {
  if (!center) return;
  const isCurrent = nextSearch();
  resetPlaces();
  setStatus('주변 식당을 찾는 중…');
  try {
    const found = await searchRestaurants(center, radius());
    if (!isCurrent()) return;
    places = found;
    refresh();
  } catch (error) {
    if (isCurrent()) setStatus(errorMessage(error));
  }
}

function setCenter(next) {
  center = next;
  showCenter();
  setLocateStatus();
  nextSpots();
  $('spot-list').replaceChildren();
  load();
}

$('locate').addEventListener('click', async () => {
  const isCurrent = nextSearch();
  nextSpots();
  center = null;
  showCenter();
  resetPlaces();
  setStatus('');
  setLocateStatus('위치를 확인하는 중…');
  try {
    const position = await getMyLocation();
    if (isCurrent()) setCenter({ ...position, label: '내 위치' });
  } catch (error) {
    if (isCurrent()) setLocateStatus(locationMessage(error));
  }
});

$('spot-form').addEventListener('submit', async event => {
  event.preventDefault();
  const keyword = $('spot-input').value.trim();
  if (!keyword) return;
  const isCurrent = nextSpots();
  $('spot-list').replaceChildren();
  try {
    const spots = await searchSpots(keyword);
    if (!isCurrent()) return;
    if (!spots.length) setStatus('검색된 장소가 없어요. 다른 이름으로 검색해 보세요.');
    $('spot-list').replaceChildren(...spots.map(spot => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'spot';
      button.textContent = `${spot.name} (${spot.address})`;
      button.addEventListener('click', () => setCenter({ lat: spot.lat, lng: spot.lng, label: spot.name }));
      item.append(button);
      return item;
    }));
  } catch (error) {
    if (isCurrent()) setStatus(errorMessage(error));
  }
});

for (const input of document.querySelectorAll('input[name="radius"]')) {
  input.addEventListener('change', () => load());
}

function typesChanged() {
  $('type-all').checked = selectedTypes().length === 0;
  if (places.length) refresh();
}
$('type-all').addEventListener('change', () => {
  for (const input of document.querySelectorAll('input[name="type"]')) input.checked = false;
  typesChanged();
});
for (const input of document.querySelectorAll('input[name="type"]')) {
  input.addEventListener('change', typesChanged);
}

// items: [{ place, reason }]. kind: 'pick'이면 최근 목록에 넣고 '다시 고르기'를 보여준다.
function showResults(title, items, kind) {
  if (kind === 'pick') {
    for (const { place } of items) recent = pushRecent(recent, place.id, RECENT_LIMIT);
    saveList(safeStorage(), RECENT_KEY, recent);
  }
  shown = items.map(({ place, reason = '' }) => ({ ...place, reason }));
  $('results-title').textContent = title;
  $('result-list').replaceChildren(...shown.map(place => placeCard(place)));
  $('again').hidden = kind !== 'pick';
  $('share-box').hidden = true;
  $('share').hidden = shown.length === 0;
  $('results').hidden = false;
  reveal($('results'));
}

function pickRandom() {
  const candidates = getCandidates();
  const { picks, ignoredRecent } = pickPlaces(candidates, $('exclude-recent').checked ? recent : [], count());
  if (!picks.length) return;
  cancelAi();
  setStatus(ignoredRecent ? MESSAGES.relaxed : `후보 ${candidates.length}곳`);
  showResults(`🎲 랜덤 ${picks.length}곳`, picks.map(place => ({ place })), 'pick');
}

$('ai-pick').addEventListener('click', async () => {
  const { pool, relaxed } = freshCandidates();
  if (!pool.length) return;
  const isCurrent = nextAi();
  setBusy(true);
  $('ai-fallback').hidden = true;
  setStatus('AI가 고르는 중…');
  try {
    const picks = await requestRecommendation(fetch, situation(), pool, { mode: 'pick', count: count() });
    if (!isCurrent()) return;
    setStatus(relaxed ? MESSAGES.relaxed : `후보 ${pool.length}곳`);
    showResults(`✨ AI 추천 ${picks.length}곳`, picks, 'pick');
  } catch {
    if (!isCurrent()) return;
    setStatus(MESSAGES.aiFailed);
    $('ai-fallback').hidden = false;
    reveal($('ai-fallback'));
  } finally {
    if (isCurrent()) setBusy(false);
  }
});

$('random').addEventListener('click', pickRandom);
$('again').addEventListener('click', pickRandom);
$('ai-fallback').addEventListener('click', pickRandom);

function showFullList(note = '') {
  const candidates = getCandidates();
  setStatus(note || `후보 ${candidates.length}곳`);
  showResults(`📋 전체 ${candidates.length}곳`, candidates.map(place => ({ place })), 'list');
}

// 상황을 적었으면 AI가 그 조건에 맞는 곳만 골라 목록으로 보여준다.
$('show-list').addEventListener('click', async () => {
  cancelAi();
  const text = situation();
  if (!text) return showFullList();
  const candidates = getCandidates();
  const isCurrent = nextAi();
  setBusy(true);
  setStatus('AI가 조건에 맞는 곳을 고르는 중…');
  try {
    const matches = await requestRecommendation(fetch, text, candidates, { mode: 'filter' });
    if (!isCurrent()) return;
    if (!matches.length) {
      clearResults();
      setStatus(MESSAGES.noMatch);
      return;
    }
    setStatus(`후보 ${candidates.length}곳 중 ${matches.length}곳`);
    showResults(`🔎 "${text.slice(0, 20)}${text.length > 20 ? '…' : ''}" 조건에 맞는 ${matches.length}곳`, matches, 'list');
  } catch {
    if (isCurrent()) showFullList(MESSAGES.filterFailed);
  } finally {
    if (isCurrent()) setBusy(false);
  }
});

/* 공유 */
$('share').addEventListener('click', async () => {
  if (!shown.length) return;
  const title = `${center?.label ?? ''} 근처 점심 후보`.trim();
  const payload = sharePayload(title, shown);
  $('share').disabled = true;
  $('share-box').hidden = false;
  $('share-status').textContent = '링크를 만드는 중…';
  $('share-url').value = '';
  try {
    const { url, voting } = await createShareLink(payload);
    const notes = [
      voting ? '받은 사람들이 가게마다 👍 투표할 수 있어요. (7일 동안)' : '투표 저장소가 아직 없어서 결과만 공유돼요.',
      shown.length > MAX_SHARED ? `앞에서부터 ${MAX_SHARED}곳만 담았어요.` : '',
    ];
    $('share-url').value = url;
    const sent = await sendLink(url, title);
    const head = { shared: '공유했어요.', copied: '링크를 복사했어요.', cancelled: '', manual: '아래 링크를 복사해서 보내 주세요.' }[sent];
    $('share-status').textContent = [head, ...notes].filter(Boolean).join(' ');
  } finally {
    $('share').disabled = false;
  }
});

$('share-copy').addEventListener('click', async () => {
  const url = $('share-url').value;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    $('share-status').textContent = '링크를 복사했어요.';
  } catch {
    $('share-url').select();
    $('share-status').textContent = '선택된 링크를 복사해 주세요.';
  }
});

/* 공유받은 링크로 들어왔으면 투표 화면만 보여준다 */
startSharedView(new URLSearchParams(location.search), safeStorage());
