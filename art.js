// People, places, dice and the cup are pictures made for this game (see art/). Each is wrapped in an <svg> so it keeps its shape at any size.
const Art = (() => {
  const PEOPLE = ['marrow', 'wren', 'otto', 'coral', 'idris', 'bram', 'vesper', 'noor', 'dusty', 'juno'];
  // PLACES gives the colors shown for a moment while a picture loads
  const PLACES = { marrow: '#4e160a, #e18025', wren: '#0c4a6e, #8fe3dc', otto: '#ffb06a, #ffe3a8', coral: '#057a94, #0aa6a6', idris: '#2a1512, #b5521f', bram: '#6b3a1d, #e0a04a', vesper: '#4a0a24, #a3123a', noor: '#2f9fd6, #c7f0ff', dusty: '#f58a4b, #ffd98a', juno: '#4aa8e0, #d8f3ff' };
  const SKINS = ['plain', 'red', 'blue', 'green', 'd0', 'd1', 'd2', 'd3', 'd4', 'jade', 'ruby', 'night', 'ice', 'lava', 'pearl', 'royal'];
  const pic = (src, w, h, x = 0, y = 0, W = w, H = h) => `<image href="art/${src}" x="${-x}" y="${-y}" width="${W}" height="${H}"/>`;
  const person = (id, tint = 0) => `<svg viewBox="0 0 200 200" aria-hidden="true">${pic((PEOPLE.includes(id) ? id : 'you' + (tint % 4)) + '.webp', 200, 200)}</svg>`;
  const scene = (id, small) => { const k = PLACES[id] ? id : 'marrow', c = PLACES[k]; return `<svg class="scene" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style="background:linear-gradient(${c})">${pic('place-' + k + (small ? '-s' : '') + '.webp', 800, 800)}</svg>`; };
  // dice.webp holds every die: one row for each color, one column for each number
  const die = (n, skin = 'plain') => `<svg viewBox="0 0 100 100" aria-hidden="true">${pic('dice.webp', 100, 100, (n - 1) * 100, Math.max(0, SKINS.indexOf(skin)) * 100, 600, 1600)}</svg>`;
  const cup = `<svg viewBox="0 0 100 100" aria-hidden="true">${pic('cup.webp', 100, 100)}</svg>`;
  // fetched early and held, so nothing blinks in during play
  const held = [...PEOPLE, 'you0', 'you1', 'you2', 'you3', 'dice', 'cup', 'map'].map(n => { const i = new Image(); i.src = `art/${n}.webp`; return i; });
  return { person, scene, die, cup, PLACES, held };
})();
