-- Convert monthly_compliance_history from table to VIEW (PRODUCTION VERSION)
-- This ensures data is always up-to-date and can't get out of sync
--
-- IMPROVEMENTS IN THIS VERSION:
-- 1. Deterministic IDs: Uses user_id-YYYYMM format (stable across queries)
-- 2. Index-friendly queries: Date range comparisons instead of EXTRACT functions
-- 3. Complete coverage: Generates rows for ALL users who existed in the system during each month
-- 4. Correct enum casing: Title Case to match schema ('Compliant', 'Non-Compliant', 'Exempt', 'Not Required')
-- 5. Federal age-based defaults: Automatically applies SSA §1902(xx) rules (80 hrs for ages 19-64)
-- 6. Includes timestamp columns for compatibility with existing code
-- 7. Reason column: Only shows text for exemptions/age, returns NULL for hours-based compliance so frontend shows "XX/YY hours"
-- 8. NEW: Calendar-day PRORATION of required hours when exemptions or mid-month enrollment occur
--    required_hours = CEIL(base_hours * eligible_days / days_in_month), capped to [0, base_hours]
-- 9. ENROLLEES TABLE: Reads enrollee-specific fields from enrollees table only (Phase 4 cleanup complete)
--    - medicaid_start_date: enrollees.medicaid_start_date
--    - birthdate: enrollees.birthdate
--    - next_redetermination_due: enrollees.next_redetermination_due

-- Step 1: Drop the old table/view if it exists (VIEW first, then TABLE)
DROP VIEW IF EXISTS monthly_compliance_history CASCADE;
DROP VIEW IF EXISTS monthly_compliance_history_v2 CASCADE;
DROP TABLE IF EXISTS monthly_compliance_history CASCADE;

-- Step 2: Create the improved VIEW
CREATE VIEW monthly_compliance_history AS
WITH all_months AS (
  -- Generate all months from 24 months ago to current month
  -- This ensures we always have compliance history rows even for months with no activities
  SELECT date_trunc('month', generate_series(
    date_trunc('month', now() - INTERVAL '24 months'),
    date_trunc('month', now()),
    '1 month'::interval
  ))::date AS month_start
  UNION
  -- Also include any historical months that have data (for older activities)
  SELECT DISTINCT date_trunc('month', d)::date AS month_start
  FROM (
    SELECT activity_start_date AS d FROM activities WHERE activity_start_date <= now()
    UNION
    SELECT effective_date AS d FROM user_exemption_history WHERE effective_date <= now()
    UNION
    SELECT created_at AS d FROM users WHERE created_at <= now()
    UNION
    -- Get medicaid_start_date from enrollees table
    SELECT e.medicaid_start_date AS d 
    FROM enrollees e
    WHERE e.medicaid_start_date IS NOT NULL 
      AND e.medicaid_start_date <= now()
  ) dates
),
month_series AS (
  -- Cross join users with all months where user was enrolled (uses medicaid_start_date, not created_at)
  SELECT 
    u.id AS user_id,
    -- Get medicaid_start_date from enrollees table, fallback to created_at
    COALESCE(e.medicaid_start_date, u.created_at)::date AS enrollment_start_date,
    am.month_start,
    (am.month_start + INTERVAL '1 month - 1 day')::date AS month_end
  FROM users u
  LEFT JOIN enrollees e ON e.user_id = u.id
  CROSS JOIN all_months am
  WHERE u.user_role = 'enrollee'
    AND COALESCE(e.medicaid_start_date, u.created_at) <= (am.month_start + INTERVAL '1 month' - INTERVAL '1 second')
),
monthly_calc AS (
  SELECT
    -- deterministic id (varchar) stable across selects
    (ms.user_id || '-' || to_char(ms.month_start, 'YYYYMM'))::varchar AS id,

    ms.user_id,
    EXTRACT(YEAR  FROM ms.month_start)::int AS year,
    EXTRACT(MONTH FROM ms.month_start)::int AS month,
    to_char(ms.month_start, 'YYYYMM')::int AS month_key,

    /* Sum hours within [month_start, next_month) so the query is index-friendly */
    COALESCE((
      SELECT SUM(a.hours::numeric)
      FROM activities a
      WHERE a.user_id = ms.user_id
        AND a.activity_start_date >= ms.month_start
        AND a.activity_start_date <  (ms.month_start + INTERVAL '1 month')
    ), 0)::numeric AS total_hours,

    /* Age at month_start - Use birthdate from enrollees table */
    (
      SELECT DATE_PART('year', AGE(ms.month_start::timestamp with time zone, e.birthdate))::int
      FROM enrollees e
      WHERE e.user_id = ms.user_id AND e.birthdate IS NOT NULL
    ) AS user_age_at_month,

    /* Any approved exemption overlapping the month (for naming/flagging) 
       Priority: Longest lasting exemption (permanent first, then by duration DESC) */
    (
      SELECT ueh.id
      FROM user_exemption_history ueh
      WHERE ueh.user_id = ms.user_id
        AND ueh.status = 'approved'
        AND ueh.effective_date <= (ms.month_end + INTERVAL '1 second' - INTERVAL '1 second') -- <= month_end
        AND (ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL OR ueh.expiration_date >= ms.month_start)
      ORDER BY 
        CASE WHEN ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL THEN 1 ELSE 0 END DESC,
        COALESCE(ueh.expiration_date::date, '9999-12-31'::date) - ueh.effective_date::date DESC,
        ueh.effective_date DESC
      LIMIT 1
    ) AS active_exemption_id,

    (
      SELECT me.exemption_name
      FROM user_exemption_history ueh
      JOIN medicaid_exemptions me ON me.id = ueh.medicaid_exemption_id
      WHERE ueh.user_id = ms.user_id
        AND ueh.status = 'approved'
        AND ueh.effective_date <= ms.month_end
        AND (ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL OR ueh.expiration_date >= ms.month_start)
      ORDER BY 
        CASE WHEN ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL THEN 1 ELSE 0 END DESC,
        COALESCE(ueh.expiration_date::date, '9999-12-31'::date) - ueh.effective_date::date DESC,
        ueh.effective_date DESC
      LIMIT 1
    ) AS exemption_name,
    
    (
      SELECT ueh.effective_date::date
      FROM user_exemption_history ueh
      WHERE ueh.user_id = ms.user_id
        AND ueh.status = 'approved'
        AND ueh.effective_date <= ms.month_end
        AND (ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL OR ueh.expiration_date >= ms.month_start)
      ORDER BY 
        CASE WHEN ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL THEN 1 ELSE 0 END DESC,
        COALESCE(ueh.expiration_date::date, '9999-12-31'::date) - ueh.effective_date::date DESC,
        ueh.effective_date DESC
      LIMIT 1
    ) AS exemption_effective_date,
    
    (
      SELECT ueh.expiration_date::date
      FROM user_exemption_history ueh
      WHERE ueh.user_id = ms.user_id
        AND ueh.status = 'approved'
        AND ueh.effective_date <= ms.month_end
        AND (ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL OR ueh.expiration_date >= ms.month_start)
      ORDER BY 
        CASE WHEN ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL THEN 1 ELSE 0 END DESC,
        COALESCE(ueh.expiration_date::date, '9999-12-31'::date) - ueh.effective_date::date DESC,
        ueh.effective_date DESC
      LIMIT 1
    ) AS exemption_expiration_date,

    /* ---- PRORATION SUPPORT ---- */

    /* Base (unprorated) required hours: always 80 for ages 19-64, adjusted by age/exemptions in proration step */
    80::numeric AS base_required_hours,

    /* Days in month (calendar days) */
    (ms.month_end - ms.month_start + 1)::int AS days_in_month,

    /* Non-enrolled days this month (before medicaid_start_date or created_at) */
    GREATEST(0,
      (LEAST(ms.enrollment_start_date - 1, ms.month_end) - ms.month_start + 1)
    )::int AS non_enrolled_days,

    /* Exempt days overlapping the month (from longest lasting exemption only) */
    COALESCE((
      SELECT COALESCE(
        (LEAST(COALESCE(ueh.expiration_date::date, ms.month_end), ms.month_end)
         - GREATEST(ueh.effective_date::date, ms.month_start) + 1
        )::int, 0)
      FROM user_exemption_history ueh
      WHERE ueh.user_id = ms.user_id
        AND ueh.status = 'approved'
        AND ueh.effective_date::date <= ms.month_end
        AND (ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL OR ueh.expiration_date::date >= ms.month_start)
      ORDER BY 
        CASE WHEN ueh.is_permanent = TRUE OR ueh.expiration_date IS NULL THEN 1 ELSE 0 END DESC,
        COALESCE(ueh.expiration_date::date, '9999-12-31'::date) - ueh.effective_date::date DESC,
        ueh.effective_date DESC
      LIMIT 1
    ), 0) AS exempt_days

  FROM month_series ms
),
proration AS (
  SELECT
    mc.*,

    /* Eligible days = calendar days - non-enrolled days - exempt days.
       Floor at 0, cap at days_in_month. */
    LEAST(mc.days_in_month,
      GREATEST(0, mc.days_in_month - mc.non_enrolled_days - mc.exempt_days)
    )::int AS eligible_days,

    /* Age-based "not required" shortcut flags */
    (mc.user_age_at_month IS NOT NULL AND mc.user_age_at_month < 19) AS is_under19,
    (mc.user_age_at_month IS NOT NULL AND mc.user_age_at_month >= 65) AS is_65plus
  FROM monthly_calc mc
),
final AS (
  SELECT
    p.*,

    /* Prorated required hours:
       - If age <19 or 65+, required = 0 (Not Required).
       - Else CEIL(base_required_hours * eligible_days / days_in_month), bounded to [0, base_required_hours].
    */
    CASE
      WHEN p.is_under19 OR p.is_65plus THEN 0
      ELSE LEAST(
             p.base_required_hours,
             GREATEST(
               0,
               CEIL(p.base_required_hours * (p.eligible_days::numeric / NULLIF(p.days_in_month,0)))
             )
           )::numeric
    END AS required_hours
  FROM proration p
),
redetermination AS (
  SELECT DISTINCT ON (f.user_id)
    f.user_id,
    rr.review_period_end AS last_redetermination_date,
    -- Use next_redetermination_due from enrollees table, fallback to created_at + 6 months
    COALESCE(e.next_redetermination_due, u.created_at + INTERVAL '6 months') AS next_redetermination_due,
    rs.code AS redetermination_status,
    CASE
      WHEN COALESCE(e.next_redetermination_due, u.created_at + INTERVAL '6 months') <= now()::date THEN TRUE
      ELSE FALSE
    END AS redetermination_due
  FROM final f
  JOIN users u ON u.id = f.user_id
  LEFT JOIN enrollees e ON e.user_id = f.user_id
  LEFT JOIN redetermination_reviews rr ON rr.user_id = f.user_id
  LEFT JOIN redetermination_states rs ON rs.id = rr.state_id
  ORDER BY f.user_id, rr.review_period_end DESC NULLS LAST
),
alert_summary AS (
  -- Aggregate alerts by user, year, month
  SELECT
    ua.user_id,
    ua.year,
    ua.month,
    COUNT(*)::int AS alert_count,
    SUM(ua.points)::int AS total_alert_points,
    COUNT(*) FILTER (WHERE ua.severity = 'high')::int AS high_severity_alerts,
    COUNT(*) FILTER (WHERE ua.severity = 'medium')::int AS medium_severity_alerts,
    COUNT(*) FILTER (WHERE ua.severity = 'low')::int AS low_severity_alerts
  FROM user_alerts ua
  GROUP BY ua.user_id, ua.year, ua.month
)
SELECT
  f.id, f.user_id, f.year, f.month, f.month_key,
  f.total_hours, f.required_hours,
  
  /* Compliance status:
     - If age <19 or 65+: 'Exempt' (federal age-based exemption)
     - Else if required_hours = 0 AND there is any exemption overlapping: 'Exempt' (manual exemption)
     - Else compare total_hours vs required_hours
  */
  CASE
    WHEN f.is_under19 OR f.is_65plus THEN 'Exempt'
    WHEN (NOT (f.is_under19 OR f.is_65plus))
         AND f.required_hours = 0
         AND f.active_exemption_id IS NOT NULL THEN 'Exempt'
    WHEN f.total_hours >= f.required_hours THEN 'Compliant'
    ELSE 'Non-Compliant'
  END::compliance_status AS compliance_status,

  /* Reason: Only show text for exemptions/age, otherwise NULL so frontend shows hours */
  CASE
    WHEN f.is_under19 THEN 'Under 19'
    WHEN f.is_65plus THEN 'Age 65+'
    WHEN f.required_hours = 0 AND f.active_exemption_id IS NOT NULL THEN f.exemption_name
    ELSE NULL
  END AS reason,
  
  f.active_exemption_id,
  
  /* Exemption Name: Include both age-based and manual exemptions */
  CASE
    WHEN f.is_under19 THEN 'Under 19'
    WHEN f.is_65plus THEN 'Age 65+'
    ELSE f.exemption_name
  END AS exemption_name,
  
  f.exemption_effective_date,
  f.exemption_expiration_date,
  
  f.user_age_at_month,
  
  -- Redetermination fields (from latest review)
  r.last_redetermination_date,
  r.next_redetermination_due,
  r.redetermination_status,
  r.redetermination_due,
  
  -- Alert fields (aggregated by month)
  COALESCE(a.alert_count, 0)::int AS alert_count,
  COALESCE(a.total_alert_points, 0)::int AS total_alert_points,
  COALESCE(a.high_severity_alerts, 0)::int AS high_severity_alerts,
  COALESCE(a.medium_severity_alerts, 0)::int AS medium_severity_alerts,
  COALESCE(a.low_severity_alerts, 0)::int AS low_severity_alerts,
  
  -- Extra visibility fields (optional to keep; helpful for audits/debug):
  f.days_in_month, f.non_enrolled_days, f.exempt_days, f.eligible_days, f.base_required_hours,
  now() AS created_at,
  now() AS updated_at
FROM final f
LEFT JOIN redetermination r ON r.user_id = f.user_id
LEFT JOIN alert_summary a ON a.user_id = f.user_id AND a.year = f.year AND a.month = f.month;

-- Grant access to the view
GRANT SELECT ON monthly_compliance_history TO PUBLIC;

-- Note: The old recalc_user_month function is no longer needed since the VIEW is always up-to-date
-- You can optionally drop it:
-- DROP FUNCTION IF EXISTS recalc_user_month(VARCHAR, INT, INT);
