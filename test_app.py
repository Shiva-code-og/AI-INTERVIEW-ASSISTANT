import io
import json
import unittest
from unittest.mock import Mock, patch

import requests

from app import MAX_ANSWER, app
from practice import TOPICS


def response(payload):
    return Mock(ok=True, json=Mock(return_value=payload))


def gemini(text):
    return response({"candidates": [{"content": {"parts": [{"text": text}]}}]})


class InterviewTests(unittest.TestCase):
    def setUp(self):
        config = patch.dict(app.config, TESTING=True, GOOGLE_API_KEY=None,
                            MURF_API_KEY=None, ASSEMBLYAI_API_KEY=None)
        config.start()
        self.addCleanup(config.stop)
        self.client = app.test_client()

    def start(self, subject="Python"):
        return self.client.post("/start-interview", json={"subject": subject}).get_json()

    def submit(self, turn, answer):
        return self.client.post("/submit-answer", json={"session": turn["session"], "answer": answer})

    def feedback(self, turn):
        return self.client.post("/get-feedback", json={"session": turn["session"]})

    @patch("app.requests.post", side_effect=AssertionError("Unexpected provider call"))
    def test_every_topic_stops_after_five_without_external_calls(self, _):
        for subject, questions in TOPICS.items():
            with self.subTest(subject=subject):
                turn = self.start(subject)
                self.assertEqual(len(questions), 5)
                for number, (question, _) in enumerate(questions, start=1):
                    self.assertEqual(turn["question"], question)
                    self.assertEqual(turn["number"], number)
                    self.assertFalse(turn["complete"])
                    turn = self.submit(turn, f"Answer {number}").get_json()
                self.assertTrue(turn["complete"])
                self.assertIsNone(turn["question"])
                self.assertEqual(self.submit(turn, "sixth").status_code, 409)
                review = self.feedback(turn).get_json()
                self.assertIsNone(review["feedback"])
                self.assertEqual([a["cue"] for a in review["answers"]], [cue for _, cue in questions])

    def test_tabs_can_interleave_and_finish_early(self):
        first = self.start()
        second = self.start("CSS")
        one = self.submit(first, "tuple").get_json()
        two = self.submit(second, "grid").get_json()
        for turn, topic, answer in [(one, "Python", "tuple"), (two, "CSS", "grid")]:
            items = self.feedback(turn).get_json()["answers"]
            self.assertEqual(len(items), 1)
            self.assertEqual(items[0]["answer"], answer)
            self.assertEqual(turn["question"], TOPICS[topic][1][0])

    def test_bad_inputs_do_not_advance_or_create_history(self):
        for invalid in [{}, {"subject": []}, {"subject": "other"}, []]:
            self.assertEqual(self.client.post("/start-interview", json=invalid).status_code, 400)
        turn = self.start()
        self.assertEqual(self.feedback(turn).status_code, 400)
        for invalid in ["  ", None, 1, "x" * (MAX_ANSWER + 1)]:
            self.assertEqual(self.submit(turn, invalid).status_code, 400)
        self.assertEqual(self.submit(turn, "valid").get_json()["number"], 2)
        self.assertEqual(self.submit({"session": "broken"}, "text").status_code, 409)

    @patch("app.requests.post")
    def test_one_call_per_follow_up_and_one_review(self, post):
        app.config["GOOGLE_API_KEY"] = "test"
        report = {"candidate_score": 4, "feedback": "You gave examples.",
                  "areas_of_improvement": "Mention the complexity."}
        post.side_effect = [gemini(f"Follow-up {i}?") for i in range(1, 5)] + [gemini(json.dumps(report))]
        turn = self.start()
        for number in range(1, 6):
            turn = self.submit(turn, f"Response {number}").get_json()
            self.assertEqual(post.call_count, min(number, 4))
        self.assertEqual(self.feedback(turn).get_json()["feedback"], report)
        self.assertEqual(post.call_count, 5)
        for i, call in enumerate(post.call_args_list, 1):
            text = call.kwargs["json"]["contents"][0]["parts"][0]["text"]
            self.assertEqual(len(json.loads(text)["answers"]), i)

    @patch("app.requests.post", side_effect=requests.Timeout)
    def test_outage_keeps_answer_and_switches_to_practice(self, post):
        app.config["GOOGLE_API_KEY"] = "test"
        turn = self.submit(self.start(), "Keep me").get_json()
        self.assertFalse(turn["live"])
        self.assertTrue(turn["notice"])
        turn = self.submit(turn, "Another").get_json()
        self.assertEqual(self.feedback(turn).get_json()["answers"][0]["answer"], "Keep me")
        self.assertEqual(post.call_count, 1)

    @patch("app.requests.post")
    def test_malformed_feedback_is_retryable(self, post):
        app.config["GOOGLE_API_KEY"] = "test"
        post.side_effect = [gemini("Example?"), gemini('{"candidate_score": 9}')]
        review = self.feedback(self.submit(self.start(), "Answer").get_json()).get_json()
        self.assertTrue(review["retry"])
        self.assertIsNone(review["feedback"])
        self.assertIn("cue", review["answers"][0])

    @patch("app.requests.post")
    def test_speech_uses_current_question_and_returns_binary(self, post):
        app.config["MURF_API_KEY"] = "test"
        post.return_value.iter_content.return_value = iter([b"audio", b"data"])
        turn = self.start()
        with self.client.post("/speech", json={"session": turn["session"]}) as result:
            self.assertEqual(result.mimetype, "audio/mpeg")
            self.assertEqual(result.data, b"audiodata")
        self.assertEqual(post.call_args.kwargs["json"]["text"], turn["question"])
        post.return_value.close.assert_called_once()
        post.side_effect = requests.Timeout
        self.assertEqual(self.client.post("/speech", json={"session": turn["session"]}).status_code, 502)

    @patch("app.requests.Session")
    def test_voice_upload_and_empty_transcript(self, session):
        app.config["ASSEMBLYAI_API_KEY"] = "test"
        api = session.return_value.__enter__.return_value
        api.post.side_effect = [response({"upload_url": "audio"}), response({"id": "job"})] * 2
        api.get.side_effect = [response({"status": "completed", "text": t}) for t in ("my answer", "")]
        for expected in (200, 422):
            result = self.client.post("/transcribe", headers={"X-Interview": "audio"},
                                      data={"audio": (io.BytesIO(b"data"), "answer.webm", "audio/webm")})
            self.assertEqual(result.status_code, expected)
            if expected == 200:
                self.assertEqual(result.get_json()["text"], "my answer")
