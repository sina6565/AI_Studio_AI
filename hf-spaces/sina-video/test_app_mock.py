"""Wiring test for the SINA Video Space in mock mode (no model, no GPU, no network).

Run: SINA_VIDEO_MOCK=1 python -m unittest hf-spaces/sina-video/test_app_mock.py
"""
import os
import sys
import unittest

os.environ["SINA_VIDEO_MOCK"] = "1"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import gradio as gr  # noqa: E402
import app  # noqa: E402


class VideoSpaceMockTest(unittest.TestCase):
    def test_mp4_with_router_signature(self):
        path, seed, notes = app.generate("a fox in the snow", "", 2, 640, 360, 7)
        self.assertEqual(seed, 7)
        with open(path, "rb") as fh:
            head = fh.read(12)
        self.assertEqual(head[4:8], b"ftyp")
        self.assertIn("49 frames", notes)
        self.assertIn("640x352", notes)  # snapped to the 32 px grid

    def test_clamps_and_frames(self):
        self.assertEqual(app.frames_for(99), 121)
        self.assertEqual(app.frames_for(0), 25)
        self.assertEqual(app.frames_for("x"), 97)
        self.assertEqual(app.snap(5000, 832), 1024)
        self.assertEqual(app.snap(None, 480), 480)

    def test_refuses_and_requires_prompt(self):
        with self.assertRaises(gr.Error):
            app.generate("", "", 2, 640, 360, 0)
        with self.assertRaises(gr.Error):
            app.generate("porn clip", "", 2, 640, 360, 0)

    def test_api_name(self):
        cfg = app.demo.get_config_file() if hasattr(app.demo, "get_config_file") else app.demo.config
        names = [d.get("api_name") for d in cfg.get("dependencies", [])]
        self.assertIn("generate", names)


if __name__ == "__main__":
    unittest.main()
