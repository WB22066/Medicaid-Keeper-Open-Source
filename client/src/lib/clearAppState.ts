/**
 * Clear all application-specific localStorage state
 * This is called on login and logout to prevent state leakage between user sessions
 * 
 * NOTE: We preserve preferredLanguage as it's a user preference that should persist
 */
export function clearAppState() {
  // Activity modal state
  localStorage.removeItem('activity-modal-id');
  localStorage.removeItem('activity-modal-snapshot');
  localStorage.removeItem('activity-modal-open');
  localStorage.removeItem('activity-modal-mode');
  
  // Activity management state
  localStorage.removeItem('activityEverOpened');
  localStorage.removeItem('show-activity-management');
  
  // Dashboard view state
  localStorage.removeItem('dashboard-activity-view-mode');
  localStorage.removeItem('dashboard-activity-current-month');
  localStorage.removeItem('dashboard-date-filter');
  
  // Exemption management state
  localStorage.removeItem('exemptionManagementEverOpened');
  localStorage.removeItem('exemption-form-open');
  localStorage.removeItem('expandedExemption');
  localStorage.removeItem('exemption-to-delete');
  localStorage.removeItem('exemption-detail-id');
  localStorage.removeItem('exemption-detail-open');
}
