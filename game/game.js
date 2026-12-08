/* Meadow League Soccer — an original 5-a-side game.
   You are the Meadow Foxes (orange), attacking right. River Herons (teal) are AI.
   No network requests, no copied assets: all art is drawn on canvas, all
   sounds are synthesised with WebAudio. */
(function () {
  'use strict';

  var W = 960, H = 600;
  var PITCH = { x: 48, y: 64, w: 864, h: 472 };
  var GOAL = { top: 250, bottom: 350, depth: 26 };
  var MATCH_SECONDS = 120;
  var canvas = document.getElementById('pitch');
  var ctx = canvas.getContext('2d');
  var overlay = document.getElementById('overlay');
  var overlayTitle = document.getElementById('overlayTitle');
  var overlayText = document.getElementById('overlayText');
  var startBtn = document.getElementById('startBtn');
  var toastEl = document.getElementById('toast');
  var scoreHomeEl = document.getElementById('scoreHome');
  var scoreAwayEl = document.getElementById('scoreAway');
  var clockEl = document.getElementById('clock');
  var statsEl = document.getElementById('stats');
  var pauseBtn = document.getElementById('pauseBtn');
  var restartBtn = document.getElementById('restartBtn');
  var soundBtn = document.getElementById('soundBtn');

  // Deterministic pseudo-random for the crowd, so every load looks the same.
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var crowd = [];
  (function buildCrowd() {
    var rnd = mulberry32(20261208);
    var colours = ['#f2b705', '#e8722a', '#ffffff', '#35b6cc', '#ff8fa3', '#9be15d', '#c9a7eb'];
    for (var i = 0; i < 420; i++) {
      crowd.push({
        x: 8 + rnd() * (W - 16),
        y: (rnd() < 0.5 ? 8 + rnd() * 44 : H - 52 + rnd() * 44),
        c: colours[Math.floor(rnd() * colours.length)],
        r: 3 + rnd() * 3
      });
    }
  })();

  function makePlayers(team, home) {
    // Formation: GK, 2 defenders, midfielder, forward. Home attacks right.
    var spots = home
      ? [[90, 300], [260, 190], [260, 410], [470, 300], [640, 300]]
      : [[870, 300], [700, 190], [700, 410], [490, 300], [320, 300]];
    var names = home ? ['1', '2', '3', '4', '5'] : ['1', '2', '3', '4', '5'];
    var out = [];
    for (var i = 0; i < 5; i++) {
      out.push({
        team: team, num: names[i], x: spots[i][0], y: spots[i][1],
        hx: spots[i][0], hy: spots[i][1], vx: 0, vy: 0, cool: 0,
        speed: i === 0 ? 3.0 : 2.7, role: i === 0 ? 'GK' : (i < 3 ? 'DF' : (i === 3 ? 'MF' : 'FW'))
      });
    }
    return out;
  }

  var state = {
    phase: 'title', // title | playing | paused | goal | fulltime
    timeLeft: MATCH_SECONDS,
    scoreHome: 0, scoreAway: 0,
    shotsHome: 0, shotsAway: 0,
    possHome: 0, possAway: 0,
    active: 4, // index into home players
    ball: { x: 480, y: 300, vx: 0, vy: 0, owner: null },
    home: makePlayers('home', true),
    away: makePlayers('away', false),
    confetti: [],
    toastTimer: 0,
    goalTimer: 0,
    lastScorer: null,
    kickTimer: 0,
    soundOn: true
  };

  var keys = {};
  var audioCtx = null;

  function beep(freq, dur, type, vol) {
    if (!state.soundOn) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.12, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* audio is a nicety, never a blocker */ }
  }
  function whistle() { beep(2200, 0.18, 'square', 0.06); setTimeout(function () { beep(2200, 0.3, 'square', 0.06); }, 200); }
  function goalSound() { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { beep(f, 0.22, 'triangle', 0.14); }, i * 110); }); }

  function showToast(text, ms) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    state.toastTimer = ms || 1400;
  }
  function showOverlay(title, text, buttonLabel) {
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    startBtn.textContent = buttonLabel;
    overlay.classList.remove('hidden');
  }
  function hideOverlay() { overlay.classList.add('hidden'); }

  function allPlayers() { return state.home.concat(state.away); }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function nearestPlayer(players, p) {
    var best = players[0], bd = Infinity;
    players.forEach(function (pl) { var d = dist(pl, p); if (d < bd) { bd = d; best = pl; } });
    return best;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function kickoff(scoredBy) {
    state.ball.x = 480; state.ball.y = 300; state.ball.vx = 0; state.ball.vy = 0; state.ball.owner = null;
    state.home = makePlayers('home', true);
    state.away = makePlayers('away', false);
    // The team that conceded kicks off: push its forward onto the ball.
    if (scoredBy === 'home') { state.away[4].x = 455; state.away[4].y = 300; }
    else if (scoredBy === 'away') { state.home[4].x = 505; state.home[4].y = 300; }
    state.active = 4;
    state.goalTimer = 0;
  }

  function startMatch() {
    state.phase = 'playing';
    state.timeLeft = MATCH_SECONDS;
    state.scoreHome = 0; state.scoreAway = 0;
    state.shotsHome = 0; state.shotsAway = 0;
    state.possHome = 0; state.possAway = 0;
    state.confetti = [];
    kickoff(null);
    hideOverlay();
    showToast('Kick off!');
    whistle();
    canvas.focus();
  }

  function endMatch() {
    state.phase = 'fulltime';
    whistle();
    var h = state.scoreHome, a = state.scoreAway;
    var verdict = h > a ? 'Foxes win! The meadow erupts — what a match.'
      : h < a ? 'Herons win this one. The Foxes will be back for revenge.'
      : 'A draw! Honours even after a hard-fought two minutes.';
    showOverlay('Full time — Foxes ' + h + ' · ' + a + ' Herons', verdict + ' Shots: Foxes ' + state.shotsHome + ', Herons ' + state.shotsAway + '.', 'Play again');
  }

  function doGoal(team) {
    if (team === 'home') { state.scoreHome++; state.shotsHome++; } else { state.scoreAway++; state.shotsAway++; }
    state.lastScorer = team;
    state.phase = 'goal';
    state.goalTimer = 90;
    state.confetti = [];
    for (var i = 0; i < 90; i++) {
      state.confetti.push({ x: 480 + (Math.random() - 0.5) * 300, y: 120 + Math.random() * 120, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * 2.5, c: ['#f2b705', '#e8722a', '#35b6cc', '#ffffff'][i % 4], s: 4 + Math.random() * 5 });
    }
    showToast(team === 'home' ? 'GOAL! Foxes score!' : 'GOAL! Herons score!');
    goalSound();
    updateHud();
  }

  function shoot(player) {
    var goalX = player.team === 'home' ? 930 : 30;
    // Aim at the goal mouth with real error: long shots often miss wide.
    var goalY = 300 + (Math.random() - 0.5) * 120;
    var dx = goalX - state.ball.x, dy = goalY - state.ball.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var power = d > 200 ? 7.5 : 8.5;
    state.ball.vx = (dx / d) * power;
    state.ball.vy = (dy / d) * power;
    state.ball.owner = null;
    if (player.team === 'home') state.shotsHome++; else state.shotsAway++;
    beep(300, 0.08, 'square', 0.08);
  }

  function pass(player) {
    var mates = (player.team === 'home' ? state.home : state.away).filter(function (p) { return p !== player; });
    var dir = player.team === 'home' ? 1 : -1;
    var ahead = mates.filter(function (p) { return (p.x - player.x) * dir > 20; });
    var target = ahead.length ? ahead[0] : mates[0];
    mates.forEach(function (p) { if (ahead.indexOf(p) < 0) return; });
    var dx = target.x - state.ball.x, dy = target.y - state.ball.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    state.ball.vx = (dx / d) * 7; state.ball.vy = (dy / d) * 7;
    state.ball.owner = null;
    beep(600, 0.06, 'sine', 0.07);
  }

  function movePlayer(p, tx, ty, speed) {
    var dx = tx - p.x, dy = ty - p.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1) return;
    var s = Math.min(speed, d);
    p.x += (dx / d) * s; p.y += (dy / d) * s;
    p.x = clamp(p.x, PITCH.x - 20, PITCH.x + PITCH.w + 20);
    p.y = clamp(p.y, PITCH.y - 20, PITCH.y + PITCH.h + 20);
  }

  function aiMove(p, dt) {
    var ball = state.ball;
    var team = p.team === 'home' ? state.home : state.away;
    var isClosest = nearestPlayer(team, ball) === p;
    var goalX = p.team === 'home' ? 930 : 30;
    var myGoalX = p.team === 'home' ? 30 : 930;
    if (p.role === 'GK') {
      // Keeper has the ball: clear it upfield instead of standing on it.
      if (dist(p, ball) < 40) {
        var clearDir = p.team === 'home' ? 1 : -1;
        ball.vx = clearDir * 8; ball.vy = (Math.random() - 0.5) * 5; ball.owner = null;
        beep(220, 0.08, 'square', 0.07);
        return;
      }
      var tx = myGoalX + (p.team === 'home' ? 26 : -26);
      var ty = clamp(ball.y, GOAL.top + 10, GOAL.bottom - 10);
      // Dive: when a fast ball is coming at the goal, the keeper sprints at it.
      var ballSpeed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      var comingAtGoal = (p.team === 'home' && ball.vx < -2) || (p.team === 'away' && ball.vx > 2);
      if (dist(p, ball) < 130 && ballSpeed > 3 && comingAtGoal) { movePlayer(p, ball.x, ball.y, 4.4); }
      else if (dist(p, ball) < 70) { movePlayer(p, ball.x, ball.y, p.speed + 0.6); }
      else { movePlayer(p, tx, ty, p.speed); }
      return;
    }
    if (isClosest) {
      movePlayer(p, ball.x, ball.y, p.speed);
      if (dist(p, ball) < 26) {
        // Has the ball: dribble upfield, shoot only when close and ready.
        var gd = Math.abs(goalX - ball.x);
        if (gd < 180 && p.cool <= 0 && Math.random() < 0.6) { shoot(p); p.cool = 240; }
        else if (gd >= 200 && Math.random() < 0.01) { pass(p); p.cool = 90; }
        else { movePlayer(p, goalX, 300 + (p.y - 300) * 0.4, p.speed); state.ball.x = p.x + (p.team === 'home' ? 16 : -16); state.ball.y = p.y; }
      }
    } else {
      // Hold shape, drift toward the ball's half.
      var anchorX = p.hx + clamp(ball.x - 480, -120, 120) * 0.25;
      movePlayer(p, anchorX, p.hy + clamp(ball.y - 300, -70, 70) * 0.3, p.speed * 0.8);
    }
  }

  function step(dt) {
    if (state.phase === 'goal') {
      state.goalTimer -= 1;
      updateConfetti();
      if (state.goalTimer <= 0) { kickoff(state.lastScorer); state.phase = 'playing'; }
      return;
    }
    if (state.phase !== 'playing') return;

    state.timeLeft -= dt / 60;
    if (state.timeLeft <= 0) { state.timeLeft = 0; updateHud(); endMatch(); return; }

    // --- Player control: nearest Fox to the ball, or the clicked one.
    var active = state.home[state.active];
    var closest = nearestPlayer(state.home, state.ball);
    if (dist(closest, state.ball) < 90) state.active = state.home.indexOf(closest);
    active = state.home[state.active];

    var mx = 0, my = 0;
    if (keys['arrowleft'] || keys['a']) mx -= 1;
    if (keys['arrowright'] || keys['d']) mx += 1;
    if (keys['arrowup'] || keys['w']) my -= 1;
    if (keys['arrowdown'] || keys['s']) my += 1;
    if (mx || my) {
      var len = Math.sqrt(mx * mx + my * my);
      active.x += (mx / len) * 3.1; active.y += (my / len) * 3.1;
      active.x = clamp(active.x, PITCH.x - 20, PITCH.x + PITCH.w + 20);
      active.y = clamp(active.y, PITCH.y - 20, PITCH.y + PITCH.h + 20);
    }
    if (keys[' ']) { if (state.kickTimer <= 0 && dist(active, state.ball) < 30) { shoot(active); state.kickTimer = 18; } }
    if (keys['x']) { if (state.kickTimer <= 0 && dist(active, state.ball) < 30) { pass(active); state.kickTimer = 18; } }
    state.kickTimer = Math.max(0, state.kickTimer - 1);

    // Other Foxes hold shape; Herons are all AI.
    state.home.forEach(function (p, i) { if (i !== state.active) aiMove(p, dt); });
    state.away.forEach(function (p) { aiMove(p, dt); });

    // --- Ball physics.
    var ball = state.ball;
    var prevBall = { x: ball.x, y: ball.y };
    var dribbler = nearestPlayer(allPlayers(), ball);
    if (dist(dribbler, ball) < 24 && Math.abs(ball.vx) < 4 && Math.abs(ball.vy) < 4) {
      ball.owner = dribbler;
      if (dribbler.team === 'home') state.possHome++; else state.possAway++;
      // Ball stays at the dribbler's feet, nudged in their direction of travel.
      var dir = dribbler.team === 'home' ? 1 : -1;
      ball.x += (dribbler.x + dir * 16 - ball.x) * 0.4;
      ball.y += (dribbler.y - ball.y) * 0.4;
      ball.vx = 0; ball.vy = 0;
    } else {
      ball.owner = null;
      ball.x += ball.vx; ball.y += ball.vy;
      ball.vx *= 0.985; ball.vy *= 0.985;
      if (Math.abs(ball.vx) < 0.05) ball.vx = 0;
      if (Math.abs(ball.vy) < 0.05) ball.vy = 0;
    }

    // Walls bounce, except inside the goal mouths.
    var inMouth = ball.y > GOAL.top && ball.y < GOAL.bottom;
    if (!inMouth) {
      if (ball.x < PITCH.x + 8) { ball.x = PITCH.x + 8; ball.vx = Math.abs(ball.vx) * 0.7; }
      if (ball.x > PITCH.x + PITCH.w - 8) { ball.x = PITCH.x + PITCH.w - 8; ball.vx = -Math.abs(ball.vx) * 0.7; }
    }
    if (ball.y < PITCH.y + 8) { ball.y = PITCH.y + 8; ball.vy = Math.abs(ball.vy) * 0.7; }
    if (ball.y > PITCH.y + PITCH.h - 8) { ball.y = PITCH.y + PITCH.h - 8; ball.vy = -Math.abs(ball.vy) * 0.7; }

    // Goalkeeper saves: a keeper close to a fast ball parries it away.
    // The ball moves up to ~9px a frame, so check the whole segment it
    // travelled this frame — a shot must not teleport past the keeper.
    function segDist(p, a, b) {
      var dx = b.x - a.x, dy = b.y - a.y;
      var len2 = dx * dx + dy * dy || 1;
      var t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
      return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
    }
    allPlayers().forEach(function (p) { if (p.cool > 0) p.cool -= 1; });
    var ballSpeed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (ballSpeed > 3) {
      [state.home[0], state.away[0]].forEach(function (gk) {
        if (segDist(gk, prevBall, ball) < 50) {
          var dir = gk.team === 'home' ? 1 : -1;
          ball.vx = dir * (3 + Math.random() * 3);
          ball.vy = (Math.random() - 0.5) * 7;
          ball.x = gk.x + dir * 34;
          beep(180, 0.1, 'square', 0.08);
        }
      });
    }

    // Keeper smothers a slow ball walked into the goalmouth: a dribble
    // must not cross the line while the keeper is standing on it.
    if (ballSpeed <= 3) {
      if (ball.x < PITCH.x + 55 && inMouth && dist(state.home[0], ball) < 55) {
        ball.vx = 4 + Math.random() * 2; ball.vy = (Math.random() - 0.5) * 6;
        ball.x = state.home[0].x + 36; beep(180, 0.1, 'square', 0.08);
      } else if (ball.x > PITCH.x + PITCH.w - 55 && inMouth && dist(state.away[0], ball) < 55) {
        ball.vx = -(4 + Math.random() * 2); ball.vy = (Math.random() - 0.5) * 6;
        ball.x = state.away[0].x - 36; beep(180, 0.1, 'square', 0.08);
      }
    }

    // Goals.
    if (ball.x < PITCH.x - 14 && inMouth) { doGoal('away'); return; }
    if (ball.x > PITCH.x + PITCH.w + 14 && inMouth) { doGoal('home'); return; }
    // Ball stuck behind the goal line outside the mouth: bounce it back in.
    if (ball.x < PITCH.x - 14) { ball.x = PITCH.x - 14; ball.vx = Math.abs(ball.vx); }
    if (ball.x > PITCH.x + PITCH.w + 14) { ball.x = PITCH.x + PITCH.w + 14; ball.vx = -Math.abs(ball.vx); }

    updateConfetti();
    updateHud();
  }

  function updateConfetti() {
    state.confetti.forEach(function (c) { c.x += c.vx; c.y += c.vy; c.vy += 0.05; });
    state.confetti = state.confetti.filter(function (c) { return c.y < H; });
  }

  function updateHud() {
    scoreHomeEl.textContent = state.scoreHome;
    scoreAwayEl.textContent = state.scoreAway;
    var t = Math.max(0, Math.ceil(state.timeLeft));
    clockEl.textContent = '0' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    var total = state.possHome + state.possAway;
    var ph = total ? Math.round((state.possHome / total) * 100) : 50;
    statsEl.textContent = 'Shots — Foxes ' + state.shotsHome + ' · Herons ' + state.shotsAway +
      '   |   Possession — Foxes ' + ph + '% · Herons ' + (100 - ph) + '%';
    if (state.toastTimer > 0) {
      state.toastTimer -= 1;
      if (state.toastTimer <= 0) toastEl.classList.remove('show');
    }
  }

  function drawPitch() {
    ctx.fillStyle = '#2e7d46'; ctx.fillRect(0, 0, W, H);
    // Stands with crowd.
    ctx.fillStyle = '#5b3a29'; ctx.fillRect(0, 0, W, 56); ctx.fillRect(0, H - 56, W, 56);
    crowd.forEach(function (c) { ctx.fillStyle = c.c; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 7); ctx.fill(); });
    // Mowing stripes.
    for (var i = 0; i < 8; i++) {
      if (i % 2 === 0) { ctx.fillStyle = '#35924f'; ctx.fillRect(PITCH.x + i * (PITCH.w / 8), PITCH.y, PITCH.w / 8, PITCH.h); }
    }
    // Lines.
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    ctx.beginPath(); ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y); ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h); ctx.stroke();
    ctx.beginPath(); ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 70, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 5, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
    // Penalty boxes.
    ctx.strokeRect(PITCH.x, PITCH.y + 110, 130, 252);
    ctx.strokeRect(PITCH.x + PITCH.w - 130, PITCH.y + 110, 130, 252);
    ctx.strokeRect(PITCH.x, PITCH.y + 180, 56, 112);
    ctx.strokeRect(PITCH.x + PITCH.w - 56, PITCH.y + 180, 56, 112);
    // Penalty spots.
    ctx.beginPath(); ctx.arc(PITCH.x + 92, 300, 4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(PITCH.x + PITCH.w - 92, 300, 4, 0, 7); ctx.fill();
    // Goals with nets.
    drawGoal(PITCH.x - GOAL.depth, true);
    drawGoal(PITCH.x + PITCH.w, false);
  }

  function drawGoal(x, left) {
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(x, GOAL.top, GOAL.depth, GOAL.bottom - GOAL.top);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4;
    ctx.strokeRect(x, GOAL.top, GOAL.depth, GOAL.bottom - GOAL.top);
    ctx.strokeStyle = 'rgba(20,38,26,.35)'; ctx.lineWidth = 1;
    for (var gx = x + 6; gx < x + GOAL.depth; gx += 6) { ctx.beginPath(); ctx.moveTo(gx, GOAL.top); ctx.lineTo(gx, GOAL.bottom); ctx.stroke(); }
    for (var gy = GOAL.top + 8; gy < GOAL.bottom; gy += 8) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + GOAL.depth, gy); ctx.stroke(); }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(left ? PITCH.x - 4 : PITCH.x + PITCH.w, GOAL.top - 4, 4, GOAL.bottom - GOAL.top + 8);
  }

  function drawPlayer(p, isActive) {
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 12, 13, 5, 0, 0, 7); ctx.fill();
    if (isActive) {
      ctx.strokeStyle = '#f2b705'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, 19, 0, 7); ctx.stroke();
    }
    ctx.fillStyle = p.team === 'home' ? '#e8722a' : '#1f7a8c';
    ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 13px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.num, p.x, p.y + 1);
    if (p.role === 'GK') {
      ctx.fillStyle = '#f2b705'; ctx.font = 'bold 9px Trebuchet MS, sans-serif';
      ctx.fillText('GK', p.x, p.y - 22);
    }
  }

  function draw() {
    drawPitch();
    // Active-player hint.
    var active = state.home[state.active];
    if (state.phase === 'playing' || state.phase === 'paused') {
      ctx.fillStyle = 'rgba(242,183,5,.9)'; ctx.font = 'bold 13px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', active.x, active.y - 28);
    }
    state.away.forEach(function (p) { drawPlayer(p, false); });
    state.home.forEach(function (p, i) { drawPlayer(p, i === state.active); });
    // Ball with a soft trail.
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.beginPath(); ctx.ellipse(state.ball.x + 2, state.ball.y + 7, 8, 3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(state.ball.x, state.ball.y, 9, 0, 7); ctx.fill();
    ctx.strokeStyle = '#14261a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(state.ball.x, state.ball.y, 9, 0, 7); ctx.stroke();
    ctx.fillStyle = '#14261a';
    ctx.beginPath(); ctx.arc(state.ball.x - 2, state.ball.y - 2, 2.5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(state.ball.x + 3, state.ball.y + 3, 2, 0, 7); ctx.fill();
    // Confetti.
    state.confetti.forEach(function (c) { ctx.fillStyle = c.c; ctx.fillRect(c.x, c.y, c.s, c.s * 0.6); });
    // Phase banners.
    if (state.phase === 'paused') {
      ctx.fillStyle = 'rgba(20,38,26,.6)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 44px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Paused', W / 2, H / 2);
    }
    if (state.phase === 'goal') {
      ctx.fillStyle = '#f2b705'; ctx.font = 'bold 52px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = '#14261a'; ctx.lineWidth = 8;
      ctx.strokeText('GOAL!', W / 2, 150); ctx.fillText('GOAL!', W / 2, 150);
    }
  }

  function loop() {
    step(1);
    draw();
    requestAnimationFrame(loop);
  }

  // --- Input.
  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    keys[k] = true;
    if (k === 'p' && (state.phase === 'playing' || state.phase === 'paused')) {
      state.phase = state.phase === 'playing' ? 'paused' : 'playing';
      pauseBtn.textContent = state.phase === 'paused' ? 'Resume (P)' : 'Pause (P)';
    }
    if (k === 'r') startMatch();
    if (k === 'enter' && state.phase !== 'playing') startMatch();
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  canvas.addEventListener('click', function (e) {
    var r = canvas.getBoundingClientRect();
    var x = (e.clientX - r.left) * (W / r.width);
    var y = (e.clientY - r.top) * (H / r.height);
    var best = null, bd = 40;
    state.home.forEach(function (p, i) { var d = dist(p, { x: x, y: y }); if (d < bd) { bd = d; best = i; } });
    if (best !== null) { state.active = best; showToast('Controlling Fox #' + state.home[best].num, 900); }
    canvas.focus();
  });
  startBtn.addEventListener('click', startMatch);
  pauseBtn.addEventListener('click', function () {
    if (state.phase === 'playing' || state.phase === 'paused') {
      state.phase = state.phase === 'playing' ? 'paused' : 'playing';
      pauseBtn.textContent = state.phase === 'paused' ? 'Resume (P)' : 'Pause (P)';
    }
  });
  restartBtn.addEventListener('click', startMatch);
  soundBtn.addEventListener('click', function () {
    state.soundOn = !state.soundOn;
    soundBtn.textContent = 'Sound: ' + (state.soundOn ? 'on' : 'off');
    soundBtn.setAttribute('aria-pressed', String(state.soundOn));
  });

  // --- Screenshot scenes (?shot=title|kickoff|goal|action|fulltime).
  // Real renders of this same code, frozen for the cloud browser to capture.
  function applyShot() {
    var shot = new URLSearchParams(window.location.search).get('shot');
    if (!shot) return;
    if (shot === 'kickoff' || shot === 'action') {
      startMatch();
      state.ball.x = 620; state.ball.y = 280; state.ball.vx = 2; state.ball.vy = 1;
      state.home[4].x = 600; state.home[4].y = 280; state.active = 4;
      state.away[3].x = 660; state.away[3].y = 300;
    } else if (shot === 'goal') {
      startMatch();
      state.scoreHome = 1; state.scoreAway = 0;
      state.ball.x = PITCH.x + PITCH.w - 4; state.ball.y = 300;
      state.phase = 'goal'; state.goalTimer = 99999;
      state.confetti = [];
      for (var i = 0; i < 90; i++) state.confetti.push({ x: 480 + (Math.random() - 0.5) * 300, y: 120 + Math.random() * 120, vx: 0, vy: 0, c: ['#f2b705', '#e8722a', '#35b6cc', '#ffffff'][i % 4], s: 5 });
      showToast('GOAL! Foxes score!', 99999);
      updateHud();
    } else if (shot === 'fulltime') {
      startMatch();
      state.scoreHome = 2; state.scoreAway = 1;
      state.shotsHome = 9; state.shotsAway = 6; state.possHome = 1200; state.possAway = 900;
      state.timeLeft = 0; updateHud(); endMatch();
    }
  }

  updateHud();
  draw();
  applyShot();
  requestAnimationFrame(loop);

  // Exposed for play-testing only.
  window.MEADOW = { state: state, startMatch: startMatch, shoot: shoot, pass: pass };
})();
