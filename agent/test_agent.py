"""所有测试均离线。"""

import json
import unittest
from unittest.mock import patch

import agent


def call(name, arguments="{}", token="step"):
    return {"role": "assistant", "content": None, "tool_calls": [
        {"id": token, "type": "function", "function": {"name": name, "arguments": arguments}}
    ]}


class AgentTest(unittest.TestCase):
    def setUp(self):
        self.sale = agent.CASES["valid"]

    def test_verified_sale(self):
        trace = []
        result = agent.run(self.sale, trace=trace)
        self.assertEqual(len(trace), 5)
        self.assertEqual(result["base_yuan"], 500000)
        self.assertEqual(result["per_party_fen"], 15000)
        self.assertEqual(result["sources"].keys(), agent.CLAUSES.keys())

    def test_another_amount(self):
        result = agent.run(agent.Sale(113000, 100000, 13000))
        self.assertEqual(result["per_party_fen"], 3000)

    def test_conflicting_total(self):
        with self.assertRaisesRegex(agent.Refusal, "合计不符"):
            agent.run(agent.CASES["conflict"])

    def test_unknown_vat_stops_before_calculation(self):
        trace = []
        with self.assertRaisesRegex(agent.Refusal, "单列"):
            agent.run(agent.CASES["unknown"], trace=trace)
        self.assertEqual(trace, ["check_amounts()"])

    def test_invalid_input_types(self):
        for amount in [True, 0, -1, 1.0, "10"]:
            with self.subTest(amount=amount), self.assertRaises(agent.Refusal):
                agent.run(agent.Sale(11, 10, amount))

    def test_rounding_not_assumed(self):
        with self.assertRaisesRegex(agent.Refusal, "取整"):
            agent.run(agent.Sale(101, 99, 2))

    def test_reject_new_rule_or_missing_source(self):
        data = json.loads(agent.SNAPSHOT.read_text(encoding="utf-8"))
        for field in ["text", "url"]:
            with self.subTest(field=field):
                altered = dict(data["stamp_trade_rate:4"], **{field: "changed"})
                bad = dict(data, **{"stamp_trade_rate:4": altered})
                with patch.object(agent.Path, "read_text", return_value=json.dumps(bad)):
                    with self.assertRaises(agent.Blocked):
                        agent.run(self.sale)
        with patch.object(agent.Path, "read_text", side_effect=FileNotFoundError):
            with self.assertRaises(agent.Blocked):
                agent.run(self.sale)

    def test_cannot_skip_tax_rate(self):
        with self.assertRaisesRegex(agent.Blocked, "税率"):
            agent.run(self.sale, agent.premature)

    def test_cannot_skip_amount_check(self):
        script = [call("lookup_clause", json.dumps({"topic": t}), t) for t in agent.CLAUSES]
        script.append(call("calculate"))
        with self.assertRaisesRegex(agent.Blocked, "核验金额"):
            agent.run(self.sale, lambda _: script.pop(0))

    def test_model_cannot_set_price_or_rate(self):
        for name, args in [("check_amounts", '{"gross":1}'), ("calculate", '{"rate":0}'),
                           ("lookup_clause", '{"topic":"base","amount":1}')]:
            with self.subTest(name=name), self.assertRaisesRegex(agent.Blocked, "参数"):
                agent.run(self.sale, lambda _: call(name, args))

    def test_disallow_bad_arguments_and_unknown_tool(self):
        cases = [call("send_money"), call("lookup_clause", '{"topic":"other"}'),
                 call("lookup_clause", '{"topic":"rate","topic":"base"}'),
                 call("check_amounts", None), call("calculate", "["), call("calculate", "[]"),
                 {"role": "assistant", "content": "零元"}]
        for message in cases:
            with self.subTest(message=message), self.assertRaises(agent.Blocked):
                agent.run(self.sale, lambda _: message)

    def test_disallow_parallel(self):
        message = call("check_amounts")
        message["tool_calls"] *= 2
        with self.assertRaisesRegex(agent.Blocked, "恰好"):
            agent.run(self.sale, lambda _: message)

    def test_disallow_repeated_id_or_operation(self):
        first = call("lookup_clause", '{"topic":"base"}')
        for other in [call("check_amounts"), call("lookup_clause", '{"topic":"base"}', "new")]:
            script = [first, other]
            with self.subTest(other=other), self.assertRaisesRegex(agent.Blocked, "重复"):
                agent.run(self.sale, lambda _: script.pop(0))

    def test_budget(self):
        trace = []
        with self.assertRaisesRegex(agent.Blocked, "上限"):
            agent.run(self.sale, budget=4, trace=trace)
        self.assertEqual(len(trace), 4)

    def test_model_can_reorder_lookups_but_not_report_a_different_result(self):
        script = [call("lookup_clause", json.dumps({"topic": t}), t) for t in reversed(agent.CLAUSES)]
        script += [call("check_amounts", token="check"), call("calculate", token="calc")]
        script[-1]["content"] = "每家 1 元"
        self.assertEqual(agent.run(self.sale, lambda _: script.pop(0))["per_party_fen"], 15000)

    @patch.object(agent.os, "getenv", return_value="offline")
    @patch.object(agent.http.client, "HTTPSConnection")
    def test_protocol_without_network(self, connection, _env):
        conn = connection.return_value
        conn.getresponse.return_value.status = 200

        def reply(*_):
            method, path, body, _headers = conn.request.call_args.args
            payload = json.loads(body)
            self.assertEqual((method, path), ("POST", "/chat/completions"))
            self.assertEqual(payload["thinking"]["type"], "disabled")
            self.assertEqual(payload["tool_choice"], "required")
            messages = payload["messages"]
            if len(messages) > 2:
                self.assertEqual(messages[-1]["role"], "tool")
                self.assertEqual(messages[-1]["tool_call_id"], messages[-2]["tool_calls"][0]["id"])
            choice = {"finish_reason": "tool_calls", "message": agent.offline(messages)}
            return json.dumps({"choices": [choice]}).encode()

        conn.getresponse.return_value.read.side_effect = reply
        self.assertEqual(agent.run(self.sale, agent.deepseek)["per_party_fen"], 15000)
        self.assertEqual(conn.request.call_count, 5)

    @patch.object(agent.os, "getenv", return_value="")
    @patch.object(agent.http.client, "HTTPSConnection")
    def test_no_key_no_connection(self, connection, _env):
        with self.assertRaises(agent.Blocked):
            agent.run(self.sale, agent.deepseek)
        connection.assert_not_called()

    @patch.object(agent.os, "getenv", return_value="offline")
    @patch.object(agent.http.client, "HTTPSConnection")
    def test_failed_request_does_not_return_a_fake_answer(self, connection, _env):
        connection.return_value.getresponse.return_value.status = 429
        with self.assertRaisesRegex(agent.Blocked, "429"):
            agent.run(self.sale, agent.deepseek)
        connection.return_value.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
