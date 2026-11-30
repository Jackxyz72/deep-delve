// Deep Delve — written fresh in the recorded recovery session of 2026-11-30.
// The HUD: objective and depth track on top, the mission ledger on the left,
// stratum, hearts, hazard and Mira's radio on the right, the hotbar and event
// callouts along the bottom, and the end-of-run tally sheet.

import { B, BLOCKS, GEMS, HEARTS, HOTBAR, STRATA, stratumAt } from './config.js';

const hex = (id) => `#${BLOCKS[id].color.toString(16).padStart(6, '0')}`;
const clock = (seconds) => {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export function createHud() {
  const el = {
    hud: document.getElementById('hud'),
    depth: document.getElementById('depth-value'),
    depthFill: document.getElementById('depth-fill'),
    depthMark: document.getElementById('depth-mark'),
    depthReadout: document.getElementById('depth-readout'),
    depthTrack: document.getElementById('depth-track'),
    best: document.getElementById('best-depth'),
    band: document.getElementById('band-name'),
    bandRange: document.getElementById('band-range'),
    layers: document.getElementById('layers'),
    hearts: document.getElementById('hearts'),
    lifeNote: document.getElementById('life-note'),
    gems: document.getElementById('gems'),
    torches: document.getElementById('torches'),
    hazard: document.getElementById('hazard'),
    hazPhase: document.getElementById('haz-phase'),
    hazTitle: document.getElementById('haz-title'),
    hazTimer: document.getElementById('haz-timer'),
    hazFill: document.getElementById('haz-fill'),
    hazDetail: document.getElementById('haz-detail'),
    comms: document.getElementById('comms-text'),
    callouts: document.getElementById('callouts'),
    hotbar: document.getElementById('hotbar'),
    tint: document.getElementById('tint'),
    title: document.getElementById('title'),
    loading: document.getElementById('loading'),
    loadingFill: document.getElementById('loading-fill'),
    end: document.getElementById('end'),
    endTitle: document.getElementById('end-title'),
    endSub: document.getElementById('end-sub'),
    endNote: document.getElementById('end-note'),
    grade: document.getElementById('grade'),
    tally: document.getElementById('tally'),
    strata: document.getElementById('strata-markers'),
    pause: document.getElementById('pause'),
    again: document.getElementById('again'),
  };

  // Depth track: a tick and a label at every stratum boundary.
  for (const band of STRATA.slice(1)) {
    const tick = document.createElement('div');
    tick.className = 'tick';
    tick.style.left = `${(band.from / 300) * 100}%`;
    const label = document.createElement('span');
    label.textContent = `${band.from}`;
    tick.append(label);
    el.depthTrack.append(tick);
  }

  const layerBars = STRATA.map(() => {
    const bar = document.createElement('i');
    el.layers.append(bar);
    return bar;
  });

  const heartEls = [];
  for (let i = 0; i < HEARTS; i += 1) {
    const heart = document.createElement('span');
    heart.className = 'heart';
    heart.textContent = '♥';
    el.hearts.append(heart);
    heartEls.push(heart);
  }

  const gemRows = GEMS.map((gem) => {
    const row = document.createElement('div');
    row.className = 'gem zero';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = hex(gem.block);
    const label = document.createElement('span');
    label.textContent = gem.label;
    const count = document.createElement('span');
    count.className = 'n';
    count.textContent = '0';
    row.append(dot, label, count);
    el.gems.append(row);
    return { row, count, key: gem.key };
  });

  const slots = HOTBAR.map((id, i) => {
    const slot = document.createElement('div');
    slot.className = `slot${id === B.TORCH ? ' torch' : ''}`;
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(i + 1);
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.background = hex(id);
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = BLOCKS[id].name;
    slot.append(num, swatch, name);
    el.hotbar.append(slot);
    return slot;
  });

  let lastBand = '';
  let lastHazard = '';
  let lastComms = '';
  let commsTimer = 0;

  function setDepth(depth) {
    const d = Math.max(0, Math.min(300, depth));
    el.depth.textContent = String(Math.round(d));
    el.depthFill.style.width = `${(d / 300) * 100}%`;
    el.depthMark.style.left = `${(d / 300) * 100}%`;
    el.depthReadout.textContent = `${Math.round(d)} M`;

    const band = stratumAt(d);
    if (band.name !== lastBand) {
      lastBand = band.name;
      el.band.textContent = band.name;
      el.band.style.color = `#${band.tint.toString(16).padStart(6, '0')}`;
      el.bandRange.textContent = `${band.from}–${band.to} M`;
      STRATA.forEach((entry, i) => {
        layerBars[i].className = d >= entry.to - 1 ? 'done' : entry === band ? 'now' : '';
      });
    }
  }

  function setBest(depth) {
    el.best.textContent = `${Math.round(depth)} m`;
  }

  function setHearts(hearts) {
    const left = Math.max(0, Math.min(HEARTS, Math.round(hearts)));
    heartEls.forEach((heart, i) => heart.classList.toggle('gone', i >= left));
    el.lifeNote.innerHTML = `${left} OF ${HEARTS}<br>LEFT`;
  }

  function setGems(gems) {
    for (const gem of gemRows) {
      const count = gems[gem.key] ?? 0;
      gem.count.textContent = String(count);
      gem.row.classList.toggle('zero', count === 0);
    }
  }

  function setTorches(left) {
    el.torches.textContent = String(Math.max(0, left));
  }

  function setSlot(index) {
    slots.forEach((slot, i) => slot.classList.toggle('on', i === index));
  }

  function setHazard(state) {
    const key = `${state.phase}:${state.label}:${state.tone}`;
    if (key !== lastHazard) {
      lastHazard = key;
      el.hazard.className = `panel tone-${state.tone}`;
      el.hazPhase.textContent = state.phase === 'stable' || state.phase === 'safe' ? 'STABLE' : state.phase.toUpperCase();
      el.hazTitle.textContent = state.label;
    }
    el.hazFill.style.width = `${Math.round(Math.max(0, Math.min(1, state.bar)) * 100)}%`;
    el.hazTimer.textContent = state.display;
    if (el.hazDetail.textContent !== state.detail) el.hazDetail.textContent = state.detail;
  }

  function setComms(text) {
    if (!text || text === lastComms) return;
    lastComms = text;
    el.comms.textContent = text;
    el.comms.classList.remove('fresh');
    // restart the fade-in
    void el.comms.offsetWidth;
    el.comms.classList.add('fresh');
    window.clearTimeout(commsTimer);
  }

  function callout(text, tone = 'plain', ms = 2200) {
    const node = document.createElement('div');
    node.className = `callout ${tone}`;
    node.textContent = text;
    el.callouts.append(node);
    while (el.callouts.children.length > 3) el.callouts.firstChild.remove();
    window.setTimeout(() => {
      node.classList.add('fade');
      window.setTimeout(() => node.remove(), 520);
    }, ms);
  }

  const message = (text, ms) => callout(text, 'plain', ms);

  function showHud(on) {
    el.hud.classList.toggle('on', on);
  }

  function showTitle(on) {
    el.title.style.display = on ? 'flex' : 'none';
  }

  function showLoading() {
    el.loading.style.display = 'flex';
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

  function addRow(parent, { label, detail, points, dot }) {
    const row = document.createElement('div');
    row.className = 'trow';
    if (dot) {
      const marker = document.createElement('span');
      marker.className = 'dot';
      marker.style.background = dot;
      row.append(marker);
    }
    const name = document.createElement('span');
    name.className = 'tlabel';
    name.textContent = label;
    const meta = document.createElement('span');
    meta.className = 'tdetail';
    meta.textContent = detail;
    const score = document.createElement('span');
    score.className = 'tpoints';
    score.textContent = points.toLocaleString('en-US');
    row.append(name, meta, score);
    parent.append(row);
    return row;
  }

  /** Build the itemised results sheet for a finished run. */
  function showEnd(won, result) {
    el.end.classList.toggle('lost', !won);
    el.endTitle.textContent = won ? 'THE HEART IS YOURS' : 'THE MOUNTAIN KEEPS ITS OWN';
    el.endSub.textContent = won
      ? `Depth ${result.depth} m · ${clock(result.elapsed)} · ${result.hearts}/${HEARTS} hearts left`
      : `Out of hearts at ${result.depth} m · ${clock(result.elapsed)}`;
    el.grade.textContent = result.grade.letter;
    el.endNote.textContent = `Grade ${result.grade.letter} · ${result.grade.note} · ${Math.round(result.rating)}/100`;

    el.tally.textContent = '';
    for (const row of result.rows) {
      const gem = GEMS.find((g) => g.key === row.key);
      const node = addRow(el.tally, {
        label: row.label,
        detail: row.detail,
        points: row.points,
        dot: gem ? hex(gem.block) : null,
      });
      if (row.count === 0) node.classList.add('zero');
    }
    const bonus = (label, detail, points) => {
      const row = addRow(el.tally, { label, detail, points });
      row.classList.add('bonus');
    };
    bonus('Depth bonus', `${result.depth} m × 30`, result.depthPoints);
    bonus('Time bonus', `${clock(result.elapsed)} run`, result.timeBonus);
    bonus('Torches left', `${result.torches} × 40`, result.torchBonus);

    const total = document.createElement('div');
    total.className = 'total';
    const label = document.createElement('span');
    label.textContent = 'TOTAL SCORE';
    const value = document.createElement('span');
    value.textContent = result.total.toLocaleString('en-US');
    total.append(label, value);
    el.tally.append(total);

    el.strata.textContent = '';
    for (const band of result.strata) {
      const row = document.createElement('div');
      row.className = `s${band.reached ? ' hit' : ''}`;
      const marker = document.createElement('span');
      marker.className = 'marker';
      const name = document.createElement('span');
      name.textContent = `${band.name} · ${band.band}`;
      row.append(marker, name);
      el.strata.append(row);
    }

    el.end.classList.add('on');
  }

  function hideEnd() {
    el.end.classList.remove('on');
  }

  return {
    setDepth,
    setBest,
    setHearts,
    setGems,
    setTorches,
    setSlot,
    setHazard,
    setComms,
    callout,
    message,
    showHud,
    showTitle,
    showLoading,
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
