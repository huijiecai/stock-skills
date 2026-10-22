-- 0004: AI 最小闭环（M1）
-- 会话 / 消息（M1 同步生成、插入即冻结）/ 动作提案 / 提案执行
-- 呈现无关：平台级工作台与系统内停靠栏读写同一会话存储（前端设计 §8.5）

CREATE TABLE ai_conversations (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           uuid NOT NULL REFERENCES users(id),
    title             text NOT NULL DEFAULT '',
    context_system_id uuid REFERENCES trading_systems(id),
    lock_revision     int NOT NULL DEFAULT 1,
    created_at        timestamptz NOT NULL DEFAULT now(),
    last_message_at   timestamptz,
    archived_at       timestamptz,
    UNIQUE (user_id, id)
);

CREATE TABLE ai_messages (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL REFERENCES users(id),
    conversation_id uuid NOT NULL REFERENCES ai_conversations(id),
    seq           int NOT NULL,
    role          text NOT NULL CHECK (role IN ('user','assistant')),
    parts         jsonb NOT NULL,
    parts_schema_version int NOT NULL DEFAULT 1,
    status        text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','failed','cancelled')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    completed_at  timestamptz,
    UNIQUE (user_id, conversation_id, seq)
);

CREATE TABLE action_proposals (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 uuid NOT NULL REFERENCES users(id),
    conversation_id         uuid REFERENCES ai_conversations(id),
    source_message_id       uuid REFERENCES ai_messages(id),
    action_type             text NOT NULL CHECK (action_type IN ('patch_system_draft')),
    target_system_id        uuid NOT NULL REFERENCES trading_systems(id),
    target_draft_id         uuid NOT NULL REFERENCES system_drafts(id),
    base_system_revision_id uuid NOT NULL REFERENCES system_revisions(id),
    command_payload         jsonb NOT NULL,
    preview                 jsonb NOT NULL DEFAULT '{}'::jsonb,
    summary                 text NOT NULL DEFAULT '',
    status                  text NOT NULL DEFAULT 'ready'
        CHECK (status IN ('ready','applied','rejected','conflict','failed','expired')),
    lock_revision           int NOT NULL DEFAULT 1,
    created_by_user_id      uuid NOT NULL REFERENCES users(id),
    created_at              timestamptz NOT NULL DEFAULT now(),
    confirmed_at            timestamptz,
    closed_at               timestamptz,
    UNIQUE (user_id, id)
);

CREATE TABLE action_executions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES users(id),
    proposal_id     uuid NOT NULL UNIQUE REFERENCES action_proposals(id),
    idempotency_key text NOT NULL,
    status          text NOT NULL CHECK (status IN ('succeeded','failed')),
    receipt         jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_code      text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    finished_at     timestamptz,
    UNIQUE (user_id, idempotency_key)
);

CREATE TABLE action_execution_results (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid NOT NULL REFERENCES users(id),
    action_execution_id uuid NOT NULL UNIQUE REFERENCES action_executions(id),
    trading_system_id   uuid REFERENCES trading_systems(id),
    system_revision_id  uuid REFERENCES system_revisions(id),
    UNIQUE (user_id, id)
);

-- ── RLS ─────────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'ai_conversations','ai_messages','action_proposals',
        'action_executions','action_execution_results'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format(
            'CREATE POLICY tenant_all ON %I FOR ALL
             USING (user_id = nullif(current_setting(''app.user_id'', true), '''')::uuid)
             WITH CHECK (user_id = nullif(current_setting(''app.user_id'', true), '''')::uuid)', t);
    END LOOP;
END $$;

-- ── 不可变：消息插入即冻结（用户原文不可改是证据链的起点）─────────────────
CREATE FUNCTION ai_messages_block_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ai_messages is immutable';
END $$;

CREATE TRIGGER ai_messages_block_mutation_trg
    BEFORE UPDATE OR DELETE ON ai_messages
    FOR EACH ROW EXECUTE FUNCTION ai_messages_block_mutation();

-- ── 应用角色权限 ─────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE ON ai_conversations TO platform_app;
GRANT SELECT, INSERT ON ai_messages TO platform_app;
GRANT SELECT, INSERT, UPDATE ON action_proposals TO platform_app;
GRANT SELECT, INSERT, UPDATE ON action_executions TO platform_app;
GRANT SELECT, INSERT ON action_execution_results TO platform_app;
