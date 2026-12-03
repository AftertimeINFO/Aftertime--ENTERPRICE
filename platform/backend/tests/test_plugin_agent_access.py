"""1.95.0: ``agentAccess`` of plugin.json - what the token of an agent session may call in the API of a plugin."""

from __future__ import annotations

from pathlib import Path

from app.auth import permissions
from app.plugins import Plugin, registry, validate_manifest

MANIFEST = {"id": "architecture", "name": "Архітектура", "version": "0.1.0", "minAppVersion": "1.0.0",
            "description": "x", "author": "x",
            "agentAccess": {"read": True, "write": [["POST", "^/objects/?$"], ["PUT", "^/objects/[^/]+/elements/[^/]+/?$"]]}}


def test_manifest_rules_are_validated():
    assert validate_manifest(MANIFEST, "1.95.0") == []
    bad = {**MANIFEST, "agentAccess": {"write": [["GET", "^/x"], ["POST", "objects"], ["POST", "^/(("]]}}
    assert len([error for error in validate_manifest(bad, "1.95.0") if error.startswith("agentAccess")]) == 3


def test_session_token_follows_agent_access():
    saved = registry.plugins
    registry.plugins = [Plugin(Path("/tmp/architecture"), MANIFEST), Plugin(Path("/tmp/quiet"), {**MANIFEST, "id": "quiet", "agentAccess": None})]
    try:
        ok = permissions.session_token_path
        assert ok("GET", "/api/v1/plugins/architecture/objects/rm-operator/agent.md", "s1")
        assert ok("POST", "/api/v1/plugins/architecture/objects", "s1")
        assert ok("PUT", "/api/v1/plugins/architecture/objects/rm-operator/elements/UC-03", "s1")
        assert not ok("POST", "/api/v1/plugins/architecture/objects/rm-operator/archive", "s1")
        assert not ok("DELETE", "/api/v1/plugins/architecture/objects", "s1")
        assert not ok("GET", "/api/v1/plugins/quiet/objects", "s1")           # no agentAccess - as before
        assert not ok("GET", "/api/v1/plugins/unknown/x", "s1")
        assert ok("GET", "/api/v1/plugins/mockups/forms", "s1")               # 1.68.0 rules unchanged
        assert ok("POST", "/api/v1/plugins/hooks/sessions/s1/run/update", "s1")
    finally:
        registry.plugins = saved
