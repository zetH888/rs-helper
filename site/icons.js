'use strict';

// Ikony interfejsu narysowane od zera dla RS Helper, w dwóch odmianach:
// malowane gradientami dla stylu RS3 i pikselowe dla stylu Old School.
// Malowana ikona to SVG 24 × 24; "#" w id gradientu zamienia się na unikalny numer.
let iconSerial = 0;

const iconArt = {
  logo: `<defs><radialGradient id="r#" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#a9a9a9"/><stop offset="1" stop-color="#3a3a3a"/></radialGradient>
    <linearGradient id="g#" x2="0" y2="1"><stop offset="0" stop-color="#ffe7a0"/><stop offset="1" stop-color="#d9881c"/></linearGradient></defs>
    <circle cx="12" cy="12" r="11.2" fill="url(#r#)" stroke="#000" stroke-width=".8"/><circle cx="12" cy="12" r="8.6" fill="#1a1714" stroke="#000" stroke-width=".6"/>
    <text x="12" y="15.6" text-anchor="middle" font-family="Cinzel Variable, Georgia, serif" font-weight="800" font-size="9.5" fill="url(#g#)" stroke="#000" stroke-width=".35">RS</text>`,
  stats: `<defs><linearGradient id="a#" x2="1"><stop offset="0" stop-color="#ff7a6a"/><stop offset="1" stop-color="#b3180e"/></linearGradient>
    <linearGradient id="b#" x2="1"><stop offset="0" stop-color="#9cf07a"/><stop offset="1" stop-color="#2d8a1a"/></linearGradient>
    <linearGradient id="c#" x2="1"><stop offset="0" stop-color="#8fc0ff"/><stop offset="1" stop-color="#1f4fb8"/></linearGradient></defs>
    <path d="M3 21V11h5v10z" fill="url(#a#)" stroke="#000" stroke-width=".8"/><path d="M9.5 21V4h5v17z" fill="url(#b#)" stroke="#000" stroke-width=".8"/>
    <path d="M16 21v-7h5v7z" fill="url(#c#)" stroke="#000" stroke-width=".8"/><path d="M3 11l1.2-1.2H9.2L8 11zM9.5 4l1.2-1.2h5L14.5 4zM16 14l1.2-1.2h5L21 14z" fill="#fff" opacity=".45"/>`,
  chart: `<defs><linearGradient id="l#" x2="1"><stop offset="0" stop-color="#4fc6ec"/><stop offset="1" stop-color="#ffd75e"/></linearGradient></defs>
    <path d="M3 3v18h18" fill="none" stroke="#c9c2b4" stroke-width="2"/><path d="M5 17l4-5 3 2.5 6-8.5" fill="none" stroke="#000" stroke-width="3.6" stroke-linejoin="round"/>
    <path d="M5 17l4-5 3 2.5 6-8.5" fill="none" stroke="url(#l#)" stroke-width="2.2" stroke-linejoin="round"/><circle cx="18" cy="6" r="2" fill="#ffd75e" stroke="#000" stroke-width=".7"/>`,
  book: `<defs><linearGradient id="b#" x2="1"><stop offset="0" stop-color="#c8432f"/><stop offset="1" stop-color="#6a120b"/></linearGradient></defs>
    <path d="M5 3h13a1 1 0 0 1 1 1v15H6.5A1.5 1.5 0 0 0 5 20.5z" fill="url(#b#)" stroke="#000" stroke-width=".9"/>
    <path d="M5 20.5A1.5 1.5 0 0 1 6.5 19H19v2H6.5A1.5 1.5 0 0 1 5 20.5z" fill="#efe4c8" stroke="#000" stroke-width=".7"/>
    <path d="M8 6.5h8M8 9h6" stroke="#f2c552" stroke-width="1.3"/><path d="M15.5 13l1.5 1.5-1.5 1.5-1.5-1.5z" fill="#f2c552" stroke="#000" stroke-width=".5"/>`,
  scroll: `<defs><linearGradient id="p#" x2="1"><stop offset="0" stop-color="#f4e8c6"/><stop offset="1" stop-color="#c9b07a"/></linearGradient></defs>
    <path d="M6 4h12v15a2 2 0 0 1-2 2H5" fill="url(#p#)" stroke="#000" stroke-width=".9"/><path d="M6 4a2 2 0 0 0-4 0v1h4" fill="#b2955c" stroke="#000" stroke-width=".9"/>
    <path d="M5 21a2 2 0 0 0 2-2v-1H3v1a2 2 0 0 0 2 2" fill="#b2955c" stroke="#000" stroke-width=".9"/><path d="M9 8h6M9 11h6M9 14h4" stroke="#6b5636" stroke-width="1.2"/>`,
  swords: `<defs><linearGradient id="s#" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#8d9399"/></linearGradient></defs>
    <path d="M3 3l3.5.5L16 13l-2.5 2.5L4 6z" fill="url(#s#)" stroke="#000" stroke-width=".8"/><path d="M21 3l-3.5.5L8 13l2.5 2.5L20 6z" fill="url(#s#)" stroke="#000" stroke-width=".8"/>
    <path d="M12.5 17.5l4-4 1.5 1.5-4 4zM11.5 17.5l-4-4L6 15l4 4z" fill="#d79a2b" stroke="#000" stroke-width=".7"/>
    <path d="M17 18l2.5 2.5M7 18l-2.5 2.5" stroke="#5a3515" stroke-width="2.4" stroke-linecap="round"/>`,
  cards: `<defs><linearGradient id="c#" x2="0" y2="1"><stop offset="0" stop-color="#4a4640"/><stop offset="1" stop-color="#1d1b18"/></linearGradient></defs>
    <g fill="url(#c#)" stroke="#c99a45" stroke-width=".9"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></g>
    <path d="M5 9h4M15 9h4M5 19h4M15 19h4" stroke="#6fd23f" stroke-width="1.4"/>`,
  target: `<circle cx="12" cy="12" r="10" fill="#c8331f" stroke="#000" stroke-width=".8"/><circle cx="12" cy="12" r="7" fill="#f4ead2"/><circle cx="12" cy="12" r="4" fill="#c8331f"/>
    <circle cx="12" cy="12" r="1.6" fill="#ffd75e"/><path d="M12 12l8-8" stroke="#000" stroke-width="2.6"/><path d="M12 12l8-8" stroke="#e8d3a0" stroke-width="1.2"/><path d="M18 2.5l1 2.5 2.5 1" fill="none" stroke="#6fd23f" stroke-width="1.6"/>`,
  trophy: `<defs><linearGradient id="t#" x2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".5" stop-color="#f2c552"/><stop offset="1" stop-color="#9a6510"/></linearGradient></defs>
    <path d="M6 3h12v5a6 6 0 0 1-12 0z" fill="url(#t#)" stroke="#000" stroke-width=".9"/><path d="M6 5H3v2a4 4 0 0 0 4 4M18 5h3v2a4 4 0 0 1-4 4" fill="none" stroke="#000" stroke-width="2.4"/>
    <path d="M6 5H3v2a4 4 0 0 0 4 4M18 5h3v2a4 4 0 0 1-4 4" fill="none" stroke="#e0ad3a" stroke-width="1.2"/><path d="M10.5 14h3v3h-3zM7.5 21v-2.5a1.5 1.5 0 0 1 1.5-1.5h6a1.5 1.5 0 0 1 1.5 1.5V21z" fill="url(#t#)" stroke="#000" stroke-width=".9"/>`,
  share: `<defs><linearGradient id="u#" x2="0" y2="1"><stop offset="0" stop-color="#ffe7a0"/><stop offset="1" stop-color="#c47a12"/></linearGradient></defs>
    <path d="M4 10v10h16V10" fill="none" stroke="#000" stroke-width="3.6" stroke-linejoin="round"/><path d="M4 10v10h16V10" fill="none" stroke="#c9c2b4" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M12 16V4M7.5 8.5L12 4l4.5 4.5" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M12 16V4M7.5 8.5L12 4l4.5 4.5" fill="none" stroke="url(#u#)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  hat: `<defs><linearGradient id="h#" x2="1"><stop offset="0" stop-color="#6f8cff"/><stop offset="1" stop-color="#1c2d8a"/></linearGradient></defs>
    <path d="M12 1.5l6.5 16h-13z" fill="url(#h#)" stroke="#000" stroke-width=".9" stroke-linejoin="round"/><path d="M2 18.5c3-1.5 17-1.5 20 0v1.5c-3 1.5-17 1.5-20 0z" fill="#26328f" stroke="#000" stroke-width=".9"/>
    <path d="M11 8l.6 1.3 1.4.2-1 1 .3 1.4-1.3-.7-1.3.7.3-1.4-1-1 1.4-.2zM14 13.5l.4.8.9.1-.7.6.2.9-.8-.4-.8.4.2-.9-.7-.6.9-.1z" fill="#ffd75e"/>`,
  firework: `<g stroke-linecap="round" stroke-width="2"><path d="M12 9V2M12 15v7M9 12H2M15 12h7" stroke="#ffd75e"/><path d="M9.900 9.900L5 5M14.100 14.100L19 19" stroke="#ff7f4a"/><path d="M14.100 9.900L19 5M9.900 14.100L5 19" stroke="#6fd8f5"/></g>
    <circle cx="12" cy="12" r="2.200" fill="#fff"/>`,
  search: `<circle cx="10" cy="10" r="6.5" fill="#1e3a4c" stroke="#d9dde0" stroke-width="2.4"/><circle cx="10" cy="10" r="6.5" fill="none" stroke="#000" stroke-width=".6"/>
    <path d="M7.5 8a3 3 0 0 1 3-2" stroke="#9fe6ff" stroke-width="1.2" fill="none"/><path d="M15 15l6 6" stroke="#000" stroke-width="4" stroke-linecap="round"/><path d="M15 15l6 6" stroke="#8a5a2b" stroke-width="2.4" stroke-linecap="round"/>`,
};

// Pikselowe: każdy wiersz to rząd pikseli, znak wybiera kolor z palety, kropka jest przezroczysta.
const pixelPalette = {
  k: '#000', g: '#f2c552', G: '#a87a1c', w: '#fff4d6', r: '#c8331f', R: '#7a1b10',
  b: '#3b5bd6', B: '#1f2f78', s: '#b9b2a3', S: '#6c6558', n: '#8a5a2b', N: '#5a3515',
  p: '#e9d6a6', P: '#b59a5f', e: '#58e05a', E: '#1e8a1f', f: '#f0c8a0', F: '#c99668',
  h: '#4a2a12', y: '#ffe14a', o: '#ff9a2e', c: '#7fe3ff',
};

const pixelArt = {
  logo: [
    '..............', '.kkkkkkkkkkkk.', '.kSssssssssSk.', '.ksgggggggggsk', '.ksgkkgkkkgsk.',
    '.ksgkgkgkkgsk.', '.ksgkkgkkggsk.', '.ksgkgkgggksk.', '.ksgkgkgkkgsk.', '.ksgggggggggsk',
    '.kSssssssssSk.', '..kSssssssSk..', '...kkkkkkkk...', '..............',
  ],
  stats: [
    '..........', '.......kk.', '.......ge.', '....kk.ge.', '....ge.ge.',
    '.kk.ge.ge.', '.ge.ge.ge.', '.ge.ge.ge.', 'kkkkkkkkkk', '..........',
  ],
  chart: [
    '..........', 'k.......y.', 'k......y..', 'k...y.y...', 'k..y.y....',
    'k.y.......', 'ky........', 'k.........', 'kkkkkkkkkk', '..........',
  ],
  book: [
    '..........', '.kkkkkkkk.', '.krrrrrrk.', '.krggggrk.', '.krrrrrrk.',
    '.krrrrrrk.', '.krrrrrrk.', '.kRRRRRRk.', '.kppppppk.', '.kkkkkkkk.',
  ],
  scroll: [
    '..........', '.kkkkkkk..', 'kpPpppppk.', '.kppppppk.', '.kpkkkpk..',
    '.kppppppk.', '.kpkkkkpk.', '.kppppppk.', 'kpPpppppk.', '.kkkkkkk..',
  ],
  swords: [
    'k........k', 'sk......ks', '.sk....ks.', '..sk..ks..', '...sksk...',
    '....ks....', '...ksks...', '.nnk..knn.', '.nk....kn.', 'k........k',
  ],
  cards: [
    '..........', 'kkkk.kkkk.', 'kggk.kggk.', 'kSSk.kSSk.', 'kkkk.kkkk.',
    '..........', 'kkkk.kkkk.', 'kggk.kggk.', 'kSSk.kSSk.', 'kkkk.kkkk.',
  ],
  search: [
    '..kkkk....', '.kccwck...', 'kcccccwk..', 'kcccccck..', 'kcccccck..',
    '.kcccck...', '..kkkk.n..', '.......nn.', '........nn', '.........n',
  ],
  target: [
    '...kkkkk...', '..krrrrrk..', '.krwwwwwrk.', 'krwwrrrwwrk', 'krwrrkrrwrk',
    'krwrkykrwrk', 'krwrrkrrwrk', 'krwwrrrwwrk', '.krwwwwwrk.', '..krrrrrk..', '...kkkkk...',
  ],
  trophy: [
    '..kkkkkkkk..', 'kkkyyggggkkk', 'k.kyyggggk.k', 'k.kyyggggk.k', '.kkyyggggkk.',
    '...kyyggk...', '....kggk....', '.....kk.....', '....kGGk....', '...kggggk...', '..kkkkkkkk..',
  ],
  hat: [
    '.....kk.....', '....kbbk....', '....kbbk....', '...kbbbbk...', '...kbybbk...',
    '..kbbbbbbk..', '..kbbbbybk..', '.kbbybbbbbk.', 'kkkkkkkkkkkk', 'kBBBBBBBBBBk', '.kkkkkkkkkk.',
  ],
  share: [
    '.....kk.....', '....kyyk....', '...kyyyyk...', '..kyyyyyyk..', '..kkkyykkk..', '....kyyk....',
    '.k..kyyk..k.', '.ks.kyyk.sk.', '.ks.kkkk.sk.', '.ks......sk.', '.kssssssssk.', '..kkkkkkkk..',
  ],
  firework: [
    '.....y.....', '.o...y...o.', '..o..y..o..', '...o...o...', '.....c.....',
    'yyy.ccc.yyy', '.....c.....', '...o...o...', '..o..y..o..', '.o...y...o.', '.....y.....',
  ],
  adventurer: [
    '......kkkkk.......', '.....kbbbbbk......', '....kbbbbbbbk.....', '...kbbbybbbbbk....',
    '..kkkkkkkkkkkkk...', '....kffffffk......', '....kfkffkfk......', '....kffffffk......',
    '.....kfFFfk.......', '...kkbbbbbbkk.....', '..kbbbbybbbbbk....', '..kbkbbybbbkbk..k.',
    '..kfkbbybbbkfk.ksk', '..kfkbbbbbbkfkkSk.', '...k.nnnnnn.k.kSk.', '.....kbbbbk...ks..',
    '.....kbbkbbk..k...', '.....kbbkbbk......', '.....kBBkBBk......', '....khhhkhhhk.....',
    '....kkkk.kkkk.....', '..................',
  ],
};

function pixelIcon(name, size = 18) {
  const rows = pixelArt[name] ?? [];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const width = Math.max(0, ...rows.map(row => row.length));
  svg.setAttribute('viewBox', `0 0 ${width} ${rows.length}`);
  svg.setAttribute('width', String(Math.round(size * width / Math.max(width, rows.length))));
  svg.setAttribute('height', String(Math.round(size * rows.length / Math.max(width, rows.length))));
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('px-icon');
  rows.forEach((row, y) => [...row].forEach((code, x) => {
    if (!pixelPalette[code]) return;
    const pixel = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    pixel.setAttribute('x', x);
    pixel.setAttribute('y', y);
    pixel.setAttribute('width', 1);
    pixel.setAttribute('height', 1);
    pixel.setAttribute('fill', pixelPalette[code]);
    svg.append(pixel);
  }));
  return svg;
}

function paintedIcon(name, size = 20) {
  const id = `i${++iconSerial}`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('game-icon', 'icon-rs3');
  svg.innerHTML = (iconArt[name] ?? '').replace(/#(?=[")])/g, id);
  return svg;
}

// Obie odmiany trafiają do strony, a arkusz aktywnego stylu ukrywa tę drugą.
function gameIcon(name, size = 20) {
  const icons = document.createDocumentFragment();
  if (iconArt[name]) icons.append(paintedIcon(name, size));
  if (pixelArt[name]) {
    const pixels = pixelIcon(name, size);
    pixels.classList.add('icon-classic');
    icons.append(pixels);
  }
  return icons;
}

// Elementy z data-icon dostają ikonę na początku, np. <a data-icon="book">Dziennik</a>.
for (const holder of document.querySelectorAll('[data-icon]')) {
  holder.prepend(gameIcon(holder.dataset.icon, Number(holder.dataset.iconSize) || 20));
}
