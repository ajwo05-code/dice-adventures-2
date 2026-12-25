{
  const E = Engine, $ = document.getElementById('app'), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const ICON = { back: '<svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8"/></svg>', menu: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>', tick: '<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-12"/></svg>' };
  const SHORT = ['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes', '3 of a kind', '4 of a kind', 'Full house', 'Sm. straight', 'Lg. straight', 'Chance', 'Five of a kind', 'Red flush', 'Blue flush', 'Green flush', 'Color house'];
  const STEPS = CHAPTERS.flatMap((c, i) => c.steps.map(s => ({ ...s, ch: i }))), stepOf = id => STEPS.find(s => s.id === id);

  // ---------- saved progress: this browser at once, and the player's own private copy online ----------
  const fresh = () => ({ v: 1, epoch: 0, t: 0, name: '', look: 0, done: {}, seen: {}, st: { fives: 0, played: [0,0,0,0], won: [0,0,0,0], best: [0,0,0,0], flags: {} }, lv: {}, daily: {}, n: {}, dice: 'voyage', opt: { music: true, fx: true, fast: false }, game: null });
  let S = fresh(), db = null, ready = false, timer = 0, writing = false, dirty = false;
  const fill = x => { const f = fresh(); return { ...f, ...x, st: { ...f.st, ...x.st }, opt: { ...f.opt, ...x.opt } }; }, top = (x, y) => { const o = { ...x }; for (const k in y) o[k] = Math.max(o[k] || 0, y[k]); return o; };
  function merge(a, b) {
    if (!b || !b.st) return a; b = fill(b); a = fill(a); if (a.epoch !== b.epoch) return a.epoch > b.epoch ? a : b;
    const n = a.t >= b.t ? a : b, max = (x, y) => x.map((v, i) => Math.max(v, y[i] || 0));
    return { ...n, name: n.name || a.name || b.name, done: { ...a.done, ...b.done }, seen: { ...a.seen, ...b.seen }, lv: top(a.lv, b.lv), daily: top(a.daily, b.daily), n: top(a.n, b.n), st: { fives: Math.max(a.st.fives, b.st.fives), played: max(a.st.played, b.st.played), won: max(a.st.won, b.st.won), best: max(a.st.best, b.st.best), flags: { ...a.st.flags, ...b.st.flags } } };
  }
  try { S = merge(S, JSON.parse(localStorage.getItem('five-dice-voyage'))); } catch (e) {}
  function save() { S.t = Date.now(); try { localStorage.setItem('five-dice-voyage', JSON.stringify(S)); } catch (e) {} dirty = true; clearTimeout(timer); timer = setTimeout(push, 1500); }
  async function push() { if (!ready || writing || !dirty) return; writing = true; dirty = false; try { await db.set({ json: JSON.stringify(S) }); } catch (e) {} writing = false; if (dirty) { clearTimeout(timer); timer = setTimeout(push, 5000); } }
  async function connect() {
    try {
      if (!window.claude || !claude.use) return; const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]); if (!d || !u) return;
      const id = await u.id(); if (!id) return; db = d.doc('data/users/' + id + '/save');
      const s = await db.get(); if (!s.exists && s.metadata && s.metadata.fromCache) return;
      const live = G, r = s.exists ? JSON.parse(s.data().json) : null; if (r) { S = merge(S, r); if (live) S.game = live; applyOpt(); } ready = true; if (r && screen === 'title') title(); save();
    } catch (e) {}
  }
  const applyOpt = () => { Sound.setOpt('music', S.opt.music); Sound.setOpt('fx', S.opt.fx); };

  // ---------- small helpers ----------
  let G = null, screen = 'title', tok = 0, arm = null, aim = null, note = '', just = null, busy = false, back = null;
  // Pauses that Skip can cut short: while skip is on, every pause ends at once.
  let skip = false, skipAt = 0; // skipAt: a quick extra tap on Skip must not roll your own dice
  const naps = new Set();
  const pause = ms => skip ? Promise.resolve() : new Promise(r => { const end = () => { naps.delete(end); clearTimeout(t); r(); }, t = setTimeout(end, ms); naps.add(end); });
  function skipTurn() { skipAt = Date.now(); if (!busy) return; skip = true; [...naps].forEach(f => f()); }
  const wait = ms => pause(S.opt.fast ? ms * .4 : ms), any = a => a[Math.floor(Math.random() * a.length)];
  const face = p => Art.person(p.who || 'you', p.tint || 0), nm = id => id === 'you' ? S.name : CAST[id].name;
  const chapter = () => { const i = CHAPTERS.findIndex(c => c.steps.some(s => !S.done[s.id])); return i < 0 ? CHAPTERS.length : i; };
  const nextStep = () => STEPS.find(s => s.ch === chapter() && !S.done[s.id]), openStep = s => s === nextStep();
  const dice = () => Math.min(5, chapter());
  const layer = (html, cls = '') => { const v = document.createElement('div'); v.className = 'veil ' + cls; v.innerHTML = html; $.appendChild(v); const f = v.querySelector('[data-a]'); if (f) f.focus({ preventScroll: true }); return v; };
  const shut = () => { const v = [...$.querySelectorAll('.veil')].pop(); if (v) v.remove(); };
  function ask(head, text, yes, fn, no = 'Cancel') { const v = layer(`<div class="sheet" role="dialog"><h2>${esc(head)}</h2><p>${esc(text)}</p><div class="foot"><button class="btn alt" data-n>${esc(no)}</button><button class="btn" data-y>${esc(yes)}</button></div></div>`); v.querySelector('[data-n]').onclick = () => v.remove(); v.querySelector('[data-y]').onclick = () => { v.remove(); fn(); }; }
  // Speech: a list of "who|line", one tap each.
  function talk(lines, place, then) {
    let i = 0; const v = layer('', 'talk');
    const show = () => { const [w, t] = lines[i].split('|'); v.innerHTML = `${Art.scene(place || w)}<div class="who">${Art.person(w)}</div><button class="say" aria-label="Continue"><h2>${esc(nm(w))}</h2><p>${esc(t)}</p><span class="btn">${i < lines.length - 1 ? 'Next' : 'Ready'}</span></button>`; v.querySelector('.say').onclick = () => { Sound.unlock(); Sound.play('tap'); if (++i < lines.length) show(); else { v.remove(); then(); } }; };
    show();
  }

  // ---------- title and map ----------
  function title() {
    screen = 'title'; tok++; Sound.music('title');
    $.innerHTML = `<div class="page title">${Art.scene('marrow')}<div><h1>Dice<br>Adventures</h1><div class="fan">${[3, 6, 5, 1, 4].map((n, i) => Art.die(n, 'd' + i)).join('')}</div></div><div class="menu">
${S.game && !S.game.over ? '<button class="btn red" data-a="resume">Resume game</button>' : ''}<button class="btn" data-a="map">${S.seen.c0 ? 'Continue the voyage' : 'Begin the voyage'}</button><button class="btn" data-a="trail">Star Trail</button>
<div class="row"><button class="btn alt" data-a="daily">Daily</button><button class="btn alt" data-a="quick">Quick game</button></div><div class="row three"><button class="btn alt" data-a="extras">Extras</button><button class="btn alt" data-a="options">Options</button><button class="btn alt" data-a="help">Help</button></div></div></div>`;
  }
  const SPOT = { marrow: [50, 44], wren: [15, 15], otto: [44, 14], coral: [39, 77], bram: [16, 71], idris: [16, 43], vesper: [84, 17], noor: [84, 47], dusty: [62, 70], juno: [86, 76] };
  function goMap() {
    if (!S.name) return naming(goMap);
    screen = 'map'; tok++; const ch = chapter(); Sound.music('adventure', { loop: false, then: 'title' });
    const cur = STEPS.filter(openStep), group = cur.find(s => s.after), solo = group ? [] : cur, now = id => solo.find(s => s.foes[0] === id), all = ch === CHAPTERS.length;
    const met = id => STEPS.some(s => s.foes.length === 1 && s.foes[0] === id && (S.done[s.id] || openStep(s)));
    const order = ['marrow', 'otto', 'wren', 'idris', 'bram', 'coral', 'dusty', 'juno', 'noor', 'vesper'];
    $.innerHTML = `<div class="page map"><div class="bar"><button class="icon" data-a="title" aria-label="Back to title">${ICON.back}</button><h2>${all ? 'The whole world is open' : esc(CHAPTERS[ch].name)}</h2><button class="icon" data-a="extras" aria-label="Extras">${ICON.menu}</button></div><div class="sea">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><image href="art/map.webp" width="100" height="100" preserveAspectRatio="none"/><path d="M${order.map(k => SPOT[k].join(' ')).join('L')}" fill="none" stroke="#fff3cf" stroke-width="5" stroke-dasharray="3 14" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
${order.map(id => { const c = CAST[id], n = now(id), ok = met(id) || all; return `<button class="stop ${n ? 'now' : ok ? (all || STEPS.some(s => s.foes.length === 1 && s.foes[0] === id && S.done[s.id]) ? 'done' : '') : 'shut'}" style="left:${SPOT[id][0]}%;top:${SPOT[id][1]}%" data-a="stop" data-v="${id}"><i>${Art.scene(id, 1)}<span class="face">${Art.person(id)}</span></i><b>${ok ? c.name : '???'}</b></button>`; }).join('')}
${group ? `<div class="next"><button class="btn red" data-a="step" data-v="${group.id}">Answer the challenge</button></div>` : ''}</div></div>`;
    if (!all && !S.seen['c' + ch]) { Sound.music('chapter', { loop: false, then: 'title' }); talk(CHAPTERS[ch].intro, 'marrow', () => { S.seen['c' + ch] = 1; save(); if (ch) gift(ch - 1); else tutorialAsk(); }); }
    else if (all && !S.seen.end) { talk(ENDING, 'marrow', () => { S.seen.end = 1; save(); gift(4); }); }
  }
  function gift(i) { Sound.play('five'); layer(`<div class="sheet" style="justify-items:center;text-align:center"><div style="width:150px">${Art.die(6, 'd' + i)}</div><h2>${DICE[i].name}</h2><p>${DICE[i].text} It replaces one of your plain dice from now on.</p><button class="btn" data-a="shut">Take it</button></div>`); }
  function tutorialAsk() { ask('New to five dice?', 'Read a one-minute guide first, or go straight to your game with Marrow.', 'Show me how', help, 'I know how'); }
  function stop(id) {
    const s = STEPS.find(s => openStep(s) && s.foes.length === 1 && s.foes[0] === id), c = CAST[id], beat = STEPS.some(x => x.foes.length === 1 && x.foes[0] === id && S.done[x.id]);
    if (!s) Sound.music('meet-' + id, { loop: false, then: 'title' });
    if (!s && !beat) return layer(`<div class="sheet"><h2>Not on the chart yet</h2><p>Win the game marked in gold to sail further.</p><div class="foot"><button class="btn" data-a="shut">OK</button></div></div>`);
    layer(`<div class="sheet"><div class="meet">${Art.person(id)}<div><h2>${c.name}</h2><p>${c.job}, ${c.place}</p></div></div><p>${c.bio}</p><div class="foot"><button class="btn alt" data-a="shut">Back</button><button class="btn" data-a="${s ? 'step' : 'again'}" data-v="${s ? s.id : id}">Play ${E.MODES[c.mode]}</button></div></div>`);
  }
  function startStep(id) {
    const s = stepOf(id), go = () => { Sound.music(s.foes.length === 1 ? 'meet-' + s.foes[0] : 'start', s.foes.length === 1 ? { loop: false, then: 'start' } : {}); talk(s.talk || CAST[s.foes[0]].hello.map(t => s.foes[0] + '|' + t), s.foes[0], () => begin(s.mode, [me(), ...s.foes.map(f => ({ ...foe(f, s.easy ? 0 : CAST[f].lvl), hp0: s.foeHp }))], { step: id }, s.foes[0])); };
    replace(go);
  }
  const me = () => ({ name: S.name || 'You', who: 'you', tint: S.look, ai: null }), foe = (id, l) => ({ name: CAST[id].name, who: id, ai: l });
  const replace = fn => S.game && !S.game.over ? ask('Start a new game?', 'Your saved game will be replaced.', 'Start new', fn) : fn();
  function naming(then) {
    const v = layer(`<form class="sheet"><h2>What should the world call you?</h2><input class="in" id="nm" maxlength="12" autocomplete="off" aria-label="Your name" value="${esc(S.name)}"><div class="pick" style="grid-template-columns:repeat(4,1fr)">${[0, 1, 2, 3].map(i => `<button type="button" data-l="${i}" aria-label="Look ${i + 1}" class="${i === S.look ? 'on' : ''}">${Art.person('you', i)}</button>`).join('')}</div><div class="foot"><button type="button" class="btn alt" data-a="shut">Cancel</button><button class="btn">Set sail</button></div></form>`);
    v.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { S.look = +b.dataset.l; v.querySelectorAll('[data-l]').forEach(x => x.classList.toggle('on', x === b)); });
    v.querySelector('form').onsubmit = e => { e.preventDefault(); S.name = v.querySelector('input').value.trim() || 'Traveler'; v.remove(); save(); then(); };
  }

  // ---------- Star Trail and the daily challenge ----------
  const starCount = () => Object.values(S.lv).reduce((a, b) => a + b, 0), rank = () => [...Trail.RANKS].reverse().find(x => starCount() >= x[0]), sky = n => `<span class="stars" role="img" aria-label="${n} of 3 stars">${[1, 2, 3].map(i => `<svg viewBox="0 0 24 24" class="${i <= n ? 'on' : ''}"><path d="m12 1.8 3 6.6 7.2.8-5.4 4.8 1.6 7.1L12 17.4l-6.4 3.7L7.2 14 1.8 9.2 9 8.4z"/></svg>`).join('')}</span>`;
  const today = () => { const d = new Date(), p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const cleared = l => S.lv[l.id] > 0, before = l => Trail.all[Trail.all.indexOf(l) - 1],
    // A level opens once the one before it has been cleared, across places too. Anything already cleared can be replayed.
    usable = l => cleared(l) || !before(l) || cleared(before(l)), isOpen = g => g.levels.some(usable), prior = g => CAST[Trail.REGIONS[Trail.REGIONS.indexOf(g) - 1].who].place;
  let region = 0;
  const barTop = (back, t, right = '') => `<div class="bar"><button class="icon" data-a="${back}" aria-label="Back">${ICON.back}</button><h2>${t}</h2>${right}</div>`;
  function trail() {
    if (!S.name) return naming(trail);
    screen = 'trail'; tok++; Sound.music('title'); const n = starCount(), up = Trail.RANKS.find(x => x[0] > n);
    $.innerHTML = `<div class="page map">${barTop('title', 'Star Trail', `<b class="count">${n} / 360</b>`)}<div class="roll"><div class="wrap"><p class="lead"><b>${rank()[1]}</b>${up ? `<br>${up[0] - n} more star${up[0] - n > 1 ? 's' : ''} to become ${/^[aeiou]/i.test(up[1]) ? 'an' : 'a'} ${up[1]}` : ''}</p><div class="places">${Trail.REGIONS.map((g, i) => { const ok = isOpen(g), got = g.levels.reduce((a, l) => a + (S.lv[l.id] || 0), 0); return `<button class="place ${ok ? '' : 'shut'}" data-a="region" data-v="${i}">${Art.scene(g.who, 1)}<span><b>${CAST[g.who].place}</b><br>${ok ? `${got} of 36 stars` : `Finish ${prior(g)} to open`}</span></button>`; }).join('')}</div></div></div></div>`;
  }
  function openRegion(i) {
    const g = Trail.REGIONS[i]; if (!isOpen(g)) return layer(`<div class="sheet"><h2>Not open yet</h2><p>Clear every level in ${prior(g)} first.</p><div class="foot"><button class="btn" data-a="shut">OK</button></div></div>`);
    region = +i; screen = 'trail'; $.innerHTML = `<div class="page map">${Art.scene(g.who)}${barTop('trail', CAST[g.who].place)}<div class="roll"><div class="wrap levels">${g.levels.map((l, k) => { const ok = usable(l); return `<button class="lev ${ok ? '' : 'shut'} ${k === 11 ? 'boss' : ''}" data-a="level" data-v="${l.id}" ${ok ? '' : 'disabled'} aria-label="Level ${k + 1}, ${l.title}"><b class="big">${k + 1}</b><span>${l.title}</span>${sky(S.lv[l.id] || 0)}</button>`; }).join('')}</div></div></div>`;
  }
  function level(id) {
    const l = Trail.get(id), day = !!l.daily, had = day ? (S.daily[l.daily] || 1) - 1 : S.lv[id] || 0, k = +id.split('-')[1] + 1;
    layer(`<div class="sheet"><div class="meet">${Art.person(l.foes ? l.foes[0] : l.place)}<div><h2>${day ? 'Daily challenge' : `Level ${k}: ${l.title}`}</h2><p>${l.text}.</p></div></div>${day ? `<p>${(S.n.streak || 0) > 1 ? `Best streak: ${S.n.streak} days. ` : ''}Everyone gets the same dice today.</p>` : ''}<div class="list">${[0, 1, 2].map(i => `<div class="it" style="grid-template-columns:auto 1fr">${sky(i + 1)}<b>${Trail.tell(l, i)}</b></div>`).join('')}</div>${had ? `<p>Your best: ${sky(had)}</p>` : ''}<div class="foot"><button class="btn alt" data-a="shut">Back</button><button class="btn" data-a="go" data-v="${id}">Play</button></div></div>`);
  }
  function goLevel(id) { const l = Trail.get(id); if (!l.daily) region = +id.split('-')[0]; replace(() => begin(l.mode, [me(), ...(l.foes || []).map(f => ({ ...foe(f, l.lvl), add: l.add || 0, hp0: l.foeHp }))], { level: id, turns: l.turns, rolls: l.rolls, goals: l.goals, seed: l.seed }, l.place)); }
  function levelEnd(g, won, forfeit) {
    const id = g.ctx.level, l = Trail.get(id), got = forfeit ? 0 : Trail.stars(l, g, won), was = S.lv[id] || 0, before = starCount(); S.n.levels = (S.n.levels || 0) + 1;
    if (l.daily) { if (!forfeit) { S.daily[l.daily] = Math.max(S.daily[l.daily] || 0, got + 1); let k = 0; const d = new Date(l.daily + 'T12:00:00Z'); while (S.daily[d.toISOString().slice(0, 10)]) { k++; d.setUTCDate(d.getUTCDate() - 1); } S.n.streak = Math.max(S.n.streak || 0, k); if (got === 3) S.n.daily3 = 1; } }
    else if (got > was) S.lv[id] = got;
    const after = starCount(), promoted = Trail.RANKS.find(x => x[0] > before && x[0] <= after), set = Trail.DICE.find(x => x[0] > before && x[0] <= after), at = Trail.all.indexOf(l), nxt = !l.daily && got && Trail.all[at + 1] ? Trail.all[at + 1].id : null;
    return { l, got, nxt, extra: (promoted ? `<p><b>New rank: ${promoted[1]}</b></p>` : '') + (set ? `<p><b>New dice: ${set[2]}.</b> Put them on in Extras.</p>` : ''), next: [1, 2, 3].find(x => x > got) };
  }

  // ---------- quick game ----------
  let Q = { mode: 0, seats: ['me', 'wren', null, null] };
  function quick() {
    screen = 'quick'; const used = Q.seats.filter(Boolean);
    $.innerHTML = `<div class="page res">${Art.scene('otto')}<div class="sheet" style="text-align:left;justify-items:stretch"><h2>Quick game</h2><div class="seg">${E.MODES.map((m, i) => `<button class="${i === Q.mode ? 'on' : ''}" data-a="qm" data-v="${i}">${m}</button>`).join('')}</div><p>${['The original rules: 13 turns, highest score wins.', 'Everyone plays the same 15 dice each turn. Best choices win.', 'Colored dice, four extra categories, 17 turns.', 'Start at 100. Lower categories attack, upper ones heal. Last one standing wins. If you play alone, the computer players start with less.'][Q.mode]}</p>
<h3>Players (${used.length} of 4)</h3><div class="pick">${['me', 'p2', 'p3', 'p4', ...Object.keys(CAST)].map(k => `<button class="${Q.seats.includes(k) ? 'on' : ''}" aria-pressed="${Q.seats.includes(k)}" data-a="qs" data-v="${k}">${CAST[k] ? Art.person(k) : Art.person('you', k === 'me' ? S.look : +k[1] - 1)}${k === 'me' ? 'You' : CAST[k] ? CAST[k].name : 'Friend ' + (k[1] - 1)}</button>`).join('')}</div><p class="note">Friends share this device and take turns.</p><div class="foot"><button class="btn alt" data-a="title">Back</button><button class="btn" data-a="qgo" ${used.length < (Q.mode === 3 ? 2 : 1) ? 'disabled' : ''}>Play</button></div></div></div>`;
  }
  function quickGo() { const p = Q.seats.filter(Boolean).map(k => k === 'me' ? me() : CAST[k] ? foe(k, CAST[k].lvl) : { name: 'Friend ' + (k[1] - 1), who: 'you', tint: +k[1] - 1, ai: null }); p.sort((a, b) => (a.ai !== null) - (b.ai !== null)); replace(() => begin(Q.mode, p, {}, (p.find(x => x.ai !== null) || { who: any(Object.keys(CAST)) }).who)); }

  // ---------- playing ----------
  // One person against computers in a Battle: the more rivals there are, the less each one starts with.
  function begin(mode, players, ctx, place) { const ai = players.filter(p => p.ai !== null); if (mode === 3 && players.length - ai.length === 1) ai.forEach(p => p.hp0 = p.hp0 || [0, 75, 50, 42][ai.length]); G = E.newGame(mode, players, { ...ctx, place }); S.game = G; save(); Sound.music('play'); enter(); }
  function enter() { screen = 'game'; busy = false; arm = aim = just = null; note = ''; run(); }
  const wear = (i, k = S.dice) => k && k !== 'voyage' ? k : i < dice() ? 'd' + i : 'plain';
  const skin = i => G.mode === 2 ? ['red', 'blue', 'green'][G.cols[i]] : G.players[G.turn].who === 'you' && G.turn === 0 ? wear(i) : 'plain';
  function draw() {
    if (screen !== 'game') return; const p = G.players[G.turn], mine = p.ai === null && !busy && !rolling, can = mine && G.left < 3, allHeld = G.left < 3 && G.hold.every(Boolean), n = E.nCats(G.mode), lv = G.ctx && G.ctx.level && Trail.get(G.ctx.level);
    const cell = c => {
      const shutC = E.closed(G, p, c), v = G.left < 3 && !rolling ? E.points(G, p, c) : null, b = G.mode === 3, val = b ? (shutC ? '×' + p.card.lock[c] : v ?? '') : shutC ? p.card.b[c] : v ?? '';
      return `<button class="cat c${c} ${shutC ? (b ? 'lock' : 'done') : can && v > 0 ? 'can' : ''} ${arm === c || aim === c ? 'arm' : ''} ${G.goals && G.goals.includes(c) ? 'want' : ''} ${just === c ? 'just' : ''}" ${shutC || !can ? 'disabled' : ''} data-a="cat" data-v="${c}" aria-label="${E.CATS[c]} ${val === '' ? '' : val}"><span>${SHORT[c]}</span><em>${val}</em></button>`;
    };
    const up = E.upper(p), five = p.card.five + p.card.mono, bonus = G.mode === 3 ? '<div class="bon"><span>Upper heals, lower attacks</span></div>' : `<div class="bon"><span>Bonus at 63: ${up >= 63 ? '+35' : up + '/63'}</span>${five ? `<span>Extra fives +${five * 100}</span>` : ''}</div>`;
    const keep = $.querySelector('.game .scene'), place = (G.ctx && G.ctx.place) || 'marrow';
    const html = `<div class="top ${G.players.length > 2 ? 'many' : ''}">${G.players.map((q, i) => `<button class="pl ${i === G.turn ? 'on' : ''} ${aim !== null && i !== G.turn && q.hp > 0 ? 'aim' : ''} ${q.hp <= 0 ? 'out' : ''}" data-a="pl" data-v="${i}" aria-label="${esc(q.name)}, ${E.value(G, q)}">${face(q)}<span>${esc(q.name)}<b class="big">${E.value(G, q)}</b>${G.mode === 3 ? `<i class="hp"><u class="${q.hp <= 30 ? 'low' : ''}" style="width:${q.hp}%"></u></i>` : ''}</span></button>`).join('')}<button class="icon" style="height:auto" data-a="gmenu" aria-label="Game menu">${ICON.menu}</button></div>
<div class="mid"><section class="sc"><header><span>${esc(p.name)}'s ${G.mode === 3 ? 'moves' : 'card'}</span><span>${G.mode === 3 ? 'Round ' + G.round : `Turn ${G.round} of ${G.len || n}`}</span></header>${lv ? `<p class="aimline">${lv.text}</p>` : ''}<div class="cats ${G.mode === 2 ? 'r' : ''}">${[0, 1, 2, 3, 4, 5].map(cell).join('')}${bonus}${[6, 7, 8, 9, 10, 11, 12].map(cell).join('')}${G.mode === 2 ? [13, 14, 15, 16].map(cell).join('') : ''}</div></section></div>
<section class="tray ${rolling ? 'rolling' : ''}"><p class="msg" aria-live="polite">${esc(note || (mine ? (G.left === 3 ? 'Tap the cup to roll' + (G.players.filter(q => q.ai === null).length > 1 ? ', ' + p.name : '') : G.left ? 'Tap dice to hold, or tap a category to score' : 'Choose a category') : ''))}</p><div class="dice">${G.dice.map((d, i) => `<button class="d ${G.hold[i] && G.left < 3 ? 'held' : ''} ${G.left === 3 ? 'idle' : ''}" ${can && G.left ? '' : 'disabled'} data-a="die" data-v="${i}" aria-pressed="${G.hold[i]}" aria-label="Die ${i + 1}: ${d}">${Art.die(d, skin(i))}</button>`).join('')}</div>
${p.ai !== null ? `<button class="btn cup skip" data-a="skip" aria-label="Skip to the end of ${esc(p.name)}'s turn">${Art.cup}<span>Skip</span></button>` : `<button class="btn cup" data-a="roll" ${mine && G.left && !allHeld ? '' : 'disabled'}>${Art.cup}<span>${G.left ? `Roll (${G.left === 3 ? G.rolls || 3 : G.left} left)` : 'No rolls left'}</span></button>`}</section>`;
    if (keep) { const pg = $.querySelector('.game'), top = pg.querySelector('.mid').scrollTop; [...pg.children].slice(1).forEach(x => x.remove()); pg.insertAdjacentHTML('beforeend', html); pg.querySelector('.mid').scrollTop = top; } else $.innerHTML = `<div class="page game">${Art.scene(place)}${html}</div>`;
    just = null;
  }
  // The cup scoops up every die that is not held, shakes, then tips them back onto the table.
  let rolling = false;
  async function doRoll() {
    if (rolling || !G.left || G.hold.every(Boolean)) return false;
    const my = tok, g = G, idx = [0, 1, 2, 3, 4].filter(i => !G.hold[i]), first = G.left === 3, k = S.opt.fast ? .5 : 1, calm = matchMedia('(prefers-reduced-motion:reduce)').matches, still = () => calm || skip;
    const nap = ms => pause(ms * k), cup = () => $.querySelector('.cup svg'), die = i => $.querySelectorAll('.d')[i];
    const toCup = el => { const a = cup().getBoundingClientRect(), b = el.getBoundingClientRect(); return `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height * .2 - b.top - b.height / 2}px)`; };
    rolling = true; arm = aim = null; $.querySelector('.tray').classList.add('rolling'); if (!skip) Sound.play(idx.length < 3 ? 'few' : 'many');
    try {
      if (!still()) {
        if (!first) { idx.forEach((i, n) => die(i).animate([{ transform: 'none' }, { transform: toCup(die(i)) + ' scale(.25) rotate(200deg)', opacity: 1, offset: .9 }, { transform: toCup(die(i)) + ' scale(.1)', opacity: 0 }], { duration: 260 * k, delay: n * 30 * k, easing: 'ease-in', fill: 'both' })); await nap(400); }
        if (my !== tok) return false;
        if (!skip) cup().animate([0, -16, 14, -18, 16, -14, 12, 0].map((a, n) => ({ transform: `translateY(${n % 2 ? -14 : -4}px) rotate(${a}deg)` })), { duration: 520 * k }); await nap(520);
      }
      if (my !== tok || G !== g) return false;
      E.roll(G); if (G.turn === 0 && G.players[0].ai === null) S.n.rolls = (S.n.rolls || 0) + 1; save(); note = ''; draw();
      if (!still()) {
        cup().animate([{ transform: 'none' }, { transform: 'translateY(-16px) rotate(-105deg)', offset: .3 }, { transform: 'translateY(-16px) rotate(-105deg)', offset: .7 }, { transform: 'none' }], { duration: 760 * k, easing: 'ease-in-out' });
        idx.forEach((i, n) => {
          const el = die(i), from = toCup(el), spin = (n % 2 ? 1 : -1) * (400 + n * 70), final = el.innerHTML, wait = (150 + n * 55) * k, time = 560 * k;
          el.animate([{ transform: from + ' scale(.25)', opacity: 0 }, { transform: from + ' scale(.35)', opacity: 1, offset: .08 }, { transform: `translate(${n % 2 ? 12 : -10}px,-26px) rotate(${spin * .7}deg) scale(1.12)`, offset: .6 }, { transform: `translateY(5px) rotate(${spin * .95}deg)`, offset: .82 }, { transform: `rotate(${Math.sign(spin) * 360}deg)` }], { duration: time, delay: wait, easing: 'ease-out', fill: 'backwards' });
          const flip = setInterval(() => { el.innerHTML = Art.die(1 + Math.floor(Math.random() * 6), skin(i)); }, 80); setTimeout(() => { clearInterval(flip); el.innerHTML = final; }, wait + time * .7);
        });
        await nap(150 + idx.length * 55 + 560);
      }
      if (my !== tok || G !== g) return false;
    } finally { rolling = false; if (screen === 'game' && G === g && my === tok) draw(); }
    if (E.isFive(G.dice)) { bang('Five of a kind!'); Sound.play('five'); }
    return true;
  }
  function bang(t) { const b = document.createElement('div'); b.className = 'bang'; b.textContent = t; $.appendChild(b); setTimeout(() => b.remove(), 1500); }
  async function run() {
    const my = ++tok; busy = false; draw();
    while (G && !G.over && my === tok) {
      skip = false; const p = G.players[G.turn]; if (p.ai === null) { busy = false; draw(); return; }
      busy = true; if (G.left === 3) note = Math.random() < .3 && CAST[p.who] ? `${p.name}: ${any(CAST[p.who].quips)}` : `${p.name} is rolling`; draw(); await wait(900); if (my !== tok) return;
      if (G.left === 3) { await doRoll(); await wait(600); if (my !== tok) return; }
      for (;;) { const k = E.think(G); if (k.hold) { G.hold = k.hold; draw(); await wait(800); if (my !== tok) return; await doRoll(); await wait(600); if (my !== tok) return; } else { await score(k.cat, k.target, my); break; } if (my !== tok) return; }
    }
    if (G && G.over && my === tok) finish();
  }
  async function score(c, target, my = tok) {
    const p = G.players[G.turn], who = p.ai === null && G.players.filter(q => q.ai === null).length === 1 ? 'You' : p.name; busy = true; arm = aim = null;
    const turn = G.turn, round = G.round, before = G.dice.slice(), col = G.cols.slice(), left = G.left, ev = E.play(G, c, target), hits = ev.hits.map(i => i === 0 && who !== 'You' && G.players[0].who === 'you' ? 'you' : G.players[i].name).join(' and ');
    if (turn === 0 && p.ai === null && p.who === 'you') {
      const up1 = (k, by = 1) => { S.n[k] = (S.n[k] || 0) + by; }, fresh1 = left === 2 && ev.v; if (ev.five) S.st.fives++;
      if (c === 10 && ev.v) { up1('large'); if (fresh1) S.n.first10 = 1; } if (c === 12 && fresh1) S.n.first12 = 1; if (c === 8 && ev.v) up1('house'); if (c > 12 && c < 16 && ev.v) up1('flush'); if (ev.extra) S.n.twice = 1;
      if (ev.out.length) up1('ko', ev.out.length); if (ev.out.length > 1) S.n.double = 1;
    }
    note = { score: ev.v ? `${who} scored ${ev.v} in ${E.CATS[c]}${ev.extra ? `, plus a ${ev.extra} bonus!` : ''}` : `${who} took 0 in ${E.CATS[c]}`, heal: `${ev.chance ? 'Lucky chance! ' : ''}${who} healed ${ev.v}`, poison: `Bad luck! ${who} lost ${ev.v}`, hit: `${who} hit ${hits} for ${ev.v}`, storm: `${ev.chance ? 'Wild chance! ' : ''}${who} hit ${hits} for ${ev.v}`, miss: `${who} missed` }[ev.kind] + (ev.out.length ? `. ${ev.out.map(i => G.players[i].name).join(' and ')} out!` : '');
    save(); Sound.play({ score: ev.v ? 'score' : 'zero', heal: ev.chance ? 'chance' : 'heal', poison: 'chance', hit: 'attack', storm: ev.chance ? 'chance' : 'attack', miss: 'zero' }[ev.kind]);
    // Show the finished card for a moment before the next player's turn appears.
    const real = { turn: G.turn, dice: G.dice, cols: G.cols, left: G.left, round: G.round }; Object.assign(G, { turn, round, dice: before, cols: col, left }); just = c; skip = false; draw(); Object.assign(G, real);
    await wait(p.ai === null ? 1000 : 1400); note = ''; if (my !== tok) return; if (p.ai === null) run();
  }
  function tapCat(c) {
    if (busy || rolling || G.left === 3) return; const v = E.points(G, G.players[G.turn], c);
    if (!v && arm !== c) { arm = c; aim = null; note = `That scores 0. Tap ${E.CATS[c]} again to take it.`; draw(); note = ''; return; }
    if (E.needsTarget(G, c)) { arm = null; aim = c; note = 'Tap the player you want to hit'; draw(); note = ''; return; }
    score(c);
  }

  // ---------- results ----------
  const has = x => { const [a, b] = x[3](S); return a >= b; };
  function finish(forfeit) {
    screen = 'result'; tok++; const g = G, w = E.winners(g), solo = g.players.length === 1, mine = g.players[0].who === 'you' && g.players[0].name === (S.name || 'You'), won = !forfeit && w.length === 1 && w[0] === 0, tie = !forfeit && w.length > 1 && w.includes(0), step = g.ctx && g.ctx.step && stepOf(g.ctx.step), was = GOALS.map(has), v = E.value(g, g.players[0]);
    if (mine && !forfeit) {
      const p = g.players[0], gap = solo ? 0 : v - Math.max(...g.players.slice(1).map(q => E.value(g, q))), full = g.mode !== 3 && !(g.ctx && g.ctx.level && g.round < E.nCats(g.mode)), foesAi = g.players.slice(1).filter(q => q.ai !== null), set = p.card.b.slice(0, E.nCats(g.mode));
      if (won && !solo) { foesAi.forEach(q => { S.n['v-' + q.who] = (S.n['v-' + q.who] || 0) + 1; }); if (g.mode === 3) { if (v <= 10) S.n.whisker = 1; if (foesAi.length > 2) S.n.trio = 1; } else { if (gap === 1) S.n.one = 1; if (gap >= 100) S.n.slide = 1; } }
      if (g.mode !== 3 && E.upper(p) >= 63) S.n.bonus = (S.n.bonus || 0) + 1; if (g.mode === 2 && [13, 14, 15].every(c => p.card.b[c] > 0)) S.n.three = 1; if (full && set.every(x => x > 0)) S.n.clean = 1; if (new Date().getHours() < 5) S.n.night = 1;
    }
    const trailed = g.ctx && g.ctx.level ? levelEnd(g, won, forfeit) : null;
    if (mine && !trailed) { S.st.played[g.mode]++; if (!forfeit) { if (g.mode !== 3) S.st.best[g.mode] = Math.max(S.st.best[g.mode], v); if (won && !solo) S.st.won[g.mode]++; if (g.mode === 3 && won && v === 100) S.st.flags.full = 1; if (g.mode !== 3 && v <= 5) S.st.flags.low = 1; } if (step && won) S.done[step.id] = 1; }
    S.game = null; G = null; save(); const got = GOALS.filter((x, i) => !was[i] && has(x)), humans = g.players.filter(p => p.ai === null).length, f = g.players.find(p => p.ai !== null), c = f && CAST[f.who];
    Sound.music(trailed ? (trailed.got ? 'win' : 'lose') : tie ? 'tie' : won || solo || humans > 1 ? 'win' : 'lose', { loop: false, then: 'title' });
    const head = forfeit ? 'You left the table' : solo ? `You scored ${v}` : tie ? 'A tie!' : humans > 1 || !won ? `${g.players[w[0]].name} wins!` : 'You win!', line = c && !solo && !forfeit ? (tie ? c.tie : won ? c.lose : g.players[w[0]].ai !== null ? CAST[g.players[w[0]].who].win : '') : '', star = tie || !line ? g.players[forfeit ? 0 : w[0]] : won ? f : g.players[w[0]];
    $.innerHTML = `<div class="page res">${Art.scene((g.ctx && g.ctx.place) || 'marrow')}<div class="sheet">${face(star)}<h2>${esc(trailed && !forfeit ? (trailed.got ? ['', 'Level cleared', 'Nicely done!', 'Perfect!'][trailed.got] : 'Not quite') : head)}</h2>${trailed ? `<div class="bigstars">${sky(trailed.got)}</div>${trailed.extra}${trailed.next && !forfeit ? `<p>${sky(trailed.next)} ${Trail.tell(trailed.l, trailed.next - 1)}</p>` : ''}` : ''}${line ? `<p>“${line}”</p>` : ''}<table>${g.players.map(p => p).sort((a, b) => E.value(g, b) - E.value(g, a)).map(p => `<tr><td>${esc(p.name)}</td><td>${E.value(g, p)}</td></tr>`).join('')}</table>${got.map(x => `<div class="it" style="width:100%"><span class="tick y">${ICON.tick}</span><span><b>${x[1]}</b><br>${x[2]}</span></div>`).join('')}<div class="foot" style="justify-content:center"><button class="btn alt" data-a="${trailed && !trailed.l.daily ? 'region' : step || (g.ctx && g.ctx.map) ? 'map' : 'title'}" data-v="${region}">${step ? (won ? 'Sail on' : 'Back to map') : trailed && !trailed.l.daily ? 'Levels' : 'Done'}</button>${step && won ? '' : `<button class="btn ${trailed && trailed.nxt ? 'alt' : ''}" data-a="rematch">${trailed ? 'Try again' : 'Play again'}</button>`}${trailed && trailed.nxt ? `<button class="btn" data-a="nextlev" data-v="${trailed.nxt}">Next level</button>` : ''}</div></div></div>`;
    back = () => { if (trailed) return goLevel(g.ctx.level); const pl = g.players.map(p => ({ name: p.name, who: p.who, tint: p.tint, ai: p.ai })); begin(g.mode, pl, g.ctx || {}, g.ctx && g.ctx.place); };
  }

  // ---------- extras, options, help ----------
  let tab = 'dice';
  function extras() {
    $.querySelectorAll('.veil').forEach(v => v.remove()); const n = dice(), st = S.st;
    const body = { dice: () => DICE.map((d, i) => `<div class="it ${i < n ? '' : 'no'}">${Art.die(i + 1, i < n ? 'd' + i : 'plain')}<span><b>${i < n ? d.name : 'Not found yet'}</b><br>${i < n ? d.text : 'Finish “' + CHAPTERS[i].name + '”.'}</span></div>`).join('') + `<h3>Your dice</h3>` + Trail.DICE.map(([k, id, t]) => { const ok = starCount() >= k, on = (S.dice || 'voyage') === id; return `<div class="it ${ok ? '' : 'no'}">${Art.die(5, id === 'voyage' ? 'd1' : id)}<span><b>${t}</b><br>${ok ? 'Unlocked' : `Needs ${k} stars`}</span>${ok ? `<button class="small" data-a="wear" data-v="${id}" ${on ? 'disabled' : ''}>${on ? 'In use' : 'Use'}</button>` : ''}</div>`; }).join(''),
      goals: () => `<p><b>${GOALS.filter(has).length} of ${GOALS.length}</b> earned</p>` + [...new Set(GOALS.map(x => x[0]))].map(g => `<h3>${g}</h3>` + GOALS.filter(x => x[0] === g).map(x => { const [a, b] = x[3](S), y = a >= b; return `<div class="it"><span class="tick ${y ? 'y' : ''}">${ICON.tick}</span><span><b>${x[1]}</b><br>${x[2]}</span>${b > 1 && !y ? `<b>${Math.min(a, b)}/${b}</b>` : ''}</div>`; }).join('')).join(''),
      stats: () => E.MODES.map((m, i) => `<div class="it" style="grid-template-columns:1fr auto"><span><b>${m}</b><br>${st.played[i]} played, ${st.won[i]} won</span><span class="big" style="font-size:26px">${i === 3 ? '' : 'Best ' + st.best[i]}</span></div>`).join('') + `<div class="it" style="grid-template-columns:1fr auto"><b>Fives of a kind</b><span class="big" style="font-size:26px">${st.fives}</span></div>` + `<div class="it" style="grid-template-columns:1fr auto"><span><b>Star Trail</b><br>${rank()[1]}</span><span class="big" style="font-size:26px">${starCount()} stars</span></div><div class="it" style="grid-template-columns:1fr auto"><span><b>Daily challenge</b><br>Longest streak ${S.n.streak || 0}</span><span class="big" style="font-size:26px">${Object.keys(S.daily).length} played</span></div>`,
      people: () => Object.entries(CAST).map(([k, c]) => { const met = STEPS.some(s => s.foes[0] === k && s.foes.length === 1 && S.done[s.id]); return `<div class="it ${met ? '' : 'no'}">${met ? Art.person(k) : '<span class="big" style="width:60px;font-size:40px;text-align:center">?</span>'}<span><b>${met ? c.name + ', ' + c.job : 'Someone you have not beaten yet'}</b><br>${met ? c.bio : 'Keep sailing.'}</span></div>`; }).join('') };
    layer(`<div class="sheet"><div style="display:flex;justify-content:space-between;align-items:center"><h2>Extras</h2><button class="btn alt" data-a="shut">Close</button></div><div class="tabs">${[['dice', 'Dice'], ['goals', 'Achievements'], ['stats', 'Statistics'], ['people', 'People']].map(([k, t]) => `<button class="${k === tab ? 'on' : ''}" data-a="tab" data-v="${k}">${t}</button>`).join('')}</div><div class="list">${body[tab]()}</div></div>`);
  }
  function options(msg = '') {
    $.querySelectorAll('.veil').forEach(v => v.remove()); const has = Sound.SLOTS.filter(s => Sound.name(s[0])).length, sw = (k, t) => `<div class="it" style="grid-template-columns:1fr auto"><b>${t}</b><button class="small" data-a="opt" data-v="${k}" aria-pressed="${S.opt[k]}">${S.opt[k] ? 'On' : 'Off'}</button></div>`;
    const v = layer(`<div class="sheet"><div style="display:flex;justify-content:space-between;align-items:center"><h2>Options</h2><button class="btn alt" data-a="shut">Close</button></div><div class="list">${sw('music', 'Music')}${sw('fx', 'Sound effects')}${sw('fast', 'Fast computer turns')}<div class="it" style="grid-template-columns:1fr auto"><b>${esc(S.name || 'No name yet')}</b><button class="small" data-a="rename">Change name and look</button></div></div>
<h3>Use my own sounds</h3><p>Choose sound files or a zip. Each one goes to its place by name, and a file that matches nothing becomes the music during a game. They stay on this device.</p><p role="status" id="smsg"><b>${esc(msg || (has ? has + ' of your sounds in use' : 'Using the built-in sounds'))}</b></p><div class="foot" style="justify-content:flex-start"><label class="btn file">Choose files<input id="snd" type="file" multiple accept=".zip,.mp3,.m4a,.wav,.aac,audio/*,application/zip"></label>${has ? '<button class="btn alt" data-a="sclear">Use built-in sounds</button>' : ''}</div>
<details><summary style="min-height:44px;cursor:pointer;font-weight:800">Set sounds one at a time</summary><div class="list">${Sound.SLOTS.map(([k, t]) => `<div class="it" style="grid-template-columns:1fr auto auto"><span><b>${t}</b><br>${esc(Sound.name(k) || 'Built-in')}</span><button class="small" data-a="hear" data-v="${k}">Play</button><label class="small file">Change<input id="s-${k}" data-slot="${k}" type="file" accept=".mp3,.m4a,.wav,.aac,audio/*"></label></div>`).join('')}</div></details><div class="foot"><button class="btn red" data-a="reset">Erase progress</button></div></div>`);
    v.onchange = async e => { const i = e.target; if (i.type !== 'file' || !i.files.length) return; Sound.unlock(); v.querySelector('#smsg').textContent = 'Loading your sounds…'; const files = [...i.files]; let r; try { if (i.dataset.slot) { const ok = await Sound.set(i.dataset.slot, { name: files[0].name, data: await files[0].arrayBuffer() }); r = { done: ok ? [1] : [], bad: ok ? [] : [files[0].name] }; } else r = await Sound.add(files); } catch (x) { r = { done: [], bad: files.map(f => f.name) }; } if (v.isConnected) options(`${r.done.length} sound${r.done.length === 1 ? '' : 's'} added${r.bad.length ? '. Could not read: ' + r.bad.join(', ') : ''}${Sound.persisted() ? '' : '. This browser would not store them, so they last until you close the page'}`); };
  }
  function help() {
    const ex = d => `<span style="display:inline-flex;gap:3px;vertical-align:middle">${d.map(n => `<span style="width:28px;height:28px">${Art.die(n)}</span>`).join('')}</span>`;
    layer(`<div class="sheet"><div style="display:flex;justify-content:space-between;align-items:center"><h2>How to play</h2><button class="btn alt" data-a="shut">Close</button></div><p>Roll five dice up to three times. Between rolls, tap the dice you want to hold. Then tap one category to score. Each category can be used once, so a bad turn may have to score 0.</p><p>While a computer player is rolling, tap the cup to skip to what they scored.</p>
<h3>Upper categories</h3><p>Ones to sixes: add up the matching dice. ${ex([3, 3, 3, 1, 6])} scores 9 in Threes. Reach 63 in total for a 35-point bonus.</p><h3>Lower categories</h3><div class="list">${[[[4, 4, 4, 2, 5], '3 of a kind: all dice added'], [[4, 4, 4, 4, 5], '4 of a kind: all dice added'], [[2, 2, 5, 5, 5], 'Full house: 25'], [[1, 2, 3, 4, 6], 'Small straight: 30'], [[2, 3, 4, 5, 6], 'Large straight: 40'], [[1, 3, 4, 4, 6], 'Chance: all dice added'], [[6, 6, 6, 6, 6], 'Five of a kind: 50']].map(([d, t]) => `<p>${ex(d)} ${t}</p>`).join('')}</div>
<p>After scoring 50 in Five of a kind, each extra one adds 100. If its upper category is also filled, it counts as a joker, worth full points in any open lower category.</p><h3>Duplicate</h3><p>15 dice are set aside each turn, and everyone draws from them in the same order. Highest total wins.</p><h3>Rainbow</h3><p>Dice are red, blue or green. Five of one color is a flush, worth 35. Three of one and two of another is a color house, worth 15. An extra five of a kind in one color adds 200 instead of 100.</p>
<h3>Battle</h3><p>Everyone starts at 100. Upper categories heal you, up to 100. Lower ones take their points from a rival you choose. A used category is locked for three turns. Five of a kind hits every rival for 50 and never locks. Chance is a gamble: half the time it hits everyone, 3 in 10 it heals you, 2 in 10 it hurts you.</p><h3>Credits</h3><p>The story, pictures and music were made for this game. The instruments you hear are from FluidR3 GM by Frank Wen, shared under the MIT license.</p></div>`);
  }
  const gmenu = () => layer(`<div class="sheet" style="width:min(380px,100%)"><h2>Paused</h2><button class="btn" data-a="shut">Keep playing</button><button class="btn alt" data-a="help">How to play</button><button class="btn alt" data-a="options">Options</button><button class="btn alt" data-a="leave">Save and leave</button><button class="btn red" data-a="quit">Forfeit</button></div>`);
  function showCard(i) { const p = G.players[i], n = E.nCats(G.mode); layer(`<div class="sheet"><h2>${esc(p.name)}</h2><div class="cats ${G.mode === 2 ? 'r' : ''}" style="grid-template-columns:1fr 1fr">${Array.from({ length: n }, (_, c) => { const x = E.closed(G, p, c); return `<div class="cat ${x ? 'done' : ''}"><span>${SHORT[c]}</span><em>${G.mode === 3 ? (x ? '×' + p.card.lock[c] : '') : p.card.b[c] ?? ''}</em></div>`; }).join('')}</div><div class="foot"><button class="btn" data-a="shut">Close</button></div></div>`); }

  const DO = {
    trail, region: v => openRegion(+v), level, go: v => { shut(); region = v[0] === 'd' ? region : +v.split('-')[0]; goLevel(v); }, daily: () => S.name ? level('d' + today()) : naming(() => level('d' + today())), nextlev: v => { openRegion(+v.split('-')[0]); level(v); }, wear: v => { S.dice = v; save(); extras(); },
    title, map: () => goMap(), quick, extras: () => { extras(); }, help, options: () => options(), shut, gmenu, tab: v => { tab = v; extras(); },
    resume: () => { G = S.game; Sound.music('play'); enter(); }, stop, step: v => { [...$.querySelectorAll('.veil')].forEach(x => x.remove()); startStep(v); },
    again: v => { shut(); replace(() => begin(CAST[v].mode, [me(), foe(v, CAST[v].lvl)], { map: 1 }, v)); }, rematch: () => back && back(),
    qm: v => { Q.mode = +v; quick(); }, qs: v => { const i = Q.seats.indexOf(v); if (i >= 0) Q.seats[i] = null; else { const k = Q.seats.indexOf(null); if (k < 0) return; Q.seats[k] = v; } const y = $.querySelector('.res').scrollTop; quick(); $.querySelector('.res').scrollTop = y; }, qgo: quickGo,
    die: v => { if (busy || rolling || G.left === 3 || !G.left) return; G.hold[v] = !G.hold[v]; Sound.play('hold'); arm = aim = null; draw(); save(); }, roll: () => { if (!busy && Date.now() - skipAt > 600) doRoll(); }, skip: skipTurn, cat: v => tapCat(+v),
    pl: v => { v = +v; if (rolling) return; if (aim !== null && v !== G.turn && G.players[v].hp > 0) return score(aim, v); showCard(v); },
    leave: () => { G = null; title(); }, quit: () => { shut(); ask('Forfeit this game?', 'It will count as a loss.', 'Forfeit', () => finish(true)); },
    opt: v => { S.opt[v] = !S.opt[v]; applyOpt(); save(); options(); }, rename: () => { shut(); naming(() => { if (screen === 'title') title(); }); }, hear: v => { if (['few', 'many', 'five', 'score', 'attack', 'heal', 'chance'].includes(v)) Sound.play(v); else Sound.music(v, { loop: false, then: screen === 'game' ? 'play' : 'title' }); }, sclear: async () => { await Sound.clear(); options(); },
    reset: () => ask('Erase all progress?', 'The voyage, stars, statistics, achievements and saved game will be gone for good. Your sounds stay.', 'Erase', () => { const o = S.opt, e = Math.max(Date.now(), S.epoch + 1); S = fresh(); S.opt = o; S.epoch = e; G = null; save(); title(); })
  };
  $.addEventListener('click', e => { Sound.unlock(); const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (!['die', 'roll', 'cat', 'hear'].includes(b.dataset.a)) Sound.play('tap'); DO[b.dataset.a](b.dataset.v); });
  applyOpt(); Sound.load(); title(); connect();
  window.__game = { get G() { return G; }, get S() { return S; } };
}
