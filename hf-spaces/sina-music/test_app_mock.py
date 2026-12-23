"""Wiring test for the SINA Music Space in mock mode (no model, no GPU, no network).

Run: SINA_MUSIC_MOCK=1 python -m unittest hf-spaces/sina-music/test_app_mock.py
"""
import os
import sys
import unittest

os.environ["SINA_MUSIC_MOCK"] = "1"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import soundfile as sf  # noqa: E402
import gradio as gr  # noqa: E402
import app  # noqa: E402


class MusicSpaceMockTest(unittest.TestCase):
    def test_mp3_song_with_persian_lyrics(self):
        path, preview, seed, notes = app.generate_music("پاپ شاد ایرانی", "[verse]\nسلام ای شب پرستاره", 12, "mp3", 7, "auto")
        self.assertEqual(path, preview)
        self.assertEqual(seed, 7)
        self.assertIn("lang fa", notes)
        self.assertIn("Persian vocals", notes)
        with open(path, "rb") as fh:
            head = fh.read(3)
        self.assertTrue(head == b"ID3" or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"), head)
        info = sf.info(path)
        self.assertAlmostEqual(info.duration, 12, delta=0.5)

    def test_wav_instrumental_and_clamps(self):
        path, _, seed, notes = app.generate_music("lofi piano", "", 3, "wav", 0, "auto")
        self.assertGreater(seed, 0)
        self.assertIn("instrumental", notes)
        info = sf.info(path)
        self.assertEqual(info.format, "WAV")
        self.assertEqual(info.channels, 2)
        self.assertAlmostEqual(info.duration, app.MIN_SECONDS, delta=0.1)
        self.assertEqual(app.clamp_seconds(500), app.MAX_SECONDS)
        self.assertEqual(app.clamp_seconds("x"), app.DEFAULT_SECONDS)

    def test_language_and_safety(self):
        self.assertEqual(app.pick_language("auto", "hello world"), "en")
        self.assertEqual(app.pick_language("fa", ""), "fa")
        self.assertEqual(app.pick_language("auto", app.INSTRUMENTAL), "unknown")
        with self.assertRaises(gr.Error):
            app.generate_music("porn song", "", 20, "mp3", 1, "auto")
        with self.assertRaises(gr.Error):
            app.generate_music("", "", 20, "mp3", 1, "auto")
        with self.assertRaises(gr.Error):
            app.generate_music("rock", "x" * (app.MAX_LYRICS_CHARS + 1), 20, "mp3", 1, "auto")

    def test_gpu_window(self):
        self.assertEqual(app._gpu_seconds("p", "l", 60, "en", 1), 85)


if __name__ == "__main__":
    unittest.main()
