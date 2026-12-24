'use strict';

// Okno na wierzchu strony (karta skilla, karta questa, Gablota). Na telefonie wysuwa się od dołu.
// Zamyka je przycisk, Esc, dotknięcie tła i „Wstecz”: otwarte okno ma własny wpis w historii przeglądarki,
// więc „Wstecz” zdejmuje okno, a nie profil.
let currentSheet = null;

function createSheet(id, closeLabel) {
  const dialog = element('dialog', undefined, 'sheet');
  dialog.id = id;
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  const head = element('div', undefined, 'sheet-head');
  const title = element('h2');
  title.id = `${id}-title`;
  const close = element('button', '×', 'sheet-close');
  close.type = 'button';
  close.setAttribute('aria-label', closeLabel);
  head.append(title, close);
  const body = element('div', undefined, 'sheet-body');
  dialog.append(head, body);
  document.body.append(dialog);
  const sheet = { dialog, title, body, popped: false, after: null, opener: null, onClose: null };
  close.addEventListener('click', () => closeSheet());
  dialog.addEventListener('click', event => { if (event.target === dialog) closeSheet(); });
  dialog.addEventListener('close', () => {
    sheet.onClose?.();
    if (currentSheet !== sheet) return;
    if (sheet.popped) finishSheet();
    else window.history.back();
  });
  return sheet;
}

function openSheet(sheet) {
  if (currentSheet === sheet) return;
  if (currentSheet) {
    closeSheet(() => openSheet(sheet));
    return;
  }
  sheet.popped = false;
  sheet.after = null;
  sheet.opener = document.activeElement;
  currentSheet = sheet;
  growSheet(sheet, () => {
    window.history.pushState({ sheet: sheet.dialog.id }, '');
    sheet.dialog.showModal();
    sheet.body.scrollTop = 0;
  });
}

// after wykonuje się, gdy okna i jego wpisu w historii już nie ma, np. przewinięcie do Wyprawy.
function closeSheet(after = null) {
  if (!currentSheet) {
    after?.();
    return;
  }
  const { dialog } = currentSheet;
  currentSheet.after = after;
  // Gdy po zamknięciu coś jeszcze się dzieje, np. przewinięcie do Wyprawy, okno znika od razu.
  if (after) dialog.close();
  else shrinkSheet(currentSheet, () => dialog.close());
}

function finishSheet() {
  const { after, opener } = currentSheet;
  currentSheet = null;
  // Przeglądarka po „Wstecz” sama przywraca przewinięcie, więc własny ruch zaczynamy chwilę później.
  if (after) setTimeout(after, 30);
  // Powrót w historii potrafi zgubić fokus, więc klawiatura wraca na przycisk, który otworzył okno.
  else setTimeout(() => {
    if (!currentSheet && document.activeElement === document.body) opener?.focus({ preventScroll: true });
  }, 30);
}

window.addEventListener('popstate', event => {
  if (!currentSheet) return;
  event.stopImmediatePropagation();
  if (currentSheet.dialog.open) {
    currentSheet.popped = true;
    currentSheet.dialog.close();
  } else finishSheet();
});
