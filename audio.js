// The music in music/ was written for this game; if a file can't load, a simple tune is made on the spot. Effects are always made on the spot. A player can load their own recordings over any
// slot; those are kept in this browser only (IndexedDB) and are never sent anywhere.
const Sound = (() => {
  const WORLD = ['noor', 'dusty', 'idris', 'otto', 'juno', 'vesper', 'wren', 'coral', 'bram', 'marrow'];
  const SLOTS = [['title', 'Title screen'], ['play', 'During a game'], ['start', 'Before a story game'], ['adventure', 'Entering the voyage'], ['chapter', 'New chapter'], ['win', 'You win'], ['lose', 'You lose'], ['tie', 'Tie game'],
    ...['Wren', 'Otto', 'Idris', 'Coral', 'Bram', 'Vesper', 'Noor', 'Dusty', 'Juno', 'Marrow'].map(n => ['meet-' + n.toLowerCase(), 'Meeting ' + n]),
    ['few', 'Rolling 1-2 dice'], ['many', 'Rolling 3-5 dice'], ['five', 'Five of a kind'], ['score', 'Scoring'], ['attack', 'Battle attack'], ['heal', 'Battle heal'], ['chance', 'Battle chance']];
  const opt = { music: true, fx: true };
  let ac, mus, fx, own = {}, names = {}, cur = null, node = null, timer = 0, step = 0, next = 0, gen = 0;
  // iPhones and iPads mute web page sound when the ringer is on silent, unless the page says it plays media like a music app.
  // Older ones lack that setting, but a silent clip playing in a normal audio player has the same effect.
  let hush = null;
  function loud() {
    const on = (opt.music || opt.fx) && !document.hidden, s = navigator.audioSession;
    if (s) { try { s.type = opt.music || opt.fx ? 'playback' : 'ambient'; } catch (e) {} return; }
    if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return;
    if (!hush) {
      const n = 8000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (at, t) => [...t].forEach((c, i) => { b[at + i] = c.charCodeAt(0); });
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
      hush = new Audio('data:audio/wav;base64,' + btoa(String.fromCharCode(...b))); hush.loop = true; hush.setAttribute('playsinline', '');
    }
    if (on) { if (hush.paused) { const p = hush.play(); if (p) p.catch(() => {}); } } else hush.pause();
  }
  function unlock() {
    loud();
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ac = new C(); mus = ac.createGain(); fx = ac.createGain(); mus.gain.value = .5; fx.gain.value = .8; mus.connect(ac.destination); fx.connect(ac.destination); decodeAll(); }
    if (ac.state !== 'running') ac.resume().catch(() => {});
    if (cur && !node && !timer) begin(cur.slot, cur.loop, cur.then);
  }
  function tone(f, t, d, v, type, out) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g).connect(out); o.start(t); o.stop(t + d + .03); }
  function click(t, v, out, f = 1800) { const n = ac.sampleRate * .05 | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 5; const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; q.type = 'bandpass'; q.frequency.value = f; q.Q.value = 2; g.gain.value = v; s.connect(q).connect(g).connect(out); s.start(t); }
  // Only the last few built-in tunes stay unpacked, because an unpacked tune takes a lot of memory.
  const FILES = new Set(['title', 'play', 'start', 'adventure', 'chapter', 'win', 'lose', 'tie', ...WORLD.map(w => 'meet-' + w)]), stock = new Map(), failed = new Set();
  const loading = new Map();
  function fetchTune(slot) { if (!loading.has(slot)) loading.set(slot, getTune(slot).finally(() => loading.delete(slot))); return loading.get(slot); }
  async function getTune(slot) {
    try { const r = await fetch(`music/${slot}.mp3`); if (!r.ok) throw 0; const b = await decode(await r.arrayBuffer()); stock.set(slot, b); while (stock.size > 3) { const k = [...stock.keys()].find(k => k !== slot && !(cur && cur.slot === k)); if (!k) break; stock.delete(k); } } catch (e) { failed.add(slot); }
  }
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  // Original tunes: root note, beat, chord roots per bar, and a melody in scale steps (. is a rest).
  const TUNES = {
    title: { root: 62, bpm: 104, ch: [0, 5, 3, 4], mel: '0.2.4.2.5.4.2...4.5.7.5.4.2.1...', lead: 'triangle' },
    play: { root: 60, bpm: 112, ch: [0, 3, 0, 4, 5, 3, 1, 4], mel: '4..2..0.2...4...5..4..2.1.......2..4..5.7...5...4..2..1.0.......7..5..4.5...7...9..7..5.4.......3..2..1.3...5...4..3..1.1.......', lead: 'triangle' },
    meet: { root: 64, bpm: 120, ch: [0, 4], mel: '0.4.7.4.5.4.2.0.', lead: 'triangle' },
    start: { root: 60, bpm: 126, ch: [0, 4], mel: '0.0.2.4.4.5.7...', lead: 'square' }, adventure: { root: 57, bpm: 110, ch: [0, 3], mel: '0..2..4.5..4..7.', lead: 'triangle' }, chapter: { root: 65, bpm: 116, ch: [0, 3], mel: '4.4.4.7...5.4...', lead: 'square' },
    win: { root: 67, bpm: 138, ch: [0, 3, 4, 0], mel: '0.2.4.7.5.7.9...7.9.11..7.......', lead: 'square' }, lose: { root: 57, bpm: 84, ch: [5, 3], mel: '4..3..2.1...0...', lead: 'triangle' }, tie: { root: 60, bpm: 100, ch: [0, 5], mel: '4.2.4.2.3.1.0...', lead: 'triangle' }
  };
  const MAJ = [0, 2, 4, 5, 7, 9, 11], deg = (r, d) => hz(r + MAJ[(d % 7 + 7) % 7] + 12 * Math.floor(d / 7));
  function parse(m) { const a = []; for (let i = 0; i < m.length; i++) if (m[i] === '.') a.push(null); else if (m[i] === '1' && m[i + 1] === '1') { a.push(11); i++; } else a.push(+m[i]); return a; }
  function halt() { gen++; clearInterval(timer); timer = 0; if (node) { try { node.onended = null; node.stop(); } catch (e) {} node = null; } }
  function begin(slot, loop, then) {
    halt(); if (!ac || !opt.music) return;
    const file = own[slot] || stock.get(slot);
    if (!file && FILES.has(slot) && !failed.has(slot)) { fetchTune(slot).then(() => { if (cur && cur.slot === slot && !node && !timer) begin(cur.slot, cur.loop, cur.then); }); return; }
    if (file) { node = ac.createBufferSource(); node.buffer = file; node.loop = loop; const g = ac.createGain(); g.gain.value = own[slot] ? 1.2 : 1; node.connect(g).connect(mus); node.start(); if (!loop) node.onended = () => { node = null; cur = null; if (then) music(then); }; return; }
    const i = WORLD.indexOf(slot.slice(5)), T = slot.startsWith('meet-') ? { ...TUNES.meet, root: 55 + (i * 5) % 12, bpm: 104 + i * 5, mel: TUNES.meet.mel.slice(i) + TUNES.meet.mel.slice(0, i) } : TUNES[slot]; if (!T) return;
    const mel = parse(T.mel), len = T.ch.length * 16, mine = gen, dt = 15 / T.bpm; step = 0; next = ac.currentTime + .06;
    const tick = () => {
      if (mine !== gen) return;
      while (next < ac.currentTime + .25) {
        if (step >= len && !loop) { clearInterval(timer); timer = 0; const wait = (next - ac.currentTime) * 1000; setTimeout(() => { if (mine === gen) { cur = null; if (then) music(then); } }, wait); return; }
        const s = step % len, c = T.ch[s >> 4], n = mel[s % mel.length], b = s % 16;
        if (n != null) tone(deg(T.root + 12, n), next, dt * 2.6, T.lead === 'square' ? .07 : .16, T.lead, mus);
        if (b === 0 || b === 6 || b === 10) tone(deg(T.root - 24, c), next, dt * 3.4, .26, 'triangle', mus);
        if (b % 4 === 2) [0, 2, 4].forEach(k => tone(deg(T.root, c + k), next, dt * 1.5, .04, 'sine', mus));
        if (b % 2 === 0) click(next, b % 8 === 4 ? .3 : .1, mus, b % 8 === 4 ? 1500 : 6000);
        step++; next += dt;
      }
    };
    timer = setInterval(tick, 60); tick();
  }
  function music(slot, { loop = true, then = null } = {}) { if (cur && cur.slot === slot && loop && cur.loop) return; cur = { slot, loop, then }; begin(slot, loop, then); }
  function stop() { cur = null; halt(); }
  function play(slot) {
    if (!ac || !opt.fx) return; const t = ac.currentTime + .01;
    if (own[slot]) { const n = ac.createBufferSource(); n.buffer = own[slot]; n.connect(fx); n.start(); return; }
    const run = (a, type, gap, v = .2) => a.forEach((n, i) => tone(hz(n), t + i * gap, .28, v, type, fx));
    if (slot === 'few' || slot === 'many') { const n = slot === 'few' ? 7 : 14; for (let i = 0; i < n; i++) click(t + i * .045 + Math.random() * .03, .5 + Math.random() * .5, fx, 900 + Math.random() * 1600); }
    else if (slot === 'hold') click(t, .7, fx, 1300); else if (slot === 'tap') click(t, .4, fx, 2400);
    else if (slot === 'score') run([72, 76, 79], 'triangle', .07); else if (slot === 'heal') run([67, 71, 74, 79], 'sine', .08, .25); else if (slot === 'five') run([72, 76, 79, 84, 88, 91], 'square', .08, .12);
    else if (slot === 'attack') { run([50, 44, 38], 'sawtooth', .07, .18); click(t, 1, fx, 300); } else if (slot === 'chance') run([74, 70, 77, 73, 80], 'triangle', .09); else if (slot === 'zero') run([58, 53], 'triangle', .13);
  }

  // ---------- the player's own recordings ----------
  let mem = {};
  const idb = () => new Promise((ok, no) => { const r = indexedDB.open('five-dice-sounds', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const d = await idb(); return new Promise((ok, no) => { const t = d.transaction('s', mode), q = f(t.objectStore('s')); t.oncomplete = () => { d.close(); ok(q && q.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; }); };
  async function load() { try { const k = await tx('readonly', s => s.getAllKeys()), v = await tx('readonly', s => s.getAll()); k.forEach((x, i) => { mem[x] = v[i].data; names[x] = v[i].name; }); } catch (e) {} if (ac) await decodeAll(); }
  const decode = buf => new Promise((ok, no) => { const p = ac.decodeAudioData(buf.slice(0), ok, no); if (p && p.catch) p.catch(no); });
  async function decodeAll() { for (const k of Object.keys(mem)) { const data = mem[k]; try { const b = await decode(data); if (mem[k] === data || !(k in mem)) own[k] = b; } catch (e) {} delete mem[k]; if (cur && cur.slot === k) begin(cur.slot, cur.loop, cur.then); } }
  async function unzip(buf) {
    const v = new DataView(buf), out = []; let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('not a zip');
    let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
    for (let i = 0; i < n; i++) {
      const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), skip = v.getUint16(p + 30, true) + v.getUint16(p + 32, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl)); p += 46 + nl + skip;
      if (!/\.(mp3|m4a|wav|aac)$/i.test(name) || /__MACOSX|\/\._/.test(name)) continue;
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = buf.slice(s, s + size);
      out.push({ name: name.split('/').pop(), data: how === 0 ? raw : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() });
    }
    return out;
  }
  const RULES = [[/chapter/i, 'chapter'], [/title/i, 'title'], [/start/i, 'start'], [/adventure|voyage/i, 'adventure'], [/win\b/i, 'win'], [/lose/i, 'lose'], [/\btie\b/i, 'tie'], [/1-2 dice/i, 'few'], [/3-5 dice/i, 'many'], [/yahtzee|five of/i, 'five'], [/scor/i, 'score'], [/attack/i, 'attack'], [/heal/i, 'heal'], [/chance/i, 'chance'], [/unused/i, null]];
  // Works out where each file belongs from its name; one that fits nowhere becomes the in-game music.
  async function add(files) {
    let list = [], bad = [];
    for (const f of files) { try { const b = await f.arrayBuffer(); if (/\.zip$/i.test(f.name)) list.push(...await unzip(b)); else list.push({ name: f.name, data: b }); } catch (e) { bad.push(f.name); } }
    const world = list.filter(x => /^world/i.test(x.name)).sort((a, b) => a.name.localeCompare(b.name)), done = [];
    for (const x of list) {
      const w = world.indexOf(x), r = RULES.find(q => q[0].test(x.name)), slot = w >= 0 ? (WORLD[w] && 'meet-' + WORLD[w]) : r ? r[1] : 'play';
      if (slot && await set(slot, x)) done.push(slot); else if (slot) bad.push(x.name);
    }
    return { done, bad };
  }
  let saved = true;
  async function set(slot, x) { unlock(); let b; try { b = await decode(x.data); } catch (e) { return false; } own[slot] = b; names[slot] = x.name; delete mem[slot]; try { await tx('readwrite', s => s.put({ name: x.name, data: x.data }, slot)); } catch (e) { saved = false; } if (cur && cur.slot === slot) begin(cur.slot, cur.loop, cur.then); return true; }
  async function clear() { own = {}; names = {}; mem = {}; try { await tx('readwrite', s => s.clear()); } catch (e) {} if (cur) begin(cur.slot, cur.loop, cur.then); }
  function setOpt(k, v) { opt[k] = v; if (ac) loud(); if (k === 'music') { if (v && cur) begin(cur.slot, cur.loop, cur.then); else halt(); } }
  document.addEventListener('visibilitychange', () => { if (ac) { loud(); document.hidden ? ac.suspend() : ac.resume().catch(() => {}); } });
  return { SLOTS, unlock, music, stop, play, load, add, set, clear, setOpt, opt, name: s => names[s], persisted: () => saved, dbg: () => ({ own: Object.keys(own), cur, live: !!(node || timer), ac: ac && ac.state, hush: hush && !hush.paused, session: navigator.audioSession && navigator.audioSession.type }) };
})();
