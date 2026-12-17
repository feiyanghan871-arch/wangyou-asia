'use strict';
const byId = id => document.getElementById(id);
function bindToggle(key, callback) {
  const group = [...document.querySelectorAll('[data-' + key + ']')];
  group.forEach(button => button.addEventListener('click', () => {
    for (const option of group) option.setAttribute('aria-pressed', String(option === button));
    callback(button.dataset[key]);
  }));
}
byId('screens').addEventListener('click', event => {
  const gallery = byId('shots');
  gallery.hidden = !gallery.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!gallery.hidden));
  event.currentTarget.firstChild.nodeValue = gallery.hidden ? '展开项目截图' : '收起项目截图';
  if (!gallery.hidden) gallery.scrollIntoView({block: 'nearest'});
});
const images = {
  assistant: '智能问答与查原文共用一个输入框',
  trace: '计算依据和检索耗时按轮次展示',
  sources: '在回答旁核对文号、日期和原文片段',
  evaluation: '并排对照首测漏引和修复结果',
  mobile: '在小屏幕上选择知识库和示例问题'
};
bindToggle('image', key => {
  const path = 'assets/wy-' + key + '.png';
  byId('preview').src = path;
  byId('preview').alt = byId('caption').textContent = images[key];
  byId('enlarge').href = path;
});
const dialog = byId('viewer');
byId('enlarge').addEventListener('click', e => {
  if (!dialog.showModal || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  byId('full').src = byId('preview').src;
  byId('full').alt = byId('preview').alt;
  dialog.showModal();
});
byId('close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

const stages = [
  {
    title: '下载答对了，查询条件漏了',
    detail: '重排后，下载步骤排第 2，查询步骤排第 5。组装上下文时，系统漏掉了查询步骤，模型只答出了下载方法。',
    lookup: '未传入模型', cited: 1, passed: 17
  },
  {
    title: '引用齐了，回答仍不完整',
    detail: '查询步骤升到第 3 名，正文也引用了它。但这段话没带小节标题，模型无法确认它是否适用于文书式证明。',
    lookup: '适用范围不明', cited: 2, passed: 17
  },
  {
    title: '补回标题，两问都答对了',
    detail: '我在同一文档中向前找回“开具完税证明（文书式）”标题，附在两个步骤上。排名没变，模型确认了可以按缴款时间查。',
    lookup: '回答正确', cited: 2, passed: 18
  }
];
bindToggle('step', key => {
  const {title, detail, lookup, cited, passed} = stages[Number(key)];
  byId('debug').dataset.round = key;
  byId('lookup-result').textContent = lookup;
  byId('lookup-icon').setAttribute('href', passed === 18 ? '#check' : '#warning');
  byId('stageTitle').textContent = title;
  byId('detail').textContent = detail;
  byId('cited').textContent = cited;
  byId('passed').textContent = passed;
  byId('verdict').textContent = passed === 18 ? '全部通过' : '部分通过';
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && Element.prototype.animate) {
    const reveal = [{opacity: .48, transform: 'translateY(4px)'}, {opacity: 1, transform: 'translateY(0)'}];
    byId('report').animate(reveal, {duration: 270, easing: 'ease-out'});
    document.querySelector('.lookup').animate(reveal, {duration: 270, easing: 'ease-out'});
  }
});
const answers = byId('answers');
byId('compare').addEventListener('click', () => answers.showModal());
answers.addEventListener('click', event => {
  if (event.target !== answers) return;
  const box = answers.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom) answers.close();
});

// The header follows the section currently visible, even after a deep link or back navigation.
const header = document.querySelector('.masthead');
const links = [...header.querySelectorAll('nav a')];
const sections = links.map(link => document.querySelector(link.hash));
let scheduled = false;
function updateNav() {
  scheduled = false;
  const edge = header.offsetHeight;
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const current = atEnd ? byId('debug') : sections.filter(section => section.getBoundingClientRect().top <= edge + 65).pop();
  const bounds = byId('debug').getBoundingClientRect();
  header.classList.toggle('dark', (atEnd || bounds.top <= edge + 1) && bounds.bottom > edge + 1);
  links.forEach(link => {
    if (current && link.hash === '#' + current.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
function requestNavUpdate() {
  if (!scheduled) requestAnimationFrame(updateNav);
  scheduled = true;
}
window.addEventListener('scroll', requestNavUpdate, {passive: true});
window.addEventListener('resize', requestNavUpdate);
window.addEventListener('pageshow', requestNavUpdate);
window.addEventListener('load', () => {
  updateNav();
  document.documentElement.classList.add('loaded');
});
updateNav();

// This copy keeps the chart functional when opened directly from a local disk.
const arms = [{"name":"关键词","p95":1158.7,"recall20":0.672619,"before5":0.529762,"after5":0.654762,"rr5":0.779762},{"name":"向量","p95":1166,"recall20":0.744048,"before5":0.639881,"after5":0.675595,"rr5":0.769048},{"name":"混合 RRF","p95":1267.9,"recall20":0.723214,"before5":0.610119,"after5":0.675595,"rr5":0.791667},{"name":"混合 RRF + 条款","p95":1334.5,"recall20":1,"before5":0.982143,"after5":1,"rr5":0.904762}];
const notes = {
  after5: byId('metricText').textContent,
  rr5: '前五条结果中，第一条相关依据出现得越早，MRR 越高。取倒数后求均值，未命中记零。该指标无法反映是否找齐全部依据。',
  p95: '这里统计检索接口耗时的第 95 百分位，越短越好。加入条款规则的这组约为 1.33 秒。样本量小，未计入 DeepSeek 生成时间。'
};
function chart(key) {
  const max = key === 'p95' ? 1500 : 1;
  document.querySelectorAll('.bars > div').forEach((line,i) => {
    const value = arms[i][key];
    line.querySelector('b').style.width = (100*value/max) + '%';
    line.querySelector('strong').textContent = key === 'rr5' ? value.toFixed(3)
      : key === 'p95' ? (value/1000).toFixed(2) + ' s' : (100*value).toFixed(1) + '%';
  });
  byId('metricText').textContent = notes[key];
}
chart('after5');
bindToggle('metric',chart);
