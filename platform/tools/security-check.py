"""Security check of a running Aftertime from the outside (Aftertime 1.106.0, AftertimeINFO/Aftertime--ENTERPRICE#3).

Run after every deployment, and from another computer of the network before opening Aftertime to it:

    python tools/security-check.py --url http://<address>:8083 [--host <address>] [--ports 8000,5432,...]

Only reads: HTTP requests without a sign-in and TCP connects; no logins, no changes. Exit code 1 if anything is open
that should not be. What it checks:

- the entrance answers, nginx hides its version and sends the security headers (CSP, frame, nosniff, referrer);
- the API needs a sign-in (a protected address answers 401), its documentation is not published;
- the administration of Keycloak (/auth/admin/, the master realm) is closed, nothing else of Keycloak but the sign-in
  pages of the realm;
- a cross-site POST with a foreign Origin is refused;
- the ports of the services behind the entrance (API, PostgreSQL, Redis, OpenBao, Keycloak, Guacamole) do not answer.
"""

from __future__ import annotations

import argparse
import socket
import sys
import urllib.error
import urllib.request
from urllib.parse import urlparse

INNER_PORTS = {8000: "API напряму (в обхід nginx)", 5432: "PostgreSQL", 6379: "Redis", 8200: "OpenBao", 8080: "Keycloak/Guacamole",
               9000: "Keycloak management", 4822: "guacd", 8443: "Keycloak https"}
HEADERS = ("Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # noqa: ANN002, ANN003, ANN201
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def fetch(url: str, method: str = "GET", headers: dict[str, str] | None = None, body: bytes | None = None) -> tuple[int, dict[str, str]]:
    request = urllib.request.Request(url, method=method, headers=headers or {}, data=body)
    try:
        with OPENER.open(request, timeout=10) as response:
            return response.status, {key.lower(): value for key, value in response.headers.items()}
    except urllib.error.HTTPError as error:
        return error.code, {key.lower(): value for key, value in error.headers.items()}
    except (urllib.error.URLError, OSError) as error:
        return 0, {"error": str(error)}


def port_open(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=2):
            return True
    except OSError:
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--url", default="http://localhost:8083", help="адреса входу Aftertime")
    parser.add_argument("--host", help="хост для перевірки портів (типово - з --url)")
    parser.add_argument("--ports", help="порти через кому замість типових")
    parser.add_argument("--skip-ports", action="store_true", help="не перевіряти порти (запуск на самому хості)")
    args = parser.parse_args()
    base = args.url.rstrip("/")
    host = args.host or urlparse(base).hostname or "localhost"
    problems: list[str] = []
    ok: list[str] = []

    def check(condition: bool, good: str, bad: str) -> None:
        (ok if condition else problems).append(good if condition else bad)

    status, headers = fetch(base + "/")
    check(status == 200, "вхід відповідає", f"вхід не відповідає ({status} {headers.get('error', '')})")
    server = headers.get("server", "")
    check(not any(char.isdigit() for char in server), f"версію сервера приховано ({server or '—'})", f"сервер показує версію: {server}")
    for header in HEADERS:
        check(header.lower() in headers, f"заголовок {header}", f"немає заголовка {header}")
    check("frame-ancestors" in headers.get("content-security-policy", ""), "CSP забороняє вбудовування чужими сайтами", "CSP без frame-ancestors")

    status, _ = fetch(base + "/api/v1/lab/environments")
    check(status == 401, "API без входу - 401", f"API без входу відповідає {status}")
    for path in ("/api/v1/docs", "/api/v1/openapi.json", "/api/docs", "/api/openapi.json"):
        status, found = fetch(base + path)
        published = status == 200 and "json" in found.get("content-type", "") or status == 200 and path.endswith("docs")
        check(not published, f"{path} не опубліковано ({status})", f"{path} відповідає {status} - документація API відкрита")
    for path in ("/auth/admin/", "/auth/admin/master/console/", "/auth/realms/master/", "/auth/admin/realms/aftertime/users"):
        status, _ = fetch(base + path)
        check(status in (403, 404), f"{path} закрито ({status})", f"{path} відповідає {status} - адміністрування Keycloak відкрите")
    status, _ = fetch(base + "/auth/realms/aftertime/.well-known/openid-configuration")
    check(status == 200, "сторінки входу realm відповідають", f"realm не відповідає ({status})")

    status, _ = fetch(base + "/api/v1/lab/tests", "POST", {"Origin": "http://evil.example", "Sec-Fetch-Site": "cross-site",
                                                         "Content-Type": "application/json"}, b"{}")
    check(status == 403, "запит з чужого сайту відхилено (CSRF)", f"запит з чужого сайту: {status}")

    if not args.skip_ports:
        ports = [int(item) for item in args.ports.split(",")] if args.ports else list(INNER_PORTS)
        for port in ports:
            opened = port_open(host, port)
            check(not opened, f"порт {port} ({INNER_PORTS.get(port, '?')}) закритий", f"порт {port} ({INNER_PORTS.get(port, '?')}) ВІДКРИТИЙ з цієї машини")

    for line in ok:
        print("  ok   ", line)
    for line in problems:
        print("  FAIL ", line)
    print(f"\n{len(ok)} ok, {len(problems)} проблем ({base}, порти - {host})")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
