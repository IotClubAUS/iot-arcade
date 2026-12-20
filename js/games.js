// Canvas games. Each has create() -> { update(dt, presses), draw(ctx), over, score, result }
const W = 960, H = 540;
// Same palette and fonts as Nova Squadron
const COLORS = { bg: '#04060d', panel: '#0a1020', line: '#2a3a5f', text: '#e6ecff', dim: '#8d9ac0', accent: '#ffb238', cool: '#4fe3ff', bad: '#ff4d5e', good: '#7dffb0' };
const TITLE_FONT = 'Orbitron, monospace';
const BODY_FONT = 'Rajdhani, system-ui, sans-serif';
document.fonts?.load(`900 40px ${TITLE_FONT}`).catch(() => {});
document.fonts?.load(`600 20px ${BODY_FONT}`).catch(() => {});

// Nebula, ringed planet and drifting stars, shared by every screen
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nebula = document.createElement('canvas');
nebula.width = W;
nebula.height = H;
{
  const n = nebula.getContext('2d');
  for (const [x, y, r, c] of [[200, 120, 320, '110,60,200,0.24'], [760, 400, 380, '20,140,190,0.20'], [520, 260, 260, '200,60,120,0.12']]) {
    const g = n.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${c})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    n.fillStyle = g;
    n.fillRect(0, 0, W, H);
  }
}

function drawSpace(ctx, planet = true) {
  const t = calm ? 0 : performance.now() / 1000;
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(nebula, 0, 0);
  if (planet) {
    const g = ctx.createRadialGradient(845, 75, 5, 865, 95, 58);
    g.addColorStop(0, '#f2a86b');
    g.addColorStop(0.55, '#a4523a');
    g.addColorStop(1, '#2a1018');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(865, 95, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffbe7870';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(865, 95, 94, 20, -0.35, 0, Math.PI);
    ctx.stroke();
  }
  for (let i = 0; i < 80; i++) {
    const speed = 6 + (i % 3) * 14;
    const x = (((i * 197 - t * speed) % W) + W) % W;
    ctx.fillStyle = i % 3 === 2 ? '#dfe9ffcc' : '#9fb3e877';
    ctx.fillRect(x, (i * 83) % H, 1 + (i % 3) * 0.6, 1 + (i % 3) * 0.6);
  }
}

function text(ctx, str, x, y, size = 24, color = COLORS.text, align = 'center') {
  ctx.fillStyle = color;
  ctx.font = size >= 40 ? `900 ${size}px ${TITLE_FONT}` : `600 ${size + 2}px ${BODY_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

const rand = (min, max) => min + Math.random() * (max - min);

// ---------------------------------------------------------------- Quickdraw
function quickdraw() {
  const ROUNDS = 5, NEEDED = 3;
  const times = [];
  let round = 1, state, timer, goAt = 0, message = '', color = COLORS.text;

  function arm() {
    state = 'wait';
    timer = rand(1.5, 4);
    Input.send('RESET');
  }
  function finishRound(msg, c) {
    if (c === COLORS.good) Sound.point();
    else Sound.bad();
    state = 'show';
    timer = 1.4;
    message = msg;
    color = c;
  }
  arm();

  const game = {
    over: false,
    score: null,
    result: '',
    // after a pause, replay the round so waiting time never counts
    resume() { if (state !== 'show') arm(); },
    update(dt, presses) {
      const press = presses.find((p) => p.action === 'a');
      timer -= dt;
      if (state === 'wait') {
        if (press) finishRound('False start! Round lost.', COLORS.bad);
        else if (timer <= 0) {
          state = 'draw';
          Sound.draw();
          timer = 3;
          goAt = performance.now();
          Input.send('GO');
        }
      } else if (state === 'draw') {
        if (press) {
          const ms = Math.round(press.ms ?? performance.now() - goAt);
          if (press.ms === undefined) Input.send('RESET');
          times.push(ms);
          finishRound(`${ms} ms`, COLORS.good);
        } else if (timer <= 0) {
          Input.send('RESET');
          finishRound('Too slow!', COLORS.bad);
        }
      } else if (timer <= 0) {
        if (round < ROUNDS) {
          round++;
          arm();
        } else {
          game.over = true;
          if (times.length >= NEEDED) {
            game.score = Math.round(times.reduce((a, b) => a + b) / times.length);
            game.result = `Average ${game.score} ms, best ${Math.min(...times)} ms`;
          } else {
            game.result = `Only ${times.length} good rounds. You need ${NEEDED} to rank.`;
          }
        }
      }
    },
    draw(ctx) {
      drawSpace(ctx);
      if (state === 'draw') {
        ctx.fillStyle = '#ffb23840';
        ctx.fillRect(0, 0, W, H);
      }
      text(ctx, `Round ${round} of ${ROUNDS}`, W / 2, 60, 24, COLORS.dim);
      if (state === 'wait') {
        text(ctx, 'Wait for it...', W / 2, H / 2, 56);
        text(ctx, 'Press only when you see DRAW', W / 2, H / 2 + 70, 22, COLORS.dim);
      } else if (state === 'draw') text(ctx, 'DRAW!', W / 2, H / 2, 140, COLORS.accent);
      else text(ctx, message, W / 2, H / 2, 56, color);
    },
  };
  return game;
}

// ---------------------------------------------------------------- Capy Hop
// The cabinet's pixel capybara (SPRITES.lantern, facing right), tilting as it rises and falls
const BLADES = ['..ccccowwww.', '....ccoww...', '.....cow....', '....ccoww...'];
function drawCapybara(ctx, x, y, tilt, spin) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  sprite(ctx, [BLADES[Math.floor(spin) % BLADES.length], ...SPRITES.lantern.slice(1)], 0, -5, 5);
  ctx.restore();
}

function lanternHop() {
  const X = 240, R = 16, GAP = 170, WIDTH = 80, SPACING = 320;
  let y = H / 2, vy = 0, started = false, t = 0;
  const reeds = [];
  const addReed = (x) => reeds.push({ x, gap: rand(120, H - 120), passed: false });
  for (let i = 0; i < 3; i++) addReed(W + i * SPACING);

  const game = {
    over: false,
    score: 0,
    result: '',
    update(dt, presses) {
      t += dt;
      if (presses.some((p) => p.action === 'a' || p.action === 'up')) {
        started = true;
        vy = -420;
        Sound.hop();
      }
      if (!started) return;
      vy += 1300 * dt;
      y += vy * dt;
      const speed = 220 + Math.min(game.score * 5, 140);
      for (const r of reeds) {
        r.x -= speed * dt;
        if (!r.passed && r.x + WIDTH < X - R) {
          r.passed = true;
          game.score++;
          Sound.point();
        }
        const overlaps = X + R > r.x && X - R < r.x + WIDTH;
        if (overlaps && (y - R < r.gap - GAP / 2 || y + R > r.gap + GAP / 2)) game.over = true;
      }
      if (reeds[0].x < -WIDTH) {
        reeds.shift();
        addReed(reeds[reeds.length - 1].x + SPACING);
      }
      if (y + R > H || y - R < 0) game.over = true;
      if (game.over) {
        game.result = `You passed ${game.score} reeds`;
        Sound.bad();
      }
    },
    draw(ctx) {
      drawSpace(ctx, false);
      for (const r of reeds) {
        ctx.fillStyle = '#1c3a5e';
        ctx.fillRect(r.x, 0, WIDTH, r.gap - GAP / 2);
        ctx.fillRect(r.x, r.gap + GAP / 2, WIDTH, H);
        ctx.fillStyle = COLORS.cool;
        ctx.fillRect(r.x - 6, r.gap - GAP / 2 - 14, WIDTH + 12, 14);
        ctx.fillRect(r.x - 6, r.gap + GAP / 2, WIDTH + 12, 14);
      }
      // the turbine spins faster while climbing
      drawCapybara(ctx, X, y, Math.max(-0.3, Math.min(0.4, vy / 1400)), t * (vy < 0 ? 24 : 12));
      text(ctx, String(game.score), W / 2, 50, 48);
      if (!started) text(ctx, 'Press to hop', W / 2, H / 2 + 90, 28, COLORS.accent);
    },
  };
  return game;
}

const GAMES = [
  { id: 'quickdraw', name: 'Quickdraw', about: 'Reaction duel. Lowest average wins.', create: quickdraw, lowWins: true, unit: ' ms' },
  { id: 'lantern', name: 'Capy Hop', about: 'Keep the capybara clear of the reeds.', create: lanternHop, lowWins: false, unit: '' },
  // its own page (nova/), with its own leaderboard
  { id: 'nova', name: 'Nova Squadron', about: 'Take down the armada.', href: 'nova/', lowWins: false, unit: '' },
  // Spray Wall modes, embedded from spray/ and scored into the same high-score table
  { id: 'spraywall', name: 'Spray Wall', about: 'Free spray painting with LED or mouse.', href: 'spray/', query: '&game=wall', noPilot: true, lowWins: false, unit: '' },
  { id: 'circle', name: 'Circle', about: 'One-try circle accuracy test.', href: 'spray/', query: '&game=circle', lowWins: false, unit: '%' },
  { id: 'whack', name: 'Whack', about: '20 second whack-a-mole.', href: 'spray/', query: '&game=whack', lowWins: false, unit: ' hits' },
  { id: 'pong', name: 'Pong', about: 'Beat the CPU to 5 points.', href: 'spray/', query: '&game=pong', lowWins: false, unit: '' },
  { id: 'gallery', name: 'Gallery', about: 'Drawings saved from the Spray Wall.', href: 'spray/gallery.html', noPilot: true, lowWins: false, unit: '' },
];
