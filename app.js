import { loadList, saveList } from './lib/store.js';
import { addMenu, removeMenu, pickOne } from './lib/menu.js';

const $ = id => document.getElementById(id);

export function safeStorage() {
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
