# Alert Rules Guide

## Overview

The Medicaid Keeper system uses automated alert rules to help identify potential issues with activity submissions. This document explains the logic behind each rule, what it detects, and why it matters.

**Important**: All alert rules are configurable by state administrators. The thresholds and points shown below are the DEFAULT values and may be customized for your state.

---

## Rule Categories

### Activity-Level Rules (0 Points - Informational Only)

Activity-level rules flag individual activities when they're submitted. These flags don't contribute to monthly alert scores—they're informational only and help identify data quality issues that may need attention.

### Monthly-Level Rules (Point-Based)

Monthly-level rules analyze patterns across all activities submitted in a calendar month. When triggered, they contribute points to the monthly alert score. Higher scores may indicate patterns that warrant review.

---

## Activity-Level Alert Rules

These rules check each activity immediately upon submission or document upload.

### 1. Name Mismatch

**What it detects**: Document contains a different person's name than the enrolled user.

**Logic**: When a document is uploaded (job verification letter, timesheet, etc.), the system uses OpenAI Vision API to extract text. It then searches for name patterns and compares them to the user's registered first and last name. If the document contains a different person's name, this alert is triggered.

**Why it matters**: 
- Prevents accidental uploads of someone else's documents
- Helps catch identity-related issues
- Ensures documentation matches the account holder

**Example**: User "Sarah Johnson" uploads a pay stub that says "Michael Chen" at the top.

**Points**: 0 (informational flag only)

---

### 2. Duplicate Document

**What it detects**: The same document has been uploaded multiple times.

**Logic**: The system tracks document fingerprints (file hashes) and checks if an identical file has been uploaded before for the same activity or different activities.

**Why it matters**:
- Prevents double-counting of hours from the same verification document
- Identifies accidental re-submissions
- Helps maintain accurate hour totals

**Example**: User uploads their September timesheet twice, once on 9/28 and again on 10/1.

**Points**: 0 (informational flag only)

---

### 3. Missing Information

**What it detects**: Required fields could not be extracted from the uploaded document.

**Logic**: When processing documents with OpenAI Vision API, the system attempts to extract key information like dates, hours, employer names, and activity types. If critical fields are missing or cannot be read, this flag is triggered.

**Why it matters**:
- Indicates document quality issues (blurry, cut off, illegible)
- Helps users know they may need to provide additional information
- Ensures complete activity records

**Example**: User uploads a photo of a timesheet, but the image is too dark to read the dates and hours.

**Points**: 0 (informational flag only)

---

### 4. Invalid Data

**What it detects**: Extracted data fails validation rules (impossible dates, negative hours, invalid formats).

**Logic**: After extracting information from documents, the system validates:
- Dates are real calendar dates
- Hours are positive numbers
- Activity types match allowed categories
- Data formats are correct

**Why it matters**:
- Catches OCR errors where text was misread
- Identifies formatting issues in submitted documents
- Prevents corrupted data from entering the system

**Example**: Document text extraction reads "99 hours" when the actual timesheet shows "9.5 hours" due to a smudge.

**Points**: 0 (informational flag only)

---

## Monthly-Level Alert Rules

These rules analyze all activities submitted during a calendar month and contribute points to the monthly alert score.

### 1. Multiple Employers (Warning)

**What it detects**: User reported working for several different employers in one month.

**Default threshold**: 5 or more employers

**Logic**: The system counts unique employer names across all activities in the month. If the count meets or exceeds the threshold, this rule triggers.

**Why it matters**:
- Multiple employers is not necessarily wrong, but unusual patterns may warrant review
- Helps identify potential data entry errors (typos creating "new" employers)
- In some cases, may indicate gig work or legitimate multiple jobs

**Example**: User has activities for "Amazon Warehouse," "Target," "DoorDash," "Uber," and "Instacart" all in October.

**Default points**: 15

**Customizable**: Yes - state admins can adjust the employer count threshold

---

### 2. Multiple Employers (Excessive)

**What it detects**: User reported working for too many different employers in one month.

**Default threshold**: 8 or more employers

**Logic**: Same as the warning level, but with a higher threshold indicating a more unusual pattern.

**Why it matters**:
- Very high employer counts are statistically uncommon
- May indicate data quality issues or need for clarification
- Higher point value reflects increased unusualness

**Example**: User reports activities for 10 different employers in a single month.

**Default points**: 30

**Customizable**: Yes - state admins can adjust the employer count threshold

---

### 3. Overlapping Hours

**What it detects**: Multiple activities are scheduled for the same calendar date.

**Logic**: The system checks if any activities in the month share the same date (or if date ranges overlap). This doesn't necessarily mean the hours themselves conflict, but it flags situations where someone reported being in multiple places on the same day.

**Why it matters**:
- Can indicate double-counting of hours
- May reveal scheduling conflicts that need explanation
- Helps ensure hours aren't inflated by reporting the same work multiple ways

**Example**: User reports 8 hours at "ABC Company" on October 15 AND 4 hours of "Community Service" also on October 15.

**Default points**: 25

**Customizable**: No threshold setting (auto-detects any overlaps)

---

### 4. Out-of-Range Hours

**What it detects**: Total hours reported for a single calendar day exceeds the maximum possible (24 hours).

**Default threshold**: More than 24 hours in one day

**Logic**: 
- For **individual activities**: Calculates hours per day by dividing total activity hours by the date span. Flags if average exceeds 24 hours/day.
- For **monthly totals**: Sums all hours across all activities for each calendar day. Flags any day where the total exceeds the threshold.

**Why it matters**:
- Physically impossible to work more than 24 hours in a day
- Clear indicator of data entry errors or misunderstanding
- High point value reflects certainty of the issue

**Example scenarios**:
- Single activity: User enters 30 hours for October 10-10 (one day)
- Monthly total: User has three activities on October 15 totaling 26 hours (10 + 8 + 8)

**Default points**: 35

**Customizable**: Yes - state admins can adjust the max hours/day threshold (though 24 is the standard)

---

### 5. Late Month Reporting

**What it detects**: All or most activities for the month were reported in the last week (after day 25).

**Default thresholds**: 
- All activities must occur on/after day 25 of the month
- Minimum of 5 activities required to trigger

**Logic**: The system checks the start date of every activity in the month. If all activities fall on or after the day threshold AND there are at least the minimum number of activities, this rule triggers.

**Why it matters**:
- Legitimate work can happen late in the month, but reporting ALL hours at the last minute is an unusual pattern
- May indicate retroactive fabrication rather than real-time reporting
- Lower point value because there are valid reasons for this pattern

**Example**: User submits 8 activities all dated between October 26-31, with nothing earlier in the month.

**Default points**: 10

**Customizable**: Yes - state admins can adjust both the day threshold (1-31) and minimum activity count

---

### 6. Same Weekday Pattern

**What it detects**: All activities in the month occur on the same day of the week.

**Default threshold**: Minimum of 5 activities required to trigger

**Logic**: The system determines the day of the week for each activity's start date. If all activities fall on the same weekday (all Mondays, all Fridays, etc.) and there are enough activities, this rule triggers.

**Why it matters**:
- Some legitimate work is weekly (every Monday volunteer shift)
- But if ALL reported hours across ALL activities follow this exact pattern, it may indicate fabricated or templated entries
- Pattern becomes more suspicious with higher activity counts

**Example**: User has 6 activities all dated on Wednesdays throughout October: 10/2, 10/9, 10/16, 10/23, 10/30.

**Default points**: 10

**Customizable**: Yes - state admins can adjust the minimum activity count

---

### 7. Suspiciously Round Hours

**What it detects**: All reported hours are whole numbers with no decimal variation.

**Default threshold**: Minimum of 5 activities required to trigger

**Logic**: The system checks if every activity in the month has hours that are exact whole numbers (5.0, 8.0, 10.0) with no partial hours (5.5, 8.25, 6.75). If all hours are perfectly round and there are enough activities, this triggers.

**Why it matters**:
- Real work hours often include partial hours (5.5 hours, 8.25 hours, etc.)
- While all whole numbers CAN be legitimate, it's statistically unusual across many activities
- May indicate estimated rather than actual tracked time
- Lower point value because some jobs do have exact hourly shifts

**Example**: User reports 8 activities with hours: 8, 6, 8, 10, 8, 4, 8, 8 (all whole numbers, no decimals).

**Default points**: 10

**Customizable**: Yes - state admins can adjust the minimum activity count

---

## Alert Scoring System

### How Points Work

- Each monthly-level rule that triggers adds its point value to the month's total score
- Multiple rules can trigger in the same month, and points accumulate
- Activity-level rules (0 points) provide informational flags but don't affect the score

### Risk Levels

The system doesn't automatically assign "risk levels" but displays:
- **Total monthly score**: Sum of all triggered rule points
- **Triggered rules**: List of which specific rules were activated
- **Details**: Specific information about what triggered each rule

### What Scores Mean

- **0 points**: No pattern-based alerts detected
- **1-20 points**: Minor patterns detected (may be normal variation)
- **21-50 points**: Moderate patterns that may warrant review
- **51+ points**: Multiple significant patterns detected

**Note**: A high score doesn't prove fraud—it indicates patterns that may need review or explanation.

---

## State Customization

State administrators can customize most monthly-level rules:

**Customizable Settings:**
- Threshold values (employer counts, hours limits, minimum activities)
- Point values assigned to each rule
- Active/Inactive status (turn rules on or off)
- Rule descriptions (can be edited to match state-specific guidance)

**Cannot Be Customized:**
- Rule codes (technical identifiers)
- Rule types (activity vs. monthly)
- Core detection logic

---

## For State Administrators

### Accessing Alert Rules

1. Log in to your state admin account
2. Navigate to State Dashboard
3. Click "Alert Rules" in the administration section
4. View and edit your state's rules

### Editing Rules

1. Click "Edit" on any rule
2. Modify thresholds, points, or descriptions as needed
3. Toggle the Active/Inactive switch to enable/disable rules
4. Click Save to apply changes

### Resetting to Defaults

If you want to start over with the default rule set, use the "Reset to Defaults" button. This will discard all customizations and restore the original values.

---

## Frequently Asked Questions

### Q: Will alerts affect my benefits?

A: Alerts are informational and designed to help identify potential anomalies or issues. They prompt review but don't automatically affect eligibility. Always contact your caseworker if you have questions about your specific situation.

### Q: What if I legitimately have multiple employers?

A: Multiple employers is completely acceptable. The alert simply flags unusual patterns for review. You may be asked to provide verification, but legitimate work is always counted.

### Q: Can I appeal or explain an alert?

A: Yes. Contact your state Medicaid office if you need to provide additional context or documentation about flagged activities.

### Q: Why did my description change after editing?

A: Rule descriptions come from your state's database configuration. State admins can edit these to provide state-specific guidance.

### Q: How often are rules updated?

A: States can update their rules at any time. Check with your state administrator for the current rule configuration.

---

## Technical Details

### Detection Timing

- **Activity-level rules**: Run when documents are uploaded or activities are created
- **Monthly-level rules**: Run when the monthly compliance record is calculated (typically on the 1st of the following month or when viewing compliance history)

### Data Sources

- Alert rules pull from the `alert_rules` table in the database
- Each state has its own rule configuration (or inherits from DEFAULT)
- Rules are cached and refreshed when updated

### Audit Trail

All alert detections are logged with:
- Timestamp of detection
- Which rule triggered
- Specific details about why it triggered
- Monthly score calculation

---

*Last updated: October 2025*
*This document explains the default alert rule logic. Your state may have customized settings.*
