// The HUD: depth meter and stratum name, vigour, the gems cut so far, the
// hotbar, short messages, and the title, loading, pause and end overlays.

import { BLOCKS, B, HOTBAR, stratumAt } from './config.js';

const GEM_TYPES = [
  { key: 'amber', id: B.AMBER, label: 'Amber' },
  { key: 'sapphire', id: B.SAPPHIRE, label: 'Sapphire' },
  { key: 'emerald', id: B.EMERALD, label: 'Emerald' },
  { key: 'opal', id: B.OPAL, label: 'Void opal' },
];

const hex = (id) => `#${BLOCKS[id].color.toString(16).padStart(6, '0')}`;

export function createHud() {
  const el = {
    hud: document.getElementById('hud'),
    depth: document.getElementById('depth-value'),
    band: document.getElementById('band-name'),
    healthValue: document.getElementById('health-value'),
    healthFill: document.getElementById('health-fill'),
    gems: document.getElementById('gems'),
    hotbar: document.getElementById('hotbar'),
    message: document.getElementById('message'),
    tint: document.getElementById('tint'),
    title: document.getElementById('title'),
    loading: document.getElementById('loading'),
    loadingFill: document.getElementById('loading-fill'),
    end: document.getElementById('end'),
    endTitle: document.getElementById('end-title'),
    endBody: document.getElementById('end-body'),
    again: document.getElementById('again'),
    pause: document.getElementById('pause'),
  };

  const slots = [];
  for (let i = 0; i < HOTBAR.length; i += 1) {
    const id = HOTBAR[i];
    const slot = document.createElement('div');
    slot.className = 'slot';
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.background = hex(id);
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = `${i + 1} ${BLOCKS[id].name}`;
    slot.append(swatch, name);
    el.hotbar.append(slot);
    slots.push(slot);
  }

  const gemCells = GEM_TYPES.map((gem) => {
    const wrap = document.createElement('div');
    wrap.className = 'chip';
    const label = document.createElement('span');
    label.innerHTML = `<span class="dot" style="background:${hex(gem.id)}"></span>${gem.label}`;
    const count = document.createElement('span');
    count.className = 'n';
    count.textContent = '0';
    wrap.append(label, count);
    el.gems.append(wrap);
    return { count, key: gem.key, wrap };
  });

  let messageTimer = 0;

  function setDepth(depth) {
    el.depth.textContent = String(Math.round(depth));
    const band = stratumAt(depth);
    if (el.band.textContent !== band.name) {
      el.band.textContent = band.name;
      el.band.style.color = `#${band.tint.toString(16).padStart(6, '0')}`;
    }
  }

  function setHealth(value) {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    el.healthValue.textContent = String(clamped);
    el.healthFill.style.width = `${clamped}%`;
  }

  function setGems(gems) {
    for (const cell of gemCells) {
      cell.count.textContent = String(gems[cell.key] ?? 0);
      cell.wrap.style.opacity = gems[cell.key] > 0 ? '1' : '0.55';
    }
  }

  function setSlot(index) {
    slots.forEach((slot, i) => slot.classList.toggle('on', i === index));
  }

  function message(text, ms = 2400) {
    el.message.textContent = text;
    el.message.classList.add('on');
    window.clearTimeout(messageTimer);
    messageTimer = window.setTimeout(() => el.message.classList.remove('on'), ms);
  }

  function showHud(on) {
    el.hud.classList.toggle('on', on);
  }

  function showTitle(on) {
    el.title.style.display = on ? 'flex' : 'none';
  }

  function setLoading(progress) {
    el.loadingFill.style.width = `${Math.round(progress * 100)}%`;
  }

  function hideLoading() {
    el.loading.style.display = 'none';
  }

  function showPause(on) {
    el.pause.classList.toggle('on', on);
  }

  function setTint(amount) {
    el.tint.style.opacity = String(Math.min(1, Math.max(0, amount)));
  }

  function showEnd(won, lines) {
    el.endTitle.textContent = won ? 'THE HEART IS YOURS' : 'THE MOUNTAIN KEEPS ITS OWN';
    el.endBody.innerHTML = lines.join('<br>');
    el.end.classList.add('on');
  }

  function hideEnd() {
    el.end.classList.remove('on');
  }

  return {
    setDepth,
    setHealth,
    setGems,
    setSlot,
    message,
    showHud,
    showTitle,
    setLoading,
    hideLoading,
    showPause,
    setTint,
    showEnd,
    hideEnd,
    again: el.again,
    start: document.getElementById('start'),
  };
}
