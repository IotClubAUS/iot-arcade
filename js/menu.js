// The arcade-style main menu: neon marquee, retro grid and one cabinet per game.
const PIXEL_FONT = '"Press Start 2P", monospace';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.fonts?.load(`16px ${PIXEL_FONT}`).catch(() => {});

function pixelText(ctx, str, x, y, size, color, glow = 0) {
  ctx.font = `${size}px ${PIXEL_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}

// Pixel art: each letter is one coloured square, "." is empty
const PALETTE = { y: '#ffd23f', o: '#ff8c32', w: '#ffffff', c: '#4fe3ff', b: '#3a6df0', p: '#a77bff', g: '#8b93ad', r: '#ff4d6d', n: '#a9745b', d: '#6b4636' };

const SPRITES = {
  quickdraw: [
    '......yyyy..',
    '.....yyyy...',
    '....yyyy....',
    '...yyyy.....',
    '..yyyyyyyy..',
    '.....yyyo...',
    '....yyyo....',
    '...yyyo.....',
    '...yyo......',
    '..yyo.......',
    '..yo........',
    '..o.........',
  ],
  lantern: [
    '.....cc.....',
    '....cwwc....',
    '....cwwwc...',
    '.....cwwc...',
    '..yyy.cpppp.',
    '.yyyyyppwwpp',
    'yywyyyppwppp',
    'yyyyyypppppp',
    'yyyyyyoppp..',
    '.yyyyoo.....',
    '..oooo......',
    '............',
  ],
  starfall: [
    '.......nnnn.',
    '......nndnnn',
    '......nnnndn',
    '.......dnnn.',
    '....c.......',
    '....c.......',
    '.....w......',
    '....www.....',
    '....cwc.....',
    '...ccccc....',
    '..cc.c.cc...',
    '..r..o..r...',
  ],
  nova: [
    '.....ww.....',
    '.....ww.....',
    '....wccw....',
    '....wccw....',
    '.y..wwww..y.',
    '.g.gwyywg.g.',
    '.ggggyygggg.',
    'gggggwwggggg',
    'ggg.wwww.ggg',
    'g....ww....g',
    '....o..o....',
    '....r..r....',
  ],
};

function sprite(ctx, rows, cx, cy, px) {
  const left = cx - (rows[0].length * px) / 2, top = cy - (rows.length * px) / 2;
  rows.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '.') return;
    ctx.fillStyle = PALETTE[ch];
    ctx.fillRect(left + c * px, top + r * px, px, px);
  }));
}

const NEON = { quickdraw: '#ffd23f', lantern: '#7ee08a', starfall: '#4fe3ff', nova: '#ff4d9d' };
const GENRE = { quickdraw: 'REACTION', lantern: 'FLYING', starfall: 'BLASTER', nova: 'BOSS FIGHTS' };

// Cabinets in a row, with the high score button underneath
const MENU = [
  ...GAMES.map((g, i) => ({ x: 29 + i * 229, y: 138, w: 215, h: 298 })),
  { x: 330, y: 450, w: 300, h: 46 },
];

function drawBackdrop(ctx, t) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a0620');
  sky.addColorStop(0.65, '#2a0d45');
  sky.addColorStop(1, '#0a0620');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 50; i++) circle(ctx, (i * 197) % W, (i * 83) % 300, i % 7 ? 1 : 2, '#ffffff66');

  // floor grid running towards the player
  const horizon = 340;
  ctx.strokeStyle = '#ff4d9d55';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -12; i <= 12; i++) {
    ctx.moveTo(W / 2 + i * 30, horizon);
    ctx.lineTo(W / 2 + i * 170, H);
  }
  for (let i = 0; i < 9; i++) {
    const k = ((i + (t * 0.6) % 1) / 9) ** 2;
    const y = horizon + k * (H - horizon);
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
}

function drawCabinet(ctx, game, box, on, t) {
  const { x, w, h } = box, y = box.y - (on ? 6 : 0), cx = x + w / 2, neon = NEON[game.id];

  // body
  ctx.shadowColor = neon;
  ctx.shadowBlur = on ? 28 : 0;
  ctx.fillStyle = '#171233';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, [22, 22, 6, 6]);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = on ? neon : '#3d3566';
  ctx.lineWidth = on ? 4 : 2;
  ctx.stroke();

  // lit marquee with the game name
  ctx.fillStyle = on ? neon : '#2a2352';
  ctx.fillRect(x + 10, y + 12, w - 20, 34);
  pixelText(ctx, game.name.toUpperCase(), cx, y + 30, 13, on ? '#120a26' : neon);

  // screen with scanlines
  ctx.fillStyle = '#050410';
  ctx.beginPath();
  ctx.roundRect(x + 16, y + 56, w - 32, 146, 10);
  ctx.fill();
  sprite(ctx, SPRITES[game.id], cx, y + 121 + (on && !calm ? Math.round(Math.sin(t * 4) * 4) : 0), 8);
  pixelText(ctx, GENRE[game.id], cx, y + 188, 9, neon);
  ctx.fillStyle = '#00000055';
  for (let line = y + 58; line < y + 200; line += 4) ctx.fillRect(x + 16, line, w - 32, 1);

  // control panel: joystick and two buttons
  ctx.fillStyle = '#241d4a';
  ctx.fillRect(x + 6, y + 212, w - 12, 46);
  const tilt = on && !calm ? Math.sin(t * 3) * 7 : 0;
  ctx.strokeStyle = '#8b93ad';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x + 56, y + 244);
  ctx.lineTo(x + 56 + tilt, y + 226);
  ctx.stroke();
  circle(ctx, x + 56 + tilt, y + 224, 9, '#ff4d6d');
  circle(ctx, x + w - 78, y + 236, 9, '#4fe3ff');
  circle(ctx, x + w - 48, y + 230, 9, '#ffd23f');

  // best score
  const best = Scores.list(game.id)[0];
  pixelText(ctx, best ? `HI ${best.name.slice(0, 8)} ${best.score}` : 'HI ------', cx, y + 278, 9, on ? '#ffffff' : '#8b93ad');
}

function drawMenu(ctx, choice) {
  const t = performance.now() / 1000;
  drawBackdrop(ctx, calm ? 0 : t);

  pixelText(ctx, 'IOT ARCADE', W / 2 + 3, 63, 44, '#4fe3ff');
  pixelText(ctx, 'IOT ARCADE', W / 2, 60, 44, '#ff4d9d', 24);
  if (calm || t % 1 < 0.65) pixelText(ctx, 'SELECT YOUR GAME', W / 2, 108, 12, '#ffd23f', 8);

  GAMES.forEach((game, i) => drawCabinet(ctx, game, MENU[i], i === choice, t));

  const b = MENU[GAMES.length], on = choice === GAMES.length;
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = on ? 22 : 0;
  ctx.fillStyle = on ? '#ffd23f' : '#171233';
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 23);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 2;
  ctx.stroke();
  pixelText(ctx, 'HIGH SCORES', W / 2, b.y + 24, 14, on ? '#120a26' : '#ffd23f');

  pixelText(ctx, 'ARROWS/D-PAD: MOVE   ENTER/X: PLAY   ESP32: TAP/HOLD', W / 2, H - 18, 9, '#b9b4d6');
}
