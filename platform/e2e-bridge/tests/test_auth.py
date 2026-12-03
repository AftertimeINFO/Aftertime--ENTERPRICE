"""1.62.0: the bridge's service token goes only to the Aftertime API."""

import json
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

from e2e_bridge.auth import ServiceToken, _Handler, install


class _Server(BaseHTTPRequestHandler):
    seen: list = []

    def do_POST(self):  # noqa: N802 - token endpoint
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode()
        _Server.seen.append(("token", body, self.headers.get("Authorization")))
        self._answer({"access_token": "tok-1", "expires_in": 300})

    def do_GET(self):  # noqa: N802 - API or elsewhere
        _Server.seen.append((self.path, None, self.headers.get("Authorization")))
        self._answer({"ok": True})

    def _answer(self, data):
        raw = json.dumps(data).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *args):
        pass


def test_token_only_for_the_api():
    assert ServiceToken.from_values({}) is None
    server = HTTPServer(("127.0.0.1", 0), _Server)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    token = ServiceToken.from_values({"AFTERTIME_CLIENT_SECRET": "s3", "AFTERTIME_TOKEN_URL": base + "/token"})
    assert token.client_id == "aftertime-bridge" and token.env()["AFTERTIME_CLIENT_SECRET"] == "s3"
    try:
        install(base + "/api/v1", token)
        urllib.request.urlopen(base + "/api/v1/lab/x").read()
        urllib.request.urlopen(base + "/api/v1/lab/y").read()
        urllib.request.urlopen(base + "/elsewhere").read()
    finally:
        urllib.request.install_opener(urllib.request.build_opener())
        server.shutdown()
    assert [item for item in _Server.seen if item[0] == "token"] == [
        ("token", "grant_type=client_credentials&client_id=aftertime-bridge&client_secret=s3", None)]  # asked once, kept
    assert ("/api/v1/lab/x", None, "Bearer tok-1") in _Server.seen and ("/api/v1/lab/y", None, "Bearer tok-1") in _Server.seen
    assert ("/elsewhere", None, None) in _Server.seen
    assert isinstance(_Handler(base, token), urllib.request.BaseHandler)
