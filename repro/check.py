"""Recompute the portfolio's retrieval metrics from paired, anonymous runs."""

import json
import math
from pathlib import Path
from statistics import mean

HERE = Path(__file__).resolve().parent
NAMES = {"bm25": "关键词", "vector": "向量", "rrf": "混合 RRF", "rrf_rules": "混合 RRF + 条款"}
SCORES = ("recall20", "before5", "after5", "rr5")
EXPECTED_IDS = set(range(1, 29))


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def index_rows(rows):
    """Join by case ID, never by file order. Reject incomplete runs."""
    if not isinstance(rows, list):
        raise ValueError("每组应由逐题记录组成")
    indexed = {}
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"id", "ms", *SCORES}:
            raise ValueError("逐题字段不完整或含额外字段")
        key = row["id"]
        if type(key) is not int or key not in EXPECTED_IDS or key in indexed:
            raise ValueError(f"无效或重复题号 {key}")
        for name in ("ms", *SCORES):
            value = row[name]
            if type(value) not in (int, float) or not math.isfinite(value):
                raise ValueError(f"第 {key} 题 {name} 必须是有限数值")
        if row["ms"] <= 0 or not all(0 <= row[name] <= 1 for name in SCORES):
            raise ValueError(f"第 {key} 题耗时或分数越界")
        if max(row["before5"], row["after5"]) > row["recall20"]:
            raise ValueError(f"第 {key} 题前五覆盖超过候选集覆盖")
        if row["rr5"] not in (0, 1, 1/2, 1/3, 1/4, 1/5) or bool(row["rr5"]) != bool(row["after5"]):
            raise ValueError(f"第 {key} 题首个命中名次与覆盖不符")
        indexed[key] = row
    if indexed.keys() != EXPECTED_IDS:
        raise ValueError(f"缺少题号 {sorted(EXPECTED_IDS - indexed.keys())}")
    return indexed


def summarize(rows):
    # Nearest rank, no interpolation. For n=28, p95 is the 27th observation.
    times = sorted(row["ms"] for row in rows)
    rank = math.ceil(0.95 * len(times))
    metrics = {name: round(mean(row[name] for row in rows), 6) for name in SCORES}
    return dict(metrics, p95=times[rank - 1])


def compare(runs):
    if not isinstance(runs, dict) or runs.keys() != NAMES.keys():
        raise ValueError("必须包含四组检索方案")
    paired = {key: index_rows(runs[key]) for key in NAMES}
    metrics = {key: summarize(group.values()) for key, group in paired.items()}
    gains = [paired["rrf_rules"][i]["after5"] - paired["rrf"][i]["after5"] for i in EXPECTED_IDS]
    changes = {
        "better": sum(x > 0 for x in gains),
        "same": sum(x == 0 for x in gains),
        "worse": sum(x < 0 for x in gains),
        "points": round(100 * mean(gains), 2),
        "p95_ms": round(metrics["rrf_rules"]["p95"] - metrics["rrf"]["p95"], 1),
    }
    return metrics, changes


def verify(metrics, published):
    if not isinstance(published, dict) or published.get("questions") != len(EXPECTED_IDS):
        raise ValueError("公开题数不符")
    arms = published.get("arms")
    if not isinstance(arms, list) or len(arms) != len(NAMES):
        raise ValueError("公开方案数量不符")
    for key, name in NAMES.items():
        matches = [arm for arm in arms if isinstance(arm, dict) and arm.get("name") == name]
        if len(matches) != 1:
            raise ValueError(f"公开数据缺少或重复 {name}")
        for field, expected in metrics[key].items():
            value = matches[0].get(field)
            if type(value) not in (float, int) or value != expected:
                raise ValueError(f"{name} {field} 复算 {expected} 与公开值 {value} 不符")


def main():
    metrics, delta = compare(read(HERE / "runs.json"))
    verify(metrics, read(HERE.parent / "assets" / "metrics.json"))
    for key, row in metrics.items():
        print(f"{NAMES[key]}  覆盖@5 {row['after5']:.1%}  MRR@5 {row['rr5']:.3f}  P95 {row['p95']:.1f} ms")
    print("混合检索加入条款规则后，覆盖提升 {better} 题，持平 {same} 题，下降 {worse} 题。".format(**delta))
    print("平均覆盖变化 {points:+.2f} 个百分点，P95 变化 {p95_ms:+.1f} ms。".format(**delta))
    print("历史指标与公开数据一致。仅复算检索结果，未调用模型。")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        raise SystemExit(f"校验失败，{error}")
