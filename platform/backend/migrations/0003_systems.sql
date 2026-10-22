-- 0003: Systems 域（定义世界）
-- 交易系统 / 短码注册表 / 工作草稿 / 不可变修订链及子表 / 发布版
-- 规矩：修订与发布版永不可变（应用角色无 UPDATE/DELETE + 触发器阻断）；
--       短码历史不释放；所有用户域表带 user_id 并启用 RLS。

-- ── 系统身份 ─────────────────────────────────────────────────────────────
CREATE TABLE trading_systems (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES users(id),
    current_code_id uuid,
    code_frozen_at  timestamptz,
    archived_at     timestamptz,
    lock_revision   int NOT NULL DEFAULT 0,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, id)
);

CREATE TABLE system_code_registry (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users(id),
    system_id   uuid NOT NULL REFERENCES trading_systems(id),
    code        text NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9]{1,5}$'),
    assigned_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, code),
    UNIQUE (user_id, id),
    UNIQUE (user_id, system_id, id)
);

ALTER TABLE trading_systems
    ADD CONSTRAINT trading_systems_current_code_fk
    FOREIGN KEY (user_id, current_code_id)
    REFERENCES system_code_registry (user_id, id)
    DEFERRABLE INITIALLY DEFERRED;

-- ── 阶段身份与短码 ───────────────────────────────────────────────────────
CREATE TABLE stages (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES users(id),
    system_id       uuid NOT NULL REFERENCES trading_systems(id),
    current_code_id uuid,
    code_frozen_at  timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    UNIQUE (user_id, system_id, id)
);

CREATE TABLE stage_code_registry (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users(id),
    system_id   uuid NOT NULL REFERENCES trading_systems(id),
    stage_id    uuid NOT NULL REFERENCES stages(id),
    code        text NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9]{1,5}$'),
    assigned_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (system_id, code),
    UNIQUE (user_id, id),
    UNIQUE (user_id, system_id, id),
    UNIQUE (user_id, stage_id, id)
);

ALTER TABLE stages
    ADD CONSTRAINT stages_current_code_fk
    FOREIGN KEY (user_id, system_id, current_code_id)
    REFERENCES stage_code_registry (user_id, system_id, id)
    DEFERRABLE INITIALLY DEFERRED;

-- ── 不可变修订链 ─────────────────────────────────────────────────────────
CREATE TABLE system_revisions (
    id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                     uuid NOT NULL REFERENCES users(id),
    system_id                   uuid NOT NULL REFERENCES trading_systems(id),
    system_code_id              uuid NOT NULL REFERENCES system_code_registry(id),
    revision_no                 int NOT NULL,
    parent_revision_id          uuid,
    restored_from_revision_id   uuid,
    base_release_id             uuid,
    name                        text NOT NULL,
    icon_key                    text NOT NULL DEFAULT 'folder',
    description                 text NOT NULL DEFAULT '',
    objective                   text NOT NULL DEFAULT '',
    applicability               text NOT NULL DEFAULT '',
    schema_version              int NOT NULL DEFAULT 1,
    content_hash                text NOT NULL,
    change_source               text NOT NULL CHECK (change_source IN
        ('create','edit','stage_add','stage_update','stage_remove','stage_reorder','restore','ai_apply')),
    change_summary              jsonb NOT NULL DEFAULT '{}'::jsonb,
    change_summary_schema_version int NOT NULL DEFAULT 1,
    created_by_user_id          uuid NOT NULL REFERENCES users(id),
    created_at                  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, system_id, revision_no),
    UNIQUE (user_id, system_id, id),
    UNIQUE (user_id, id)
);

ALTER TABLE system_revisions
    ADD CONSTRAINT system_revisions_parent_fk
    FOREIGN KEY (user_id, system_id, parent_revision_id)
    REFERENCES system_revisions (user_id, system_id, id);
ALTER TABLE system_revisions
    ADD CONSTRAINT system_revisions_restored_from_fk
    FOREIGN KEY (user_id, system_id, restored_from_revision_id)
    REFERENCES system_revisions (user_id, system_id, id);
ALTER TABLE system_revisions
    ADD CONSTRAINT system_revisions_code_fk
    FOREIGN KEY (user_id, system_code_id)
    REFERENCES system_code_registry (user_id, id);

-- ── 工作草稿：只存"当前修订指针" + 并发版本 ────────────────────────────────
CREATE TABLE system_drafts (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid NOT NULL REFERENCES users(id),
    system_id           uuid NOT NULL UNIQUE REFERENCES trading_systems(id),
    current_revision_id uuid NOT NULL,
    lock_revision       int NOT NULL DEFAULT 1,
    updated_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, id)
);

ALTER TABLE system_drafts
    ADD CONSTRAINT system_drafts_current_revision_fk
    FOREIGN KEY (user_id, system_id, current_revision_id)
    REFERENCES system_revisions (user_id, system_id, id)
    DEFERRABLE INITIALLY DEFERRED;

-- ── 修订内的阶段配置 ─────────────────────────────────────────────────────
CREATE TABLE revision_stages (
    id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                     uuid NOT NULL REFERENCES users(id),
    system_revision_id          uuid NOT NULL REFERENCES system_revisions(id),
    stage_id                    uuid NOT NULL REFERENCES stages(id),
    stage_code_id               uuid NOT NULL REFERENCES stage_code_registry(id),
    name                        text NOT NULL,
    icon_key                    text NOT NULL DEFAULT 'stage',
    description                 text NOT NULL DEFAULT '',
    position                    int NOT NULL,
    strategy_text               text NOT NULL DEFAULT '',
    model_policy                jsonb NOT NULL DEFAULT '{}'::jsonb,
    model_policy_schema_version int NOT NULL DEFAULT 1,
    tool_permission_policy      jsonb NOT NULL DEFAULT '{}'::jsonb,
    permission_schema_version   int NOT NULL DEFAULT 1,
    runtime_schema_version      int NOT NULL DEFAULT 1,
    created_at                  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, system_revision_id, stage_id),
    UNIQUE (user_id, system_revision_id, position),
    UNIQUE (user_id, id)
);

ALTER TABLE revision_stages
    ADD CONSTRAINT revision_stages_stage_fk
    FOREIGN KEY (user_id, stage_id) REFERENCES stages (user_id, id);
ALTER TABLE revision_stages
    ADD CONSTRAINT revision_stages_stage_code_fk
    FOREIGN KEY (user_id, stage_id, stage_code_id)
    REFERENCES stage_code_registry (user_id, stage_id, id);
ALTER TABLE revision_stages
    ADD CONSTRAINT revision_stages_revision_fk
    FOREIGN KEY (user_id, system_revision_id) REFERENCES system_revisions (user_id, id);

-- ── 输出身份与修订内输出契约 ─────────────────────────────────────────────
CREATE TABLE stage_outputs (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users(id),
    system_id  uuid NOT NULL REFERENCES trading_systems(id),
    stage_id   uuid NOT NULL REFERENCES stages(id),
    output_key text NOT NULL CHECK (output_key ~ '^[a-z][a-z0-9_]{1,31}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (stage_id, output_key),
    UNIQUE (user_id, id)
);

CREATE TABLE revision_stage_outputs (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            uuid NOT NULL REFERENCES users(id),
    system_revision_id uuid NOT NULL REFERENCES system_revisions(id),
    stage_output_id    uuid NOT NULL REFERENCES stage_outputs(id),
    stage_id           uuid NOT NULL REFERENCES stages(id),
    name               text NOT NULL,
    artifact_type      text NOT NULL DEFAULT 'document'
        CHECK (artifact_type IN ('document','table','structured','image','file')),
    output_schema      jsonb,
    schema_version     int NOT NULL DEFAULT 1,
    created_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, system_revision_id, stage_output_id),
    UNIQUE (user_id, id)
);

ALTER TABLE revision_stage_outputs
    ADD CONSTRAINT revision_stage_outputs_output_fk
    FOREIGN KEY (user_id, stage_output_id) REFERENCES stage_outputs (user_id, id);
ALTER TABLE revision_stage_outputs
    ADD CONSTRAINT revision_stage_outputs_revision_fk
    FOREIGN KEY (user_id, system_revision_id) REFERENCES system_revisions (user_id, id);

-- ── 输入契约：引用同一修订内更早阶段的输出 ────────────────────────────────
CREATE TABLE revision_stage_inputs (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                uuid NOT NULL REFERENCES users(id),
    system_revision_id     uuid NOT NULL REFERENCES system_revisions(id),
    stage_id               uuid NOT NULL,
    input_key              text NOT NULL,
    source_stage_output_id uuid NOT NULL,
    required               boolean NOT NULL DEFAULT true,
    fallback_policy        text NOT NULL DEFAULT 'fail',
    created_at             timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, system_revision_id, stage_id, input_key)
);

ALTER TABLE revision_stage_inputs
    ADD CONSTRAINT revision_stage_inputs_rev_stage_fk
    FOREIGN KEY (user_id, system_revision_id, stage_id)
    REFERENCES revision_stages (user_id, system_revision_id, stage_id);
ALTER TABLE revision_stage_inputs
    ADD CONSTRAINT revision_stage_inputs_source_fk
    FOREIGN KEY (user_id, source_stage_output_id)
    REFERENCES revision_stage_outputs (user_id, id);

-- ── 触发器身份与修订内触发配置 ───────────────────────────────────────────
CREATE TABLE stage_triggers (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users(id),
    system_id  uuid NOT NULL REFERENCES trading_systems(id),
    stage_id   uuid NOT NULL REFERENCES stages(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, id)
);

CREATE TABLE revision_stage_triggers (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               uuid NOT NULL REFERENCES users(id),
    system_revision_id    uuid NOT NULL REFERENCES system_revisions(id),
    stage_trigger_id      uuid NOT NULL REFERENCES stage_triggers(id),
    stage_id              uuid NOT NULL,
    trigger_type          text NOT NULL CHECK (trigger_type IN ('schedule','event','condition')),
    schedule_expression   text,
    timezone              text,
    source_stage_id       uuid,
    platform_event_key    text,
    condition_expression  text,
    expression_version    int,
    config_schema_version int NOT NULL DEFAULT 1,
    created_at            timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, system_revision_id, stage_trigger_id),
    CHECK (
        (trigger_type = 'schedule'  AND schedule_expression IS NOT NULL AND timezone IS NOT NULL)
        OR
        (trigger_type = 'event'     AND (source_stage_id IS NOT NULL) <> (platform_event_key IS NOT NULL)
                                    AND source_stage_id IS DISTINCT FROM stage_id)
        OR
        (trigger_type = 'condition' AND schedule_expression IS NOT NULL AND timezone IS NOT NULL
                                    AND condition_expression IS NOT NULL AND expression_version IS NOT NULL)
    )
);

ALTER TABLE revision_stage_triggers
    ADD CONSTRAINT revision_stage_triggers_rev_stage_fk
    FOREIGN KEY (user_id, system_revision_id, stage_id)
    REFERENCES revision_stages (user_id, system_revision_id, stage_id);

-- ── 运行前补充字段（阶段作者可选定义）────────────────────────────────────
CREATE TABLE revision_stage_run_fields (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            uuid NOT NULL REFERENCES users(id),
    system_revision_id uuid NOT NULL REFERENCES system_revisions(id),
    stage_id           uuid NOT NULL,
    field_key          text NOT NULL,
    label              text NOT NULL,
    field_type         text NOT NULL DEFAULT 'text'
        CHECK (field_type IN ('text','textarea','number','select')),
    required           boolean NOT NULL DEFAULT false,
    config             jsonb NOT NULL DEFAULT '{}'::jsonb,
    position           int NOT NULL DEFAULT 0,
    created_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, system_revision_id, stage_id, field_key)
);

ALTER TABLE revision_stage_run_fields
    ADD CONSTRAINT revision_stage_run_fields_rev_stage_fk
    FOREIGN KEY (user_id, system_revision_id, stage_id)
    REFERENCES revision_stages (user_id, system_revision_id, stage_id);

-- ── 纪律规则（系统级 / 阶段级同表分 scope）───────────────────────────────
CREATE TABLE revision_discipline_rules (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            uuid NOT NULL REFERENCES users(id),
    system_revision_id uuid NOT NULL REFERENCES system_revisions(id),
    scope              text NOT NULL CHECK (scope IN ('system','stage')),
    stage_id           uuid,
    rule_key           text NOT NULL,
    name               text NOT NULL,
    expression         text NOT NULL DEFAULT '',
    expression_version int NOT NULL DEFAULT 1,
    severity           text NOT NULL DEFAULT 'block' CHECK (severity IN ('block','warn')),
    position           int NOT NULL DEFAULT 0,
    created_at         timestamptz NOT NULL DEFAULT now(),
    CHECK ((scope = 'system' AND stage_id IS NULL) OR (scope = 'stage' AND stage_id IS NOT NULL))
);

CREATE UNIQUE INDEX revision_discipline_system_key_uq
    ON revision_discipline_rules (user_id, system_revision_id, rule_key) WHERE scope = 'system';
CREATE UNIQUE INDEX revision_discipline_stage_key_uq
    ON revision_discipline_rules (user_id, system_revision_id, stage_id, rule_key) WHERE scope = 'stage';

-- ── 发布版：给未发布的修订一次性正式身份 ─────────────────────────────────
CREATE TABLE system_releases (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid NOT NULL REFERENCES users(id),
    system_id           uuid NOT NULL REFERENCES trading_systems(id),
    system_revision_id  uuid NOT NULL,
    version             int NOT NULL,
    release_notes       text NOT NULL DEFAULT '',
    problem_statement   text NOT NULL DEFAULT '',
    expected_impact     text NOT NULL DEFAULT '',
    known_side_effects  text NOT NULL DEFAULT '',
    validation_plan     text NOT NULL DEFAULT '',
    rollback_condition  text NOT NULL DEFAULT '',
    published_by_user_id uuid NOT NULL REFERENCES users(id),
    published_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (system_revision_id),
    UNIQUE (user_id, system_id, version),
    UNIQUE (user_id, id)
);

ALTER TABLE system_releases
    ADD CONSTRAINT system_releases_revision_fk
    FOREIGN KEY (user_id, system_id, system_revision_id)
    REFERENCES system_revisions (user_id, system_id, id);

-- ── 用户原文（来源材料）────────────────────────────────────────────────
CREATE TABLE system_source_materials (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          uuid NOT NULL REFERENCES users(id),
    system_id        uuid NOT NULL REFERENCES trading_systems(id),
    stored_object_id uuid REFERENCES stored_objects(id),
    source_kind      text NOT NULL CHECK (source_kind IN ('text','file','template_snapshot','interview_transcript')),
    label            text NOT NULL,
    inline_text      text,
    added_by_user_id uuid NOT NULL REFERENCES users(id),
    archived_at      timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    CHECK ((source_kind = 'file') = (stored_object_id IS NOT NULL)),
    CHECK ((source_kind = 'text') = (inline_text IS NOT NULL))
);

-- 修订采纳的来源材料（冻结该 Revision 实际采用的原文集合）
CREATE TABLE revision_source_materials (
    id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                    uuid NOT NULL REFERENCES users(id),
    system_revision_id         uuid NOT NULL REFERENCES system_revisions(id),
    system_source_material_id  uuid NOT NULL REFERENCES system_source_materials(id),
    role                       text NOT NULL DEFAULT 'origin',
    ordinal                    int NOT NULL,
    created_at                 timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, system_revision_id, system_source_material_id),
    UNIQUE (user_id, system_revision_id, ordinal)
);

ALTER TABLE revision_source_materials
    ADD CONSTRAINT revision_source_materials_revision_fk
    FOREIGN KEY (user_id, system_revision_id) REFERENCES system_revisions (user_id, id);

-- ── RLS：全部租户隔离 ───────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'trading_systems','system_code_registry','stages','stage_code_registry',
        'system_revisions','system_drafts','revision_stages','stage_outputs',
        'revision_stage_outputs','revision_stage_inputs','stage_triggers',
        'revision_stage_triggers','revision_stage_run_fields',
        'revision_discipline_rules','system_releases','revision_source_materials'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format(
            'CREATE POLICY tenant_all ON %I FOR ALL
             USING (user_id = nullif(current_setting(''app.user_id'', true), '''')::uuid)
             WITH CHECK (user_id = nullif(current_setting(''app.user_id'', true), '''')::uuid)', t);
    END LOOP;
END $$;

-- ── 不可变保护：修订链 / 注册表 / 发布版，应用角色只许 INSERT/SELECT ──────
-- 注：system_source_materials 可归档（只许 UPDATE archived_at），不在整行封锁之列
REVOKE UPDATE, DELETE ON
    system_code_registry, stage_code_registry,
    system_revisions, revision_stages, stage_outputs,
    revision_stage_outputs, revision_stage_inputs, stage_triggers,
    revision_stage_triggers, revision_stage_run_fields,
    revision_discipline_rules, system_releases, revision_source_materials
FROM platform_app;
REVOKE DELETE ON system_source_materials FROM platform_app;

CREATE FUNCTION systems_block_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is immutable', TG_TABLE_NAME;
END $$;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'system_code_registry','stage_code_registry',
        'system_revisions','revision_stages','stage_outputs',
        'revision_stage_outputs','revision_stage_inputs','stage_triggers',
        'revision_stage_triggers','revision_stage_run_fields',
        'revision_discipline_rules','system_releases','revision_source_materials'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I_block_mutation_trg
             BEFORE UPDATE OR DELETE ON %I
             FOR EACH ROW EXECUTE FUNCTION systems_block_mutation()', t, t);
    END LOOP;
END $$;

-- 来源材料：允许归档（archived_at 置值），其余列不可变
CREATE FUNCTION source_material_archive_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'system_source_materials is immutable';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.system_id IS DISTINCT FROM OLD.system_id
       OR NEW.stored_object_id IS DISTINCT FROM OLD.stored_object_id
       OR NEW.source_kind IS DISTINCT FROM OLD.source_kind
       OR NEW.label IS DISTINCT FROM OLD.label
       OR NEW.inline_text IS DISTINCT FROM OLD.inline_text
       OR NEW.added_by_user_id IS DISTINCT FROM OLD.added_by_user_id THEN
        RAISE EXCEPTION 'source material content is immutable';
    END IF;
    IF OLD.archived_at IS NOT NULL AND NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
        RAISE EXCEPTION 'source material already archived';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER source_material_archive_guard_trg
    BEFORE UPDATE OR DELETE ON system_source_materials
    FOR EACH ROW EXECUTE FUNCTION source_material_archive_guard();

-- ── 应用角色权限 ─────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE ON trading_systems TO platform_app;
GRANT SELECT, INSERT, UPDATE ON system_drafts TO platform_app;
GRANT SELECT, INSERT, UPDATE ON stages TO platform_app;
GRANT SELECT, INSERT ON system_code_registry, stage_code_registry TO platform_app;
GRANT SELECT, INSERT ON
    system_revisions, revision_stages, stage_outputs,
    revision_stage_outputs, revision_stage_inputs, stage_triggers,
    revision_stage_triggers, revision_stage_run_fields,
    revision_discipline_rules, system_releases, revision_source_materials,
    system_source_materials
TO platform_app;
GRANT UPDATE (archived_at) ON system_source_materials TO platform_app;
