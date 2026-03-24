-- Seed default redetermination states
-- Preserves admin customizations - only inserts states that don't already exist
-- If admin edits or deletes states, changes are preserved

INSERT INTO redetermination_states (
  medicaid_state, code, label, description, final_flag, comment_required, system_controlled, sla_days, alert_days_before, color, icon, sort_order, active
) VALUES
  (
    'DEFAULT',
    'auto_approved',
    'Auto-Approved',
    'Automatically approved by batch job based on compliance threshold',
    true, -- FINAL - auto-approval is a terminal state
    false, -- no comment required
    true, -- SYSTEM CONTROLLED - set by batch job, not editable
    NULL, -- no SLA
    NULL, -- no alerts
    'green',
    'check-circle',
    1,
    true
  ),
  (
    'DEFAULT',
    'flagged_for_review',
    'Flagged for Review',
    'Flagged for caseworker review (can be set by batch job or manually)',
    false,
    false,
    false, -- Not system controlled - can be set manually for testing
    30, -- 30 day SLA
    7, -- alert 7 days before SLA
    'yellow',
    'flag',
    2,
    true
  ),
  (
    'DEFAULT',
    'awaiting_enrollee',
    'Awaiting Enrollee Response',
    'Waiting for enrollee to provide additional documentation or information',
    false,
    true, -- comment required (explain what was requested)
    false, -- not system controlled
    45, -- 45 day SLA
    14, -- alert 14 days before
    'blue',
    'clock',
    3,
    true
  ),
  (
    'DEFAULT',
    'escalated',
    'Escalated',
    'Escalated to supervisor or manager for special review',
    false,
    true, -- comment required (explain escalation reason)
    false, -- not system controlled
    15, -- 15 day SLA for supervisor review
    5,
    'orange',
    'arrow-up-circle',
    4,
    true
  ),
  (
    'DEFAULT',
    'suspension_requested',
    'Suspension Requested',
    'Suspension has been requested pending final review',
    false,
    true, -- comment required (explain suspension basis)
    false, -- not system controlled
    10, -- 10 day SLA before suspension takes effect
    3,
    'red',
    'alert-triangle',
    5,
    true
  ),
  (
    'DEFAULT',
    'waiting_on_appeal',
    'Waiting on Appeal',
    'Enrollee has filed an appeal of the decision',
    false,
    true, -- comment required (reference appeal case)
    false, -- not system controlled
    90, -- 90 day appeal process
    30,
    'purple',
    'scale',
    6,
    true
  ),
  (
    'DEFAULT',
    'approved',
    'Approved',
    'Redetermination approved - enrollee maintains eligibility',
    true, -- TERMINAL
    true, -- comment required for final decision
    false, -- not system controlled
    NULL,
    NULL,
    'green',
    'check',
    7,
    true
  ),
  (
    'DEFAULT',
    'suspended',
    'Suspended',
    'Benefits suspended due to non-compliance',
    true, -- TERMINAL
    true, -- comment required for final decision
    false, -- not system controlled
    NULL,
    NULL,
    'red',
    'x-circle',
    8,
    true
  ),
  (
    'DEFAULT',
    'closed',
    'Closed',
    'Case closed (resolved through escalation, enrollee withdrew, transferred jurisdiction, etc.)',
    true, -- TERMINAL
    true, -- comment required (explain closure reason)
    false, -- not system controlled
    NULL,
    NULL,
    'gray',
    'archive',
    9,
    true
  )
ON CONFLICT (medicaid_state, code) DO NOTHING;
