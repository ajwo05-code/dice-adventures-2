// Rules engine: no DOM here, so it can be tested on its own.
// Categories: 0-5 ones..sixes, 6 three of a kind, 7 four of a kind, 8 full house, 9 small straight,
// 10 large straight, 11 chance, 12 five of a kind, 13 red, 14 blue, 15 green flush, 16 colour full house
// Modes: 0 classic, 1 duplicate, 2 rainbow, 3 battle. Colours: 0 red, 1 blue, 2 green.
const Engine = (() => {
  const CATS = ['Ones','Twos','Threes','Fours','Fives','Sixes','Three of a kind','Four of a kind','Full house','Small straight','Large straight','Chance','Five of a kind','Red flush','Blue flush','Green flush','Color full house'];
  const MODES = ['Classic','Duplicate','Rainbow','Battle'];
  let rnd = Math.random;
  // A game with G.rs keeps its own repeatable dice, so everyone gets the same daily challenge.
  const draw = G => { if (G.rs === undefined) return rnd(); G.rs = (G.rs + 0x6D2B79F5) | 0; let t = Math.imul(G.rs ^ G.rs >>> 15, 1 | G.rs); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const die = G => 1 + Math.floor(draw(G) * 6);
  const nCats = m => m === 2 ? 17 : 13;
  const counts = d => { const c = [0,0,0,0,0,0,0]; for (const x of d) c[x]++; return c; };
  const sum = d => d.reduce((a, b) => a + b, 0);
  const isFive = d => d.every(x => x === d[0]);
  const newCard = () => ({ b: Array(17).fill(null), five: 0, mono: 0, lock: Array(13).fill(0) });

  const closed = (G, p, c) => G.mode === 3 ? p.card.lock[c] > 0 : p.card.b[c] !== null;
  // Joker: five of a kind when both that category and the matching upper one are used up.
  const joker = (G, p, d) => G.mode !== 3 && isFive(d) && p.card.b[12] !== null && p.card.b[d[0] - 1] !== null;

  function points(G, p, c, d = G.dice, col = G.cols) {
    const n = counts(d), mx = Math.max(...n), j = joker(G, p, d);
    if (c < 6) return (c + 1) * n[c + 1];
    if (c === 6) return mx >= 3 ? sum(d) : 0;
    if (c === 7) return mx >= 4 ? sum(d) : 0;
    if (c === 8) return j || (n.includes(3) && n.includes(2)) ? 25 : 0;
    if (c === 9 || c === 10) {
      let run = 0, best = 0;
      for (let i = 1; i < 7; i++) { run = n[i] ? run + 1 : 0; best = Math.max(best, run); }
      return c === 9 ? (j || best >= 4 ? 30 : 0) : (j || best >= 5 ? 40 : 0);
    }
    if (c === 11) return sum(d);
    if (c === 12) return mx === 5 ? 50 : 0;
    const k = [0, 0, 0]; for (const x of col) k[x]++;
    if (c < 16) return j || k[c - 13] === 5 ? 35 : 0;
    return j || (k.includes(3) && k.includes(2)) ? 15 : 0;
  }
  const upper = p => p.card.b.slice(0, 6).reduce((a, b) => a + (b || 0), 0);
  const total = p => (p.add || 0) + p.card.b.reduce((a, b) => a + (b || 0), 0) + (upper(p) >= 63 ? 35 : 0) + (p.card.five + p.card.mono) * 100;

  function newGame(mode, players, ctx = null) {
    const G = { mode, ctx, players: players.map(p => ({ ...p, card: newCard(), hp: p.hp0 || 100, by: null })), turn: 0, round: 1, over: false };
    // Trail levels can be shorter, allow fewer rolls, or ask for certain categories.
    if (ctx) { if (ctx.turns) G.len = ctx.turns; if (ctx.rolls) G.rolls = ctx.rolls; if (ctx.goals) G.goals = ctx.goals; if (ctx.seed !== undefined) G.rs = ctx.seed; }
    if (mode === 1) G.pool = Array.from({ length: 15 }, () => die(G));
    startTurn(G); return G;
  }
  function startTurn(G) { G.left = 3; G.dice = [1,2,3,4,5]; G.cols = [0,1,2,0,1]; G.hold = Array(5).fill(false); G.pi = 0; }
  function roll(G) {
    if (G.left < 1 || G.over) return false;
    if (G.left < 3 && G.hold.every(Boolean)) return false;
    for (let i = 0; i < 5; i++) if (!G.hold[i]) {
      G.dice[i] = G.mode === 1 ? G.pool[G.pi++] : die(G);
      G.cols[i] = Math.floor(draw(G) * 3);
    }
    G.left = G.left === 3 && G.rolls === 2 ? 1 : G.left - 1; return true;
  }
  const alive = G => G.players.map((p, i) => i).filter(i => G.players[i].hp > 0);
  const foes = (G, me = G.turn) => alive(G).filter(i => i !== me);
  const needsTarget = (G, c) => G.mode === 3 && c >= 6 && c <= 10 && points(G, G.players[G.turn], c) > 0 && foes(G).length > 1;

  // Scores the current dice in category c, then moves on to the next player. Returns what happened.
  function play(G, c, target) {
    const p = G.players[G.turn], me = G.turn, v = points(G, p, c), ev = { me, c, v, kind: 'score', hits: [], out: [], five: isFive(G.dice), extra: 0 };
    if (G.mode === 3) {
      const hit = (i, n) => { const q = G.players[i]; if (q.hp <= 0) return; q.hp = Math.max(0, q.hp - n); q.by = me; ev.hits.push(i); if (!q.hp) ev.out.push(i); };
      const heal = n => { const was = p.hp; p.hp = Math.min(100, p.hp + n); ev.kind = 'heal'; ev.v = p.hp - was; };
      if (c < 6) heal(v);
      else if (c === 11) {
        const r = 1 + Math.floor(rnd() * 100); ev.chance = true;
        if (r <= 20) { const n = Math.min(v, p.hp - 1); p.hp -= n; ev.kind = 'poison'; ev.v = n; }
        else if (r <= 50) heal(v);
        else { ev.kind = 'storm'; foes(G).forEach(i => hit(i, v)); }
      } else if (c === 12) { ev.kind = v ? 'storm' : 'miss'; if (v) foes(G).forEach(i => hit(i, v)); }
      else { ev.kind = v ? 'hit' : 'miss'; if (v) { const f = foes(G); hit(f.includes(target) ? target : f[0], v); } }
      p.card.lock = p.card.lock.map(x => Math.max(0, x - 1));
      if (c !== 12) p.card.lock[c] = 3;
    } else {
      const wasFifty = p.card.b[12] === 50;
      if (G.mode === 2 && ev.five && G.cols.every(x => x === G.cols[0]) && (wasFifty || (p.card.b[12] === null && c === 12))) { p.card.mono++; ev.extra += 100; }
      if (wasFifty && ev.five) { p.card.five++; ev.extra += 100; }
      p.card.b[c] = v;
    }
    let n = G.turn, wrap = false;
    do { n++; if (n >= G.players.length) { n = 0; wrap = true; } } while (G.players[n].hp <= 0);
    if (G.mode === 3 ? alive(G).length < 2 : wrap && G.round >= (G.len || nCats(G.mode)) || (G.goals && G.goals.every(k => p.card.b[k] > 0))) G.over = true;
    else { if (wrap) { G.round++; if (G.mode === 1) G.pool = Array.from({ length: 15 }, () => die(G)); } G.turn = n; startTurn(G); }
    return ev;
  }
  const value = (G, p) => G.mode === 3 ? p.hp : total(p);
  function winners(G) { const m = Math.max(...G.players.map(p => value(G, p))); return G.players.map((p, i) => i).filter(i => value(G, G.players[i]) === m); }

  // ---------- computer players ----------
  // How often each skill level takes its 1st, 2nd, 3rd and 4th best idea.
  const SKILL = [[45,30,15,10],[80,15,5,0],[100,0,0,0]];
  const PAR = [2,5,8,12,15,19,21,13,18,24,21,22,12,9,9,9,11];
  const pick = (list, lvl) => { let r = rnd() * 100; for (let i = 0; i < 4; i++) { r -= SKILL[lvl][i]; if (r < 0) return list[Math.min(i, list.length - 1)]; } return list[0]; };
  function worth(G, p, c, d, col) {
    const v = points(G, p, c, d, col);
    if (G.goals && p.ai !== null) return G.goals.includes(c) ? (v ? 40 : -30) : -c / 10;
    if (G.mode !== 3) return (c < 6 ? v * 1.3 : v) - PAR[c] + (isFive(d) && p.card.b[12] === 50 ? 100 : 0);
    const f = foes(G), n = f.length;
    if (c < 6) return Math.min(v, 100 - p.hp) * (p.hp <= 30 ? 1.7 : p.hp < 60 ? 0.9 : 0.5);
    if (c === 11) return p.hp <= v ? v * .3 : v * (.5 * n - .2) + .3 * Math.min(v, 100 - p.hp);
    if (c === 12) return v * n;
    return v + (v && f.some(i => G.players[i].hp <= v) ? 15 : 0);
  }
  const open = (G, p) => Array.from({ length: nCats(G.mode) }, (_, i) => i).filter(c => !closed(G, p, c));
  // Every sorted set of 0-5 dice with its number of orderings.
  const SETS = [[{ d: [], w: 1 }]];
  for (let k = 1; k < 6; k++) { const m = {}; for (const s of SETS[k - 1]) for (let x = 1; x < 7; x++) { const d = [...s.d, x].sort(), key = d.join(''); (m[key] = m[key] || { d, w: 0 }).w += s.w; } SETS.push(Object.values(m)); }
  function plan(G) {
    const p = G.players[G.turn], cats = open(G, p).filter(c => c < 13), blank = [0,1,2,0,1];
    const best = {}; for (const s of SETS[5]) best[s.d.join('')] = cats.length ? Math.max(...cats.map(c => worth(G, p, c, s.d, blank))) : -20;
    const memo = {};
    const ev = (keep, V) => { const k = 5 - keep.length, t = 6 ** k; let e = 0; for (const s of SETS[k]) e += s.w * V[[...keep, ...s.d].sort().join('')]; return e / t; };
    const keepEv = (keep, V, tag) => { const k = tag + [...keep].sort().join(''); return k in memo ? memo[k] : memo[k] = ev(keep, V); };
    let V = best;
    if (G.left === 2) { V = {}; for (const s of SETS[5]) { let m = -99; for (let b = 0; b < 32; b++) m = Math.max(m, keepEv(s.d.filter((_, i) => b >> i & 1), best, 'a')); V[s.d.join('')] = m; } }
    const seen = {}, list = [];
    for (let b = 0; b < 32; b++) { const keep = G.dice.filter((_, i) => b >> i & 1), k = [...keep].sort().join(''); if (seen[k]) continue; seen[k] = 1; list.push({ e: keepEv(keep, V, 'b'), hold: G.dice.map((_, i) => !!(b >> i & 1)) }); }
    if (G.mode === 2) for (let k = 0; k < 3; k++) if (p.card.b[13 + k] === null) { const n = G.cols.filter(x => x === k).length, q = (1 - (2 / 3) ** G.left) ** (5 - n); list.push({ e: q * (35 - PAR[13]) - (1 - q) * 9, hold: G.cols.map(x => x === k) }); }
    const now = Math.max(...open(G, p).map(c => worth(G, p, c, G.dice, G.cols)));
    if (G.mode === 2) list.push({ e: now, hold: Array(5).fill(true) });
    return list.sort((a, b) => b.e - a.e);
  }
  // Returns {hold} to reroll or {cat,target} to score.
  function think(G) {
    const p = G.players[G.turn], lvl = p.ai;
    if (G.left > 0) { const h = pick(plan(G), lvl).hold; if (!h.every(Boolean)) return { hold: h }; }
    const list = open(G, p).map(c => ({ c, w: worth(G, p, c, G.dice, G.cols), v: points(G, p, c) })).sort((a, b) => b.w - a.w);
    const cat = (list[0].v >= 25 ? list[0] : pick(list, lvl)).c, f = foes(G);
    let target = f[0];
    if (G.mode === 3) {
      const byHp = [...f].sort((a, b) => G.players[a].hp - G.players[b].hp), grudge = p.by, v = points(G, p, cat);
      if (grudge !== null && f.includes(grudge) && rnd() * 100 < [60, 20, 0][lvl]) target = grudge;
      else target = G.players[byHp[0]].hp <= v ? byHp[0] : byHp[byHp.length - 1];
    }
    return { cat, target };
  }
  return { CATS, MODES, newGame, roll, play, points, upper, total, value, winners, closed, joker, open, foes, needsTarget, think, nCats, isFive, seed: f => rnd = f };
})();
if (typeof module !== 'undefined') module.exports = Engine;
