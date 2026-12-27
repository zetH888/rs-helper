"""Serve the RS Helper site and its latest snapshot on local loopback."""

import argparse
import re
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

SITE = Path(__file__).resolve().parent
ROUTES = {
    "/": (SITE / "index.html", "text/html; charset=utf-8"),
    "/index.html": (SITE / "index.html", "text/html; charset=utf-8"),
    "/style.css": (SITE / "style.css", "text/css; charset=utf-8"),
    "/skin-rs3.css": (SITE / "skin-rs3.css", "text/css; charset=utf-8"),
    "/responsive.css": (SITE / "responsive.css", "text/css; charset=utf-8"),
    "/motion.css": (SITE / "motion.css", "text/css; charset=utf-8"),
    "/motion.js": (SITE / "motion.js", "text/javascript; charset=utf-8"),
    "/data.js": (SITE / "data.js", "text/javascript; charset=utf-8"),
    "/compare.js": (SITE / "compare.js", "text/javascript; charset=utf-8"),
    "/skill-icons.png": (SITE / "skill-icons.png", "image/png"),
    "/app.js": (SITE / "app.js", "text/javascript; charset=utf-8"),
    "/icons.js": (SITE / "icons.js", "text/javascript; charset=utf-8"),
    "/history.js": (SITE / "history.js", "text/javascript; charset=utf-8"),
    "/quest-requirements.js": (SITE / "quest-requirements.js", "text/javascript; charset=utf-8"),
    "/data/quest-requirements.json": (SITE.parent / "data/quest-requirements.json", "application/json; charset=utf-8"),
    "/data/quest-item-icons.json": (SITE.parent / "data/quest-item-icons.json", "application/json; charset=utf-8"),
    "/quests.js": (SITE / "quests.js", "text/javascript; charset=utf-8"),
    "/hiscores.js": (SITE / "hiscores.js", "text/javascript; charset=utf-8"),
    "/share.js": (SITE / "share.js", "text/javascript; charset=utf-8"),
    "/sheet.js": (SITE / "sheet.js", "text/javascript; charset=utf-8"),
    "/skill-card.js": (SITE / "skill-card.js", "text/javascript; charset=utf-8"),
    "/expeditions.js": (SITE / "expeditions.js", "text/javascript; charset=utf-8"),
    "/quest-card.js": (SITE / "quest-card.js", "text/javascript; charset=utf-8"),
    "/capes.js": (SITE / "capes.js", "text/javascript; charset=utf-8"),
    "/chronicle.js": (SITE / "chronicle.js", "text/javascript; charset=utf-8"),
    "/membership.js": (SITE / "membership.js", "text/javascript; charset=utf-8"),
    "/recent.js": (SITE / "recent.js", "text/javascript; charset=utf-8"),
    "/rope.js": (SITE / "rope.js", "text/javascript; charset=utf-8"),
    "/insights.js": (SITE / "insights.js", "text/javascript; charset=utf-8"),
    "/planner.js": (SITE / "planner.js", "text/javascript; charset=utf-8"),
    "/manifest.webmanifest": (SITE / "manifest.webmanifest", "application/manifest+json; charset=utf-8"),
    "/icon-192.png": (SITE / "icon-192.png", "image/png"),
    "/icon-512.png": (SITE / "icon-512.png", "image/png"),
    "/apple-touch-icon.png": (SITE / "apple-touch-icon.png", "image/png"),
    "/og-image.jpg": (SITE / "og-image.jpg", "image/jpeg"),
    "/vicky_y.json": (SITE.parent / "vicky_y.json", "application/json; charset=utf-8"),
}


class SiteHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_asset()

    def do_HEAD(self):
        self.send_asset(include_body=False)

    def send_asset(self, include_body=True):
        path = urlsplit(self.path).path
        route = ROUTES.get(path)
        if re.fullmatch(r"/data/(?:history|profiles|events)/[a-z0-9_-]+\.json", path):
            route = (SITE.parent / path.lstrip("/"), "application/json; charset=utf-8")
            if not route[0].is_file():
                route = None
        if re.fullmatch(r"/fonts/cinzel-latin(?:-ext)?-wght-normal\.woff2", path):
            route = (SITE / path.lstrip("/"), "font/woff2")
        if re.fullmatch(r"/(?:capes|items)/[a-z0-9-]+\.webp", path) and (SITE / path.lstrip("/")).is_file():
            route = (SITE / path.lstrip("/"), "image/webp")
        if route is None:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        file, content_type = route
        try:
            content = file.read_bytes()
        except OSError:
            self.send_error(HTTPStatus.SERVICE_UNAVAILABLE)
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if include_body:
            self.wfile.write(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), SiteHandler) as server:
        print(f"http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
