"""Guacamole and the nodes of a contour for the module «Віддалений доступ» (moved from the plugin of 1.54.0 in 1.55.0).

Aftertime logs a browser into Guacamole with the JSON authentication extension: the connection (protocol, address,
password from the secrets of Aftertime) is signed (HMAC-SHA256) and encrypted (AES-128-CBC, zero IV) with
``GUACAMOLE_JSON_SECRET_KEY`` - the key Guacamole has too - and exchanged for a token of one connection that expires
in a minute; the password never reaches the browser.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import json
import os
import socket
from typing import Any

from fastapi import HTTPException, Request

DEFAULT_PORT = {"vnc": 5900, "rdp": 3389, "ssh": 22}
KEY_ENV = "GUACAMOLE_JSON_SECRET_KEY"


# ---------------------------------------------------------------- Guacamole JSON authentication


def secret_key() -> bytes:
    """The 128-bit key shared with Guacamole (32 hex digits in the .env of the platform)."""
    value = os.environ.get(KEY_ENV, "").strip()
    try:
        key = bytes.fromhex(value)
    except ValueError:
        key = b""
    if len(key) != 16:
        raise HTTPException(503, f"Віддалений доступ не налаштовано: {KEY_ENV} у .env платформи має бути 32 шістнадцяткові цифри "
                                 "(той самий ключ отримує сервіс guacamole)")
    return key


def sign_and_encrypt(payload: dict[str, Any], key: bytes) -> str:
    """The ``data`` of the JSON extension: base64(AES-128-CBC(key, IV 0, HMAC-SHA256(key, json) + json))."""
    from cryptography.hazmat.primitives import padding
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    signed = hmac.new(key, body, hashlib.sha256).digest() + body
    padder = padding.PKCS7(128).padder()
    plain = padder.update(signed) + padder.finalize()
    encryptor = Cipher(algorithms.AES(key), modes.CBC(bytes(16))).encryptor()
    return base64.b64encode(encryptor.update(plain) + encryptor.finalize()).decode("ascii")


def decrypt(data: str, key: bytes) -> dict[str, Any]:
    """The reverse of :func:`sign_and_encrypt` (tests; Guacamole does the same and checks the signature)."""
    from cryptography.hazmat.primitives import padding
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

    decryptor = Cipher(algorithms.AES(key), modes.CBC(bytes(16))).decryptor()
    padded = decryptor.update(base64.b64decode(data)) + decryptor.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    signed = unpadder.update(padded) + unpadder.finalize()
    signature, body = signed[:32], signed[32:]
    if not hmac.compare_digest(signature, hmac.new(key, body, hashlib.sha256).digest()):
        raise ValueError("signature")
    return json.loads(body)


def parameters(node: dict[str, Any], access: dict[str, Any], secrets: dict[str, str], read_only: bool,
               options: dict[str, Any] | None = None) -> dict[str, str]:
    """Guacamole parameters of one way into a node. A missing password: Guacamole asks the person for it.

    ``options`` - settings of the plugin: ``vnc_cursor`` (remote/local/auto) and ``vnc_encodings`` (empty - Guacamole's own).
    """
    options = options or {}
    kind = access["type"]
    result = {"hostname": str((node.get("ip") or [""])[0]).split()[0], "port": str(access.get("port") or DEFAULT_PORT[kind])}
    password = secrets.get(str(access.get("credential") or ""), "")
    username = secrets.get(str(access.get("user_secret") or ""), "") or str(access.get("username") or "")
    if password:
        result["password"] = password
    if username and kind in ("rdp", "ssh"):
        result["username"] = username
    if read_only:
        result["read-only"] = "true"
    if kind == "vnc":
        # view-only: the browser does not move the pointer, so the pointer of the remote screen should be in the picture;
        # whether the VNC server draws it there depends on the server (UltraVNC of the halls did not: setting vnc_cursor)
        cursor = str(access.get("cursor") or options.get("vnc_cursor") or "auto")
        result["cursor"] = ("remote" if read_only else "local") if cursor == "auto" else cursor
        encodings = str(access.get("encodings") or options.get("vnc_encodings") or "").strip()
        if encodings:
            result["encodings"] = encodings
    if kind == "rdp":
        result.update({"security": str(access.get("security") or "any"), "ignore-cert": "true", "resize-method": "display-update"})
    return result


def connection_name(node_id: str, kind: str, read_only: bool) -> str:
    """Latin-1 name of the connection (the browser part of Guacamole encodes identifiers with btoa)."""
    safe = "".join(char if char.isascii() and (char.isalnum() or char in "-_.") else "-" for char in str(node_id)) or "node"
    return f"{safe} {kind.upper()}{' view' if read_only else ''}"


def client_url(public: str, name: str, token: str) -> str:
    """The client page of one connection of the JSON data source (``#/client/<base64(name NUL c NUL json)>?token=``)."""
    identifier = base64.b64encode(f"{name}\0c\0json".encode("latin-1")).decode("ascii")
    return f"{public.rstrip('/')}/#/client/{identifier}?token={token}"


# ---------------------------------------------------------------- the model of a contour


def own_credential(environment_id: str, node_id: str, kind: str) -> str:
    """1.68.0: the secret of the password of one node set from its panel: ``remote.<contour>.<node>.<type>``."""
    return f"remote.{environment_id}.{node_id}.{kind}"


def credential_of(environment_id: str | None, node_id: str, access: dict[str, Any]) -> str | None:
    """The secret of the password: ``credential`` of the model (a shared one, e.g. of a hall) or the node's own (1.68.0)."""
    explicit = access.get("credential")
    if explicit:
        return str(explicit)
    return own_credential(environment_id, node_id, access["type"]) if environment_id else None


def reachable_nodes(model: dict[str, Any], environment_id: str | None = None) -> list[dict[str, Any]]:
    """Nodes with remote access, each with the names of the nodes above it (zone, hall) for grouping.

    With ``environment_id`` an access without ``credential`` gets the node's own secret (1.68.0), ``own`` = True."""
    nodes = {item.get("id"): item for item in model.get("nodes") or [] if isinstance(item, dict) and item.get("id")}

    def path(node: dict[str, Any]) -> list[str]:
        names, seen, parent = [], set(), node.get("parent")
        while parent in nodes and parent not in seen:
            seen.add(parent)
            names.insert(0, nodes[parent].get("name") or parent)
            parent = nodes[parent].get("parent")
        return names

    result = []
    for node in nodes.values():
        access = [item for item in node.get("access") or [] if isinstance(item, dict) and item.get("type") in DEFAULT_PORT]
        if not access:
            continue
        result.append({"id": node["id"], "name": node.get("name") or node["id"], "technology": node.get("technology") or "",
                       "ip": node.get("ip") or [], "path": path(node), "users": node.get("users") or [],
                       "access": [{"index": index, "type": item["type"], "port": item.get("port") or DEFAULT_PORT[item["type"]],
                                   "credential": credential_of(environment_id, node["id"], item),
                                   "own": not item.get("credential"), "user_secret": item.get("user_secret") or None}
                                  for index, item in enumerate(node.get("access") or []) if item in access]})
    return result


def tcp_open(host: str, port: int, timeout: float) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def client_address(request: Request) -> str:
    """1.106.0: the last hop of X-Forwarded-For - the one nginx added; the first ones are written by the client himself."""
    from app.auth import client_address as _address  # noqa: PLC0415 - auth imports the modules

    return _address(request)


def allowed(address: str, rule: str) -> bool:
    networks = [part.strip() for part in str(rule or "").split(",") if part.strip()]
    if not networks:
        return True
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    for network in networks:
        try:
            if ip in ipaddress.ip_network(network, strict=False):
                return True
        except ValueError:
            continue
    return False


