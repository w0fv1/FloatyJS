from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from unittest import TestCase
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parent.parent


class FixtureHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        params = parse_qs(url.query)
        if url.path == "/host":
            target_port = int(params["target"][0])
            bridge = int(params["bridge"][0])
            body = f"""
                <button>Background</button>
                <script type="module" src="/floaty-main.js"
                    data-load-on-open="true"
                    data-button-icon="{'💬' if 'icon' in params else ''}"
                    data-target-link="http://127.0.0.1:{target_port}/frame?bridge={bridge}"
                    data-button-text="Support"
                    data-window-title="Support assistant"></script>
            """
        elif url.path == "/frame":
            body = '<input aria-label="Message">'
            if params["bridge"] == ["1"]:
                body += '<script type="module" src="/floaty-slave.js"></script>'
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *_):
        pass


class FloatyKeyboardTest(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servers = []
        for _ in range(2):
            server = ThreadingHTTPServer(("127.0.0.1", 0), partial(FixtureHandler, directory=ROOT))
            Thread(target=server.serve_forever, daemon=True).start()
            cls.servers.append(server)
            cls.addClassCleanup(server.server_close)
            cls.addClassCleanup(server.shutdown)
        cls.playwright = sync_playwright().start()
        cls.addClassCleanup(cls.playwright.stop)
        cls.browser = cls.playwright.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.page.set_default_timeout(5000)
        self.addCleanup(self.page.close)

    def open(self, *, cross_origin=False, bridge=False):
        origin = f"http://127.0.0.1:{self.servers[0].server_port}"
        target_port = self.servers[int(cross_origin)].server_port
        self.page.goto(f"{origin}/host?target={target_port}&bridge={int(bridge)}")
        self.trigger = self.page.get_by_role("button", name="Support", exact=True)
        self.trigger.press("Enter")
        self.close = self.page.get_by_role("button", name="Close Floaty window")
        self.message = self.page.frame_locator("iframe").get_by_role("textbox", name="Message")

    def test_open_escape_and_close_button_restore_focus(self):
        self.open()
        expect(self.close).to_be_focused()
        expect(self.page.locator(".floaty-main-button-trigger")).to_have_attribute("aria-expanded", "true")
        self.page.keyboard.press("Escape")
        expect(self.close).to_be_hidden()
        expect(self.trigger).to_be_focused()
        self.trigger.press("Space")
        self.close.press("Enter")
        expect(self.trigger).to_be_focused()

    def test_launcher_end_caps(self):
        origin = f"http://127.0.0.1:{self.servers[0].server_port}"
        for viewport in (390, 1280):
            self.page.set_viewport_size({"width": viewport, "height": 900})
            for has_icon in (True, False):
                with self.subTest(viewport=viewport, has_icon=has_icon):
                    url = f"{origin}/host?target={self.servers[0].server_port}&bridge=0"
                    self.page.goto(url + ("&icon=1" if has_icon else ""))
                    button = self.page.get_by_role("button", name="Support", exact=True)
                    outer = button.bounding_box()
                    label = button.locator(".floaty-main-button-label").bounding_box()
                    start = label["x"] - outer["x"]
                    end = outer["width"] - start - label["width"]
                    if has_icon:
                        icon = button.locator(".floaty-main-button-icon").bounding_box()
                        center = icon["x"] - outer["x"] + icon["width"] / 2
                        self.assertAlmostEqual(center, outer["height"] / 2, delta=0.5)
                    else:
                        self.assertAlmostEqual(start, end, delta=0.5)

    def test_same_origin_frame_escape_restores_focus(self):
        self.open()
        expect(self.close).to_be_focused()
        self.message.wait_for()
        self.page.keyboard.press("Tab")
        expect(self.message).to_be_focused()
        self.page.keyboard.press("Escape")
        expect(self.close).to_be_hidden()
        expect(self.trigger).to_be_focused()
        self.trigger.press("Enter")
        self.message.focus()
        self.message.press("Escape")
        expect(self.trigger).to_be_focused()

    def test_cross_origin_bridge_can_dismiss(self):
        self.open(cross_origin=True, bridge=True)
        self.message.wait_for()
        frame = self.page.frame(url=lambda url: "/frame?" in url)
        assert frame is not None
        frame.wait_for_function("Boolean(window.FloatySlave)")
        self.page.keyboard.press("Tab")
        expect(self.message).to_be_focused()
        self.page.keyboard.press("Escape")
        expect(self.trigger).to_be_focused()

    def test_cross_origin_without_bridge_can_tab_back_to_host(self):
        self.open(cross_origin=True)
        self.message.wait_for()
        self.page.keyboard.press("Tab")
        expect(self.message).to_be_focused()
        self.page.keyboard.press("Escape")
        expect(self.close).to_be_visible()
        self.page.keyboard.press("Shift+Tab")
        expect(self.close).to_be_focused()
        self.page.keyboard.press("Escape")
        expect(self.trigger).to_be_focused()
