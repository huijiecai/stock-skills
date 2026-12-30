-- 0005: AI 创建系统提案
-- 目标：无系统上下文时，AI 可以提出“创建系统 + 初始阶段”的结构化提案；
--       确认前不写任何系统数据，确认后原子创建系统、修订和阶段。
-- 约束：patch_system_draft 必须有目标；create_system 必须没有目标。

ALTER TABLE action_proposals
    DROP CONSTRAINT IF EXISTS action_proposals_action_type_check;

ALTER TABLE action_proposals
    ALTER COLUMN target_system_id DROP NOT NULL,
    ALTER COLUMN target_draft_id DROP NOT NULL,
    ALTER COLUMN base_system_revision_id DROP NOT NULL;

ALTER TABLE action_proposals
    ADD CONSTRAINT action_proposals_action_type_check
    CHECK (action_type IN ('patch_system_draft','create_system'));

ALTER TABLE action_proposals
    ADD CONSTRAINT action_proposals_targets_by_type
    CHECK (
        (action_type = 'patch_system_draft'
            AND target_system_id IS NOT NULL
            AND target_draft_id IS NOT NULL
            AND base_system_revision_id IS NOT NULL)
        OR
        (action_type = 'create_system'
            AND target_system_id IS NULL
            AND target_draft_id IS NULL
            AND base_system_revision_id IS NULL)
    );
