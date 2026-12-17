"""一个受约束的工具调用示例。默认离线，只处理虚构的设备买卖。"""

import argparse
import hashlib
import http.client
import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional

SNAPSHOT = Path(__file__).resolve().parents[1] / "demo" / "stamp.json"
# 复核过的三段原文、标题和出处。条款变化后需重新核对计算逻辑。
DIGEST = "f005141cf47bfc2db9dfa1457d3880da1bb19d5adb68e2f6ab13480ce3d28f93"
CLAUSES = {"base": "stamp_law:11", "rate": "stamp_trade_rate:4", "formula": "stamp_law:19"}
MAX_ROUNDS = 5


@dataclass(frozen=True)
class Sale:
    """输入单位为整元。双方均为公司，各自涉及全额价款，无减免。"""
    gross: int
    net: Optional[int]
    listed_vat: Optional[int]


CASES = {
    "valid": Sale(565000, 500000, 65000),
    "conflict": Sale(565001, 500000, 65000),
    "unknown": Sale(565000, None, None),
}


class Refusal(Exception):
    """业务条件不足，停止试算。"""


class Blocked(Exception):
    """调用协议、证据或预算校验失败。"""


def check_amounts(sale):
    if sale.listed_vat is None or sale.net is None:
        raise Refusal("请确认增值税是否单列，并补充不含税价款和税款。")
    if any(type(n) is not int or n <= 0 for n in (sale.gross, sale.net, sale.listed_vat)):
        raise Refusal("示例只接受正整数元。")
    if sale.gross != sale.net + sale.listed_vat:
        raise Refusal("合同总价与分项合计不符，请先核对金额。")
    return sale.net


def lookup_clause(topic):
    try:
        data = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
        canonical = json.dumps(data, sort_keys=True, separators=(",", ":")).encode()
        if hashlib.sha256(canonical).hexdigest() != DIGEST:
            raise Blocked("条款快照有变化，需重新核对。")
        return data[CLAUSES[topic]]
    except (OSError, ValueError, KeyError, RecursionError):
        raise Blocked("无法核验原文。") from None


def calculate(net, evidence):
    if net is None or evidence.keys() != CLAUSES.keys():
        raise Blocked("必须先核验金额并集齐税基、税率和计算依据。")
    # 税率按复核过的万分之三计算。全程用整数，拒绝自行选取舍入规则。
    cents, remainder = divmod(net * 100 * 3, 10000)
    if remainder:
        raise Refusal("结果不足以精确到分，请人工核对取整规则。")
    return {"base_yuan": net, "rate": "0.03%", "per_party_fen": cents,
            "sources": {topic: evidence[topic]["url"] for topic in CLAUSES}}


def tool(name, description, **fields):
    params = {"type": "object", "properties": fields, "required": list(fields),
              "additionalProperties": False}
    return {"type": "function", "function": {"name": name, "description": description,
                                             "parameters": params}}


TOOLS = [
    tool("check_amounts", "核验原始合同金额，不能自行填入金额。"),
    tool("lookup_clause", "按主题读取一条依据。base 税基，rate 税率，formula 计算和分担。",
         topic={"type": "string", "enum": list(CLAUSES)}),
    tool("calculate", "金额核验成功且三个主题都已读取才能计算。"),
]
PROMPT = ("为两家公司之间的设备买卖安排试算，各方均涉及全额且无优惠。"
          "每轮只调用一个工具。优先核验金额，然后逐个查询三个不同主题，最后调用计算工具。"
          "金额单位为元，listed_vat 是单列增值税。不要估算或直接输出答案。")


def offline(messages):
    """仅模拟模型的工具选择。使用与远程模式相同的执行器和真实本地工具。"""
    step = sum(m["role"] == "tool" for m in messages)
    sequence = [("check_amounts", {})] + [
        ("lookup_clause", {"topic": topic}) for topic in CLAUSES
    ] + [("calculate", {})]
    name, args = sequence[step]
    call = {"id": f"demo_{step}", "type": "function",
            "function": {"name": name, "arguments": json.dumps(args)}}
    return {"role": "assistant", "content": None, "tool_calls": [call]}


def premature(messages):
    """故障注入。在缺少税率等依据时直接要求计算。"""
    if len(messages) < 6:
        return offline(messages)
    return {"role": "assistant", "content": None, "tool_calls": [
        {"id": "early", "type": "function", "function": {"name": "calculate", "arguments": "{}"}}
    ]}


def deepseek(messages):
    key = os.getenv("DEEPSEEK_API_KEY", "").strip()
    if not key:
        raise Blocked("未设置 DEEPSEEK_API_KEY。")
    payload = {"model": "deepseek-flash", "thinking": {"type": "disabled"},
               "messages": messages, "tools": TOOLS, "tool_choice": "required",
               "max_tokens": 256, "stream": False}
    conn = http.client.HTTPSConnection("api.deepseek.com", timeout=15)
    try:
        conn.request("POST", "/chat/completions", json.dumps(payload).encode(),
                     {"Authorization": "Bearer " + key, "Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise Blocked(f"DeepSeek 请求失败，HTTP {response.status}。")
        choice = json.loads(response.read(65536), object_pairs_hook=unique_fields)["choices"][0]
        if choice["finish_reason"] != "tool_calls":
            raise Blocked("模型未完成工具调用。")
        return choice["message"]
    except (OSError, http.client.HTTPException, ValueError, TypeError, KeyError, IndexError, RecursionError):
        raise Blocked("无法获取有效的模型响应。") from None
    finally:
        conn.close()


def unique_fields(pairs):
    if len(dict(pairs)) != len(pairs):
        raise Blocked("工具参数含重复字段。")
    return dict(pairs)


def parse_call(message):
    try:
        calls = message["tool_calls"]
        if message["role"] != "assistant" or not isinstance(calls, list) or len(calls) != 1:
            raise Blocked("每轮必须恰好调用一个工具。")
        call = calls[0]
        token, fn = call["id"], call["function"]
        if call["type"] != "function" or not isinstance(token, str) or not token.strip():
            raise Blocked("工具调用类型或编号无效。")
        if set(fn) != {"name", "arguments"} or not isinstance(fn["arguments"], str):
            raise Blocked("工具参数格式无效。")
        name = fn["name"]
        args = json.loads(fn["arguments"], object_pairs_hook=unique_fields)
        if name == "lookup_clause" and isinstance(args, dict) and set(args) == {"topic"} and args["topic"] in CLAUSES:
            return token, name, args["topic"]
        if name in ("check_amounts", "calculate") and args == {}:
            return token, name, None
    except (KeyError, ValueError, TypeError, RecursionError):
        pass
    raise Blocked("工具名或参数无效。")


def run(sale, model=offline, budget=MAX_ROUNDS, trace=None):
    messages = [{"role": "system", "content": PROMPT},
                {"role": "user", "content": json.dumps(asdict(sale))}]
    net, evidence, seen = None, {}, set()
    for _ in range(min(budget, MAX_ROUNDS)):
        message = model(messages)
        token, name, topic = parse_call(message)
        if token in seen or topic in evidence or (name == "check_amounts" and net is not None):
            raise Blocked("调用编号或操作重复。")
        seen.add(token)
        if trace is not None:
            trace.append(f"{name}({topic or ''})")
        if name == "calculate":
            return calculate(net, evidence)
        if name == "check_amounts":
            net = check_amounts(sale)
            result = {"verified_net": net}
        else:
            evidence[topic] = lookup_clause(topic)
            result = {"topic": topic, "source": evidence[topic]}
        messages.append({"role": "assistant", "content": None, "tool_calls": message["tool_calls"]})
        messages.append({"role": "tool", "tool_call_id": token, "content": json.dumps(result, ensure_ascii=False)})
    raise Blocked("达到调用轮次上限。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case", choices=[*CASES, "skip"], help="选择一组虚构输入")
    parser.add_argument("--deepseek", action="store_true", help="启用可能计费的真实模型")
    args = parser.parse_args()
    if args.deepseek and not args.case:
        parser.error("联网模式需用 --case 明确选择单个示例。")
    if args.deepseek and args.case == "skip":
        parser.error("跳步测试仅限离线运行。")
    print("DeepSeek 模型选工具" if args.deepseek else "离线模拟模型选工具，未联网")
    for label in ([args.case] if args.case else CASES):
        trace, out = [], None
        try:
            if label == "skip":
                run(CASES["valid"], premature, trace=trace)
                raise RuntimeError("错误接受了跳步调用")
            out = run(CASES[label], deepseek if args.deepseek else offline, trace=trace)
            yuan, fen = divmod(out["per_party_fen"], 100)
            answer = f'每家 {out["base_yuan"]} × {out["rate"]} = {yuan}.{fen:02d} 元'
        except Refusal as error:
            answer = f"拒算。{error}"
        except Blocked as error:
            if label != "skip" or "税率" not in str(error):
                print(label, "已拦截。", error)
                return 1
            answer = "已拦截。" + str(error)
        print(label, " → ".join(trace))
        print(answer)
        if out:
            for topic, url in out["sources"].items():
                print(CLAUSES[topic], url)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
