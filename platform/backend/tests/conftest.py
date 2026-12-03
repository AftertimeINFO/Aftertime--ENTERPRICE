"""Common fixtures of the backend tests (Aftertime 1.93.0).

The tests run in a container started with the ``.env`` of the stand (``docker compose run … api pytest``), so
``AFTERTIME_SECRET_STORE`` may point at the real secret store of the stand (OpenBao). A test that writes a secret must
never reach it: on 03.12 a plugin test wrote the webhook of «Задачі Bitrix24» into OpenBao over the real one. Every test
therefore starts with the database provider (values in the rows the test itself saves and restores); a test that needs
another provider sets it with ``secret_store.set_backend(...)``.
"""

import pytest


@pytest.fixture(autouse=True)
def _secret_store_of_the_tests():
    from app import secret_store

    secret_store.set_backend(secret_store.PROVIDERS["database"]())
    yield
    secret_store.set_backend(None)
