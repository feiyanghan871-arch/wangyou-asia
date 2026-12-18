'use strict';
const tabs = document.querySelectorAll('[data-view]');
const preview = document.querySelector('.preview');
const screenImage = document.getElementById('screen');
const note = document.querySelector('figcaption span');
const dialog = document.querySelector('dialog');
const full = document.getElementById('full');

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    for (const option of tabs) option.setAttribute('aria-pressed', String(option === tab));
    const src = 'assets/wy-' + tab.dataset.view + '.png';
    preview.href = src;
    screenImage.src = src;
    screenImage.alt = tab.textContent;
    note.textContent = tab.dataset.note;
    preview.setAttribute('aria-label', '放大' + screenImage.alt);
  });
}
preview.addEventListener('click', event => {
  if (!dialog.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  full.src = screenImage.src;
  full.alt = screenImage.alt;
  dialog.showModal();
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
