-- 0006: AI 删除系统（归档）提案
-- 删除是归档语义：不物理删除修订/证据；确认后才归档。
ALTER TABLE action_proposals
    DROP CONSTRAINT IF EXISTS action_proposals_action_type_check;
ALTER TABLE action_proposals
    ADD CONSTRAINT action_proposals_action_type_check
    CHECK (action_type IN ('patch_system_draft','create_system','archive_system'));

ALTER TABLE action_proposals
    DROP CONSTRAINT IF EXISTS action_proposals_targets_by_type;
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
        OR
        (action_type = 'archive_system'
            AND target_system_id IS NOT NULL
            AND target_draft_id IS NULL
            AND base_system_revision_id IS NULL)
    );
