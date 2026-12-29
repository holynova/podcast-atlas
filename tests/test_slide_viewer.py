import subprocess, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'


class SlideViewerTests(unittest.TestCase):
    def test_episode_page_contains_mobile_landscape_viewer_controls(self):
        ep_html = (DIST / 'episodes/64804a7d6752b5f9de296733/index.html').read_text()
        self.assertIn('viewport-fit=cover', ep_html)
        for marker in (
            'id="slide-rotate-hint"',
            'id="slide-landscape-btn"',
            'id="slide-hint-dismiss"',
            'id="slide-progress"',
            'id="slide-zoom-reset"',
            'class="slide-mini-bar"',
            '建议横屏看图',
            '横屏全屏',
        ):
            self.assertIn(marker, ep_html)
        for css_marker in (
            '.is-landscape-rotated',
            '.is-immersive',
            '.is-hud-hidden',
            '100dvh',
        ):
            self.assertIn(css_marker, ep_html)

    def test_bundled_app_js_passes_syntax_check(self):
        bundled = list((DIST / 'static').glob('*/app.js'))
        self.assertEqual(len(bundled), 1)
        code = bundled[0].read_text()
        self.assertIn('enterSlideFullscreen', code)
        self.assertIn('is-landscape-rotated', code)
        self.assertIn('getLocalAxisRatio', code)
        subprocess.run(['node', '--check', str(bundled[0])], check=True)
