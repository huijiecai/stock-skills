-- 0001: 身份与租户（users / identities / sessions）
-- 规矩：RLS 强制租户隔离；注册与登录解析只经 BYPASSRLS 的 auth_resolver 函数。

CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE users (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email        citext NOT NULL UNIQUE,
    display_name text   NOT NULL DEFAULT '',
    status       text   NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    locale       text   NOT NULL DEFAULT 'zh-CN',
    timezone     text   NOT NULL DEFAULT 'Asia/Shanghai',
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identities (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES users(id),
    provider        text NOT NULL,
    subject         text NOT NULL,
    credential_hash text NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, subject)
);

CREATE TABLE sessions (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users(id),
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_idx ON sessions (user_id);

-- ── RLS：应用角色（platform_app）只能看到自己的行 ─────────────────────────
ALTER TABLE users      ENABLE ROW LEVEL SECURITY;
ALTER TABLE users      FORCE ROW LEVEL SECURITY;
ALTER TABLE identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE identities FORCE ROW LEVEL SECURITY;
ALTER TABLE sessions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions   FORCE ROW LEVEL SECURITY;

CREATE POLICY users_select ON users FOR SELECT
    USING (id = nullif(current_setting('app.user_id', true), '')::uuid);
-- users 无 INSERT 策略：注册只经 auth_register（platform_auth, BYPASSRLS）

CREATE POLICY tenant_all ON identities FOR ALL
    USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY tenant_all ON sessions FOR ALL
    USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

-- ── 角色：auth_resolver（不可登录、绕过 RLS、只持有函数）+ 应用角色 ───────
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'platform_auth') THEN
        CREATE ROLE platform_auth NOLOGIN BYPASSRLS;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'platform_app') THEN
        CREATE ROLE platform_app LOGIN PASSWORD '{{APP_ROLE_PASSWORD}}';
    END IF;
END $$;

-- ── auth_resolver 函数：只返回登录所需最小信封，防止枚举 ──────────────────
CREATE OR REPLACE FUNCTION auth_register(
    p_email text, p_display_name text, p_credential_hash text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user_id uuid;
BEGIN
    INSERT INTO users (email, display_name)
    VALUES (p_email, p_display_name)
    RETURNING id INTO v_user_id;
    INSERT INTO identities (user_id, provider, subject, credential_hash)
    VALUES (v_user_id, 'password', lower(p_email), p_credential_hash);
    RETURN v_user_id;
END $$;

CREATE OR REPLACE FUNCTION auth_resolve_by_email(p_email text)
RETURNS TABLE (user_id uuid, credential_hash text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT i.user_id, i.credential_hash, u.status
    FROM identities i
    JOIN users u ON u.id = i.user_id
    WHERE i.provider = 'password' AND i.subject = lower(p_email)
    LIMIT 1
$$;

CREATE OR REPLACE FUNCTION auth_create_session(
    p_user_id uuid, p_token_hash text, p_expires_at timestamptz
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    INSERT INTO sessions (user_id, token_hash, expires_at)
    VALUES (p_user_id, p_token_hash, p_expires_at)
    RETURNING id
$$;

CREATE OR REPLACE FUNCTION auth_resolve_by_token(p_token_hash text)
RETURNS TABLE (user_id uuid, session_id uuid, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT s.user_id, s.id, u.status
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = p_token_hash
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
      AND u.status = 'active'
$$;

ALTER FUNCTION auth_register(text, text, text)               OWNER TO platform_auth;
ALTER FUNCTION auth_resolve_by_email(text)                   OWNER TO platform_auth;
ALTER FUNCTION auth_create_session(uuid, text, timestamptz)  OWNER TO platform_auth;
ALTER FUNCTION auth_resolve_by_token(text)                   OWNER TO platform_auth;

-- BYPASSRLS 只绕过行策略，表权限仍需显式授予（definer 函数执行时生效）
GRANT SELECT, INSERT ON users TO platform_auth;
GRANT SELECT, INSERT ON identities TO platform_auth;
GRANT SELECT ON sessions TO platform_auth;
GRANT INSERT ON sessions TO platform_auth;

REVOKE ALL ON FUNCTION auth_register(text, text, text)              FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_resolve_by_email(text)                  FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_create_session(uuid, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_resolve_by_token(text)                  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION auth_register(text, text, text)              TO platform_app;
GRANT EXECUTE ON FUNCTION auth_resolve_by_email(text)                  TO platform_app;
GRANT EXECUTE ON FUNCTION auth_create_session(uuid, text, timestamptz) TO platform_app;
GRANT EXECUTE ON FUNCTION auth_resolve_by_token(text)                  TO platform_app;

-- 应用角色日常权限：users 只读（RLS 限本人）；sessions 只能吊销自己的
GRANT SELECT ON users TO platform_app;
GRANT SELECT ON sessions TO platform_app;
GRANT UPDATE (revoked_at) ON sessions TO platform_app;
