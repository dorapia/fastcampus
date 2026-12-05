import { loadList, saveList } from './lib/store.js';
import { addMenu, removeMenu, pickOne } from './lib/menu.js';
import { filterByTypes, pickPlace, pushRecent } from './lib/places-core.js';
import { createLatest } from './lib/latest.js';
import { getMyLocation, searchSpots, searchRestaurants } from './places.js';
import { requestRecommendation } from './lib/ai-client.js';
import { locationMessage } from './lib/location.js';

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
const MESSAGES = {
  empty: '조건에 맞는 식당이 없어요. 거리나 종류를 넓혀 보세요.',
  failed: '지도 검색에 실패했어요. 잠시 후 다시 시도해 주세요.',
  noKey: '지도를 쓰려면 config.js에 카카오 JavaScript 키를 넣어 주세요.',
  relaxed: '모두 최근에 뽑힌 곳이라 다시 포함했어요.',
  aiFailed: 'AI 추천에 실패했어요. 랜덤으로 골라볼까요?',
};
const nextSearch = createLatest(); // 기준 위치·거리 검색
const nextSpots = createLatest(); // 장소 이름 검색
const nextAi = createLatest(); // AI 추천 요청

let center = null;
let places = [];
let recent = loadList(safeStorage(), RECENT_KEY);

const setStatus = text => { $('status').textContent = text; };
// 위치 안내는 누른 버튼 바로 아래에 보여준다.
function setLocateStatus(text = '') {
  $('locate-status').textContent = text;
  $('locate-status').hidden = !text;
}
const errorMessage = error => (error.message === 'no-key' ? MESSAGES.noKey : MESSAGES.failed);
const radius = () => Number(document.querySelector('input[name="radius"]:checked').value);
const selectedTypes = () => [...document.querySelectorAll('input[name="type"]:checked')].map(input => input.value);
const placeInfo = place => `${place.category.split('>').pop().trim()} · ${place.distance}m`;
const mapUrl = place => place.url.replace(/^http:/, 'https:');

function getCandidates() {
  return filterByTypes(places, selectedTypes());
}

function clearResults() {
  $('pick-card').hidden = true;
  $('place-list').hidden = true;
  $('ai-fallback').hidden = true;
}

// 휴대폰에서는 결과가 화면 아래에 생기므로 보이는 곳까지 스크롤한다.
const reveal = element => element.scrollIntoView({ block: 'nearest' });

// 사용자가 다른 동작을 하면 진행 중이던 AI 응답은 버린다.
function cancelAi() {
  nextAi();
  $('ai-pick').disabled = getCandidates().length === 0;
  $('ai-fallback').hidden = true;
}

function setActionsEnabled(enabled) {
  nextAi(); // 조건이 바뀌면 진행 중이던 AI 응답은 버린다
  $('ai-pick').disabled = !enabled;
  $('random').disabled = !enabled;
  $('show-list').disabled = !enabled;
}

function refresh() {
  clearResults();
  const count = getCandidates().length;
  setActionsEnabled(count > 0);
  setStatus(count ? `후보 ${count}곳` : MESSAGES.empty);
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

function showPick(place, reason = '') {
  recent = pushRecent(recent, place.id);
  saveList(safeStorage(), RECENT_KEY, recent);
  $('pick-name').textContent = place.name;
  $('pick-info').textContent = placeInfo(place);
  $('pick-link').href = mapUrl(place);
  $('pick-reason').textContent = reason;
  $('pick-reason').hidden = !reason;
  $('pick-card').hidden = false;
}

function pickRandom() {
  const candidates = getCandidates();
  const { place, ignoredRecent } = pickPlace(candidates, $('exclude-recent').checked ? recent : []);
  if (!place) return;
  cancelAi();
  $('place-list').hidden = true;
  setStatus(ignoredRecent ? MESSAGES.relaxed : `후보 ${candidates.length}곳`);
  showPick(place);
  reveal($('pick-card'));
}

$('ai-pick').addEventListener('click', async () => {
  const candidates = getCandidates();
  const fresh = $('exclude-recent').checked ? candidates.filter(place => !recent.includes(place.id)) : candidates;
  const pool = fresh.length ? fresh : candidates;
  if (!pool.length) return;
  const isCurrent = nextAi();
  $('ai-pick').disabled = true;
  $('ai-fallback').hidden = true;
  setStatus('AI가 고르는 중…');
  try {
    const { place, reason } = await requestRecommendation(fetch, $('situation').value.trim(), pool);
    if (!isCurrent()) return;
    $('place-list').hidden = true;
    setStatus(fresh.length ? `후보 ${pool.length}곳` : MESSAGES.relaxed);
    showPick(place, reason);
    reveal($('pick-card'));
  } catch {
    if (!isCurrent()) return;
    setStatus(MESSAGES.aiFailed);
    $('ai-fallback').hidden = false;
    reveal($('ai-fallback'));
  } finally {
    if (isCurrent()) $('ai-pick').disabled = getCandidates().length === 0;
  }
});

$('random').addEventListener('click', pickRandom);
$('again').addEventListener('click', pickRandom);
$('ai-fallback').addEventListener('click', pickRandom);

$('show-list').addEventListener('click', () => {
  cancelAi();
  setStatus(`후보 ${getCandidates().length}곳`);
  $('pick-card').hidden = true;
  $('place-list').replaceChildren(...getCandidates().map(place => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = `${place.name} · ${placeInfo(place)}`;
    const link = document.createElement('a');
    link.href = mapUrl(place);
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = '지도';
    item.append(label, link);
    return item;
  }));
  $('place-list').hidden = false;
  reveal($('status'));
});
