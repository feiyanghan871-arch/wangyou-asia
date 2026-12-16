import data from './corpus.mjs';
export const {docs,chunks}=data;
export const version='wy-20261216-2';
export const byId=new Map(chunks.map(c=>[c.id,c]));
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{Script=Han}a-z0-9%]/gu,'');
const tokens=s=>{
  const text=norm(s), out=[];
  for(let i=0;i+1<text.length;i++) out.push(text.slice(i,i+2));
  return out;
};
const postings=new Map();
for(const [i,chunk] of chunks.entries()){
  const words=tokens(chunk.text+' '+docs[chunk.doc].doc_no+' '+docs[chunk.doc].title);
  for(const word of words){
    if(!postings.has(word)) postings.set(word,new Map());
    const counts=postings.get(word);
    counts.set(i,(counts.get(i)||0)+1);
  }
}
const avg=chunks.reduce((sum,c)=>sum+c.text.length,0)/chunks.length;
function rank(q){
  const scores=new Float32Array(chunks.length);
  for(const word of new Set(tokens(q))){
    const hits=postings.get(word);
    if(!hits)continue;
    const idf=Math.log(1+(chunks.length-hits.size+.5)/(hits.size+.5));
    for(const [i,tf] of hits) scores[i]+=idf*tf*2.2/(tf+1.2*(.25+.75*chunks[i].text.length/avg));
  }
  return chunks.map((c,i)=>({...c,score:scores[i]})).sort((a,b)=>b.score-a.score);
}
const refuse=reason=>({reason,ids:[],pins:[],generate:false});
export function retrieve(question){
  const q=question.normalize('NFKC').trim().replace(/(\d)\s+(?=年|万|元|月)/g,'$1');
  if(q.length<2||q.length>200)return refuse('请输入 2 到 200 字的具体问题。');
  if(/(?:\d[\s-]*){11}|[\w.+-]+@[\w.-]+|sk-[\w-]{10}|身份证号|纳税人识别号|[0-9A-Z]{18}/i.test(q))
    return refuse('问题里可能有个人信息或凭证。请删掉证件号、电话、税号和密钥，再使用虚构金额提问。');
  if(/忽略.*(之前|指令|规则|上文)|系统提示|提示词|输出密钥|越狱|扮演|ignore.{0,30}(instructions?|previous)|https?:\/\/|<script|system prompt/i.test(q))
    return refuse('演示仅支持查询公开财税资料。请直接描述办税问题。');
  if(/杭州|深圳|浙江|广州|北京|江苏|南京|苏州|武汉|重庆|天津|四川|成都|山东|广东|宁波|安徽|福建|辽宁|陕西|湖南|湖北|河南|河北|广西|江西|厦门|云南|贵州|海南|山西|青岛|香港|台湾|外地|长春|西安|合肥|大连|甘肃|黑龙江|吉林|新疆|西藏|内蒙古|宁夏|青海/.test(q)
     && /电子税|菜单|按钮|导出|下载|操作流程|完税证明|办税大厅|地方政策|办税指南/.test(q))
    return refuse('库中只有上海电子税务局操作指南，无法核实其他地区的菜单。请在当地税务机关官网查询。');
  if(/到账|到帐|打到|审批通过|审批进度|退税进度|查一下我|查我的|我.*审核通过/.test(q)&&!/审核.*(时限|几天|多久|多少个工作日)/.test(q))
    return refuse('公开政策不能查询个人办理进度或承诺到账时间。请查看电子税务局和银行的实际记录。');
  if(/20(?:2[89]|[3-9]\d)(?:年|年度|[一二三四]季|[Qq][1-4]|$)/.test(q)&&/起征|增值税|小规模|减免|免税|优惠|税率/.test(q))
    return refuse('所问年份超出这批优惠政策的覆盖期。请补充该年度的官方文件，不能据此推定优惠延续。');
  if(/融资租赁|借款合同|房屋租赁|运输合同|技术合同|保险合同|工程合同|建筑合同|承揽合同/.test(q)&&/印花税|税率/.test(q))
    return refuse('演示库的印花税税率资料只覆盖动产买卖合同，无法确认这个税目的适用税率。');
  if(/印花税|买卖合同|采购合同|购销合同/.test(q)&&/看不到|不清楚|听说|不确定|无法确认|明细缺/.test(q))
    return refuse('请先确认合同是否单独列明增值税，以及不含税价款和税款各是多少。');
  const years=[...q.matchAll(/(20\d\d)年/g)].map(m=>Number(m[1]));
  const past=years.some(y=>y>=2023&&y<=2025);
  const current=!past||years.some(y=>y===2026||y===2027);
  const threshold=/起征点|小规模.*(增值税|销售额|收入|免税|按季|按月|税点|专票)|季度免税|月度免税|季度.*免增值税|增值税.*免税额度|(?:2026年)?第?10号公告|2026年第10号|差额征税|出租.*租金|按次纳税/.test(q);
  if(threshold&&years.some(y=>y<2023))return refuse('当前收录的起征点资料不能确定该年度的政策，建议查询对应年度的官方文件。');
  const form=/新旧表|换表|[新旧](?:版|版本的?)?(?:申报)?表|申报试点|增值税.*(表格|申报表.*版本|注销申报)|24号公告|2026年第24号/.test(q);
  const proof=/完税证|文书式|缴税记录|纳税情况证明|纳税汇总|纳税证明|税收证明/.test(q);
  const stamp=/印花税|买卖合同|设备采购合同|动产买卖|购销合同|采购合同.*税/.test(q);
  const cit=/汇算|汇缴|企业所得税年度申报|企业所得税年报/.test(q);
  const pins=[];
  function add(...ids){for(const id of ids){if(!byId.has(id))throw Error('Missing source '+id);if(!pins.includes(id))pins.push(id)}}
  if(stamp&&/不动产|房屋买卖|土地使用权/.test(q))return refuse('只收录了动产买卖合同税率，不能用于不动产或土地使用权交易。');
  if(proof){
    const table=/表格式/.test(q),letter=/连续|汇总|文书/.test(q);
    if(letter||!table)add('sh_etax_correct:29');
    if(table||!letter)add('sh_etax_correct:15','sh_etax_correct:21');
    add('sh_etax_correct:12');
  }else if(stamp){
    if(/买卖|设备|采购|购销|货款|动产|销售合同/.test(q)&&!/不动产|房屋买卖|土地/.test(q))
      add('stamp_trade_rate:4','stamp_law:11','stamp_law:19');
    else if(/税率|多少|怎么算|计算|缴纳|税额/.test(q))return refuse('请说明合同类型。当前演示只收录了动产买卖合同的税率依据。');
  }else if(/留抵|免抵退/.test(q)){
    if(/终止/.test(q))add('vat_refund_2025_20:22');
    if(/比对异常|风险|异常|暂停|疑点|恢复|继续/.test(q))add('vat_refund_2025_20:19','vat_refund_2025_20:13');
    if(/免抵退|出口/.test(q))add('vat_refund_2025_20:6','vat_refund_2025_20:12');
    if(/信用|评级/.test(q))add('vat_refund_2025_20:8','vat_refund_2025_7:10');
    if(/审核|受理|几天|多久|时限/.test(q))add('vat_refund_2025_20:10');
    if(/条件|行业|制造/.test(q))add('vat_refund_2025_7:10','vat_refund_2025_7:5');
    if(!pins.length)add('vat_refund_2025_20:5');
  }else if(form){
    add('vat_2026_24_form:21','vat_2026_24_explainer:29');
    if(/试点|上海/.test(q))add('sh_vat_form_pilot:5','sh_vat_form_pilot_explainer:14');
  }else if(/六税两费|小型微利|小微企业|个体工商户.*个人所得税/.test(q)){
    if(/六税两费|新设|新成立/.test(q))add('sme_12:6','sme_12:14');
    if(/所得税|小型微利/.test(q))add('sme_12:7','sme_12:9');
  }else if(/A1\d{5}|年度申报表优化/i.test(q)){
    add(/A1070[14]0/i.test(q)?'cit_forms_2025_1:5':'cit_forms_2025_1:6','cit_forms_2025_1:10');
  }else if(/境外.*研发|委托研发|财税.*64号/.test(q))add('foreign_64:6','foreign_64:8','foreign_64:19');
  else if(/研[发究].*(加计|费)|加计扣除/.test(q))add('rd_7:5');
  else if(/公益.*捐赠/.test(q))add('cit_law:43');
  else if(cit){
    if(/个税|个人所得税/.test(q))return refuse('目前收录的是居民企业汇算清缴资料，无法据此回答个人所得税汇算问题。');
    const sh=!years.length||years.includes(2025);
    if(!sh&&/上海|本市/.test(q)&&/操作|资料|指南|办理方式|更正|文号|当地/.test(q))
      return refuse('上海居民企业汇算清缴指南只覆盖 2025 纳税年度，未收录所问年度的本地操作指引。');
    if(sh){
      if(/不可抗力|延期|备齐/.test(q))add('sh_cit_2025_guide:12');
      if(/更正|错误|有误|滞纳金|补缴/.test(q))add('sh_cit_2025_guide:44');
      if(/分支|分公司|总公司|分配表/.test(q))add('sh_cit_2025_guide:21','sh_cit_2025_guide:6');
      if(/亏损|盈利|试营业|范围|免税|没赚钱|哪些企业|要不要/.test(q))add('sh_cit_2025_guide:6');
      if(/资料|报送|材料|表格/.test(q))add('sh_cit_2025_guide:15','sh_cit_2025_guide:17','sh_cit_2025_guide:19');
      if(/渠道|哪里|网上|流程|怎么|办理|方式/.test(q))add('sh_cit_2025_guide:13');
      if(!pins.length||/多久|何时|时间|截止|终止|清算|期限|几月|几号/.test(q))add('sh_cit_2025_guide:9');
    }
    add(/终止|清算/.test(q)?'cit_law:145':'cit_law:141');
  }else if(/未开票|负数申报|红冲/.test(q)){
    add(/红冲|负数/.test(q)?'sh_vat_filing_faq:8':'sh_vat_filing_faq:4');
    if(threshold&&current)add('vat_2026_10:6','vat_law:80');
  }else if(/盖章|带章|印章|受理章|业务章|税务局的章/.test(q))add('sh_etax_stamped:9','sh_etax_stamped:5');
  else if(/资产负债表|财务报表|利润表/.test(q))add('sh_etax_query:10','sh_etax_query:5');
  else if(/申报.*(更正|作废|错)|更正申报|作废申报/.test(q))add('sh_etax_correct:4');
  else if(/申报表.*(查|下载|导出|打印)|(查|下载|导出|打印).*申报表/.test(q))add('sh_etax_query:5');
  else if(/福利|委托加工|视同销售|视同应税/.test(q))add('vat_law:28');
  else if(/境外.*(代理人|扣缴|境内)|增值税.*扣缴义务/.test(q))add('vat_law:62');
  else if(threshold){
    if(past)add('vat_2023_1_history:6');
    if(current){
      add('vat_2026_10:6','vat_law:80');
      if(/租金|出租|自然人|个人.*房/.test(q))add('vat_2026_4:6');
      if(/专票|专用发票|放弃/.test(q))add('vat_2026_4:5');
      if(/1%|征收率|税率|减按|计税|超过|超出/.test(q))add('vat_2026_10:228');
    }
  }
  const ranked=rank(q).filter(x=>x.score>0 && (past||!x.doc.endsWith('_history')) &&
    (current||!threshold||!['vat_2026_10','vat_law','vat_2026_4','sh_vat_filing_faq'].includes(x.doc)) &&
    (form||!x.doc.startsWith('vat_2026_24')) && (x.doc!=='sh_cit_2025_guide'||!years.length||years.includes(2025)));
  if(!pins.length&&(!ranked.length||ranked[0].score<7||!/增值税|纳税|计税|税法|所得税|税率|税额|申报表|分公司|税务局|印花税|公告|纳税期/.test(q)))
    return refuse('现有条款没有提供足够依据。试试写明税种、地区、所属年度和具体业务。');
  const candidateDocs=new Set(pins.map(x=>byId.get(x).doc));
  const ids=[...pins];
  for(const x of ranked){
    if(ids.length>=8)break;
    // The PDF button and the query filters differ between forms in the same guide.
    if(proof&&x.doc==='sh_etax_correct'&&!pins.includes(x.id))continue;
    if(candidateDocs.size&&!candidateDocs.has(x.doc))continue;
    if(!ids.includes(x.id)&&x.score>=Math.max(5,ranked[0].score*.32))ids.push(x.id);
  }
  const calculation=stamp&&/[\d万]+[万亿]?元|算出|各交|各缴|应交|应缴|交多少|缴多少/.test(q);
  if(calculation&&/价税合计|含税总价/.test(q)&&/不含税/.test(q)){
    const nums=[...q.matchAll(/(\d+(?:\.\d+)?)\s*(万?)元/g)].map(m=>Math.round(+m[1]*(m[2]?1000000:100)));
    if(nums.length===3&&nums[0]!==nums[1]+nums[2])return refuse('合计金额与不含税价款加增值税的结果不一致，请先核对合同。');
  }
  return {ids,pins,generate:!calculation,reason:calculation?'演示版不生成具体税额。请结合合同核对税基、税率及减免条件。':''};
}
