// The three games. Each has create() -> { update(dt, presses), draw(ctx), over, score, result }
const W = 960, H = 540;
const COLORS = { bg: '#15182a', text: '#e8e6f0', dim: '#a7a9c2', accent: '#ffb84d', cool: '#7ad7ff', bad: '#ff6b6b', good: '#7ee08a' };

function text(ctx, str, x, y, size = 24, color = COLORS.text, align = 'center') {
  ctx.fillStyle = color;
  ctx.font = `600 ${size}px system-ui, sans-serif`;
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
    update(dt, presses) {
      const press = presses.find((p) => p.action === 'a');
      timer -= dt;
      if (state === 'wait') {
        if (press) finishRound('False start! Round lost.', COLORS.bad);
        else if (timer <= 0) {
          state = 'draw';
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
      ctx.fillStyle = state === 'draw' ? '#7a3b00' : COLORS.bg;
      ctx.fillRect(0, 0, W, H);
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

// ---------------------------------------------------------------- Lantern Hop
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
        }
        const overlaps = X + R > r.x && X - R < r.x + WIDTH;
        if (overlaps && (y - R < r.gap - GAP / 2 || y + R > r.gap + GAP / 2)) game.over = true;
      }
      if (reeds[0].x < -WIDTH) {
        reeds.shift();
        addReed(reeds[reeds.length - 1].x + SPACING);
      }
      if (y + R > H || y - R < 0) game.over = true;
      if (game.over) game.result = `You passed ${game.score} reeds`;
    },
    draw(ctx) {
      ctx.fillStyle = '#101b2d';
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) circle(ctx, (i * 173) % W, (i * 97) % (H - 100), 1.5, '#ffffff55');
      for (const r of reeds) {
        ctx.fillStyle = '#2f7d5b';
        ctx.fillRect(r.x, 0, WIDTH, r.gap - GAP / 2);
        ctx.fillRect(r.x, r.gap + GAP / 2, WIDTH, H);
        ctx.fillStyle = '#48a878';
        ctx.fillRect(r.x - 6, r.gap - GAP / 2 - 14, WIDTH + 12, 14);
        ctx.fillRect(r.x - 6, r.gap + GAP / 2, WIDTH + 12, 14);
      }
      circle(ctx, X - 4, y, R + 10 + Math.sin(t * 8) * 3, '#ffe27a33');   // glow
      circle(ctx, X - 8, y, R - 3, '#ffe27a');                            // lantern tail
      circle(ctx, X + 8, y - 3, R - 6, '#5b4a7a');                        // head
      circle(ctx, X + 12, y - 6, 3, '#fff');
      circle(ctx, X - 2, y - 16 + Math.sin(t * 30) * 4, 8, '#cfe9ffaa');  // wing
      text(ctx, String(game.score), W / 2, 50, 48);
      if (!started) text(ctx, 'Press to hop', W / 2, H / 2 + 90, 28, COLORS.accent);
    },
  };
  return game;
}

// ---------------------------------------------------------------- Starfall
function starfall() {
  let x = W / 2, lives = 3, t = 0, cooldown = 0, spawn = 1, safe = 0;
  let shots = [], rocks = [], sparks = [];
  const Y = H - 50;

  const game = {
    over: false,
    score: 0,
    result: '',
    update(dt) {
      t += dt;
      safe -= dt;
      cooldown -= dt;
      spawn -= dt;

      const oneButton = Input.device === 'esp32';
      let dir = (Input.held('right') ? 1 : 0) - (Input.held('left') ? 1 : 0);
      if (oneButton) dir = Input.held('a') ? 1 : -1;    // hold = right, release = left
      x = Math.max(24, Math.min(W - 24, x + dir * 420 * dt));

      if ((oneButton || Input.held('a')) && cooldown <= 0) {
        shots.push({ x, y: Y - 24 });
        cooldown = 0.22;
      }
      if (spawn <= 0) {
        const r = rand(16, 34);
        rocks.push({ x: rand(r, W - r), y: -r, r, vx: rand(-40, 40), vy: rand(90, 150) + t * 2 });
        spawn = Math.max(0.3, 1 - t * 0.01);
      }

      shots.forEach((s) => { s.y -= 620 * dt; });
      sparks.forEach((s) => { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; });

      for (const rock of rocks) {
        rock.x += rock.vx * dt;
        rock.y += rock.vy * dt;
        if (rock.x < rock.r || rock.x > W - rock.r) rock.vx *= -1;
        const shot = shots.find((s) => !s.used && Math.hypot(s.x - rock.x, s.y - rock.y) < rock.r + 4);
        if (shot) {
          shot.used = rock.dead = true;
          game.score += 10;
          for (let i = 0; i < 8; i++) sparks.push({ x: rock.x, y: rock.y, vx: rand(-160, 160), vy: rand(-160, 160), life: 0.4 });
        } else if (Math.hypot(x - rock.x, Y - rock.y) < rock.r + 16 || rock.y > H + rock.r) {
          rock.dead = true;
          if (safe <= 0) {
            lives--;
            safe = 1.5;
          }
        }
      }
      shots = shots.filter((s) => !s.used && s.y > 0);
      rocks = rocks.filter((r) => !r.dead);
      sparks = sparks.filter((s) => s.life > 0);

      if (lives <= 0) {
        game.over = true;
        game.result = `${game.score} points`;
      }
    },
    draw(ctx) {
      ctx.fillStyle = '#0b0d17';
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 60; i++) circle(ctx, (i * 211) % W, ((i * 131) + t * (20 + (i % 3) * 25)) % H, 1.2, '#ffffff66');
      shots.forEach((s) => { ctx.fillStyle = COLORS.cool; ctx.fillRect(s.x - 2, s.y - 8, 4, 14); });
      rocks.forEach((r) => {
        circle(ctx, r.x, r.y, r.r, '#8d6e63');
        circle(ctx, r.x - r.r * 0.3, r.y - r.r * 0.2, r.r * 0.25, '#6d534a');
      });
      sparks.forEach((s) => circle(ctx, s.x, s.y, 3, COLORS.accent));
      if (safe <= 0 || Math.floor(t * 10) % 2) {
        ctx.fillStyle = COLORS.accent;
        ctx.beginPath();
        ctx.moveTo(x, Y - 24);
        ctx.lineTo(x + 20, Y + 16);
        ctx.lineTo(x, Y + 6);
        ctx.lineTo(x - 20, Y + 16);
        ctx.fill();
      }
      text(ctx, `Score ${game.score}`, 20, 30, 24, COLORS.text, 'left');
      text(ctx, `Lives ${lives}`, W - 20, 30, 24, COLORS.text, 'right');
      if (t < 4) text(ctx, oneButtonHint(), W / 2, H / 2, 24, COLORS.dim);
    },
  };
  const oneButtonHint = () => (Input.device === 'esp32' ? 'Hold to go right, release to go left' : 'Left / right to move, hold fire to shoot');
  return game;
}

// Menu icons, drawn around (x, y) in roughly a 100 x 100 box
function shape(ctx, color, points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.fill();
}

const ICONS = {
  quickdraw(ctx, x, y) {   // lightning bolt
    shape(ctx, COLORS.accent, [[x + 10, y - 50], [x - 28, y + 8], [x - 4, y + 8], [x - 12, y + 50], [x + 28, y - 10], [x + 4, y - 10]]);
  },
  lantern(ctx, x, y) {     // firefly
    circle(ctx, x - 10, y + 6, 40, '#ffe27a33');
    circle(ctx, x - 14, y + 6, 22, '#ffe27a');
    circle(ctx, x + 14, y - 2, 18, '#8a72b8');
    circle(ctx, x + 20, y - 8, 5, '#fff');
    circle(ctx, x - 2, y - 28, 16, '#cfe9ffaa');
  },
  starfall(ctx, x, y) {    // ship and a falling rock
    shape(ctx, COLORS.cool, [[x - 10, y - 20], [x + 20, y + 44], [x - 10, y + 28], [x - 40, y + 44]]);
    circle(ctx, x + 28, y - 26, 20, '#8d6e63');
    circle(ctx, x + 22, y - 30, 5, '#6d534a');
  },
  trophy(ctx, x, y) {      // small, for the leaderboard button
    shape(ctx, COLORS.accent, [[x - 14, y - 16], [x + 14, y - 16], [x + 8, y + 4], [x - 8, y + 4]]);
    ctx.fillRect(x - 3, y + 2, 6, 10);
    ctx.fillRect(x - 11, y + 11, 22, 5);
  },
};

const GAMES = [
  { id: 'quickdraw', name: 'Quickdraw', about: 'Reaction duel. Lowest average wins.', create: quickdraw, lowWins: true, unit: ' ms' },
  { id: 'lantern', name: 'Lantern Hop', about: 'Keep the firefly clear of the reeds.', create: lanternHop, lowWins: false, unit: '' },
  { id: 'starfall', name: 'Starfall', about: 'Blast the falling rocks.', create: starfall, lowWins: false, unit: '' },
];
