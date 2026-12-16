// Pilot check-in (name + ID), shared by every game.
// Keyboard: type. PS controller: D-pad + Cross. Mouse/touch: click.
// ESP32 (one button): tap moves, hold selects - first a row, then a key in that row.
const Pilot = (() => {
  const KEY = 'iot-arcade-pilot';
  const MAX = 16;
  const ROWS = [
    [...'ABCDEFGHIJ'], [...'KLMNOPQRST'], [...'UVWXYZ-_', 'SPACE', 'DEL'], [...'0123456789'],
    ['NEXT', 'GUEST', 'CANCEL'],
  ];
  let current = null;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.name && saved?.id) current = { name: String(saved.name), id: String(saved.id) };
  } catch { /* storage blocked or damaged: ask again */ }

  let name = '', id = '', field = 0, row = 0, col = 0, inRow = false, scanning = false, error = '', done = () => {};

  function save(pilot) {
    current = pilot;
    try {
      localStorage.setItem(KEY, JSON.stringify(pilot));
    } catch { /* kept until the page closes */ }
    done();
  }

  function next() {
    if (field === 0) {
      if (!name.trim()) error = 'Enter a pilot name first.';
      else { field = 1; row = 0; col = 0; error = ''; }
    } else if (!id) error = 'Enter your ID first.';
    else save({ name: name.trim(), id });
  }

  function type(ch) {
    error = '';
    const value = field ? id : name;
    let out = value;
    if (ch === 'DEL') out = value.slice(0, -1);
    else if (ch === 'SPACE') { if (!field && value) out = value + ' '; }
    else out = value + ch;
    out = out.slice(0, MAX);
    if (field) id = out; else name = out;
  }

  function choose(key) {
    if (key === 'NEXT') next();
    else if (key === 'GUEST') save({ name: 'Guest', id: 'guest' });
    else if (key === 'CANCEL') done();
    else type(key);
  }

  const keyBox = (r, c) => {
    if (r === 4) return { x: 180 + c * 205, y: 432, w: 190, h: 44 };
    return { x: 185 + c * 60, y: 230 + r * 50, w: 52, h: 42 };
  };

  return {
    get current() { return current; },
    open(whenDone) {
      done = whenDone;
      name = current && current.id !== 'guest' ? current.name : '';
      id = current && current.id !== 'guest' ? current.id : '';
      field = 0; row = 0; col = 0; inRow = false; error = '';
    },
    update(presses) {
      for (const p of presses) {
        scanning = p.device === 'esp32';
        if (p.device === 'pointer') {
          ROWS.forEach((keys, r) => keys.forEach((key, c) => {
            const b = keyBox(r, c);
            if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { row = r; col = c; choose(key); }
          }));
          if (p.y > 100 && p.y < 200) field = p.x < W / 2 ? 0 : 1;
        } else if (p.device === 'esp32') {
          if (p.action === 'a') {
            if (!inRow) { inRow = true; col = 0; }
            else { inRow = false; choose(ROWS[row][col]); }
          } else if (inRow) col = (col + 1) % ROWS[row].length;
          else row = (row + 1) % ROWS.length;
        } else if (p.key === 'Enter' && p.device === 'keyboard') next();
        else if (p.key === 'Backspace') type('DEL');
        else if (p.key === 'Space') type('SPACE');
        else if (p.char) type(p.char);
        else if (p.key === 'Tab') field = 1 - field;
        else if (p.action === 'up' || p.action === 'down') {
          row = (row + (p.action === 'down' ? 1 : ROWS.length - 1)) % ROWS.length;
          col = Math.min(col, ROWS[row].length - 1);
        } else if (p.action === 'left' || p.action === 'right') {
          col = (col + (p.action === 'right' ? 1 : ROWS[row].length - 1)) % ROWS[row].length;
        } else if (p.action === 'a') choose(ROWS[row][col]);
        else if (p.action === 'b') { if (current) done(); else type('DEL'); }
      }
    },
    draw(ctx) {
      text(ctx, 'PILOT CHECK-IN', W / 2, 55, 40, COLORS.accent);
      [['Pilot name', name, 180], ['ID number', id, 500]].forEach(([label, value, x], i) => {
        const on = field === i;
        text(ctx, label, x, 108, 18, on ? COLORS.cool : COLORS.dim, 'left');
        ctx.fillStyle = COLORS.panel;
        ctx.fillRect(x, 124, 280, 50);
        ctx.strokeStyle = on ? COLORS.cool : COLORS.line;
        ctx.lineWidth = 2;
        ctx.strokeRect(x, 124, 280, 50);
        text(ctx, value + (on ? '_' : ''), x + 14, 150, 24, COLORS.text, 'left');
      });
      text(ctx, error, W / 2, 202, 18, COLORS.bad);
      ROWS.forEach((keys, r) => keys.forEach((key, c) => {
        const b = keyBox(r, c);
        const on = r === row && (scanning && !inRow ? true : c === col);
        ctx.fillStyle = on ? COLORS.cool : COLORS.panel;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        const label = key === 'NEXT' ? (field ? 'DONE' : 'NEXT') : key === 'CANCEL' && !current ? '' : key;
        text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, key.length > 1 && r < 4 ? 13 : 19, on ? COLORS.bg : COLORS.text);
      }));
      text(ctx, 'Type or D-pad + Cross.  ESP32: tap to move, hold to pick a row, then a key.', W / 2, 508, 16, COLORS.dim);
    },
  };
})();
