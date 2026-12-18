'use strict';
const $ = selector => document.querySelector(selector);
const options = [...document.querySelectorAll('.choices button')];
const target = button => document.getElementById(button.getAttribute('aria-controls'));

function pickExample(selected) {
  options.forEach(button => {
    const active = selected === button;
    button.setAttribute('aria-pressed', String(active));
    target(button).hidden = !active;
  });
}
options.forEach(button => button.addEventListener('click', () => {
  if (location.hash === '#return-text' || location.hash === '#proof-text') {
    history.replaceState(null, '', '#examples');
  }
  pickExample(button);
  queueNav();
}));
function followReference() {
  const source = document.getElementById(location.hash.slice(1));
  if (!source?.classList.contains('document')) return;
  const selected = options.find(button => target(button).contains(source));
  if (selected) pickExample(selected);
}
followReference();
window.addEventListener('hashchange', followReference);

const controls = [...document.querySelectorAll('.steps button')];
const views = [['trace','检索过程'],['sources','原文引用'],['assistant','问答工作台'],['evaluation','评测工作台']];
const preview = $('.preview');
const screenshot = $('#screen');
const caption = $('figcaption span');
const full = $('#full');
const dialog = $('dialog');
let current = 0;

function show(index, collapse = false) {
  current = (index + views.length) % views.length;
  controls.forEach((button, i) => {
    const expanded = i === current && !collapse;
    button.setAttribute('aria-expanded', String(expanded));
    target(button).hidden = !expanded;
  });
  const [id, title] = views[current];
  screenshot.src = 'assets/wy-' + id + '.png';
  preview.href = screenshot.src;
  screenshot.alt = title;
  preview.setAttribute('aria-label', '放大' + title + '截图');
  caption.textContent = '本地版 · ' + title;
  queueNav();
}
controls.forEach((button, i) => button.addEventListener('click', () => {
  show(i, !target(button).hidden);
  if (button.getBoundingClientRect().top < $('header').offsetHeight)
    button.scrollIntoView({block:'start'});
}));
document.querySelectorAll('.pager button').forEach((button, i) => {
  button.addEventListener('click', () => show(current + (i === 0 ? -1 : 1)));
});
preview.addEventListener('click', event => {
  if (!dialog.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  full.src = screenshot.src;
  full.alt = screenshot.alt;
  dialog.showModal();
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

const links = [...document.querySelectorAll('nav a')];
const sections = links.map(a => $(a.hash));
let queued = false;
function syncNav() {
  const atBottom = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 1;
  const line = $('header').offsetHeight + Math.min(innerHeight * .3, 185);
  const active = atBottom ? sections.length - 1 : sections.reduce((found, section, i) =>
    section.getBoundingClientRect().top < line ? i : found, 0);
  links.forEach((link, i) => {
    if (i === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  queued = false;
}
function queueNav() {
  if (!queued) requestAnimationFrame(syncNav);
  queued = true;
}
window.addEventListener('scroll', queueNav, {passive:true});
window.addEventListener('resize', queueNav);
window.addEventListener('load', queueNav);
syncNav();
