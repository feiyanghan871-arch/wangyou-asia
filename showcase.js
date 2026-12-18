'use strict';
const tabs = [...document.querySelectorAll('[data-view]')];
const preview = document.querySelector('.preview');
const screenImage = document.getElementById('screen');
const note = document.querySelector('figcaption span');
const dialog = document.querySelector('dialog');
const full = document.getElementById('full');

function selectView(tab) {
  for (const option of tabs) option.setAttribute('aria-pressed', String(option === tab));
  preview.href = 'assets/wy-' + tab.dataset.view + '.png';
  screenImage.src = preview.href;
  screenImage.alt = tab.textContent;
  note.textContent = tab.dataset.note;
  preview.setAttribute('aria-label', '放大' + screenImage.alt);
  if (dialog.open) updateFullView();
}

function updateFullView() {
  full.src = screenImage.src;
  full.alt = screenImage.alt;
  dialog.setAttribute('aria-label', '本地版预览 · ' + full.alt);
}

function switchView(event) {
  if (event.altKey || event.metaKey || event.ctrlKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
  const index = tabs.findIndex(tab => tab.getAttribute('aria-pressed') === 'true');
  const step = event.key === 'ArrowRight' ? 1 : -1;
  const tab = tabs[(index + step + tabs.length) % tabs.length];
  event.preventDefault();
  selectView(tab);
  if (!dialog.open) tab.focus();
}

for (const tab of tabs) tab.addEventListener('click', () => selectView(tab));
document.querySelector('.tabs').addEventListener('keydown', switchView);
dialog.addEventListener('keydown', switchView);

function openPreview() {
  if (!dialog.showModal) {
    location.assign(preview.href);
    return;
  }
  updateFullView();
  dialog.showModal();
}
document.querySelector('.expand').addEventListener('click', openPreview);
preview.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  openPreview();
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
