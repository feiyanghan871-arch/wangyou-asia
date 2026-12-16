'use strict';
const byId = id => document.getElementById(id);
function bindToggle(key, callback) {
  const group = [...document.querySelectorAll('[data-' + key + ']')];
  group.forEach(button => button.addEventListener('click', () => {
    for (const option of group) option.setAttribute('aria-pressed', String(option === button));
    callback(button.dataset[key]);
  }));
}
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
const dialog = document.querySelector('dialog');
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
  ['下载答对了，查询条件漏了', '模型只看到了下载步骤。它给出了 PDF 下载入口，却说无法确认能否按缴款时间查询。', 1, 17],
  ['两条都引用了，仍然答不全', '补回第一步后，正文引用了两条依据。但缺少小节标题，模型仍然无法判断查询步骤是否属于文书式证明。', 2, 17],
  ['恢复小节标题，两问都答对了', '我在同一文档的连续片段里向前找回“文书式”标题。再次测试时，回答同时说明了查询条件与 PDF 下载入口。', 2, 18]
];
bindToggle('step', key => {
  const [title, detail, cited, passed] = stages[Number(key)];
  byId('stageTitle').textContent = title;
  byId('detail').textContent = detail;
  byId('cited').textContent = cited + ' / 2';
  byId('passed').textContent = passed + ' / 18';
  byId('verdict').textContent = passed === 18 ? '通过' : '部分通过';
  byId('verdict').classList.toggle('partial', passed !== 18);
});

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
