// Screens: menu -> game -> name entry -> leaderboard
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

const state = { screen: 'menu', choice: 0, board: 0, game: null, meta: null, initials: [], slot: 0, lock: 0 };

Input.onStatus = (msg) => { document.getElementById('status').textContent = msg; };
document.getElementById('connect').addEventListener('click', (e) => {
  e.target.blur();
  canvas.focus();
  Input.connectESP();
});
canvas.addEventListener('pointerdown', (e) => {
  const box = canvas.getBoundingClientRect();
  canvas.focus();
  Input.pointerDown((e.clientX - box.left) * W / box.width, (e.clientY - box.top) * H / box.height);
});

function go(screen) {
  state.screen = screen;
  state.lock = 0.5;                       // ignore mashing for a moment
  Input.setMode(screen === 'game' ? 'game' : 'menu');
  if (screen !== 'game') Input.send('RESET');
}

function start(meta) {
  state.meta = meta;
  state.game = meta.create();
  go('game');
}

// Three game cards in a row, with the leaderboard button underneath
const MENU = [
  ...GAMES.map((g, i) => ({ x: 40 + i * 303, y: 140, w: 274, h: 270 })),
  { x: 330, y: 432, w: 300, h: 56 },
];

function updateMenu(presses) {
  const count = MENU.length;
  for (const p of presses) {
    let pick = -1;
    if (p.device === 'pointer') {
      pick = MENU.findIndex((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
      if (pick >= 0) state.choice = pick;
    } else if (p.action === 'left') state.choice = (state.choice + count - 1) % count;
    else if (p.action === 'right') state.choice = (state.choice + 1) % count;
    else if (p.action === 'up') state.choice = state.choice === GAMES.length ? 1 : state.choice;
    else if (p.action === 'down') {
      // the ESP32 only has "tap = next", so it steps through everything
      if (p.device === 'esp32') state.choice = (state.choice + 1) % count;
      else state.choice = GAMES.length;
    } else if (p.action === 'a') pick = state.choice;
    if (pick >= 0) {
      if (pick < GAMES.length) start(GAMES[pick]);
      else { state.meta = null; state.board = 0; go('board'); }
      return;
    }
  }
}

function finishGame() {
  const { game, meta } = state;
  if (game.score !== null && (meta.lowWins || game.score > 0) && Scores.qualifies(meta.id, game.score, meta.lowWins)) {
    state.initials = [0, 0, 0];
    state.slot = 0;
    go('name');
  } else go('over');
}

function saveName() {
  const { game, meta } = state;
  const name = state.initials.map((i) => LETTERS[i]).join('');
  Scores.add(meta.id, { name, score: game.score, device: Input.device }, meta.lowWins);
  state.board = GAMES.indexOf(meta);
  go('board');
}

// Arrows / D-pad pick letters; typing works too; on the ESP32 tap = next letter, hold = confirm
function updateName(presses) {
  const turn = (n) => { state.initials[state.slot] = (state.initials[state.slot] + n + LETTERS.length) % LETTERS.length; };
  const next = () => { if (state.slot < 2) state.slot++; else saveName(); };
  for (const p of presses) {
    if (state.screen !== 'name') return;
    if (p.device === 'pointer') {
      if (p.y < 250) turn(-1);
      else if (p.y > 350) turn(1);
      else next();
    } else if (p.char) { state.initials[state.slot] = LETTERS.indexOf(p.char); next(); }
    else if (p.action === 'up') turn(-1);
    else if (p.action === 'down') turn(1);
    else if (p.action === 'left' || p.key === 'Backspace') state.slot = Math.max(0, state.slot - 1);
    else if (p.action === 'right') state.slot = Math.min(2, state.slot + 1);
    else if (p.action === 'a') next();
    else if (p.action === 'b') go('menu');
  }
}

function updateBoard(presses) {
  for (const p of presses) {
    if (p.action === 'b') return go('menu');
    const n = GAMES.length;
    if (p.device === 'esp32') {
      // one button: tap = next board, hold = back to the menu
      if (p.action === 'a') return go('menu');
      state.board = (state.board + 1) % n;
    } else if (p.action === 'left') state.board = (state.board + n - 1) % n;
    else if (p.action === 'right' || p.action === 'down') state.board = (state.board + 1) % n;
    else if (p.action === 'a') return state.meta ? start(GAMES[state.board]) : go('menu');
  }
}

function drawMenu() {
  text(ctx, 'IoT ARCADE', W / 2, 60, 60, COLORS.accent);
  text(ctx, 'Pick a game', W / 2, 108, 20, COLORS.dim);
  MENU.forEach((b, i) => {
    const on = i === state.choice, game = GAMES[i], cx = b.x + b.w / 2;
    ctx.fillStyle = on ? '#2c3050' : '#1d2036';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    if (on) { ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 4; ctx.strokeRect(b.x, b.y, b.w, b.h); }
    if (game) {
      ICONS[game.id](ctx, cx, b.y + 90);
      text(ctx, game.name, cx, b.y + 180, 30);
      text(ctx, game.about, cx, b.y + 215, 14, COLORS.dim);
      const best = Scores.list(game.id)[0];
      text(ctx, best ? `Best: ${best.name} ${best.score}${game.unit}` : 'No scores yet', cx, b.y + 246, 14, COLORS.cool);
    } else {
      ICONS.trophy(ctx, b.x + 50, b.y + 28);
      text(ctx, 'Leaderboards', cx + 14, b.y + 29, 24);
    }
  });
  text(ctx, 'Arrows / D-pad to choose, Enter / Cross to play, or click. ESP32: tap = next, hold = play', W / 2, H - 22, 16, COLORS.dim);
}

function drawName() {
  text(ctx, 'New high score!', W / 2, 90, 48, COLORS.accent);
  text(ctx, state.game.result, W / 2, 150, 24);
  state.initials.forEach((letter, i) => {
    const x = W / 2 + (i - 1) * 110, on = i === state.slot;
    text(ctx, LETTERS[letter], x, 300, 80, on ? COLORS.accent : COLORS.text);
    ctx.fillStyle = on ? COLORS.accent : '#2c3050';
    ctx.fillRect(x - 36, 350, 72, 5);
  });
  text(ctx, 'Type your initials, or use up / down and confirm', W / 2, 430, 20, COLORS.dim);
  text(ctx, 'ESP32: tap for next letter, hold to confirm', W / 2, 462, 20, COLORS.dim);
}

function drawOver() {
  text(ctx, 'Game over', W / 2, 180, 56, COLORS.accent);
  text(ctx, state.game.result, W / 2, 260, 28);
  text(ctx, 'Select to play again, Back for the menu', W / 2, 360, 22, COLORS.dim);
  text(ctx, 'ESP32: hold to play again, tap for the menu', W / 2, 394, 22, COLORS.dim);
}

function drawBoard() {
  const meta = GAMES[state.board];
  text(ctx, `${meta.name} top 10`, W / 2, 50, 40, COLORS.accent);
  const rows = Scores.list(meta.id);
  if (!rows.length) text(ctx, `No scores yet. Play ${meta.name} to set the first one.`, W / 2, H / 2, 24, COLORS.dim);
  rows.forEach((row, i) => {
    const y = 112 + i * 34;
    text(ctx, `${i + 1}.`, 290, y, 22, COLORS.dim, 'right');
    text(ctx, row.name, 310, y, 22, COLORS.text, 'left');
    text(ctx, `${row.score}${meta.unit}`, 540, y, 22, COLORS.text, 'right');
    text(ctx, row.device, 570, y, 18, COLORS.dim, 'left');
  });
  text(ctx, 'Left / right: other games. Select: ' + (state.meta ? 'play' : 'menu') + '. Back: menu.', W / 2, H - 48, 18, COLORS.dim);
  text(ctx, 'ESP32: tap for next game, hold for the menu', W / 2, H - 22, 18, COLORS.dim);
}

function frame(dt) {
  let presses = Input.poll();
  state.lock -= dt;

  if (state.screen === 'game') {
    if (presses.some((p) => p.action === 'b')) go('menu');
    else {
      state.game.update(dt, presses);
      if (state.game.over) finishGame();
    }
  } else if (state.lock <= 0) {
    if (state.screen === 'menu') updateMenu(presses);
    else if (state.screen === 'name') updateName(presses);
    else if (state.screen === 'board') updateBoard(presses);
    else for (const p of presses) {
      // over screen
      if (p.action === 'a') { start(state.meta); break; }
      if (p.action === 'b' || (p.device === 'esp32' && p.action === 'down')) { go('menu'); break; }
    }
  }

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  if (state.screen === 'game') state.game.draw(ctx);
  else if (state.screen === 'menu') drawMenu();
  else if (state.screen === 'name') drawName();
  else if (state.screen === 'over') drawOver();
  else drawBoard();
}

let last = performance.now();
function loop(now) {
  frame(Math.min((now - last) / 1000, 0.05));   // cap so a hidden tab cannot jump the game
  last = now;
  requestAnimationFrame(loop);
}
canvas.focus();
requestAnimationFrame(loop);
