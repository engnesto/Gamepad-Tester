const tabs = document.getElementById('gamepadTabs');
const waiting = document.getElementById('waiting');
const active = document.getElementById('activeGamepad');

const CIRCLE_BINS = 72; // one bin per 5 degrees
const STICK_NAMES = ['Left stick', 'Right stick'];

let currentIndex = null;
let tabSignature = null;
let view = null; // DOM references for the controller being shown

function safePads() {
  if (!navigator.getGamepads) return [];
  try {
    return Array.from(navigator.getGamepads()).filter(p => p && p.connected);
  } catch {
    return []; // blocked by permissions policy (e.g. inside an iframe)
  }
}

function escapeHtml(value) {
  const d = document.createElement('div');
  d.textContent = value;
  return d.innerHTML;
}

/* ---------- Tabs ---------- */

function renderTabs(pads) {
  const signature = currentIndex + '|' + pads.map(p => p.index + ':' + p.id).join('|');
  if (signature === tabSignature) return;
  tabSignature = signature;
  tabs.innerHTML = '';

  if (!pads.length) {
    for (let i = 0; i < 4; i++) {
      const tab = document.createElement('button');
      tab.className = 'gamepad-tab' + (i === 0 ? ' active' : '');
      tab.disabled = true;
      tab.innerHTML = `<strong>Controller ${i + 1}</strong><small>Not detected</small>`;
      tabs.appendChild(tab);
    }
    return;
  }
  pads.forEach(pad => {
    const tab = document.createElement('button');
    tab.className = 'gamepad-tab' + (pad.index === currentIndex ? ' active' : '');
    tab.title = pad.id;
    tab.innerHTML = `<strong>${escapeHtml(pad.id.slice(0, 24) || 'Controller')}</strong><small>Player ${pad.index + 1}</small>`;
    tab.addEventListener('click', () => { currentIndex = pad.index; });
    tabs.appendChild(tab);
  });
}

/* ---------- Controller view (built once per controller, then updated) ---------- */

// data-b is the button index in the W3C "standard" gamepad layout.
const CONTROLLER_SVG = `
  <svg viewBox="0 0 300 215" role="img" aria-label="Live controller state">
    <rect data-b="6" class="part" x="62" y="4" width="44" height="22" rx="8"/>
    <rect data-b="7" class="part" x="194" y="4" width="44" height="22" rx="8"/>
    <rect data-b="4" class="part" x="54" y="31" width="60" height="12" rx="6"/>
    <rect data-b="5" class="part" x="186" y="31" width="60" height="12" rx="6"/>
    <path class="shell" d="M75 48H225C258 48 272 78 282 128C292 178 288 205 268 205C244 205 232 168 208 168H92C68 168 56 205 32 205C12 205 8 178 18 128C28 78 42 48 75 48Z"/>
    <rect data-b="12" class="part" x="67" y="69" width="14" height="18" rx="3"/>
    <rect data-b="13" class="part" x="67" y="101" width="14" height="18" rx="3"/>
    <rect data-b="14" class="part" x="49" y="87" width="18" height="14" rx="3"/>
    <rect data-b="15" class="part" x="81" y="87" width="18" height="14" rx="3"/>
    <circle data-b="3" class="part" cx="226" cy="74" r="9"/>
    <circle data-b="1" class="part" cx="246" cy="94" r="9"/>
    <circle data-b="0" class="part" cx="226" cy="114" r="9"/>
    <circle data-b="2" class="part" cx="206" cy="94" r="9"/>
    <rect data-b="8" class="part" x="122" y="78" width="16" height="9" rx="4"/>
    <rect data-b="9" class="part" x="162" y="78" width="16" height="9" rx="4"/>
    <circle data-b="16" class="part" cx="150" cy="100" r="8"/>
    <circle class="well" cx="110" cy="136" r="23"/>
    <circle class="well" cx="190" cy="136" r="23"/>
    <circle data-b="10" data-stick="0" class="part" cx="110" cy="136" r="14"/>
    <circle data-b="11" data-stick="1" class="part" cx="190" cy="136" r="14"/>
  </svg>`;

function canVibrate(pad) {
  return Boolean(pad.vibrationActuator || (pad.hapticActuators && pad.hapticActuators.length));
}

function buildView(pad) {
  const stickCount = Math.min(2, Math.floor(pad.axes.length / 2));
  const standard = pad.mapping === 'standard';

  active.innerHTML = `
    <div class="overview">
      <div class="controller-info">
        <h2>${escapeHtml(pad.id || 'Gamepad')}</h2>
        <div class="stats">
          <div class="stat"><label>INDEX</label><strong>${pad.index}</strong></div>
          <div class="stat"><label>CONNECTED</label><strong>Yes</strong></div>
          <div class="stat"><label>MAPPING</label><strong>${escapeHtml(pad.mapping || 'n/a')}</strong></div>
          <div class="stat"><label>BUTTONS</label><strong>${pad.buttons.length}</strong></div>
          <div class="stat"><label>AXES</label><strong>${pad.axes.length}</strong></div>
          <div class="stat"><label>TIMESTAMP</label><strong data-timestamp></strong></div>
        </div>
        <div class="axes">${pad.axes.map((_, i) => `
          <div class="axis-meter"><label>AXIS ${i}</label><div class="bar"><b></b><i></i></div><span class="axis-value"></span></div>`).join('')}
        </div>
        <div class="button-row">${pad.buttons.map((_, i) => `
          <div class="button-cell">B${i}<div class="bar"><b></b></div><span></span></div>`).join('')}
        </div>
      </div>
      <div class="live-controller">
        ${CONTROLLER_SVG}
        ${standard ? '' : '<p class="note">This controller has no standard mapping, so the picture may not match the physical buttons. The button and axis numbers are still correct.</p>'}
      </div>
    </div>
    <div class="tools">
      ${Array.from({ length: stickCount }, (_, i) => `
        <section class="tool" data-circle="${i}">
          <h3>${STICK_NAMES[i]}</h3>
          <canvas width="150" height="150"></canvas>
          <div class="circle-result" data-result></div>
          <button type="button" class="action" data-toggle>Test circularity</button>
        </section>`).join('')}
      <section class="tool vibration">
        <h3>Vibration</h3>
        ${canVibrate(pad) ? `
          <label>Strong motor <output></output><input type="range" data-v="strong" min="0" max="1" step="0.05" value="1"></label>
          <label>Weak motor <output></output><input type="range" data-v="weak" min="0" max="1" step="0.05" value="1"></label>
          <label>Duration <output></output><input type="range" data-v="duration" min="100" max="5000" step="100" value="1000"></label>
          <div class="actions">
            <button type="button" class="action" data-vibrate>Vibrate</button>
            <button type="button" class="action secondary" data-stop>Stop</button>
          </div>
          <div class="note" data-vibration-status role="status"></div>`
        : '<p class="note">This browser does not report vibration support for this controller. Try Chrome or Edge.</p>'}
      </section>
    </div>`;

  view = {
    key: viewKey(pad),
    index: pad.index,
    timestamp: active.querySelector('[data-timestamp]'),
    axes: [...active.querySelectorAll('.axis-meter')].map(el => ({
      bar: el.querySelector('b'), value: el.querySelector('.axis-value')
    })),
    buttons: [...active.querySelectorAll('.button-cell')].map(el => ({
      cell: el, bar: el.querySelector('b'), value: el.querySelector('span')
    })),
    parts: [...active.querySelectorAll('[data-b]')].map(el => ({ el, index: Number(el.dataset.b) })),
    knobs: [...active.querySelectorAll('[data-stick]')],
    sticks: [...active.querySelectorAll('[data-circle]')].map(buildStick)
  };
  if (canVibrate(pad)) bindVibration();
}

function viewKey(pad) {
  return [pad.index, pad.id, pad.mapping, pad.buttons.length, pad.axes.length, canVibrate(pad)].join('|');
}

function updateView(pad) {
  view.timestamp.textContent = Math.round(pad.timestamp || 0);

  pad.axes.forEach((v, i) => {
    // Some hats report values outside -1..1 when idle; keep the bar in range.
    const clamped = Math.max(-1, Math.min(1, v));
    view.axes[i].bar.style.width = ((clamped + 1) / 2) * 100 + '%';
    view.axes[i].value.textContent = v.toFixed(4);
  });
  pad.buttons.forEach((b, i) => {
    view.buttons[i].bar.style.width = b.value * 100 + '%';
    view.buttons[i].value.textContent = b.value.toFixed(2);
    view.buttons[i].cell.classList.toggle('pressed', b.pressed);
  });
  view.parts.forEach(({ el, index }) => {
    const b = pad.buttons[index];
    // Follow the analog value: triggers report "pressed" early in the pull, so
    // only use that flag when there is no value to show.
    const amount = b ? b.value || (b.pressed ? 1 : 0) : 0;
    el.style.setProperty('--press', Math.round(amount * 100) + '%');
  });
  view.knobs.forEach((el, i) => {
    const x = pad.axes[i * 2] || 0;
    const y = pad.axes[i * 2 + 1] || 0;
    el.setAttribute('transform', `translate(${x * 10} ${y * 10})`);
  });
  view.sticks.forEach((stick, i) => updateStick(stick, pad.axes[i * 2], pad.axes[i * 2 + 1]));
}

/* ---------- Circularity test ---------- */

function buildStick(el) {
  const stick = {
    ctx: el.querySelector('canvas').getContext('2d'),
    result: el.querySelector('[data-result]'),
    bins: null // furthest distance reached per angle while testing
  };
  const toggle = el.querySelector('[data-toggle]');
  toggle.addEventListener('click', () => {
    stick.bins = stick.bins ? null : new Array(CIRCLE_BINS).fill(0);
    toggle.textContent = stick.bins ? 'Stop test' : 'Test circularity';
  });
  return stick;
}

function circularity(bins) {
  const filled = bins.filter(r => r > 0);
  const coverage = filled.length / bins.length;
  // Average distance from a perfect circle of radius 1.
  const error = filled.length
    ? filled.reduce((sum, r) => sum + Math.abs(r - 1), 0) / filled.length
    : 0;
  return { coverage, error };
}

function updateStick(stick, x, y) {
  const distance = Math.hypot(x, y);
  if (stick.bins) {
    // Ignore small movements so passing through the centre does not count.
    if (distance > 0.3) {
      const turn = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1;
      const bin = Math.floor(turn * CIRCLE_BINS) % CIRCLE_BINS;
      stick.bins[bin] = Math.max(stick.bins[bin], distance);
    }
    const { coverage, error } = circularity(stick.bins);
    stick.result.textContent = coverage < 0.95
      ? `Rotate slowly around the edge: ${Math.round(coverage * 100)}%`
      : `Average error: ${(error * 100).toFixed(1)}%`;
  } else {
    stick.result.textContent = `Distance from centre: ${distance.toFixed(3)}`;
  }
  drawStick(stick, x, y);
}

function drawStick({ ctx, bins }, x, y) {
  const size = ctx.canvas.width;
  const c = size / 2;
  const r = 52; // leaves room for square gates, whose corners reach 1.41
  ctx.clearRect(0, 0, size, size);

  if (bins) {
    const step = (2 * Math.PI) / CIRCLE_BINS;
    ctx.fillStyle = 'rgba(77,163,255,.35)';
    bins.forEach((d, i) => {
      if (!d) return;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, d * r, i * step, (i + 1) * step);
      ctx.fill();
    });
  }
  ctx.strokeStyle = '#b5bdc8';
  ctx.beginPath();
  ctx.arc(c, c, r, 0, 2 * Math.PI);
  ctx.moveTo(c - r, c); ctx.lineTo(c + r, c);
  ctx.moveTo(c, c - r); ctx.lineTo(c, c + r);
  ctx.stroke();

  ctx.strokeStyle = ctx.fillStyle = '#347ac1';
  ctx.beginPath();
  ctx.moveTo(c, c); ctx.lineTo(c + x * r, c + y * r);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c + x * r, c + y * r, 4, 0, 2 * Math.PI);
  ctx.fill();
}

/* ---------- Vibration ---------- */

function bindVibration() {
  const { index } = view;
  const status = active.querySelector('[data-vibration-status]');
  const inputs = Object.fromEntries(
    [...active.querySelectorAll('[data-v]')].map(el => [el.dataset.v, el])
  );
  Object.entries(inputs).forEach(([name, input]) => {
    const show = () => {
      input.parentElement.querySelector('output').textContent = name === 'duration'
        ? (input.value / 1000).toFixed(1) + ' s'
        : Math.round(input.value * 100) + '%';
    };
    input.addEventListener('input', show);
    show();
  });

  // Look the pad up on each click: Chrome returns a new snapshot every time.
  const run = async action => {
    status.textContent = '';
    try {
      const pad = safePads().find(p => p.index === index);
      if (pad) await action(pad);
    } catch (err) {
      status.textContent = 'Vibration failed: ' + err.message;
    }
  };

  active.querySelector('[data-vibrate]').addEventListener('click', () => run(pad => {
    const strong = Number(inputs.strong.value);
    const weak = Number(inputs.weak.value);
    const duration = Number(inputs.duration.value);
    if (pad.vibrationActuator && pad.vibrationActuator.playEffect) {
      return pad.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0, duration, strongMagnitude: strong, weakMagnitude: weak
      });
    }
    const haptics = pad.hapticActuators || [pad.vibrationActuator];
    return Promise.all(haptics.map((h, i) => h.pulse(i === 0 ? strong : weak, duration)));
  }));

  active.querySelector('[data-stop]').addEventListener('click', () => run(pad => {
    if (pad.vibrationActuator && pad.vibrationActuator.reset) return pad.vibrationActuator.reset();
    const haptics = pad.hapticActuators || [pad.vibrationActuator];
    return Promise.all(haptics.map(h => h.pulse(0, 1)));
  }));
}

/* ---------- Main loop ---------- */

function update() {
  const pads = safePads();
  const pad = pads.find(p => p.index === currentIndex) || pads[0];
  currentIndex = pad ? pad.index : null;
  renderTabs(pads);
  waiting.hidden = Boolean(pad);
  active.hidden = !pad;

  if (pad) {
    if (!view || view.key !== viewKey(pad)) buildView(pad);
    updateView(pad);
  } else {
    view = null;
  }
}

function loop() {
  update();
  requestAnimationFrame(loop);
}

if (!navigator.getGamepads) {
  waiting.querySelector('h2').textContent = 'This browser does not support the Gamepad API. Try Chrome or Edge.';
}

// Registering for this event is what makes some browsers start reporting pads.
window.addEventListener('gamepadconnected', e => { currentIndex = e.gamepad.index; });
loop();
