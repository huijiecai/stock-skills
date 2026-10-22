"""验收 ①：注册 / 登录 / me / 登出 全链路。"""
from contextlib import contextmanager

from starlette.testclient import TestClient

from tests.conftest import authed_client


@contextmanager
def logged_in_client(app, email: str, password: str = "secret123"):
    """用已有账号登录的独立客户端。"""
    with TestClient(app) as c:
        resp = c.post("/api/v1/auth/login", json={"email": email, "password": password})
        assert resp.status_code == 200, resp.text
        yield c


def test_register_login_me_logout(app):
    with authed_client(app, "alice@test.io", display_name="爱丽丝") as (c, user):
        assert user["email"] == "alice@test.io"
        me = c.get("/api/v1/auth/me")
        assert me.status_code == 200, me.text
        assert me.json()["data"]["user"]["email"] == "alice@test.io"
        assert me.json()["data"]["user"]["displayName"] == "爱丽丝"

        # 登出后再访问应 401
        assert c.post("/api/v1/auth/logout").status_code == 200
        assert c.get("/api/v1/auth/me").status_code == 401

    # 重新登录恢复访问
    with logged_in_client(app, "alice@test.io") as c:
        assert c.get("/api/v1/auth/me").status_code == 200


def test_duplicate_email_rejected(app):
    with authed_client(app, "dup@test.io"):
        pass
    from starlette.testclient import TestClient
    with TestClient(app) as c:
        resp = c.post(
            "/api/v1/auth/register",
            json={"email": "dup@test.io", "password": "secret123", "display_name": ""},
        )
        assert resp.status_code == 409
        assert resp.json()["error"]["code"] == "EMAIL_TAKEN"


def test_login_wrong_password(app):
    with authed_client(app, "bob@test.io"):
        pass
    with TestClient(app) as c:
        resp = c.post(
            "/api/v1/auth/login",
            json={"email": "bob@test.io", "password": "wrong-password"},
        )
        assert resp.status_code == 401
        assert resp.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_weak_password_rejected(client):
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": "weak@test.io", "password": "short", "display_name": ""},
    )
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "WEAK_PASSWORD"


def test_me_requires_auth(client):
    resp = client.get("/api/v1/auth/me")
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "AUTH_REQUIRED"
