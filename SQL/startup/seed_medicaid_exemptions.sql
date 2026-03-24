-- Seed Medicaid Exemptions
-- Federal and state-specific work requirement exemptions
-- These are DEFAULT exemptions that all states inherit unless they create custom copies
-- Preserves admin customizations - only inserts exemptions that don't already exist
-- If admin edits or deletes exemptions, changes are preserved

INSERT INTO medicaid_exemptions (
  id, exemption_name, description, is_active, sort_order, 
  min_duration_months, max_duration_months, default_duration_months,
  allows_permanent, is_renewable, state, abbreviation, default_age_for_exemption
) VALUES
  ('13ead0ee-139f-4e0b-80c6-ffa77682d79a', 'Caregivers of dependent children', 'Caregivers of dependent children', true, 0, 1, 13, 1, false, true, 'DEFAULT', 'CareGiver', null),
  ('c055b074-5715-4dc5-bdd4-1796f0ced990', 'Veteran with 100% disability', 'Veteran with 100% disability', true, 1, 1, 24, 12, true, true, 'DEFAULT', 'Veteran', null),
  ('c6e3dd89-c83e-41b0-a5b2-81f717b663be', 'Caregivers of disabled individuals', 'Caregivers of disabled individuals', true, 2, 1, 12, 3, false, true, 'DEFAULT', 'CareDisabled', null),
  ('d01620eb-40be-4286-a4fd-9b920d7f3f4c', 'Income-Based Compliance', 'For enrollees earning at least $580 per month (80 hours at federal minimum wage). Proves compliance through income verification instead of activity logging. Requires pay stubs or state wage database verification.', true, 3, 6, 6, 6, false, true, 'DEFAULT', 'IBC', null),
  ('d7e70a87-25ec-4316-9a05-e77768a28314', 'Individuals who meet TANF or SNAP work requirements', 'Individuals who meet TANF or SNAP work requirements', true, 4, 1, 12, 3, true, false, 'DEFAULT', 'OnTANFSNAP', null),
  ('78b08416-66d3-4e7c-af23-c2c5e152cc33', 'Medically frail individuals', 'Medically frail individuals', true, 5, 1, 12, 3, false, true, 'DEFAULT', 'MedFrail', null),
  ('0814e20d-dc09-4b46-b090-42fa73de18f7', 'American Indians and Alaska natives', 'American Indians and Alaska Natives', true, 6, 1, 12, 3, true, false, 'DEFAULT', 'AIAN', null),
  ('b975db99-c2eb-4f13-a1e5-44d91f680c21', 'Individuals receiving or entitled to Medicare', 'Individuals receiving or entitled to Medicare', true, 7, 1, 12, 3, true, false, 'DEFAULT', 'MEDICARE', null),
  ('b18662d4-8861-4938-a828-eb4b9f6b84ff', 'Individuals in drug or alcohol treatment programs', 'Individuals in drug or alcohol treatment programs', true, 8, 1, 12, 3, false, true, 'DEFAULT', 'Treatment', null),
  ('573ead7e-bd19-4265-a92b-e85692a380fb', 'Pregnant individuals', 'Pregnant individuals', true, 9, 1, 12, 9, false, true, 'DEFAULT', 'Pregnant', null),
  ('0aebd066-1e99-4ac8-b195-00d5118ad9eb', 'Disabled/SSI/SSDI', 'Disabled/SSI/SSDI', true, 10, 1, 12, 3, true, true, 'DEFAULT', 'Disabled', null),
  ('f7e31859-afcc-4350-8cba-570e46d897e2', 'Foster Youth / Former Foster Care', 'Federal exemption for youth currently in foster care or who aged out of foster care, up to age 26.', true, 11, 1, 312, 12, false, false, 'DEFAULT', 'FY', 26),
  ('f071fc88-b595-4da5-9dcd-1fe47dd75eb8', 'Out-of-Community Medical Care', 'Short-term hardship exemption for individuals receiving serious or complex medical treatment away from their community. Good-cause exemption granted at state discretion per H.R. 1 Section 71119.', true, 12, 1, 6, 3, false, true, 'DEFAULT', 'OCMC', null),
  ('a1b30789-193f-42bb-b24e-90de7639cda2', 'Individuals recently released from incarceration', 'Individuals recently released from incarceration', true, 13, 1, 12, 3, false, true, 'DEFAULT', 'OutPrison', null),
  ('c544335e-1a48-43d0-a8d7-30212323dfe2', 'Individuals who are incarcerated', 'Individuals who are incarcerated', true, 14, 1, 12, 3, false, true, 'DEFAULT', 'Prison', null)
ON CONFLICT (id) DO NOTHING;
