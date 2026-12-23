// The documents filed with the demo vessel: a hot work permit, an entry permit and a gas test, laid out as the
// ruled A4 forms a yard uses, filled in with the data of the zone. Each one says at its foot that it is a sample.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const W = 794, H = 1123, L = 48, R = W - 48, INK = '#14181d', PEN = '#1f3f8a';
const two = (n) => String(n).padStart(2, '0');
const stamp = (t) => { const d = new Date(t); return two(d.getDate()) + '-' + two(d.getMonth() + 1) + '-' + d.getFullYear() + ', ' + two(d.getHours()) + ':' + two(d.getMinutes()); };
const text = (x, y, size, s, more = '') => `<text x='${x}' y='${y}' font-size='${size}' ${more}>${esc(s)}</text>`;
const box = (x, y, w, h, more = '') => `<rect x='${x}' y='${y}' width='${w}' height='${h}' fill='none' stroke='${INK}' ${more}/>`;
const cell = (x, y, w, h, label, value) => box(x, y, w, h) + text(x + 9, y + 18, 12, label, "fill='#454e58'") + text(x + 9, y + h - 14, 18, value || '', `fill='${PEN}'`);
const HAND = ['c8-22 20-30 22-12s-16 24-4 14 22-26 26-14-6 18 6 8 24-16 34-8', 'c14-26 26-18 14 0s-6 14 8 2 18-22 22-8 10 8 20-2 22-8 30 0', 'c4-28 18-30 14-6s4 12 14-4 14-10 14 2 16 4 26-8 18-6 26 4'];

function form({ colour, fr, en, no, rows, body, signs }) {
  let y = 168, out = '';
  rows.forEach((cells) => { let x = L; cells.forEach(([label, value, share]) => { const w = (R - L) * share; out += cell(x, y, w, 58, label, value); x += w; }); y += 58; });
  const part = body(y + 34); out += part.svg;
  out += cell(L, 800, R - L, 132, 'Remarques / Remarks', '');
  signs.forEach(([label, name], i) => { const w = (R - L) / signs.length, x = L + i * w; out += box(x, 948, w, 92) + text(x + 9, 966, 12, label, "fill='#454e58'") + text(x + 9, 1028, 13, name) + `<path d='M${x + 26} 1006${HAND[i % HAND.length]}' fill='none' stroke='${PEN}' stroke-width='1.8' stroke-linecap='round'/>`; });
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}' viewBox='0 0 ${W} ${H}' font-family='Arial, Helvetica, sans-serif' fill='${INK}'><rect width='${W}' height='${H}' fill='#fff'/><rect x='${L}' y='48' width='${R - L}' height='16' fill='${colour}'/>`
    + box(L, 64, R - L, 104) + text(L + 16, 112, fr.length > 24 ? 30 : 34, fr, "font-weight='700'") + text(L + 16, 146, 20, en) + text(R - 16, 112, 24, no, "font-weight='700' text-anchor='end'") + out
    + text(L, 1072, 13, 'Document d’exemple, sans valeur. Sample document, not valid for work.') + '</svg>';
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
// A list of conditions, each one ticked by hand.
const checks = (title, list) => (y) => ({ svg: text(L, y, 17, title, "font-weight='700'") + list.map(([fr, en], i) => { const t = y + 20 + i * 48; return box(L, t, 20, 20, "stroke-width='1.4'") + `<path d='M${L + 4} ${t + 9}l5 8 14-19' fill='none' stroke='${PEN}' stroke-width='2.6'/>` + text(L + 36, t + 10, 15, fr) + text(L + 36, t + 28, 13, en, "fill='#454e58'"); }).join('') });

const place = (d) => [[['Navire / Vessel', d.ship, 0.42], ['Lieu / Place', d.place, 0.58]], [['Entreprise / Company', d.company, 0.42], ['Travail / Work', d.work, 0.58]]];

export const hotPermit = (d) => form({
  colour: '#f04a1d', fr: 'Permis de feu', en: 'Hot work permit', no: 'HW ' + d.no,
  rows: [...place(d), [['Valable du / Valid from', stamp(d.from), 0.42], ['au / until', stamp(d.until), 0.29], ['Fire watch', d.watch, 0.29]]],
  body: checks('Avant de commencer / Before starting', [
    ['Matières combustibles éloignées de 10 m ou protégées', 'Combustibles removed to 10 m or covered'], ['Extincteur et lance en eau sur place', 'Extinguisher and charged hose in place'],
    ['Atmosphère testée, LEL 0 %', 'Atmosphere tested, LEL 0 %'], ['Compartiments voisins contrôlés', 'Adjacent compartments checked'],
    ['Ventilation en marche', 'Ventilation running'], ['Veille incendie de 60 min après la fin', 'Fire watch for 60 min after completion']]),
  signs: [['Coordination', d.coordinator], ['Entreprise / Company', d.company], ['Fire watch', d.watch]],
});
export const entryPermit = (d) => form({
  colour: '#14aadf', fr: 'Permis d’entrée en espace confiné', en: 'Confined space entry permit', no: 'CS ' + d.no,
  rows: [...place(d), [['Valable du / Valid from', stamp(d.from), 0.42], ['au / until', stamp(d.until), 0.58]]],
  body: checks('Avant d’entrer / Before entry', [
    ['Test de gaz valide, refait toutes les 4 h', 'Valid gas test, repeated every 4 h'], ['Ventilation forcée en marche', 'Forced ventilation running'],
    ['Surveillant à l’entrée, liaison radio', 'Attendant at the entrance, radio contact'], ['Vannes et pompes consignées', 'Valves and pumps locked out'],
    ['Harnais, ligne de vie et trépied', 'Harness, lifeline and tripod'], ['Éclairage basse tension', 'Low-voltage lighting']]),
  signs: [['Coordination', d.coordinator], ['Entreprise / Company', d.company], ['Surveillant / Attendant', '']],
});
export const gasTest = (d) => form({
  colour: '#14aadf', fr: 'Test de gaz', en: 'Gas test', no: 'GT ' + d.no,
  rows: [...place(d), [['Heure du test / Time of test', stamp(d.from), 0.42], ['Testeur / Tester', d.tester, 0.29], ['Refaire / Repeat', '4 h', 0.29]]],
  body: (y) => {
    const X = [L, L + 118, L + 292, L + 427, L + 562, R], head = ['Gaz / Gas', 'Limites / Limits', 'Haut / Top', 'Milieu / Mid', 'Bas / Bottom'];
    const rows = [['O₂', '19,5 à 23,5 %', '20,9 %', '20,9 %', '20,8 %'], ['LEL', '< 1 %', '0 %', '0 %', '0 %'], ['H₂S', '< 5 ppm', '0 ppm', '0 ppm', '0 ppm'], ['CO', '< 20 ppm', '0 ppm', '1 ppm', '1 ppm']];
    const line = (list, t, size, pen) => list.map((s, i) => box(X[i], t, X[i + 1] - X[i], 46) + text(X[i] + 9, t + 29, size, s, i > 1 && pen ? `fill='${PEN}'` : i === 0 && pen ? "font-weight='700'" : '')).join('');
    return { svg: line(head, y - 14, 13) + rows.map((r, i) => line(r, y + 32 + i * 46, 18, true)).join('') + box(L, y + 250, R - L, 74, "stroke-width='2.4'") + text(L + 18, y + 283, 21, 'Entrée autorisée', "font-weight='700'") + text(L + 18, y + 308, 16, 'Safe for entry') };
  },
  signs: [['Testeur / Tester', d.tester], ['Coordination', d.coordinator]],
});
