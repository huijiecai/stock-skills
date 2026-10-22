-- 0002: 基础设施四件套
-- stored_objects 储物间（封存不可变） / outbox_events 交接单 / idempotency_records 防手抖 / audit_events 录像

-- ── 储物间：所有文件字节的唯一入口，封存后不可改 ──────────────────────────
CREATE TABLE stored_objects (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           uuid NOT NULL REFERENCES users(id),
    storage_key       text NOT NULL,
    file_name         text NOT NULL DEFAULT '',
    mime_type         text NOT NULL,
    byte_size         bigint NOT NULL CHECK (byte_size > 0),
    sha256            char(64) NOT NULL,
    upload_status     text NOT NULL DEFAULT 'pending' CHECK (upload_status IN ('pending', 'sealed')),
    upload_expires_at timestamptz NOT NULL,
    sealed_at         timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, storage_key)
);

CREATE INDEX stored_objects_hash_idx ON stored_objects (user_id, sha256, byte_size);
CREATE INDEX stored_objects_pending_expiry_idx ON stored_objects (upload_expires_at)
    WHERE upload_status = 'pending';

ALTER TABLE stored_objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE stored_objects FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_all ON stored_objects FOR ALL
    USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

-- 封存保护：sealed 行禁改禁删；pending 只允许身份列不动的前提下整体封存
CREATE FUNCTION stored_objects_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.upload_status = 'sealed' THEN
            RAISE EXCEPTION 'sealed stored object is immutable';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.upload_status = 'sealed' THEN
        RAISE EXCEPTION 'sealed stored object is immutable';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.storage_key IS DISTINCT FROM OLD.storage_key
       OR NEW.file_name IS DISTINCT FROM OLD.file_name
       OR NEW.mime_type IS DISTINCT FROM OLD.mime_type
       OR NEW.byte_size IS DISTINCT FROM OLD.byte_size
       OR NEW.sha256 IS DISTINCT FROM OLD.sha256 THEN
        RAISE EXCEPTION 'stored object identity columns are immutable';
    END IF;
    IF NEW.upload_status = 'sealed' THEN
        NEW.sealed_at := coalesce(NEW.sealed_at, now());
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER stored_objects_guard_trg
    BEFORE UPDATE OR DELETE ON stored_objects
    FOR EACH ROW EXECUTE FUNCTION stored_objects_guard();

-- ── 交接单：领域写入与"通知别人"同一个事务落库，永不漏传 ──────────────────
CREATE TABLE outbox_events (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        uuid NOT NULL REFERENCES users(id),
    stream_key     text NOT NULL,
    stream_seq     bigint NOT NULL,
    aggregate_type text NOT NULL,
    aggregate_id   uuid,
    event_type     text NOT NULL,
    payload        jsonb NOT NULL DEFAULT '{}'::jsonb,
    occurred_at    timestamptz NOT NULL DEFAULT now(),
    published_at   timestamptz,
    attempts       int NOT NULL DEFAULT 0,
    last_error     text,
    UNIQUE (user_id, stream_key, stream_seq)
);

CREATE INDEX outbox_unpublished_idx ON outbox_events (id) WHERE published_at IS NULL;

ALTER TABLE outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_events FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_all ON outbox_events FOR ALL
    USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

-- ── 防手抖：同 key 同请求返回原结果，不同请求拒绝 ─────────────────────────
CREATE TABLE idempotency_records (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        uuid NOT NULL REFERENCES users(id),
    scope          text NOT NULL,
    idempotency_key text NOT NULL,
    request_hash   text NOT NULL,
    response_code  int,
    response_body  jsonb,
    resource_type  text,
    resource_id    text,
    expires_at     timestamptz NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, scope, idempotency_key)
);

ALTER TABLE idempotency_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_records FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_all ON idempotency_records FOR ALL
    USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
    WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

-- ── 录像：谁、几点、动了什么；应用角色只许追加，不许改删 ──────────────────
CREATE TABLE audit_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_type    text NOT NULL CHECK (actor_type IN ('user', 'model', 'system')),
    actor_id      text NOT NULL,
    action        text NOT NULL,
    resource_type text NOT NULL,
    resource_id   text NOT NULL,
    before_hash   text,
    after_hash    text,
    metadata      jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id      text,
    occurred_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_resource_idx ON audit_events (resource_type, resource_id, occurred_at);

-- ── 应用角色权限 ─────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE ON stored_objects TO platform_app;
GRANT SELECT, INSERT ON outbox_events TO platform_app;
GRANT SELECT, INSERT, UPDATE ON idempotency_records TO platform_app;
GRANT INSERT ON audit_events TO platform_app;
