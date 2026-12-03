"""OpenID Connect with Keycloak (1.56.0): settings, discovery, keys and verification of tokens.

The API talks to Keycloak inside Docker (``KEYCLOAK_URL``, the back channel); a browser goes to the public address of
Aftertime (``AFTERTIME_PUBLIC_URL`` + ``/auth/``, nginx). Keycloak names itself by the public address (``KC_HOSTNAME``),
so the issuer of every token is ``<public>/auth/realms/<realm>`` wherever the token was asked for.
Tokens are RS256 JWT; the keys come from the JWKS of the realm and are read again on an unknown ``kid``.
"""

from __future__ import annotations

import base64
import json
import os
import threading
import time
from dataclasses import dataclass, field
from typing import Any

import httpx
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

MODES = ("off", "optional", "required")   # 1.62.0: "required" - no anonymous callers


@dataclass(frozen=True)
class AuthSettings:
    mode: str
    keycloak_url: str
    realm: str
    client_id: str
    public_url: str
    service_clients: tuple[str, ...]
    session_hours: int

    @property
    def issuer(self) -> str:
        return f"{self.public_url}/auth/realms/{self.realm}"

    @property
    def internal_realm(self) -> str:
        return f"{self.keycloak_url}/realms/{self.realm}"

    @property
    def redirect_uri(self) -> str:
        return f"{self.public_url}/api/v1/auth/callback"

    @property
    def token_url(self) -> str:
        """For callers outside Docker (bridge, CI, agents): the token endpoint through nginx."""
        return f"{self.issuer}/protocol/openid-connect/token"

    @property
    def secure(self) -> bool:
        return self.public_url.startswith("https://")


def settings() -> AuthSettings:
    mode = os.environ.get("AUTH_MODE", "optional").strip().lower() or "optional"
    return AuthSettings(
        mode=mode if mode in MODES else "optional",
        keycloak_url=os.environ.get("KEYCLOAK_URL", "http://keycloak:8080/auth").rstrip("/"),
        realm=os.environ.get("KEYCLOAK_REALM", "aftertime"),
        client_id=os.environ.get("KEYCLOAK_CLIENT_ID", "aftertime"),
        public_url=os.environ.get("AFTERTIME_PUBLIC_URL", "http://localhost:8083").rstrip("/"),
        service_clients=tuple(item.strip() for item in os.environ.get(
            "AUTH_SERVICE_CLIENTS", "aftertime-bridge,aftertime-runner,aftertime-ci,aftertime-vm-agent").split(",") if item.strip()),
        session_hours=int(os.environ.get("AUTH_SESSION_HOURS", "10") or 10),
    )


class TokenError(Exception):
    pass


def _b64(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def looks_like_jwt(token: str) -> bool:
    return token.count(".") == 2


@dataclass
class _Cache:
    discovery: dict[str, Any] | None = None
    discovery_at: float = 0.0
    keys: dict[str, rsa.RSAPublicKey] = field(default_factory=dict)
    keys_at: float = 0.0
    lock: threading.Lock = field(default_factory=threading.Lock)


_cache = _Cache()


def _get(url: str) -> dict[str, Any]:
    response = httpx.get(url, timeout=5)
    response.raise_for_status()
    return response.json()


def discovery(config: AuthSettings | None = None) -> dict[str, Any]:
    config = config or settings()
    with _cache.lock:
        if _cache.discovery is None or time.time() - _cache.discovery_at > 300:
            _cache.discovery = _get(f"{config.internal_realm}/.well-known/openid-configuration")
            _cache.discovery_at = time.time()
        return _cache.discovery


def internal(url: str, config: AuthSettings | None = None) -> str:
    """An endpoint of the discovery as reached from the API (the public part replaced with ``KEYCLOAK_URL``)."""
    config = config or settings()
    public = f"{config.public_url}/auth"
    return config.keycloak_url + url[len(public):] if url.startswith(public) else url


def _load_keys(config: AuthSettings) -> None:
    jwks = _get(internal(discovery(config)["jwks_uri"], config))
    keys = {}
    for key in jwks.get("keys", []):
        if key.get("kty") == "RSA" and key.get("use", "sig") == "sig" and key.get("kid"):
            numbers = rsa.RSAPublicNumbers(int.from_bytes(_b64(key["e"]), "big"), int.from_bytes(_b64(key["n"]), "big"))
            keys[key["kid"]] = numbers.public_key()
    _cache.keys, _cache.keys_at = keys, time.time()


def key_for(kid: str, config: AuthSettings) -> rsa.RSAPublicKey:
    if kid not in _cache.keys and time.time() - _cache.keys_at > 30:
        _load_keys(config)
    if kid not in _cache.keys:
        raise TokenError("невідомий ключ підпису токена")
    return _cache.keys[kid]


def verify(token: str, config: AuthSettings | None = None, *, key: rsa.RSAPublicKey | None = None,
           issuer: str | None = None, leeway: int = 30) -> dict[str, Any]:
    """Checks an RS256 JWT of the realm: signature, issuer, time. Returns its claims."""
    config = config or settings()
    try:
        head_b64, body_b64, sign_b64 = token.split(".")
        header = json.loads(_b64(head_b64))
        claims = json.loads(_b64(body_b64))
        signature = _b64(sign_b64)
    except (ValueError, json.JSONDecodeError) as error:
        raise TokenError("токен не розбирається") from error
    if header.get("alg") != "RS256":
        raise TokenError("підпис токена має бути RS256")
    public_key = key or key_for(str(header.get("kid") or ""), config)
    try:
        public_key.verify(signature, f"{head_b64}.{body_b64}".encode(), padding.PKCS1v15(), hashes.SHA256())
    except InvalidSignature as error:
        raise TokenError("підпис токена неправильний") from error
    now = time.time()
    if float(claims.get("exp") or 0) + leeway < now:
        raise TokenError("термін токена минув")
    if float(claims.get("nbf") or 0) - leeway > now:
        raise TokenError("токен ще не діє")
    if claims.get("iss") != (issuer or config.issuer):
        raise TokenError(f"токен видав інший сервер ({claims.get('iss')})")
    return claims


def exchange_code(code: str, verifier: str, config: AuthSettings | None = None) -> dict[str, Any]:
    """Authorization code -> tokens at the token endpoint (back channel, public client with PKCE)."""
    config = config or settings()
    response = httpx.post(internal(discovery(config)["token_endpoint"], config), timeout=10, data={
        "grant_type": "authorization_code", "code": code, "redirect_uri": config.redirect_uri,
        "client_id": config.client_id, "code_verifier": verifier,
    })
    if response.status_code != 200:
        raise TokenError(f"Keycloak не видав токен: {response.status_code} {response.text[:200]}")
    return response.json()
