# 忘忧知策 · AI 财税知识库

[项目首页](https://wangyou.asia/)　·　[打开问答](https://wangyou.asia/qa/)　·　[逐题复核](https://wangyou.asia/qa/#/dashboard)　·　[项目简介 PDF](https://wangyou.asia/assets/wangyou-zhice.pdf)

[合同试算示例](https://wangyou.asia/details.html#case)

我基于现有多租户 RAG 框架，改造了条款检索、上下文组装、引用核对与拒答。这里公开的是可访问的前端、两份最小可运行的 Python 示例与测试。完整服务端和本机数据保留在私有仓库。

## 一分钟复现

[下载示例 ZIP](https://wangyou.asia/assets/wangyou-examples.zip)，解压后在根目录执行以下命令。使用 Python 3.8 或以上版本，无需密钥、联网或第三方依赖。

```sh
python -B agent/agent.py
python -B agent/test_agent.py -v
python -B repro/check.py
python -B repro/test_check.py -v
```

| 想验证什么 | 从哪里看 | 预期结果 |
| --- | --- | --- |
| 如果模型跳过检查、重复请求或试图修改金额呢？ | [工具调用实现](agent/agent.py) 和 [异常测试](agent/test_agent.py) | 模型只选择工具与查询主题。执行器校验工具、参数与前置条件，限制五轮调用。 |
| 加条款规则值不值得？ | [复算代码](repro/check.py) 和 [匿名记录](repro/runs.json) | 同一批 28 道已知题，14 题证据更全，平均覆盖率 @5 从 67.6% 到 100%，检索 P95 多 66.6 ms。 |
| 为什么两条都引用了还漏答？ | [文书式完税证明复盘](https://wangyou.asia/details.html#debug) | 在同文档内找回小节标题，查询和下载步骤才能同时对应到文书式证明。 |

- [Agent 示例](agent/README.md)默认模拟模型选工具，实际执行金额核对、快照查询与整数计算。可选的 DeepSeek 模式需在本机配置，按量计费。
- [指标复算](repro/README.md)比较 112 条历史检索记录。评测题已参与调优，不能用来估计新问题的回答准确率。
- 技术演示页运行浏览器检索和规则计算。公开问答使用独立的云端检索、重排和生成服务，模型异常时回到浏览器原文查询。只有公开资料与虚构示例适合演示，请勿输入个人或真实合同信息。
