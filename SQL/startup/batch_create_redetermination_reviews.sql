-- Batch create redetermination reviews using set-based SQL
-- This function replicates the logic from server/scheduler.ts processRedeterminationReviews()
-- to eliminate N+1 queries and improve performance for large datasets

CREATE OR REPLACE FUNCTION batch_create_redetermination_reviews(
  p_target_state TEXT DEFAULT NULL,
  p_run_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  reviews_created INTEGER,
  auto_approved_count INTEGER,
  flagged_count INTEGER,
  execution_time_ms INTEGER
) 
LANGUAGE plpgsql
AS $$
DECLARE
  v_start_time TIMESTAMP;
  v_reviews_created INTEGER := 0;
  v_auto_approved INTEGER := 0;
  v_flagged INTEGER := 0;
  v_execution_ms INTEGER;
BEGIN
  v_start_time := clock_timestamp();
  
  -- Main INSERT query that processes all eligible users
  WITH eligible_users AS (
    -- Find users whose redetermination review is due
    SELECT 
      u.id AS user_id,
      u.medicaid_state,
      u.next_redetermination_due
    FROM users u
    WHERE u.user_role = 'enrollee'
      AND u.next_redetermination_due IS NOT NULL
      AND u.next_redetermination_due <= p_run_date
      AND (p_target_state IS NULL OR u.medicaid_state = p_target_state)
  ),
  user_configs AS (
    -- Join each user with their state config (with DEFAULT fallback)
    SELECT 
      eu.user_id,
      eu.medicaid_state,
      eu.next_redetermination_due,
      COALESCE(
        rc_state.review_frequency_months, 
        rc_default.review_frequency_months,
        6
      ) AS review_frequency_months,
      COALESCE(
        rc_state.min_compliant_months_to_approve, 
        rc_default.min_compliant_months_to_approve,
        5
      ) AS min_compliant_to_approve
    FROM eligible_users eu
    LEFT JOIN redetermination_config rc_state ON rc_state.state = eu.medicaid_state
    LEFT JOIN redetermination_config rc_default ON rc_default.state = 'DEFAULT'
  ),
  review_periods AS (
    -- Calculate review period for each user
    SELECT 
      uc.user_id,
      uc.medicaid_state,
      uc.next_redetermination_due,
      uc.review_frequency_months,
      uc.min_compliant_to_approve,
      -- Review period end: last day of previous month
      (DATE_TRUNC('month', p_run_date) - INTERVAL '1 day')::DATE AS review_period_end,
      -- Review period start: (review_frequency_months - 1) months before end, first day
      DATE_TRUNC('month', 
        (DATE_TRUNC('month', p_run_date) - INTERVAL '1 day') - 
        ((uc.review_frequency_months - 1) || ' months')::INTERVAL
      )::DATE AS review_period_start,
      uc.review_frequency_months AS eligible_months
    FROM user_configs uc
  ),
  all_months AS (
    -- Generate all months in each user's review period
    SELECT 
      rp.user_id,
      rp.medicaid_state,
      rp.review_period_start,
      rp.review_period_end,
      rp.eligible_months,
      rp.min_compliant_to_approve,
      EXTRACT(YEAR FROM month_date)::INT AS year,
      EXTRACT(MONTH FROM month_date)::INT AS month
    FROM review_periods rp
    CROSS JOIN LATERAL generate_series(
      rp.review_period_start,
      rp.review_period_end,
      '1 month'::INTERVAL
    ) AS month_date
  ),
  compliance_data AS (
    -- Join generated months with compliance history (default to Non-Compliant if missing)
    SELECT 
      am.user_id,
      am.medicaid_state,
      am.review_period_start,
      am.review_period_end,
      am.eligible_months,
      am.min_compliant_to_approve,
      -- Count compliant months (Compliant OR Exempt)
      COUNT(*) FILTER (
        WHERE COALESCE(mch.compliance_status, 'Non-Compliant') IN ('Compliant', 'Exempt')
      ) AS compliant_months,
      -- Build compliance summary JSONB
      jsonb_build_object(
        'reviewPeriodStart', am.review_period_start::TEXT,
        'reviewPeriodEnd', am.review_period_end::TEXT,
        'totalMonthsInPeriod', am.eligible_months,
        'eligibleMonths', am.eligible_months,
        'compliantMonths', COUNT(*) FILTER (WHERE COALESCE(mch.compliance_status, 'Non-Compliant') IN ('Compliant', 'Exempt')),
        'exemptMonths', COUNT(*) FILTER (WHERE mch.compliance_status = 'Exempt'),
        'compliancePercentage', CASE 
          WHEN am.eligible_months > 0 THEN 
            ROUND((COUNT(*) FILTER (WHERE COALESCE(mch.compliance_status, 'Non-Compliant') IN ('Compliant', 'Exempt'))::NUMERIC / am.eligible_months) * 100)
          ELSE 0 
        END,
        'monthlyData', jsonb_agg(
          jsonb_build_object(
            'year', am.year,
            'month', am.month,
            'status', COALESCE(mch.compliance_status, 'Non-Compliant'),
            'hours', COALESCE(mch.total_hours, 0) || '/' || COALESCE(mch.required_hours, 80)
          ) ORDER BY am.year, am.month
        )
      ) AS compliance_summary,
      -- Calculate next review due: review_period_end + (review_frequency_months + 1) months, first day
      DATE_TRUNC('month', 
        am.review_period_end + ((am.eligible_months + 1) || ' months')::INTERVAL
      )::DATE AS next_review_due
    FROM all_months am
    LEFT JOIN monthly_compliance_history mch 
      ON mch.user_id = am.user_id 
      AND mch.year = am.year 
      AND mch.month = am.month
    GROUP BY 
      am.user_id,
      am.medicaid_state,
      am.review_period_start,
      am.review_period_end,
      am.eligible_months,
      am.min_compliant_to_approve
  ),
  state_lookup AS (
    -- Determine state_id with fallback to DEFAULT
    SELECT 
      cd.user_id,
      cd.review_period_start,
      cd.review_period_end,
      cd.next_review_due,
      cd.compliance_summary,
      cd.compliant_months,
      cd.eligible_months,
      -- Determine outcome code
      CASE 
        WHEN cd.compliant_months >= cd.min_compliant_to_approve THEN 'auto_approved'
        ELSE 'flagged_for_review'
      END AS outcome_code,
      cd.min_compliant_to_approve,
      cd.medicaid_state
    FROM compliance_data cd
  ),
  final_data AS (
    SELECT 
      sl.user_id,
      sl.review_period_start,
      sl.review_period_end,
      sl.next_review_due,
      sl.compliance_summary,
      sl.compliant_months,
      sl.eligible_months,
      sl.outcome_code,
      sl.min_compliant_to_approve,
      -- State ID lookup with fallback
      COALESCE(
        (SELECT id FROM redetermination_states 
         WHERE medicaid_state = sl.medicaid_state 
           AND code = sl.outcome_code 
           AND active = true 
         LIMIT 1),
        (SELECT id FROM redetermination_states 
         WHERE medicaid_state = 'DEFAULT' 
           AND code = sl.outcome_code 
           AND active = true 
         LIMIT 1)
      ) AS state_id,
      -- Extract compliance percentage from JSONB
      (sl.compliance_summary->>'compliancePercentage')::INTEGER AS compliance_percentage
    FROM state_lookup sl
  ),
  inserted_reviews AS (
    INSERT INTO redetermination_reviews (
      user_id,
      state_id,
      review_period_start,
      review_period_end,
      next_review_due,
      compliance_summary,
      compliance_percentage,
      compliant_months,
      eligible_months,
      created_at,
      updated_at
    )
    SELECT 
      fd.user_id,
      fd.state_id,
      fd.review_period_start,
      fd.review_period_end,
      fd.next_review_due,
      fd.compliance_summary,
      fd.compliance_percentage,
      fd.compliant_months,
      fd.eligible_months,
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP
    FROM final_data fd
    WHERE fd.state_id IS NOT NULL
      -- Prevent duplicates
      AND NOT EXISTS (
        SELECT 1 FROM redetermination_reviews rr
        WHERE rr.user_id = fd.user_id
          AND rr.review_period_start = fd.review_period_start
          AND rr.review_period_end = fd.review_period_end
      )
    RETURNING 
      user_id,
      (compliance_summary->>'compliantMonths')::INTEGER AS compliant_months
  ),
  classified_reviews AS (
    SELECT 
      ir.user_id,
      ir.compliant_months,
      fd.min_compliant_to_approve,
      ir.compliant_months >= fd.min_compliant_to_approve AS is_auto_approved
    FROM inserted_reviews ir
    JOIN final_data fd ON fd.user_id = ir.user_id
  ),
  updated_users AS (
    -- Update next_redetermination_due for all processed users
    UPDATE users u
    SET next_redetermination_due = fd.next_review_due
    FROM final_data fd
    WHERE u.id = fd.user_id
      AND fd.state_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM redetermination_reviews rr
        WHERE rr.user_id = fd.user_id
          AND rr.review_period_start = fd.review_period_start
          AND rr.review_period_end = fd.review_period_end
      )
    RETURNING u.id
  )
  SELECT 
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE is_auto_approved)::INTEGER,
    COUNT(*) FILTER (WHERE NOT is_auto_approved)::INTEGER
  INTO v_reviews_created, v_auto_approved, v_flagged
  FROM classified_reviews;
  
  -- Calculate execution time
  v_execution_ms := EXTRACT(EPOCH FROM (clock_timestamp() - v_start_time))::INTEGER * 1000;
  
  RETURN QUERY SELECT v_reviews_created, v_auto_approved, v_flagged, v_execution_ms;
END;
$$;

-- Add helpful comment
COMMENT ON FUNCTION batch_create_redetermination_reviews IS 
'Batch processes redetermination reviews for all eligible users using set-based SQL. 
Replicates the logic from processRedeterminationReviews() in scheduler.ts but with 
significantly better performance for large datasets (eliminates N+1 queries).';
