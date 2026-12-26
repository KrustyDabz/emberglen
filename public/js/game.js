// Emberglen browser client: login, character creation, world input, HUD and panels.
import {
  GAME_NAME, CLASSES, SKILLS, ITEMS, MONSTERS, NPCS, QUESTS, QUEST_ORDER, MAPS, isBlocked, dist
} from '../shared/data.js';
import { Net } from './net.js';
import { Renderer } from './render.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(n * 10) / 10;

const SKILL_ICONS = {
  cleave: '🌀', iron_skin: '🛡️', whirlwind: '🌪️', ember_bolt: '🔥', frost_ring: '❄️', starfall: '🌟',
  shadow_step: '💨', fan_of_knives: '🔪', venom_strike: '🐍', mend: '💚', blessing: '✨', radiance: '☀️'
};
const SKILL_COLORS = {
  cleave: '#ffb14a', iron_skin: '#c9d4e0', whirlwind: '#ff8a3d', ember_bolt: '#ff7b3d', frost_ring: '#7fd8ff',
  starfall: '#ffd76b', shadow_step: '#9be7c4', fan_of_knives: '#ffe08a', venom_strike: '#8be06b', mend: '#9ff0a8',
  blessing: '#ffe9a8', radiance: '#fff2b0'
};

const state = {
  screen: 'auth', net: new Net(), authIntent: 'login', username: '',
  self: null, selfId: null, mapId: null, mapInfo: null,
  players: new Map(), monsters: new Map(), party: null,
  localPos: { x: 0, y: 0 }, selfDx: 0, selfDy: 1, selfMoving: false, selfDead: false, shieldUntil: 0,
  targetId: null, fx: [], floats: [], npcMarks: {},
  chat: [], chatChan: 'world', chatUnread: 0, online: 0,
  panel: null, dialog: null, dialogTab: 'quests',
  stick: { active: false, id: null, dx: 0, dy: 0 }, keys: new Set(),
  attackHeld: false, attackPointer: null,
  lastSendAt: 0, lastSentPos: { x: 0, y: 0 },
  skillReadyAt: {}, attackReadyAt: 0,
  invite: null, trade: null, tradeInvite: null, profile: null, now: 0, nearNpc: null, renderer: null
};

// ------------------------------------------------------------ helpers

function savedServer() {
  return localStorage.getItem('eg_server') || '';
}
function defaultServer() {
  const q = new URLSearchParams(location.search).get('server');
  if (q) { localStorage.setItem('eg_server', q); return q; }
  const saved = savedServer();
  if (saved) return saved;
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) || location.protocol === 'capacitor:';
  // The Android app points at the hosted server by default; players can change it under "Server address".
  if (native) return 'wss://emberglen.onrender.com/ws';
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  }
  return '';
}

function toast(text, kind = 'info', ms = 3600) {
  const box = $('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = text;
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, ms);
}

function showScreen(name) {
  state.screen = name;
  $('screen-auth').classList.toggle('hidden', name !== 'auth');
  $('screen-create').classList.toggle('hidden', name !== 'create');
  $('screen-game').classList.toggle('hidden', name !== 'game');
}

function msgScreen(text, ok = false) {
  const el = state.screen === 'create' ? $('createMsg') : $('authMsg');
  el.textContent = text || '';
  el.classList.toggle('ok', ok);
}

// ------------------------------------------------------------ auth

async function doAuth(intent) {
  const username = $('authUser').value.trim();
  const password = $('authPass').value;
  if (username.length < 3) return msgScreen('Username needs at least 3 letters or numbers.');
  if (password.length < 4) return msgScreen('Password needs at least 4 characters.');
  const url = defaultServer();
  if (!url) {
    $('serverBox').classList.remove('hidden');
    return msgScreen('Enter the game server address first (see the box below).');
  }
  state.authIntent = intent;
  msgScreen('Connecting...', true);
  $('btnLogin').disabled = true; $('btnRegister').disabled = true;
  try {
    if (!state.net.connected) await state.net.connect(url);
    state.net.send({ t: intent, username, password });
  } catch (e) {
    msgScreen('Could not reach the server. Check your connection and the server address.');
    $('serverBox').classList.remove('hidden');
  } finally {
    $('btnLogin').disabled = false; $('btnRegister').disabled = false;
  }
}

function onAuth(msg) {
  if (!msg.ok) {
    if (state.screen === 'game') { toast(msg.error || 'Login failed', 'error'); return; }
    if (msg.fatal) return;
    msgScreen(msg.error || 'Could not sign in.');
    return;
  }
  state.username = msg.username;
  if (!msg.hasCharacter) {
    msgScreen('');
    showScreen('create');
    buildClassGrid();
    setTimeout(() => $('charName').focus(), 150);
  }
  // with a character, the welcome message follows and starts the game
}

// ------------------------------------------------------------ create character

let selectedClass = 'warrior';
let classGridBuilt = false;

function buildClassGrid() {
  if (classGridBuilt) return;
  classGridBuilt = true;
  const grid = $('classGrid');
  for (const c of Object.values(CLASSES)) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'class-card' + (c.id === selectedClass ? ' selected' : '');
    card.dataset.cls = c.id;
    const skills = c.skills.map(id => `${SKILLS[id].name} (Lv ${SKILLS[id].lvl})`).join(', ');
    card.innerHTML = `
      <img src="assets/${c.id}.jpg" alt="${esc(c.name)}">
      <h4>${esc(c.name)}</h4>
      <div class="tag">${esc(c.tagline)}</div>
      <div class="stats">Health ${c.hp} · Mana ${c.mp} · Attack ${c.atk}</div>
      <div class="skills">${esc(skills)}</div>`;
    card.addEventListener('click', () => {
      selectedClass = c.id;
      for (const el of grid.children) el.classList.toggle('selected', el.dataset.cls === selectedClass);
    });
    grid.appendChild(card);
  }
}

function doCreate() {
  const name = $('charName').value.trim();
  if (name.length < 3) return msgScreen('Name must be at least 3 letters.');
  state.net.send({ t: 'createChar', name, cls: selectedClass });
}

// ------------------------------------------------------------ enter game

function enterGame(msg, isTravel = false) {
  state.mapId = msg.mapId;
  state.mapInfo = msg.mapInfo;
  // Set self first so the player list can skip our own entry.
  if (!isTravel && msg.self) { state.self = msg.self; state.selfId = msg.self.id; }
  state.players = new Map();
  state.monsters = new Map();
  for (const p of msg.players || []) {
    if (p.id === state.selfId) continue;
    p.tx = p.x; p.ty = p.y;
    state.players.set(p.id, p);
  }
  for (const m of msg.monsters || []) {
    m.tx = m.x; m.ty = m.y; m.dead = !!m.dead;
    state.monsters.set(m.id, m);
  }
  // welcome carries the position on self; travel carries it on the message
  const px = Number.isFinite(msg.x) ? msg.x : (msg.self?.x ?? 0);
  const py = Number.isFinite(msg.y) ? msg.y : (msg.self?.y ?? 0);
  state.localPos = { x: px, y: py };
  state.targetId = null;
  state.fx = []; state.floats = [];
  state.lastSentPos = { x: px, y: py };
  if (!isTravel) {
    state.party = msg.party || null;
    state.chat = msg.chatLog || [];
    state.online = msg.online || 1;
  }
  if (state.self) state.self.map = msg.mapId;
  state.selfDead = !!(state.self && state.self.dead);
  state.selfMoving = false;

  if (!state.renderer) {
    state.renderer = new Renderer($('game'));
    window.addEventListener('resize', () => state.renderer.resize());
  }
  state.renderer.resize();
  state.renderer.setMap(state.mapId);

  $('mapTag').textContent = (msg.mapInfo?.name || '') + (msg.mapInfo?.safe ? ' · Safe' : '');
  if (!isTravel) {
    showScreen('game');
    buildSkillsUI();
    buildPortrait();
    applySelf(state.self);
    renderChatMini();
  } else {
    toast(`Entered ${msg.mapInfo?.name || 'a new area'}`, 'info', 2500);
  }
  updateHud();
  renderPartyMini();
}

function buildPortrait() {
  if (!state.self) return;
  $('mePortrait').src = `assets/${state.self.cls}.jpg`;
}

function buildSkillsUI() {
  const wrap = $('skillBtns');
  wrap.innerHTML = '';
  if (!state.self) return;
  const c = CLASSES[state.self.cls];
  c.skills.forEach((id, i) => {
    const sk = SKILLS[id];
    const b = document.createElement('button');
    b.className = 'skill-btn';
    b.dataset.skill = id;
    b.innerHTML = `<span class="sk-ic">${SKILL_ICONS[id] || '✨'}</span><span class="sk-name">${esc(sk.name)}</span><span class="sk-cd"></span>`;
    onPress(b, () => doSkill(id));
    wrap.appendChild(b);
  });
}

// ------------------------------------------------------------ self / hud

function applySelf(self) {
  state.self = self;
  state.selfDead = !!self.dead;
  state.selfId = self.id;
  $('meName').textContent = self.name;
  $('meLvl').textContent = 'Lv ' + self.level;
  computeNpcMarks();
  updateHud();
  if (state.panel === 'bag' || state.panel === 'quests' || state.panel === 'party' || state.panel === 'skills' || state.panel === 'trade') renderPanel();
  if (state.panel === 'dialog') syncDialogQuestStates();
}

function computeNpcMarks() {
  const marks = {};
  if (!state.self) { state.npcMarks = marks; return; }
  for (const npc of Object.values(NPCS)) {
    let ready = false, avail = false;
    for (const qid of npc.quests || []) {
      const def = QUESTS[qid];
      const st = state.self.quests?.[qid]?.status;
      if (st === 'ready') ready = true;
      else if (!st && def.minLvl <= state.self.level && (!def.requires || state.self.quests?.[def.requires]?.status === 'done')) avail = true;
    }
    if (ready) marks[npc.id] = '?';
    else if (avail) marks[npc.id] = '!';
  }
  state.npcMarks = marks;
}

function updateHud() {
  const s = state.self;
  if (!s) return;
  const pct = (a, b) => Math.max(0, Math.min(100, (a / Math.max(1, b)) * 100)) + '%';
  $('barHp').style.width = pct(s.hp, s.maxHp);
  $('txtHp').textContent = `${Math.round(s.hp)} / ${s.maxHp}`;
  $('barMp').style.width = pct(s.mp, s.maxMp);
  $('txtMp').textContent = `${Math.round(s.mp)} / ${s.maxMp}`;
  $('barXp').style.width = pct(s.xp, s.xpNext);
  $('txtXp').textContent = s.level >= (s.maxLevel || 15) ? 'Max level' : `${s.xp} / ${s.xpNext} XP`;

  // tracked quest
  let tracked = null;
  for (const qid of QUEST_ORDER) {
    const q = s.quests?.[qid];
    if (q && q.status !== 'done') { tracked = { id: qid, ...q }; break; }
  }
  const tr = $('questTracker');
  if (tracked) {
    const def = QUESTS[tracked.id];
    const step = tracked.steps.find(st => st.cur < st.need) || tracked.steps[tracked.steps.length - 1];
    const done = tracked.status === 'ready';
    tr.innerHTML = `<b>${esc(def.name)}</b>${done ? `<span class="done">Return to ${esc(NPCS[def.giver].name)}</span>` : `${esc(step.text)} <b style="display:inline">(${Math.min(step.cur, step.need)}/${step.need})</b>`}`;
  } else {
    tr.innerHTML = '';
  }

  // potion buttons
  const hpCount = countBag(['small_hp', 'large_hp']), mpCount = countBag(['small_mp', 'large_mp']);
  setPot($('btnHeal'), hpCount);
  setPot($('btnMana'), mpCount);
  $('onlineTag').textContent = state.online ? `${state.online} online` : '';
}

function setPot(btn, count) {
  btn.querySelector('b').textContent = count;
  btn.classList.toggle('empty', count <= 0);
}

function countBag(ids) {
  if (!state.self) return 0;
  return state.self.inventory.filter(i => ids.includes(i.id)).reduce((a, i) => a + i.qty, 0);
}

function renderPartyMini() {
  const box = $('partyMini');
  const party = state.party;
  if (!party || !party.members) { box.innerHTML = ''; return; }
  const pct = (a, b) => Math.max(0, Math.min(100, (a / Math.max(1, b)) * 100)) + '%';
  box.innerHTML = party.members.map(m => `
    <div class="pm ${m.map !== state.mapId || m.dead ? 'away' : ''}">
      <div class="pm-line"><span>${m.leader ? '★ ' : ''}${esc(m.name)} <small>Lv ${m.level}</small></span><span>${m.dead ? 'down' : Math.round(m.hp)}</span></div>
      <div class="pm-bar"><i style="width:${pct(m.hp, m.maxHp)}"></i></div>
    </div>`).join('');
}

// ------------------------------------------------------------ network handlers

state.net.on('auth', onAuth);

state.net.on('error', (msg) => {
  if (state.screen === 'game') { toast(msg.msg || 'Error', 'error'); return; }
  msgScreen(msg.msg || 'Error');
});

state.net.on('welcome', (msg) => enterGame(msg, false));

state.net.on('self', (msg) => applySelf(msg.self));

state.net.on('snap', (msg) => {
  if (msg.map !== state.mapId) return;
  const seenP = new Set();
  for (const inc of msg.players) {
    seenP.add(inc.id);
    if (inc.id === state.selfId) {
      if (state.self) {
        state.self.hp = inc.hp; state.self.maxHp = inc.maxHp; state.self.mp = inc.mp; state.self.maxMp = inc.maxMp;
        state.selfDead = inc.dead;
        if (inc.dead !== state.self.dead) { state.self.dead = inc.dead; if (state.panel === 'dialog') syncDialogQuestStates(); }
        const d = Math.hypot(inc.x - state.localPos.x, inc.y - state.localPos.y);
        if (d > 75 && !state.selfDead) { state.localPos.x = inc.x; state.localPos.y = inc.y; }
      }
      continue;
    }
    let p = state.players.get(inc.id);
    if (!p) { inc.tx = inc.x; inc.ty = inc.y; state.players.set(inc.id, inc); }
    else {
      const px = p.x, py = p.y;
      Object.assign(p, inc);
      p.x = px; p.y = py; p.tx = inc.x; p.ty = inc.y;
    }
  }
  for (const id of [...state.players.keys()]) if (!seenP.has(id)) state.players.delete(id);

  const seenM = new Set();
  for (const inc of msg.monsters) {
    seenM.add(inc.id);
    let m = state.monsters.get(inc.id);
    if (!m) { inc.tx = inc.x; inc.ty = inc.y; inc.deadAt = 0; state.monsters.set(inc.id, inc); m = inc; }
    else {
      const mx = m.x, my = m.y;
      if (inc.dead && !m.dead) m.deadAt = state.now;
      if (!inc.dead) { m.deadAt = 0; if (m.dead) { m.x = inc.x; m.y = inc.y; m.tx = inc.x; m.ty = inc.y; } }
      const tx = inc.dead ? m.tx : inc.x, ty = inc.dead ? m.ty : inc.y;
      Object.assign(m, inc);
      m.deadAt = inc.dead ? (m.deadAt || state.now) : 0;
      m.x = mx; m.y = my; m.tx = tx; m.ty = ty;
    }
  }
  for (const id of [...state.monsters.keys()]) {
    if (!seenM.has(id)) state.monsters.delete(id);
  }
  state.party = msg.party || null;
  if (typeof msg.online === 'number' && msg.online !== state.online) {
    state.online = msg.online;
    $('onlineTag').textContent = `${state.online} online`;
  }
  const party = state.party;
  const myPartyId = party?.id;
  for (const p of state.players.values()) p.partyId = myPartyId && party.members?.some(m => m.id === p.id) ? myPartyId : null;
  // target validation
  if (state.targetId) {
    const tm = state.monsters.get(state.targetId);
    if (!tm || tm.dead || dist(tm.x, tm.y, state.localPos.x, state.localPos.y) > 620) state.targetId = null;
  }
  updateHud();
  renderPartyMini();
});

state.net.on('travel', (msg) => enterGame(msg, true));

state.net.on('fx', (msg) => {
  const now = performance.now();
  const addFloat = (x, y, text, color, size = 13, dur = 900) => state.floats.push({ x, y, text, color, t0: now, dur, size });
  switch (msg.kind) {
    case 'dmg':
      if (msg.onMonster) addFloat(msg.x + (Math.random() * 10 - 5), msg.y - 26, String(msg.amount), msg.crit ? '#ffe08a' : '#ffffff', msg.crit ? 17 : 13);
      else addFloat(msg.x + (Math.random() * 10 - 5), msg.y - 30, '-' + msg.amount, '#ff7a6a', 14);
      break;
    case 'dodge': addFloat(msg.x, msg.y - 40, 'Dodge!', '#9fe1ff', 13); break;
    case 'block': addFloat(msg.x, msg.y - 40, 'Blocked ' + msg.amount, '#ffe9a8', 12); break;
    case 'heal':
      addFloat(msg.x, msg.y - 46, '+' + msg.amount, '#9ff0a8', 14);
      state.fx.push({ ...msg, t0: now, dur: 500 });
      break;
    case 'mana':
      addFloat(msg.x, msg.y - 46, '+' + msg.amount + ' MP', '#7fc2ff', 13);
      state.fx.push({ ...msg, t0: now, dur: 500 });
      break;
    case 'shield':
      if (msg.target === state.selfId) state.shieldUntil = state.now + 8;
      addFloat(msg.x, msg.y - 50, 'Shielded', '#ffe9a8', 12);
      state.fx.push({ ...msg, t0: now, dur: 550 });
      break;
    case 'buff':
      if (msg.amount) addFloat(msg.x, msg.y - 46, '+' + msg.amount, '#9ff0a8', 14);
      state.fx.push({ ...msg, t0: now, dur: 550 });
      break;
    case 'levelup':
      if (msg.target === state.selfId) addFloat(msg.x, msg.y - 64, 'LEVEL UP!', '#ffe08a', 18, 1600);
      state.fx.push({ ...msg, t0: now, dur: 900 });
      break;
    case 'playerDeath':
      if (msg.target === state.selfId) toast('You fell. Waking up in town...', 'error');
      state.fx.push({ ...msg, t0: now, dur: 700 });
      break;
    case 'respawn':
      if (msg.target === state.selfId) state.selfDead = false;
      state.fx.push({ ...msg, t0: now, dur: 650 });
      break;
    case 'slash': state.fx.push({ ...msg, t0: now, dur: 280 }); break;
    case 'miss': state.fx.push({ ...msg, t0: now, dur: 200 }); break;
    case 'bolt': state.fx.push({ ...msg, t0: now, dur: msg.big ? 300 : 220 }); break;
    case 'aoe': state.fx.push({ ...msg, t0: now, dur: 450 }); break;
    case 'death': state.fx.push({ ...msg, t0: now, dur: 550 }); break;
    case 'dash': state.fx.push({ ...msg, t0: now, dur: 350 }); break;
  }
  if (state.fx.length > 80) state.fx.splice(0, state.fx.length - 80);
});

state.net.on('xp', (msg) => {
  if (msg.amount > 0 && !msg.leveled) { /* xp shown in loot toast */ }
});

state.net.on('loot', (msg) => {
  const parts = [`+${msg.xp} XP`, `+${msg.gold} gold`];
  if (msg.items && msg.items.length) parts.push(msg.items.join(', '));
  toast(`${msg.name}: ${parts.join(' · ')}`, 'good', 3200);
});

state.net.on('notify', (msg) => toast(msg.msg, msg.kind || 'info'));

state.net.on('chat', (msg) => {
  state.chat.push(msg);
  if (state.chat.length > 120) state.chat.shift();
  renderChatMini();
  if (state.panel === 'chat' || !$('chatPanel').classList.contains('hidden')) renderChatLog();
  else {
    state.chatUnread++;
    $('btnChatOpen').classList.add('badge');
  }
});

state.net.on('party', (msg) => {
  state.party = msg.party || null;
  renderPartyMini();
  if (state.panel === 'party') renderPanel();
});

state.net.on('partyInvite', (msg) => {
  state.invite = msg;
  $('inviteText').textContent = `${msg.fromName} invites you to a party.`;
  $('inviteBox').classList.remove('hidden');
});

state.net.on('tradeInvite', (msg) => {
  state.tradeInvite = msg;
  $('tradeText').textContent = `${msg.fromName} wants to trade with you.`;
  $('tradeBox').classList.remove('hidden');
});

state.net.on('profile', (msg) => {
  state.profile = msg.profile;
  if (state.panel !== 'trade') openPanel('profile');
});

state.net.on('trade', (msg) => {
  state.trade = msg.trade;
  if (state.panel !== 'trade') openPanel('trade');
  else renderPanel();
});

state.net.on('tradeEnd', (msg) => {
  state.trade = null;
  if (state.panel === 'trade') closePanel(true);
  if (msg.msg) toast(msg.msg, msg.good ? 'good' : 'info');
});

state.net.on('dialog', (msg) => {
  state.dialog = msg;
  const npc = NPCS[msg.npcId];
  if (!npc) return;
  // keep the current tab if the NPC still offers it
  const tabs = dialogTabs(msg);
  if (!tabs.includes(state.dialogTab)) state.dialogTab = tabs[0];
  openPanel('dialog');
});

state.net.on('_close', () => {
  if (state.screen === 'game') $('connBanner').classList.remove('hidden');
});

// ------------------------------------------------------------ input: stick + keys

function setupStick() {
  const zone = $('stickZone'), stick = $('stick'), knob = $('knob');
  const RADIUS = 44;
  const setKnob = (dx, dy) => { knob.style.transform = `translate(calc(-50% + ${dx * RADIUS}px), calc(-50% + ${dy * RADIUS}px))`; };
  const move = (e) => {
    if (!state.stick.active || e.pointerId !== state.stick.id) return;
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    const max = r.width / 2 + 8;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    const nx = dx / max, ny = dy / max; // how far the knob is from the center, 0..1 (drawing only)
    setKnob(nx, ny);
    // One base run speed: as soon as the stick leaves the small center zone, move at full speed in that direction.
    const m = Math.hypot(nx, ny);
    if (m < 0.22) { state.stick.dx = 0; state.stick.dy = 0; }
    else { state.stick.dx = nx / m; state.stick.dy = ny / m; }
  };
  zone.addEventListener('pointerdown', (e) => {
    if (state.stick.active) return;
    state.stick.active = true; state.stick.id = e.pointerId;
    try { zone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    move(e);
    e.preventDefault();
  });
  zone.addEventListener('pointermove', move);
  const end = (e) => {
    if (e.pointerId !== state.stick.id) return;
    state.stick.active = false; state.stick.id = null; state.stick.dx = 0; state.stick.dy = 0;
    setKnob(0, 0);
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}

function setupKeys() {
  const isTyping = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); };
  window.addEventListener('keydown', (e) => {
    if (state.screen !== 'game') return;
    if (e.key === 'Escape') {
      if (!$('chatPanel').classList.contains('hidden')) closeChat();
      else if (state.panel) closePanel();
      return;
    }
    if (isTyping()) {
      if (e.key === 'Enter' && document.activeElement === $('chatInput')) { e.preventDefault(); sendChat(); }
      return;
    }
    if (!$('chatPanel').classList.contains('hidden')) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      state.keys.add(k); e.preventDefault();
    } else if (k === ' ' || k === 'j') { e.preventDefault(); doAttack(); }
    else if (k === '1' || k === '2' || k === '3') {
      const c = state.self && CLASSES[state.self.cls];
      if (c) doSkill(c.skills[Number(k) - 1]);
    } else if (k === 'e') { e.preventDefault(); if (state.nearNpc) interactNpc(state.nearNpc.id); }
    else if (k === 'c' || k === 'enter') { e.preventDefault(); openChat(); }
    else if (k === 'b') openPanel('bag');
    else if (k === 'q') openPanel('quests');
    else if (k === 'h') openPanel('help');
  });
  window.addEventListener('keyup', (e) => { state.keys.delete(e.key.toLowerCase()); });
}

function setupCanvas() {
  const canvas = $('game');
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 14 || state.screen !== 'game' || !state.renderer) return;
    const cam = state.cam || state.renderer.cam || { x: 0, y: 0 };
    const zoom = state.renderer.zoom;
    const wx = cam.x + e.clientX / zoom, wy = cam.y + e.clientY / zoom;
    onTapWorld(wx, wy);
  });
}

function onTapWorld(wx, wy) {
  // monsters first
  let best = null, bestD = Infinity;
  for (const m of state.monsters.values()) {
    if (m.dead) continue;
    const def = MONSTERS[m.type];
    const bodyY = m.y - (def.size || 20) * (m.type === 'hollow_king' ? 1.3 : 1.0);
    const d = Math.hypot(wx - m.x, (wy - bodyY) * 0.9);
    const hitR = Math.max(26, (def.size || 20) * 1.5);
    if (d < hitR && dist(m.x, m.y, state.localPos.x, state.localPos.y) < 420 && d < bestD) { bestD = d; best = m; }
  }
  if (best) { state.targetId = best.id; return; }
  // other players: tap one to open their character sheet
  for (const p of state.players.values()) {
    if (p.id === state.selfId) continue;
    const d = Math.hypot(wx - p.x, (wy - (p.y - 34)) * 0.85);
    if (d < 34 && dist(p.x, p.y, state.localPos.x, state.localPos.y) < 620) {
      state.net.send({ t: 'inspect', targetId: p.id });
      return;
    }
  }
  // NPCs
  for (const npc of Object.values(NPCS)) {
    if (npc.map !== state.mapId) continue;
    if (Math.hypot(wx - npc.x, wy - (npc.y - 26)) < 36) {
      if (dist(npc.x, npc.y, state.localPos.x, state.localPos.y) <= 150) interactNpc(npc.id);
      else toast(`Walk closer to ${npc.name}.`, 'info', 2200);
      return;
    }
  }
  state.targetId = null;
}

// ------------------------------------------------------------ actions

// In-game buttons act on pointerdown, not click. On Android, a tap with a second finger
// (the other thumb still holds the joystick) does not send a click event.
function onPress(el, fn) {
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    fn(e);
  });
}

function doAttack() {
  if (!state.self || state.selfDead || state.panel === 'dialog') return;
  const now = performance.now();
  const cd = (state.self.attackCdBase || 0.8) * 1000;
  if (now < state.attackReadyAt) return;
  const c = CLASSES[state.self.cls];
  state.attackReadyAt = now + (state.self.attackCd || 0.6) * 1000;
  state.net.send({ t: 'attack', targetId: state.targetId || undefined });
  const btn = $('btnAttack');
  btn.classList.add('cooling');
  setTimeout(() => btn.classList.remove('cooling'), Math.min(300, c.attackCd * 500));
}

function doSkill(skillId) {
  if (!state.self || state.selfDead || !skillId) return;
  const sk = SKILLS[skillId];
  if (!sk) return;
  if (state.self.level < sk.lvl) return toast(`${sk.name} unlocks at level ${sk.lvl}.`, 'warn', 2200);
  const now = performance.now();
  if ((state.skillReadyAt[skillId] || 0) > now) return;
  if (state.self.mp < sk.mp) return toast('Not enough mana.', 'warn', 1800);
  state.skillReadyAt[skillId] = now + sk.cd * 1000;
  state.net.send({ t: 'skill', skill: skillId, targetId: state.targetId || undefined });
}

// Attack button: hold it to keep attacking. Slide the held thumb onto a skill, potion or
// Talk button to use that instead (and stop attacking); slide back to Attack to resume.
function setupAttackButton() {
  const btn = $('btnAttack');
  const stop = () => { state.attackHeld = false; state.attackPointer = null; };
  btn.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    state.attackHeld = true; state.attackPointer = e.pointerId;
    try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    doAttack();
  });
  btn.addEventListener('pointermove', (e) => {
    if (e.pointerId !== state.attackPointer) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || !el.closest) return;
    if (el.closest('#btnAttack')) { state.attackHeld = true; return; }
    const other = el.closest('.skill-btn, .pot-btn, #btnInteract');
    if (!other) return;
    state.attackHeld = false;
    if (other.classList.contains('skill-btn')) doSkill(other.dataset.skill);
    else if (other.id === 'btnHeal') useBestPotion(['small_hp', 'large_hp']);
    else if (other.id === 'btnMana') useBestPotion(['small_mp', 'large_mp']);
    else if (state.nearNpc) interactNpc(state.nearNpc.id);
  });
  const end = (e) => { if (e.pointerId === state.attackPointer) stop(); };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
  btn.addEventListener('lostpointercapture', end);
  window.addEventListener('blur', stop);
}

function useBestPotion(ids) {
  if (!state.self || state.selfDead) return;
  const inv = state.self.inventory;
  const id = ids.find(x => inv.some(i => i.id === x && i.qty > 0));
  if (!id) return toast('You have no potions left.', 'warn', 1800);
  state.net.send({ t: 'useItem', itemId: id });
}

function interactNpc(npcId) {
  if (!state.self || state.selfDead) return;
  state.net.send({ t: 'interact', npcId });
}

function nearestNpc() {
  if (!state.self || state.selfDead) return null;
  let best = null, bestD = 120;
  for (const npc of Object.values(NPCS)) {
    if (npc.map !== state.mapId) continue;
    const d = dist(npc.x, npc.y, state.localPos.x, state.localPos.y);
    if (d < bestD) { bestD = d; best = npc; }
  }
  return best;
}

// ------------------------------------------------------------ chat

function openChat() {
  $('chatPanel').classList.remove('hidden');
  $('btnChatOpen').classList.remove('badge');
  state.chatUnread = 0;
  renderChatLog();
  setTimeout(() => $('chatInput').focus(), 60);
}
function closeChat() {
  $('chatPanel').classList.add('hidden');
  $('chatInput').blur();
}
function sendChat() {
  const input = $('chatInput');
  const text = input.value.trim();
  if (!text) return;
  state.net.send({ t: 'chat', channel: state.chatChan, text });
  input.value = '';
}
function renderChatLog() {
  const box = $('chatLog');
  box.innerHTML = state.chat.map(m => {
    const cls = m.kind === 'system' ? 'cm sys' : (m.channel === 'party' ? 'cm party' : 'cm');
    const tag = m.channel === 'party' ? '[Party] ' : '';
    return `<div class="${cls}"><b>${esc(tag + (m.from || 'System'))}:</b> ${esc(m.text)}</div>`;
  }).join('');
  for (const b of document.querySelectorAll('.chan')) b.classList.toggle('active', b.dataset.chan === state.chatChan);
  box.scrollTop = box.scrollHeight;
}
function renderChatMini() {
  const box = $('chatMini');
  const last = state.chat.slice(-4);
  box.innerHTML = last.map(m => {
    const cls = m.kind === 'system' ? 'cline csys' : (m.channel === 'party' ? 'cline cparty' : 'cline');
    return `<div class="${cls}">${esc(m.channel === 'party' ? '[Party] ' : '')}${esc(m.from || 'System')}: ${esc(m.text)}</div>`;
  }).join('');
}

// ------------------------------------------------------------ panels

function openPanel(name) {
  state.panel = name;
  if (name !== 'dialog') state.dialog = null;
  $('panel').classList.remove('hidden');
  renderPanel();
}
function closePanel(silent = false) {
  if (state.panel === 'trade' && state.trade && !silent) state.net.send({ t: 'trade', action: 'cancel' });
  if (state.panel === 'trade') state.trade = null;
  state.panel = null;
  state.dialog = null;
  state.profile = null;
  $('panel').classList.add('hidden');
  $('panelBody').innerHTML = '';
}

function itemRow(id, qty, actsHtml, descOverride) {
  const it = ITEMS[id];
  const desc = descOverride || it.desc || '';
  return `<div class="item-row">
    <div class="dot" style="background:${it.color || '#888'}"></div>
    <div class="grow"><div class="nm">${esc(it.name)}${qty > 1 ? ` <span class="qty">x${qty}</span>` : ''}</div><div class="ds">${esc(desc)}</div></div>
    <div class="acts">${actsHtml || ''}</div>
  </div>`;
}
function statText(it) {
  if (!it.stats) return '';
  return Object.entries(it.stats).map(([k, v]) => `${k === 'hp' ? 'Health' : k === 'mp' ? 'Mana' : k === 'atk' ? 'Attack' : k === 'def' ? 'Defense' : k === 'crit' ? 'Crit' : k} +${k === 'crit' ? Math.round(v * 100) + '%' : v}`).join(', ');
}
function nearMira() {
  const mira = NPCS.mira;
  return state.mapId === 'town' && dist(mira.x, mira.y, state.localPos.x, state.localPos.y) <= 140;
}

function renderPanel() {
  if (!state.panel) return;
  const title = $('panelTitle'), body = $('panelBody');
  const s = state.self;
  if (!s) return;
  if (state.panel === 'bag') {
    title.textContent = 'Bag';
    const eq = s.equipment || {};
    const order = { weapon: 'Weapon', armor: 'Armor', ring: 'Ring' };
    let html = `<p class="muted">Gold: <span class="gold">${s.gold}</span> · Attack ${fmt(s.atk)} · Defense ${fmt(s.def)} · Crit ${Math.round(s.crit * 100)}%</p>`;
    html += `<h4>Equipped</h4><div class="list">`;
    for (const [slot, label] of Object.entries(order)) {
      const id = eq[slot];
      if (id) html += itemRow(id, 1, `<button class="btn small" data-act="unequip" data-slot="${slot}">Take off</button>`, `${label} · ${statText(ITEMS[id])}`);
      else html += `<div class="item-row"><div class="dot" style="opacity:.35"></div><div class="grow"><div class="nm" style="opacity:.6">${label}: empty</div></div></div>`;
    }
    html += `</div><h4>Items</h4><div class="list">`;
    const sorted = [...s.inventory].sort((a, b) => (ITEMS[a.id]?.type || '').localeCompare(ITEMS[b.id]?.type || ''));
    if (!sorted.length) html += `<p class="muted">Your bag is empty. Defeat monsters to find loot.</p>`;
    const mira = nearMira();
    for (const inv of sorted) {
      const it = ITEMS[inv.id];
      if (!it) continue;
      let acts = '';
      if (it.type === 'consumable') acts += `<button class="btn small" data-act="use" data-item="${inv.id}">Use</button>`;
      if (it.type === 'gear') acts += `<button class="btn small" data-act="equip" data-item="${inv.id}">Equip</button>`;
      if (mira) acts += `<button class="btn small" data-act="store" data-item="${inv.id}">Store</button>`;
      const desc = it.type === 'gear' ? `${statText(it)}${it.cls ? ' · ' + CLASSES[it.cls].name + ' only' : ''}` : it.desc;
      html += itemRow(inv.id, inv.qty, acts, desc);
    }
    html += `</div>`;
    if (!mira) html += `<p class="muted" style="margin-top:10px">Stand next to Mira at the Storage in town to store items.</p>`;
    body.innerHTML = html;
  } else if (state.panel === 'quests') {
    title.textContent = 'Quests';
    const entries = Object.entries(s.quests || {});
    const active = entries.filter(([, q]) => q.status !== 'done');
    const done = entries.filter(([, q]) => q.status === 'done');
    let html = '';
    if (!active.length) html += `<p class="muted">No quests yet. Look for a <b style="color:#ffe08a">!</b> above people in town and tap them.</p>`;
    for (const [qid, q] of active) {
      const def = QUESTS[qid];
      const steps = q.steps.map(st => `<div class="quest-step ${st.cur >= st.need ? 'ok' : ''}">${st.cur >= st.need ? '✔' : '•'} ${esc(st.text)} (${Math.min(st.cur, st.need)}/${st.need})</div>`).join('');
      const r = def.rewards;
      const rewards = [r.xp ? `${r.xp} XP` : '', r.gold ? `${r.gold} gold` : '', ...(r.items || []).map(([id, n]) => `${ITEMS[id].name}${n > 1 ? ' x' + n : ''}`), r.classWeapon ? (r.classWeapon === 'rare' ? 'Rare class weapon' : 'Class weapon') : ''].filter(Boolean).join(', ');
      html += `<div class="quest-box">
        <div class="qh"><span class="qn">${esc(def.name)}</span><span class="badge2 ${q.status === 'ready' ? 'ready' : ''}">${q.status === 'ready' ? 'Ready' : `${NPCS[def.giver].name}`}</span></div>
        <div class="qd">${esc(def.summary)}</div>${steps}
        <div class="quest-reward">Reward: ${esc(rewards)}</div>
        ${q.status === 'ready' ? `<p class="muted" style="margin-top:6px">Return to <b>${esc(NPCS[def.giver].name)}</b> to finish.</p>` : ''}
      </div>`;
    }
    if (done.length) {
      html += `<h4>Completed</h4><div class="list">` + done.map(([qid]) => `<div class="item-row"><div class="dot" style="background:#6fd3a0"></div><div class="grow"><div class="nm">${esc(QUESTS[qid].name)}</div></div><span class="badge2 done">Done</span></div>`).join('') + `</div>`;
    }
    body.innerHTML = html;
  } else if (state.panel === 'party') {
    title.textContent = 'Party';
    const party = state.party;
    if (!party) {
      body.innerHTML = `<p>Play together to share experience, see each other's health and talk in party chat.</p>
        <button class="btn primary" data-act="partyCreate">Create a party</button>
        <p class="muted" style="margin-top:10px">Friends join when you invite them by name (they must be online).</p>`;
    } else {
      const meLeader = party.members.some(m => m.id === s.id && m.leader);
      const pct = (a, b) => Math.max(0, Math.min(100, (a / Math.max(1, b)) * 100)) + '%';
      let html = `<h4>Members (${party.members.length}/8)</h4><div class="list">`;
      for (const m of party.members) {
        const away = m.map !== state.mapId ? ' · in ' + (MAPS[m.map]?.name || m.map) : '';
        html += `<div class="party-member">
          <div class="grow"><div><b>${m.leader ? '★ ' : ''}${esc(m.name)}</b> <span class="muted">${esc(CLASSES[m.cls]?.name || m.cls)} · Lv ${m.level}${away}${m.dead ? ' · down' : ''}</span></div>
          <div class="pm-bar"><i style="width:${pct(m.hp, m.maxHp)}"></i></div></div>
          ${meLeader && !m.leader ? `<button class="btn small danger" data-act="partyKick" data-name="${esc(m.name)}">Remove</button>` : ''}
        </div>`;
      }
      html += `</div><h4>Invite a player</h4><div class="invite-row"><input id="inviteName" maxlength="14" placeholder="Player name"><button class="btn small primary" data-act="partyInvite">Invite</button></div>
        <div style="margin-top:12px"><button class="btn small danger" data-act="partyLeave">Leave party</button></div>
        <p class="muted" style="margin-top:10px">Party members on the same map get full experience for each monster the party defeats.</p>`;
      body.innerHTML = html;
    }
  } else if (state.panel === 'skills') {
    title.textContent = 'Skills';
    const c = CLASSES[s.cls];
    let html = `<h4>${esc(c.name)} skills</h4><div class="list">`;
    for (const id of c.skills) {
      const sk = SKILLS[id];
      const unlocked = s.level >= sk.lvl;
      html += `<div class="quest-box">
        <div class="qh"><span class="qn">${SKILL_ICONS[id] || ''} ${esc(sk.name)}</span><span class="badge2 ${unlocked ? 'ready' : ''}">${unlocked ? 'Unlocked' : 'Level ' + sk.lvl}</span></div>
        <div class="qd">${esc(sk.desc)}</div>
        <div class="quest-step">Mana cost ${sk.mp} · Cooldown ${sk.cd}s · Unlocks at level ${sk.lvl}</div>
      </div>`;
    }
    html += `</div><p class="muted">Tap a skill button in the lower right corner, or press 1, 2 or 3.</p>`;
    body.innerHTML = html;
  } else if (state.panel === 'help') {
    title.textContent = 'Help';
    body.innerHTML = `
      <h4>Move and fight</h4>
      <p>Drag the stick in the lower left corner to walk. On a computer, use WASD or the arrow keys.</p>
      <p>Tap the red Attack button (or Space) to hit the nearest monster. Tap a monster to pick a target.</p>
      <p>Your three class skills sit next to the Attack button. They unlock at levels 1, 5 and 10.</p>
      <p>Hold Attack to keep attacking. While you hold it, slide your thumb onto a skill, a potion or Talk to use that instead.</p>
      <p>The two small buttons use your health and mana potions.</p>
      <h4>People and quests</h4>
      <p>Tap a person in town (or the Talk button) when you stand near them. A <b style="color:#ffe08a">!</b> means a new quest, a <b style="color:#9ff0a8">?</b> means a quest is ready to turn in.</p>
      <p>Shopkeepers sell potions and gear. Mira the Storage Keeper holds spare items for you.</p>
      <h4>Playing together</h4>
      <p>Open Party to create a party and invite online friends by name. The party list shows everyone's health.</p>
      <p>Open Chat to talk in world chat or party chat. Party members share experience.</p>
      <p>Tap another player to see their character sheet and gear. Press Trade there to swap items and gold with them. Add what you want to give, then both players press Ready.</p>
      <p>Shopkeepers also buy spare gear and items from your bag for 40% of the shop price.</p>
      <h4>Safety and saving</h4>
      <p>The town is safe. Monsters live in the Glowmoss Wilds (east gate) and in the Hollow Deep dungeon in the far north-east. If you fall, you wake up at the entrance of the area.</p>
      <p>Your character, items, gold and quests save on the server automatically.</p>
      <p class="muted">Tip: press Esc to close windows.</p>`;
  } else if (state.panel === 'profile') {
    const p = state.profile;
    if (!p) { title.textContent = 'Player'; body.innerHTML = '<p class="muted">Loading...</p>'; return; }
    title.textContent = p.name;
    const def = CLASSES[p.cls];
    const pct = (a, b) => Math.max(0, Math.min(100, (a / Math.max(1, b)) * 100)) + '%';
    let html = `<div class="profile-head"><img class="portrait" src="assets/${p.cls}.jpg" alt=""><div><div class="pn">${esc(p.name)}</div><div class="pd">${esc(def ? def.name : p.cls)} · Level ${p.level}${p.party ? ' · In a party' : ''}${p.dead ? ' · Down' : ''}</div></div></div>`;
    html += `<div class="bar hp"><i style="width:${pct(p.hp, p.maxHp)}"></i><span>${p.hp} / ${p.maxHp}</span></div><div class="bar mp" style="margin-top:5px"><i style="width:${pct(p.mp, p.maxMp)}"></i><span>${p.mp} / ${p.maxMp}</span></div>`;
    html += `<div class="stat-grid"><div><small>Attack</small><b>${p.atk}</b></div><div><small>Defense</small><b>${p.def}</b></div><div><small>Crit chance</small><b>${Math.round(p.crit * 100)}%</b></div><div><small>Move speed</small><b>${p.speed}</b></div><div><small>Attack range</small><b>${p.range}</b></div><div><small>Experience</small><b>${p.xp} / ${p.xpNext}</b></div></div>`;
    html += `<h4>Gear</h4><div class="list">`;
    const slots = { weapon: 'Weapon', armor: 'Armor', ring: 'Ring' };
    for (const [slot, label] of Object.entries(slots)) {
      const id = p.equipment?.[slot];
      const it = id ? ITEMS[id] : null;
      if (it) html += itemRow(id, 1, '', `${label} · ${statText(it)}${it.cls && it.cls !== p.cls ? ' · ' + CLASSES[it.cls].name : ''}`);
      else html += `<div class="item-row"><div class="dot" style="background:#445"></div><div class="grow"><div class="nm">${label}</div><div class="ds">Nothing equipped</div></div></div>`;
    }
    html += `</div>`;
    if (p.sameMap && !p.dead && !state.selfDead && p.id !== state.selfId) {
      html += `<div class="row2" style="margin-top:12px"><button class="btn small primary" data-act="tradeRequest" data-id="${p.id}">Trade</button><button class="btn small" data-act="inspectRefresh" data-id="${p.id}">Refresh</button></div>`;
    } else {
      if (!p.sameMap) html += `<p class="muted" style="margin-top:10px">${esc(p.name)} is in another area. You can trade when you are both in the same area.</p>`;
      html += `<div style="margin-top:10px"><button class="btn small" data-act="inspectRefresh" data-id="${p.id}">Refresh</button></div>`;
    }
    body.innerHTML = html;
  } else if (state.panel === 'trade') {
    const tr = state.trade;
    if (!tr) { title.textContent = 'Trade'; body.innerHTML = '<p class="muted">No trade in progress.</p>'; return; }
    title.textContent = `Trade with ${tr.partner.name}`;
    const mine = tr.mine, theirs = tr.theirs;
    const itemsHtml = (obj, editable) => {
      const entries = Object.entries(obj || {});
      if (!entries.length) return `<p class="muted">No items.</p>`;
      return entries.map(([id, qty]) => itemRow(id, qty, editable ? `<button class="btn small" data-act="tRemove" data-item="${id}">Remove</button>` : '')).join('');
    };
    let html = `<div class="trade-cols"><div><h4>You offer ${mine.locked ? '<span class="badge2 ready">Ready</span>' : ''}</h4><div class="list">${itemsHtml(mine.items, !mine.locked)}</div>`;
    html += `<div class="trade-gold"><span class="gold">${mine.gold} gold</span>`;
    if (!mine.locked) html += `<input id="tradeGold" type="number" min="0" max="${s.gold}" inputmode="numeric" value="${mine.gold}"><button class="btn small" data-act="tGold">Set</button>`;
    html += `</div><p class="muted">You have ${s.gold} gold.</p>`;
    if (!mine.locked) {
      html += `<h4>Add from your bag</h4><div class="list">`;
      const bag = s.inventory.filter(i => ITEMS[i.id] && i.qty > (mine.items?.[i.id] || 0));
      if (!bag.length) html += `<p class="muted">No more items to add.</p>`;
      for (const inv of bag) html += itemRow(inv.id, inv.qty, `<button class="btn small" data-act="tAdd" data-item="${inv.id}">Add</button>`);
      html += `</div>`;
    }
    html += `</div><div><h4>${esc(tr.partner.name)} offers ${theirs.locked ? '<span class="badge2 ready">Ready</span>' : ''}</h4><div class="list">${itemsHtml(theirs.items, false)}</div><div class="trade-gold"><span class="gold">${theirs.gold} gold</span></div></div></div>`;
    html += `<p class="muted trade-note">${mine.locked ? (theirs.locked ? 'Trading...' : `Waiting for ${esc(tr.partner.name)} to press Ready.`) : `Press Ready when your offer is final.${theirs.locked ? ' ' + esc(tr.partner.name) + ' is ready.' : ''}`}</p>`;
    html += `<div class="row2"><button class="btn small primary" data-act="tLock" data-locked="${mine.locked ? '0' : '1'}">${mine.locked ? 'Not ready' : 'Ready'}</button><button class="btn small danger" data-act="tCancel">Cancel</button></div>`;
    body.innerHTML = html;
  } else if (state.panel === 'dialog') {
    renderDialog();
  }
}

// ------------------------------------------------------------ dialog

function dialogTabs(msg) {
  const tabs = ['quests'];
  if (msg.shop && msg.shop.length) tabs.push('shop');
  if (msg.storage) tabs.push('storage');
  return tabs;
}

function syncDialogQuestStates() {
  const d = state.dialog;
  if (!d || !state.self) return;
  for (const q of d.quests) {
    const mine = state.self.quests?.[q.id];
    if (mine) q.state = mine.status;
  }
  if (state.panel === 'dialog') renderDialog();
}

function renderDialog() {
  const d = state.dialog;
  const s = state.self;
  if (!d || !s) return;
  const npc = NPCS[d.npcId];
  $('panelTitle').textContent = npc ? `${npc.name}` : 'Talking';
  const tabs = dialogTabs(d);
  let html = `<div class="dialog-lines">${(d.lines || []).map(l => `<p>“${esc(l)}”</p>`).join('')}</div>`;
  if (tabs.length > 1) {
    html += `<div class="chat-head" style="padding:0 0 8px;background:none">` +
      tabs.map(t => `<button class="chan ${state.dialogTab === t ? 'active' : ''}" data-act="tab" data-tab="${t}">${t === 'quests' ? 'Quests' : t === 'shop' ? 'Shop' : 'Storage'}</button>`).join('') + `</div>`;
  }
  if (state.dialogTab === 'quests') {
    if (!d.quests.length) html += `<p class="muted">${esc(npc?.title || '')} has no quests for you right now.</p>`;
    for (const q of d.quests) {
      const def = QUESTS[q.id];
      const mine = s.quests?.[q.id];
      const stateStr = mine ? mine.status : q.state;
      let badge = '', btn = '', stepHtml = '';
      const r = def.rewards;
      const rewards = [r.xp ? `${r.xp} XP` : '', r.gold ? `${r.gold} gold` : '', ...(r.items || []).map(([id, n]) => `${ITEMS[id].name}${n > 1 ? ' x' + n : ''}`), r.classWeapon ? (r.classWeapon === 'rare' ? 'Rare class weapon' : 'Class weapon') : ''].filter(Boolean).join(', ');
      if (mine) {
        stepHtml = mine.steps.map(st => `<div class="quest-step ${st.cur >= st.need ? 'ok' : ''}">${st.cur >= st.need ? '✔' : '•'} ${esc(st.text)} (${Math.min(st.cur, st.need)}/${st.need})</div>`).join('');
      } else {
        stepHtml = def.steps.map(st => `<div class="quest-step">• ${esc(st.text)}${st.count ? ` (${st.count})` : ''}</div>`).join('');
      }
      if (stateStr === 'available') { badge = '<span class="badge2">New</span>'; btn = `<button class="btn small primary" data-act="qAccept" data-quest="${q.id}">Accept quest</button>`; }
      else if (stateStr === 'active') badge = '<span class="badge2">In progress</span>';
      else if (stateStr === 'ready') { badge = '<span class="badge2 ready">Ready</span>'; btn = `<button class="btn small primary" data-act="qComplete" data-quest="${q.id}">Complete quest</button>`; }
      else if (stateStr === 'done') badge = '<span class="badge2 done">Completed</span>';
      else if (stateStr === 'locked_level') badge = `<span class="badge2">Needs level ${def.minLvl}</span>`;
      else if (stateStr === 'locked') badge = `<span class="badge2">Finish “${esc(QUESTS[def.requires]?.name || '')}” first</span>`;
      html += `<div class="quest-box">
        <div class="qh"><span class="qn">${esc(def.name)}</span>${badge}</div>
        <div class="qd">${esc(def.summary)}</div>${stepHtml}
        <div class="quest-reward">Reward: ${esc(rewards)}</div>
        ${btn ? `<div style="margin-top:8px">${btn}</div>` : ''}
      </div>`;
    }
  } else if (state.dialogTab === 'shop') {
    html += `<h4>For sale</h4><div class="shop-grid">`;
    for (const id of d.shop) {
      const it = ITEMS[id];
      if (!it) continue;
      const desc = it.type === 'gear' ? `${statText(it)}${it.cls ? ' · ' + CLASSES[it.cls].name : ''}` : it.desc;
      const cant = s.gold < it.price;
      html += `<button class="shop-item" data-act="buy" data-item="${id}" ${cant ? 'disabled' : ''}>
        <div class="nm">${esc(it.name)}</div><div class="pr">${it.price} gold</div><div class="ds">${esc(desc)}</div></button>`;
    }
    html += `</div><p class="muted" style="margin-top:8px">You have <span class="gold">${s.gold}</span> gold.</p>`;
    // selling: potions, materials and spare gear (items with no price cannot be sold)
    const sellables = s.inventory.filter(i => ITEMS[i.id] && ITEMS[i.id].price > 0);
    html += `<h4>Sell from your bag (40% of price)</h4><div class="list">`;
    if (!sellables.length) html += `<p class="muted">Nothing to sell.</p>`;
    for (const inv of sellables) {
      const it = ITEMS[inv.id];
      const price = Math.max(1, Math.floor(it.price * 0.4));
      const desc = it.type === 'gear' ? `${statText(it)}${it.cls ? ' · ' + CLASSES[it.cls].name : ''}` : it.desc;
      html += itemRow(inv.id, inv.qty, `<button class="btn small" data-act="sell" data-item="${inv.id}">Sell ${price}g</button>`, desc);
    }
    html += `</div>`;
  } else if (state.dialogTab === 'storage') {
    const bagHtml = s.inventory.length ? s.inventory.map(inv => itemRow(inv.id, inv.qty, `<button class="btn small" data-act="store" data-item="${inv.id}">Store</button>`)).join('') : `<p class="muted">Bag is empty.</p>`;
    const stHtml = s.storage.length ? s.storage.map(inv => itemRow(inv.id, inv.qty, `<button class="btn small" data-act="withdraw" data-item="${inv.id}">Take</button>`)).join('') : `<p class="muted">Storage is empty.</p>`;
    html += `<div class="storage-cols"><div><h4>Your bag</h4><div class="list">${bagHtml}</div></div><div><h4>In storage</h4><div class="list">${stHtml}</div></div></div>`;
  }
  $('panelBody').innerHTML = html;
}

// panel actions (event delegation)
$('panelBody').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const item = btn.dataset.item;
  switch (act) {
    case 'use': state.net.send({ t: 'useItem', itemId: item }); break;
    case 'equip': state.net.send({ t: 'equip', itemId: item }); break;
    case 'unequip': state.net.send({ t: 'unequip', slot: btn.dataset.slot }); break;
    case 'store': state.net.send({ t: 'storage', action: 'deposit', itemId: item, qty: 1 }); break;
    case 'withdraw': state.net.send({ t: 'storage', action: 'withdraw', itemId: item, qty: 1 }); break;
    case 'buy': state.net.send({ t: 'buy', npcId: state.dialog?.npcId, itemId: item, qty: 1 }); break;
    case 'sell': state.net.send({ t: 'sell', npcId: state.dialog?.npcId, itemId: item }); break;
    case 'tab': state.dialogTab = btn.dataset.tab; renderDialog(); break;
    case 'qAccept': state.net.send({ t: 'questAccept', questId: btn.dataset.quest }); break;
    case 'qComplete': state.net.send({ t: 'questComplete', questId: btn.dataset.quest }); break;
    case 'partyCreate': state.net.send({ t: 'party', action: 'create' }); break;
    case 'partyInvite': {
      const name = ($('inviteName')?.value || '').trim();
      if (name) state.net.send({ t: 'party', action: 'invite', name });
      break;
    }
    case 'partyLeave': state.net.send({ t: 'party', action: 'leave' }); break;
    case 'partyKick': state.net.send({ t: 'party', action: 'kick', name: btn.dataset.name }); break;
    case 'tradeRequest': state.net.send({ t: 'trade', action: 'request', targetId: Number(btn.dataset.id) }); break;
    case 'inspectRefresh': state.net.send({ t: 'inspect', targetId: Number(btn.dataset.id) }); break;
    case 'tAdd': state.net.send({ t: 'trade', action: 'add', itemId: item }); break;
    case 'tRemove': state.net.send({ t: 'trade', action: 'remove', itemId: item }); break;
    case 'tGold': state.net.send({ t: 'trade', action: 'gold', amount: Number($('tradeGold')?.value || 0) }); break;
    case 'tLock': state.net.send({ t: 'trade', action: 'lock', locked: btn.dataset.locked === '1' }); break;
    case 'tCancel': state.net.send({ t: 'trade', action: 'cancel' }); break;
  }
});

// ------------------------------------------------------------ main loop

let lastFrame = performance.now();

function loop(nowMs) {
  frame(nowMs);
  requestAnimationFrame(loop);
}

function frame(nowMs) {
  const dt = Math.min(0.1, Math.max(0, (nowMs - lastFrame) / 1000));
  lastFrame = nowMs;
  state.now = nowMs;
  if (state.screen !== 'game' || !state.self || !state.renderer) return;
  const time = nowMs / 1000;

  // ----- hold Attack (or Space / J) to keep attacking as soon as each swing is ready
  if (!state.selfDead && (state.attackHeld || state.keys.has(' ') || state.keys.has('j'))) doAttack();

  // ----- movement
  let ix = 0, iy = 0;
  if (state.stick.active && !state.selfDead) { ix = state.stick.dx; iy = state.stick.dy; }
  else if (!state.selfDead) {
    if (state.keys.has('a') || state.keys.has('arrowleft')) ix -= 1;
    if (state.keys.has('d') || state.keys.has('arrowright')) ix += 1;
    if (state.keys.has('w') || state.keys.has('arrowup')) iy -= 1;
    if (state.keys.has('s') || state.keys.has('arrowdown')) iy += 1;
  }
  let mag = Math.hypot(ix, iy);
  if (mag > 1) { ix /= mag; iy /= mag; mag = 1; }
  const pos = state.localPos;
  let moved = false;
  if (mag > 0.08) {
    const sp = (state.self.speed || 150) * mag * dt;
    const nx = pos.x + ix * sp, ny = pos.y + iy * sp;
    if (!isBlocked(state.mapId, nx, ny, 14)) { pos.x = nx; pos.y = ny; moved = true; }
    else if (!isBlocked(state.mapId, nx, pos.y, 14)) { pos.x = nx; moved = true; }
    else if (!isBlocked(state.mapId, pos.x, ny, 14)) { pos.y = ny; moved = true; }
    state.selfDx = ix / mag; state.selfDy = iy / mag;
  }
  state.selfMoving = moved;
  if (nowMs - state.lastSendAt > 80) {
    const changedSince = Math.hypot(pos.x - state.lastSentPos.x, pos.y - state.lastSentPos.y) > 0.4;
    if (moved || changedSince || state.wasMoving) {
      state.net.send({ t: 'move', x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10, dx: Math.round(state.selfDx * 100) / 100, dy: Math.round(state.selfDy * 100) / 100, moving: moved });
      state.lastSentPos = { x: pos.x, y: pos.y };
      state.lastSendAt = nowMs;
      state.wasMoving = moved;
    }
  }

  // ----- smooth remote players and monsters
  const k = Math.min(1, dt * 14);
  for (const p of state.players.values()) {
    if (p.tx === undefined) continue;
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
  }
  for (const [id, m] of state.monsters) {
    if (m.tx !== undefined && !m.dead) { m.x += (m.tx - m.x) * k; m.y += (m.ty - m.y) * k; }
    if (m.dead && m.deadAt && nowMs - m.deadAt > 2200) state.monsters.delete(id);
  }
  // auto clear target if dead
  if (state.targetId) {
    const tm = state.monsters.get(state.targetId);
    if (!tm || tm.dead) state.targetId = null;
  }

  // ----- expire fx / floats
  state.fx = state.fx.filter(f => nowMs - f.t0 < f.dur);
  state.floats = state.floats.filter(f => nowMs - f.t0 < f.dur);

  // ----- interact button + death overlay (cheap guarded DOM updates)
  const near = nearestNpc();
  state.nearNpc = near;
  const ib = $('btnInteract');
  if (near && state.panel !== 'dialog') {
    const label = `Talk to ${near.name.split(' ')[0]}`;
    if (ib.textContent !== label) ib.textContent = label;
    ib.classList.remove('hidden');
  } else ib.classList.add('hidden');
  // keep the little chat log from sitting under the Talk button
  $('chatMini').classList.toggle('hidden', !!near || state.panel === 'dialog');
  $('deathOverlay').classList.toggle('hidden', !state.selfDead);

  // ----- skill cooldown overlays
  for (const b of document.querySelectorAll('.skill-btn')) {
    const sk = SKILLS[b.dataset.skill];
    if (!sk) continue;
    const locked = state.self.level < sk.lvl;
    b.classList.toggle('locked', locked);
    b.classList.toggle('nomana', !locked && state.self.mp < sk.mp);
    b.querySelector('.sk-ic').textContent = locked ? '🔒' : (SKILL_ICONS[sk.id] || '✨');
    const rem = Math.max(0, (state.skillReadyAt[sk.id] || 0) - nowMs);
    b.querySelector('.sk-cd').style.height = rem > 0 ? Math.min(100, (rem / (sk.cd * 1000)) * 100) + '%' : (locked ? '100%' : '0%');
    b.style.borderColor = locked ? '' : (SKILL_COLORS[sk.id] || '#ffffff80');
  }

  // ----- hp/mp bar live values
  const pct = (a, b) => Math.max(0, Math.min(100, (a / Math.max(1, b)) * 100)) + '%';
  $('barHp').style.width = pct(state.self.hp, state.self.maxHp);
  $('txtHp').textContent = `${Math.round(state.self.hp)} / ${state.self.maxHp}`;
  $('barMp').style.width = pct(state.self.mp, state.self.maxMp);
  $('txtMp').textContent = `${Math.round(state.self.mp)} / ${state.self.maxMp}`;

  // ----- draw
  state.renderer.draw({
    mapId: state.mapId,
    self: state.self,
    selfId: state.selfId,
    players: state.players,
    monsters: state.monsters,
    localPos: state.localPos,
    selfMoving: state.selfMoving,
    selfDx: state.selfDx,
    selfDead: state.selfDead,
    shieldUntil: state.shieldUntil,
    targetId: state.targetId,
    fx: state.fx,
    floats: state.floats,
    npcMarks: state.npcMarks,
    myPartyId: state.party?.id || null
  }, dt, time);
}

// ------------------------------------------------------------ wire up DOM

function init() {
  showScreen('auth');
  $('serverUrl').value = savedServer() || defaultServer();
  if (!defaultServer()) {
    $('serverBox').classList.remove('hidden');
    $('serverHint').textContent = 'Enter your game server address, for example wss://emberglen.onrender.com/ws';
  }
  $('btnLogin').addEventListener('click', () => doAuth('login'));
  $('btnRegister').addEventListener('click', () => doAuth('register'));
  $('authPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doAuth('login'); });
  $('toggleServer').addEventListener('click', () => $('serverBox').classList.toggle('hidden'));
  $('saveServer').addEventListener('click', () => {
    const v = $('serverUrl').value.trim();
    if (v) localStorage.setItem('eg_server', v); else localStorage.removeItem('eg_server');
    $('authMsg').textContent = 'Server address saved. Log in again to use it.';
    $('authMsg').classList.add('ok');
  });

  $('btnCreate').addEventListener('click', doCreate);
  $('charName').addEventListener('keydown', (e) => { if (e.key === 'Enter') doCreate(); });
  $('btnCreateBack').addEventListener('click', () => { state.net.close(); showScreen('auth'); state.net.connected = false; });

  setupStick();
  setupAttackButton();
  setupKeys();
  setupCanvas();

  for (const b of document.querySelectorAll('[data-panel]')) {
    b.addEventListener('click', () => openPanel(b.dataset.panel));
  }
  $('btnChatOpen').addEventListener('click', openChat);
  $('chatMini').addEventListener('click', openChat);
  $('chatClose').addEventListener('click', closeChat);
  $('chatSend').addEventListener('click', sendChat);
  for (const b of document.querySelectorAll('.chan[data-chan]')) {
    b.addEventListener('click', () => { state.chatChan = b.dataset.chan; renderChatLog(); });
  }
  $('panelClose').addEventListener('click', closePanel);
  $('panel').addEventListener('pointerdown', (e) => { if (e.target === $('panel')) closePanel(); });

  onPress($('btnHeal'), () => useBestPotion(['small_hp', 'large_hp']));
  onPress($('btnMana'), () => useBestPotion(['small_mp', 'large_mp']));
  onPress($('btnInteract'), () => { if (state.nearNpc) interactNpc(state.nearNpc.id); });

  $('inviteYes').addEventListener('click', () => {
    if (state.invite) state.net.send({ t: 'party', action: 'accept', fromId: state.invite.fromId });
    state.invite = null;
    $('inviteBox').classList.add('hidden');
  });
  $('inviteNo').addEventListener('click', () => {
    if (state.invite) state.net.send({ t: 'party', action: 'decline' });
    state.invite = null;
    $('inviteBox').classList.add('hidden');
  });
  $('tradeYes').addEventListener('click', () => {
    if (state.tradeInvite) state.net.send({ t: 'trade', action: 'accept', fromId: state.tradeInvite.fromId });
    state.tradeInvite = null;
    $('tradeBox').classList.add('hidden');
  });
  $('tradeNo').addEventListener('click', () => {
    if (state.tradeInvite) state.net.send({ t: 'trade', action: 'decline' });
    state.tradeInvite = null;
    $('tradeBox').classList.add('hidden');
  });
  $('btnReload').addEventListener('click', () => location.reload());

  // keep the online count fresh
  setInterval(async () => {
    if (state.screen !== 'game') return;
    try {
      const base = defaultServer().replace(/^ws/, 'http').replace(/\/ws$/, '');
      const r = await fetch(base + '/api/status', { headers: { 'ngrok-skip-browser-warning': '1' } });
      const j = await r.json();
      if (j && typeof j.online === 'number') { state.online = j.online; $('onlineTag').textContent = `${state.online} online`; }
    } catch { /* ignore */ }
  }, 20000);

  document.addEventListener('contextmenu', (e) => e.preventDefault());
  requestAnimationFrame(loop);
  // Fallback ticker: keeps the game moving when animation frames are throttled.
  setInterval(() => {
    const t = performance.now();
    if (t - lastFrame > 120) frame(t);
  }, 50);
}

// Exposed for debugging in the browser console.
window.__ember = state;

init();
