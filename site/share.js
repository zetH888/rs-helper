'use strict';

// Udostępnianie: obrazek 1200 × 630 (karta postaci albo wynik pojedynku) w barwach aktywnego stylu
// i link, który otwiera to samo u kolegi. Wszystko rysuje przeglądarka, bez serwera.
const shareSize = { width: 1200, height: 630 };
let shareDialog;
let shareJob = 0;

// Przecinki w ?vs=A,B zostają czytelne, reszta znaków jest kodowana jak zwykle.
function shareUrl(params, hash = '') {
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/%2C/gi, ',')}`).join('&');
  return location.origin + location.pathname + (query ? '?' + query : '') + (hash ? '#' + hash : '');
}

// Barwy z arkusza aktywnego stylu i motywu, żeby obrazek wyglądał jak strona, z której go zrobiono.
function sharePalette() {
  const css = getComputedStyle(document.documentElement);
  const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const classic = document.documentElement.dataset.style === 'classic';
  return {
    classic,
    bg: read('--bg', '#0b0a09'),
    panel: classic ? read('--leather', '#3a2f24') : read('--win-1', '#201e1b'),
    panel2: classic ? read('--leather-2', '#2f261d') : read('--win-2', '#141311'),
    tile1: read('--tile-1', '#26241f'),
    tile2: read('--tile-2', '#171614'),
    maxTile: classic ? read('--tile-max-1', '#6b5420') : '#3a2e14',
    frameHi: classic ? read('--stone-hi', '#8a8070') : read('--frame-hi', '#b8935a'),
    frameLo: classic ? read('--stone-lo', '#2a251f') : read('--frame', '#5b4a32'),
    line: read('--line', '#3a352d'),
    title: classic ? read('--yellow', '#ffe14a') : read('--title', '#e8b85c'),
    gold: read('--gold', '#e8b84a'),
    ink: read('--ink', '#ece5d6'),
    muted: read('--muted', '#b8ad99'),
    positive: read('--positive', '#8fe05a'),
    negative: read('--negative', '#ff7f6b'),
    tied: read('--tied', '#8a7d66'),
    rival: read('--rival', '#8cc4ee'),
    heading: '"Cinzel Variable", Georgia, serif',
    body: getComputedStyle(document.body).fontFamily || 'sans-serif',
  };
}

const skillSprites = {};
function loadSkillSprite(classic) {
  const file = classic ? './skill-pixel.png' : './skill-painted.webp';
  skillSprites[file] ??= new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      if (!classic) return resolve(image);
      // Piksele powiększamy czterokrotnie bez wygładzania, żeby po zmniejszeniu do 32 px były równe.
      const canvas = document.createElement('canvas');
      canvas.width = image.width * 4;
      canvas.height = image.height * 4;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    image.onerror = () => { delete skillSprites[file]; resolve(null); };
    image.src = file;
  });
  return skillSprites[file];
}

async function shareAssets(palette) {
  await Promise.all([
    document.fonts?.load(`700 40px ${palette.heading}`),
    document.fonts?.load(`400 20px ${palette.body}`),
    document.fonts?.load(`700 20px ${palette.body}`),
  ].map(promise => Promise.resolve(promise).catch(() => {})));
  return { sprite: await loadSkillSprite(palette.classic) };
}

// Wspólne kawałki rysunku: tło okna z ramką, kafelek, tekst przycięty do szerokości.
const draw = {
  frame(ctx, p) {
    const { width, height } = shareSize;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);
    const fill = ctx.createLinearGradient(0, 0, 0, height);
    fill.addColorStop(0, p.panel);
    fill.addColorStop(1, p.panel2);
    ctx.fillStyle = fill;
    ctx.fillRect(10, 10, width - 20, height - 20);
    ctx.lineWidth = 4;
    ctx.strokeStyle = p.frameLo;
    ctx.strokeRect(12, 12, width - 24, height - 24);
    ctx.lineWidth = 2;
    ctx.strokeStyle = p.frameHi;
    ctx.strokeRect(18, 18, width - 36, height - 36);
    // Narożniki jak okucia okna w grze.
    ctx.fillStyle = p.frameHi;
    for (const [x, y] of [[14, 14], [width - 30, 14], [14, height - 30], [width - 30, height - 30]]) {
      ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = p.frameLo;
      ctx.fillRect(x + 4, y + 4, 8, 8);
      ctx.fillStyle = p.frameHi;
    }
  },
  tile(ctx, p, x, y, w, h, highlight = false) {
    const fill = ctx.createLinearGradient(0, y, 0, y + h);
    fill.addColorStop(0, highlight ? p.maxTile : p.tile1);
    fill.addColorStop(1, p.tile2);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = p.classic ? p.frameLo : p.line;
    ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
    if (highlight) {
      ctx.strokeStyle = p.gold;
      ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    }
  },
  text(ctx, text, x, y, { font, color, align = 'left', max, shadow = true } = {}) {
    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    let value = String(text);
    if (max) {
      while (value.length > 1 && ctx.measureText(value).width > max) value = value.slice(0, -2) + '…';
    }
    if (shadow) {
      ctx.fillStyle = '#000';
      ctx.fillText(value, x + 2, y + 2);
    }
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
  },
  icon(ctx, sprite, name, x, y, size) {
    const index = skillNames.indexOf(name);
    if (!sprite || index < 0) return;
    const cell = sprite.height;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sprite, index * cell, 0, cell, cell, x, y, size, size);
  },
  footer(ctx, p, link, note) {
    const { width, height } = shareSize;
    ctx.fillStyle = p.frameLo;
    ctx.fillRect(40, height - 70, width - 80, 1);
    draw.text(ctx, 'RS Helper', 44, height - 38, { font: `700 22px ${p.heading}`, color: p.title });
    draw.text(ctx, link.replace(/^https?:\/\/|#compare$/g, ''), width - 44, height - 38,
      { font: `400 18px ${p.body}`, color: p.muted, align: 'right', max: 640, shadow: false });
    if (note) draw.text(ctx, note, 190, height - 38, { font: `400 16px ${p.body}`, color: p.muted, max: 300, shadow: false });
  },
};

function skillLevelOf(name, levels) {
  return finite(levels[name]) ? levels[name] : null;
}

// Karta postaci: nick, poziom bojowy, ranga, cztery liczby i wszystkie umiejętności jak w zakładce z gry.
function profileShare(player, skills) {
  const { current, snapshot } = player;
  const name = snapshot.playerData.name;
  const link = shareUrl({ nick: name });
  return {
    title: `Karta postaci ${name}`,
    text: `${name} w RS Helper: total level ${finite(completeTotal(current.levels)) ? number.format(completeTotal(current.levels)) : '—'}.`,
    link,
    filename: `rs-helper-${nickKey(name).replace(/ /g, '_')}.png`,
    async paint(ctx, p) {
      const { sprite } = await shareAssets(p);
      // Rama obrazka jest z tego samego metalu co karta postaci.
      const metal = metalOn() ? metalFor(current.levels) : null;
      draw.frame(ctx, metal ? { ...p, frameHi: metal.hi, frameLo: metal.lo } : p);
      draw.text(ctx, 'KARTA POSTACI · RUNESCAPE 3', 48, 72, { font: `600 17px ${p.body}`, color: p.muted, shadow: false });
      ctx.save();
      ctx.font = `800 64px ${p.heading}`;
      const nameSize = Math.min(64, Math.floor(64 * 470 / Math.max(470, ctx.measureText(name).width)));
      ctx.restore();
      draw.text(ctx, name, 46, 140, { font: `800 ${nameSize}px ${p.heading}`, color: p.title, max: 500 });
      const badges = [];
      if (finite(current.combat)) badges.push(`Combat level ${number.format(current.combat)}`);
      const rank = current.hiscores?.overall?.rank;
      if (rank) badges.push(`Ranga #${number.format(rank)}`);
      draw.text(ctx, badges.join('   ·   '), 48, 182, { font: `700 22px ${p.body}`, color: p.ink, max: 500 });

      const total = completeTotal(current.levels);
      const maxed = skills.filter(hasCape).length;
      const qp = snapshot.playerData.qp;
      const stats = [
        ['Total level', finite(total) ? number.format(total) : '—'],
        ['Total XP', finite(current.total) ? formatXP(current.total) : '—'],
        ['Quest Points', Number.isFinite(qp) ? number.format(qp) : '—'],
        ['Skille 99+', `${maxed} / ${skills.length || 29}`],
      ];
      stats.forEach(([label, value], i) => {
        const x = 46 + (i % 2) * 254;
        const y = 216 + Math.floor(i / 2) * 136;
        draw.tile(ctx, p, x, y, 240, 120);
        draw.text(ctx, label, x + 18, y + 38, { font: `400 19px ${p.body}`, color: p.muted, shadow: false });
        draw.text(ctx, value, x + 18, y + 92, { font: `800 44px ${p.heading}`, color: p.ink });
      });

      // Zakładka statystyk: trzy kolumny w kolejności z gry.
      const order = gameSkillOrder.filter(skill => skillNames.includes(skill));
      const columns = 3, tileW = 196, tileH = 46, gap = 4;
      const left = shareSize.width - 46 - columns * tileW - (columns - 1) * gap;
      order.forEach((skill, i) => {
        const x = left + (i % columns) * (tileW + gap);
        const y = 52 + Math.floor(i / columns) * (tileH + gap);
        const level = skillLevelOf(skill, current.levels);
        const cape = level != null && level >= capeLevel;
        const max = level != null && level >= skillCap(skill);
        draw.tile(ctx, p, x, y, tileW, tileH, max);
        draw.icon(ctx, sprite, skill, x + 8, y + 7, 32);
        draw.text(ctx, level == null ? '—' : number.format(level), x + tileW - 12, y + 33,
          { font: `800 25px ${p.heading}`, color: cape ? p.gold : p.title, align: 'right' });
        const rankValue = current.ranks?.[skill];
        if (rankValue) draw.text(ctx, '#' + number.format(rankValue), x + 48, y + 30, { font: `400 15px ${p.body}`, color: p.muted, shadow: false, max: 80 });
      });
      draw.footer(ctx, p, link, `Odczyt ${shortDate.format(Date.parse(current.at))}${metal ? ` · Metal: ${metal.name}` : ''}`);
    },
  };
}

function ensureShareDialog() {
  if (shareDialog) return shareDialog;
  // To samo okno co karta skilla: „Wstecz” zdejmuje je, zamiast zmieniać gracza pod spodem.
  const sheet = createSheet('share-dialog', 'Zamknij udostępnianie');
  const { body } = sheet;
  sheet.dialog.classList.add('share-dialog');
  sheet.title.textContent = 'Udostępnij';
  const figure = element('figure', undefined, 'share-preview');
  const image = element('img');
  image.alt = '';
  image.width = shareSize.width;
  image.height = shareSize.height;
  const caption = element('figcaption', undefined, 'visually-hidden');
  figure.append(image, caption);
  const linkLabel = element('label', 'Link', 'share-link');
  const linkInput = element('input');
  linkInput.readOnly = true;
  linkInput.type = 'url';
  linkLabel.append(linkInput);
  const actions = element('div', undefined, 'share-actions');
  const copy = element('button', 'Kopiuj link');
  copy.type = 'button';
  const download = element('button', 'Pobierz obrazek');
  download.type = 'button';
  const copyImage = element('button', 'Kopiuj obrazek');
  copyImage.type = 'button';
  const native = element('button', 'Wyślij…');
  native.type = 'button';
  actions.append(copy, download, copyImage, native);
  const status = element('p', '', 'share-status');
  status.setAttribute('role', 'status');
  body.append(figure, linkLabel, actions, status);
  linkInput.addEventListener('focus', () => linkInput.select());
  shareDialog = { sheet, image, caption, linkInput, copy, download, copyImage, native, status };
  return shareDialog;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function openShare(share) {
  const ui = ensureShareDialog();
  const job = ++shareJob;
  ui.status.textContent = 'Rysuję obrazek…';
  ui.linkInput.value = share.link;
  ui.caption.textContent = share.title;
  ui.image.alt = share.title;
  if (ui.image.src) URL.revokeObjectURL(ui.image.src);
  ui.image.removeAttribute('src');
  openSheet(ui.sheet);
  // Na niskim ekranie fokus na przycisku nie może przewinąć podglądu poza widok.
  ui.copy.focus({ preventScroll: true });
  ui.sheet.body.scrollTop = 0;
  let blob = null;
  ui.copy.onclick = async () => {
    const done = await copyText(share.link);
    if (!done) ui.linkInput.select();
    ui.status.textContent = done ? 'Link skopiowany. Wklej go na forum albo w czacie klanu.' : 'Zaznaczyłem link, skopiuj go ręcznie.';
  };
  ui.copyImage.hidden = !(window.ClipboardItem && navigator.clipboard?.write);
  ui.copyImage.onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      ui.status.textContent = 'Obrazek skopiowany.';
    } catch {
      ui.status.textContent = 'Przeglądarka nie pozwoliła skopiować obrazka. Pobierz go przyciskiem obok.';
    }
  };
  ui.native.hidden = !navigator.share;
  ui.native.onclick = async () => {
    const file = blob && new File([blob], share.filename, { type: 'image/png' });
    const data = { title: share.title, text: share.text, url: share.link };
    if (file && navigator.canShare?.({ files: [file] })) data.files = [file];
    try { await navigator.share(data); } catch { /* Zamknięte okno udostępniania to nie błąd. */ }
  };
  ui.download.onclick = () => {
    if (!ui.image.src) return;
    const save = element('a');
    save.href = ui.image.src;
    save.download = share.filename;
    document.body.append(save);
    save.click();
    save.remove();
    ui.status.textContent = `Zapisano ${share.filename}.`;
  };
  for (const button of [ui.download, ui.copyImage, ui.native]) button.disabled = true;
  try {
    const canvas = element('canvas');
    canvas.width = shareSize.width;
    canvas.height = shareSize.height;
    await share.paint(canvas.getContext('2d'), sharePalette());
    blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (job !== shareJob) return;
    if (!blob) throw new Error('empty');
    const url = URL.createObjectURL(blob);
    ui.image.src = url;
    for (const button of [ui.download, ui.copyImage, ui.native]) button.disabled = false;
    ui.status.textContent = 'Gotowe. Obrazek ma barwy stylu, który teraz oglądasz.';
  } catch {
    if (job === shareJob) ui.status.textContent = 'Nie udało się narysować obrazka. Link nadal działa.';
  }
}
