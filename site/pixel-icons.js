'use strict';

// Ikony pikselowe narysowane od zera dla RS Helper. Każdy wiersz to rząd pikseli,
// a znak wybiera kolor z palety; kropka zostawia piksel przezroczysty.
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
  bars: [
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

// Elementy z data-px dostają ikonę na początku, np. <a data-px="book">Dziennik</a>.
for (const holder of document.querySelectorAll('[data-px]')) {
  holder.prepend(pixelIcon(holder.dataset.px, Number(holder.dataset.pxSize) || 18));
}
