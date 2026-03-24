import { useState, useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import { Loader2, Paperclip, AlertCircle, Calendar, Clock, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest, queryClient } from '@/lib/queryClient';
import type { Activity } from '@shared/schema';
import { MonthlyComplianceCard } from '@/components/monthly-compliance-card';

// Helper to validate color values
const validateColor = (color: any): 'green' | 'yellow' | 'red' | 'blue' | 'white' | 'gray' => {
  const validColors = ['green', 'yellow', 'red', 'blue', 'white', 'gray'];
  return validColors.includes(color) ? color : 'gray';
};

// Enrollee Activities Tab Component - Monthly Grouped View
export function EnrolleeActivitiesTab({ 
  enrollee, 
  onActivityClick 
}: { 
  enrollee: any;
  onActivityClick: (activity: Activity) => void;
}) {
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  // Determine the activities URL based on enrollee type
  // For caseworkers/admins viewing another user, use viewAsUserId param
  const activitiesUrl = enrollee?.id === 'self' 
    ? '/api/activities'
    : `/api/activities?viewAsUserId=${enrollee?.id}`;

  // Use React Query to fetch all activities - enables cache invalidation when activities change
  const { data: allActivities = [], isLoading: isLoadingAll } = useQuery<Activity[]>({
    queryKey: ['/api/enrollee-activities', enrollee?.id],
    queryFn: async () => {
      if (!enrollee?.id) return [];
      const response = await fetch(activitiesUrl);
      if (!response.ok) throw new Error('Failed to fetch activities');
      return response.json();
    },
    enabled: !!enrollee?.id,
  });

  // Pre-group activities by month for quick access
  const monthActivities = useMemo(() => {
    const grouped: Record<string, Activity[]> = {};
    allActivities.forEach((activity: Activity) => {
      const startDate = new Date(activity.activityStartDate);
      const monthKey = `${startDate.getFullYear()}-${startDate.getMonth() + 1}`;
      if (!grouped[monthKey]) {
        grouped[monthKey] = [];
      }
      grouped[monthKey].push(activity);
    });
    return grouped;
  }, [allActivities]);

  // Reset expanded state when enrollee changes
  useEffect(() => {
    setExpandedMonths(new Set());
  }, [enrollee?.id]);

  // Use provided monthlyStatus months if available, otherwise generate 12 months backward from today
  const monthsData = useMemo(() => {
    const months: Array<{
      year: number;
      month: number;
      monthKey: string;
      label: string;
      color: 'green' | 'yellow' | 'red' | 'blue' | 'white' | 'gray';
      tooltip: string;
      reportedHours: number;
      requiredHours: number;
      exemption: { name: string; abbreviation: string } | null;
      monthStatus: any;
    }> = [];
    
    // If monthlyStatus is provided with data, use only those months
    if (enrollee.monthlyStatus && enrollee.monthlyStatus.length > 0) {
      enrollee.monthlyStatus.forEach((monthStatus: any) => {
        const year = monthStatus.year;
        const month = monthStatus.month;
        const monthKey = `${year}-${month}`;
        
        // Create date for formatting
        const date = new Date(year, month - 1, 1);
        const monthAbbr = date.toLocaleDateString('en-US', { month: 'short' });
        const yearShort = String(year).slice(-2);
        const formattedLabel = `${monthAbbr}-${yearShort}`;
        
        // Check if this month is fully exempt (requiredHours === 0 OR has an exemption name with blue/exempt status)
        const isFullyExempt = (monthStatus.requiredHours === 0 && monthStatus.exemptionName) ||
          (monthStatus.exemptionName && monthStatus.complianceStatus === 'Exempt') ||
          (monthStatus.exemptionName && monthStatus.color === 'blue' && monthStatus.reportedHours === 0);
        const exemption = isFullyExempt && monthStatus.exemptionName
          ? {
              name: monthStatus.exemptionName,
              abbreviation: monthStatus.exemptionName
            }
          : null;
        
        months.push({
          year,
          month,
          monthKey,
          label: formattedLabel,
          color: exemption ? 'blue' : validateColor(monthStatus.color),
          tooltip: monthStatus.tooltip || 'No data',
          reportedHours: monthStatus.reportedHours || 0,
          requiredHours: monthStatus.requiredHours || 80,
          exemption,
          monthStatus
        });
      });
    } else {
      // Fall back to generating 12 months backward from today
      const today = new Date();
      
      for (let i = 0; i < 12; i++) {
        const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const year = date.getFullYear();
        const month = date.getMonth() + 1; // 1-12
        const monthKey = `${year}-${month}`;
        
        // Format as MMM-YY
        const monthAbbr = date.toLocaleDateString('en-US', { month: 'short' });
        const yearShort = String(date.getFullYear()).slice(-2);
        const formattedLabel = `${monthAbbr}-${yearShort}`;
        
        months.push({
          year,
          month,
          monthKey,
          label: formattedLabel,
          color: 'gray',
          tooltip: 'No data',
          reportedHours: 0,
          requiredHours: 80,
          exemption: null,
          monthStatus: null
        });
      }
    }
    
    // Sort months in descending order (newest first)
    months.sort((a, b) => {
      if (a.year !== b.year) {
        return b.year - a.year; // Descending by year
      }
      return b.month - a.month; // Descending by month
    });
    
    return months;
  }, [enrollee]);

  // Toggle month expansion - activities already loaded via React Query
  const toggleMonth = (monthKey: string) => {
    const newExpanded = new Set(expandedMonths);
    
    if (expandedMonths.has(monthKey)) {
      newExpanded.delete(monthKey);
    } else {
      newExpanded.add(monthKey);
    }
    
    setExpandedMonths(newExpanded);
  };

  const handleActivityClick = (activity: Activity) => {
    if (typeof onActivityClick === 'function') {
      onActivityClick(activity);
    }
  };

  const getActivityTypeBadge = (type: string) => {
    const variants: Record<string, string> = {
      job_search: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
      employment: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
      training: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300',
      volunteer: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300'
    };
    return variants[type] || 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
  };

  // Show loading state while fetching activities
  if (isLoadingAll) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
        Loading activities...
      </div>
    );
  }

  return (
    <MonthlyComplianceCard
      monthsData={monthsData}
      enrollee={enrollee}
      monthActivities={monthActivities}
      loadingMonths={new Set<string>()}
      expandedMonths={expandedMonths}
      onToggleMonth={toggleMonth}
      onActivityClick={handleActivityClick}
      title="Activities"
    />
  );
}

// Enrollee Alerts Tab Component - Monthly Grouped View with Alert Details
export function EnrolleeAlertsTab({ 
  enrollee, 
  onActivityClick 
}: { 
  enrollee: any;
  onActivityClick: (activity: Activity) => void;
}) {
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());
  const [expandedAlerts, setExpandedAlerts] = useState<Set<string>>(new Set());

  // Determine the alerts URL based on enrollee type
  const alertsUrl = enrollee?.id === 'self' 
    ? '/api/user/alerts'
    : `/api/state/enrollees/${enrollee?.id}/alerts`;

  // Use React Query to fetch alerts - enables cache invalidation when activities are deleted
  const { data: allAlerts = [], isLoading: isLoadingAll } = useQuery({
    queryKey: ['/api/enrollee-alerts', enrollee?.id],
    queryFn: async () => {
      if (!enrollee?.id) return [];
      const response = await fetch(alertsUrl);
      if (!response.ok) throw new Error('Failed to fetch alerts');
      return response.json();
    },
    enabled: !!enrollee?.id,
  });

  // Pre-group alerts by month for quick access
  const monthAlerts = useMemo(() => {
    const grouped: Record<string, any[]> = {};
    allAlerts.forEach((alert: any) => {
      const monthKey = `${alert.year}-${alert.month}`;
      if (!grouped[monthKey]) {
        grouped[monthKey] = [];
      }
      grouped[monthKey].push(alert);
    });
    return grouped;
  }, [allAlerts]);

  // Build compliance data from enrollee.monthlyStatus
  const complianceData = useMemo(() => {
    const complianceMap: Record<string, any> = {};
    if (enrollee?.monthlyStatus) {
      enrollee.monthlyStatus.forEach((month: any) => {
        const monthKey = `${month.year}-${month.month}`;
        complianceMap[monthKey] = month;
      });
    }
    return complianceMap;
  }, [enrollee?.monthlyStatus]);

  // Reset expanded state when enrollee changes
  useEffect(() => {
    setExpandedMonths(new Set());
    setExpandedAlerts(new Set());
  }, [enrollee?.id]);

  // Use provided monthlyStatus months if available, otherwise generate 12 months backward from today
  const monthsData = useMemo(() => {
    const months = [];
    
    // If monthlyStatus is provided with data, use only those months
    if (enrollee.monthlyStatus && enrollee.monthlyStatus.length > 0) {
      enrollee.monthlyStatus.forEach((monthStatus: any) => {
        const year = monthStatus.year;
        const month = monthStatus.month;
        const monthKey = `${year}-${month}`;
        
        // Create date for formatting
        const date = new Date(year, month - 1, 1);
        const monthAbbr = date.toLocaleDateString('en-US', { month: 'short' });
        const yearShort = String(year).slice(-2);
        const formattedLabel = `${monthAbbr}-${yearShort}`;
        
        months.push({
          year,
          month,
          monthKey,
          label: formattedLabel
        });
      });
    } else {
      // Fall back to generating 12 months backward from today
      const today = new Date();
      
      for (let i = 0; i < 12; i++) {
        const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const year = date.getFullYear();
        const month = date.getMonth() + 1; // 1-12
        const monthKey = `${year}-${month}`;
        
        // Format as MMM-YY (e.g., "Oct-25") to match Activity tab
        const monthAbbr = date.toLocaleDateString('en-US', { month: 'short' });
        const yearShort = String(date.getFullYear()).slice(-2);
        const formattedLabel = `${monthAbbr}-${yearShort}`;
        
        months.push({
          year,
          month,
          monthKey,
          label: formattedLabel
        });
      }
    }
    
    // Sort months in descending order (newest first)
    months.sort((a, b) => {
      if (a.year !== b.year) {
        return b.year - a.year; // Descending by year
      }
      return b.month - a.month; // Descending by month
    });
    
    return months;
  }, [enrollee]);

  // Toggle month expansion (alerts already loaded)
  const toggleMonth = (monthKey: string) => {
    const newExpanded = new Set(expandedMonths);
    
    if (expandedMonths.has(monthKey)) {
      newExpanded.delete(monthKey);
    } else {
      newExpanded.add(monthKey);
    }
    
    setExpandedMonths(newExpanded);
  };

  const toggleAlertExpansion = (alertId: string) => {
    const newExpanded = new Set(expandedAlerts);
    if (newExpanded.has(alertId)) {
      newExpanded.delete(alertId);
    } else {
      newExpanded.add(alertId);
    }
    setExpandedAlerts(newExpanded);
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical':
      case 'high':
        return 'text-red-500';
      case 'medium':
        return 'text-orange-500';
      case 'low':
        return 'text-yellow-500';
      default:
        return 'text-gray-500';
    }
  };

  const getActivityTypeBadge = (type: string) => {
    const variants: Record<string, string> = {
      job_search: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
      employment: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
      training: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300',
      volunteer: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300'
    };
    return variants[type] || 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
  };

  return (
    <div className="flex flex-col h-full">
      {/* Scrollable Month List */}
      <div className="flex-1 overflow-y-auto">
        {isLoadingAll ? (
          <div className="p-8 text-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
            Loading alerts...
          </div>
        ) : (
          <div className="divide-y divide-border">
            {monthsData.map((monthData) => {
              const alertsData = monthAlerts[monthData.monthKey];
              const alerts = Array.isArray(alertsData) ? alertsData : [];
              const isExpanded = expandedMonths.has(monthData.monthKey);
              
              // Get compliance status for month (from VIEW data)
              const monthCompliance = complianceData[monthData.monthKey];
              
              // Use fresh alerts.length from React Query - this is the source of truth
              const alertCount = alerts.length;

              // Get base color from VIEW data, but override based on fresh alert count
              let complianceColor = monthCompliance?.color || 'white';
              if (alertCount > 0 && complianceColor === 'green') {
                complianceColor = 'yellow'; // Compliant with alerts = yellow
              } else if (alertCount === 0 && complianceColor === 'yellow') {
                complianceColor = 'green'; // Alerts cleared = back to green
              }

            const colorBoxClass = 
              complianceColor === 'green' ? 'bg-green-500' :
              complianceColor === 'yellow' ? 'bg-yellow-500' :
              complianceColor === 'red' ? 'bg-chinese-red' :
              complianceColor === 'blue' ? 'bg-blue-500' :
              'bg-gray-300 dark:bg-gray-600';

              return (
                <Collapsible key={monthData.monthKey} open={isExpanded} onOpenChange={() => toggleMonth(monthData.monthKey)}>
                  <CollapsibleTrigger className="w-full">
                    <div className="flex items-center gap-3 p-3 bg-background hover:bg-muted/30 transition-colors border-b border-border cursor-pointer group">
                      <div className={`w-3 h-3 rounded-sm flex-shrink-0 ${colorBoxClass}`} />
                      <span className="font-medium text-sm text-primary hover:underline cursor-pointer">{monthData.label}</span>
                      <span className="text-sm text-muted-foreground ml-2">
                        {alertCount} alert{alertCount !== 1 ? 's' : ''}
                      </span>
                    </div>
                  </CollapsibleTrigger>
                  
                  <CollapsibleContent>
                    <div className="p-2 bg-muted/20">
                      {alerts.length === 0 ? (
                        <div className="p-4 text-center text-muted-foreground text-sm">
                          No alerts this month
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {alerts.map((alert) => {
                            const isAlertExpanded = expandedAlerts.has(alert.id);
                          
                            return (
                              <div key={alert.id} className="bg-background border border-border rounded-lg p-3">
                                <div className="flex items-start gap-2">
                                  <AlertCircle className={`w-4 h-4 flex-shrink-0 mt-0.5 ${getSeverityColor(alert.severity)}`} />
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm font-medium">{alert.message}</div>
                                    <div className="text-xs text-muted-foreground mt-1">
                                      Severity: <span className={`font-medium ${getSeverityColor(alert.severity)}`}>
                                        {alert.severity.charAt(0).toUpperCase() + alert.severity.slice(1)}
                                      </span>
                                    </div>
                                    {alert.activities && alert.activities.length > 0 && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleAlertExpansion(alert.id);
                                        }}
                                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline mt-2"
                                      >
                                        {isAlertExpanded ? 'Hide' : 'View'} activities ({alert.activities.length})
                                      </button>
                                    )}
                                    
                                    {isAlertExpanded && alert.activities && alert.activities.length > 0 && (
                                      <div className="mt-3 space-y-1 pl-2">
                                        {alert.activities.map((activity: any) => (
                                          <button
                                            key={activity.id}
                                            onClick={() => typeof onActivityClick === 'function' && onActivityClick(activity)}
                                            className="w-full p-2 bg-muted/50 hover:bg-muted rounded border border-border transition-colors text-left"
                                          >
                                            <div className="flex items-start gap-2">
                                              <Badge className={`${getActivityTypeBadge(activity.type || 'other')} text-xs flex-shrink-0`}>
                                                {activity.type ? activity.type.replace('_', ' ') : 'Other'}
                                              </Badge>
                                              <div className="flex-1 min-w-0">
                                                <div className="text-xs font-medium flex items-center gap-2">
                                                  <span>{activity.description || 'No description'}</span>
                                                  {activity.attachments && activity.attachments.length > 0 && (
                                                    <Paperclip className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                                  )}
                                                </div>
                                                <div className="text-xs text-muted-foreground mt-0.5">
                                                  {activity.hours ? `${activity.hours} hrs` : 'Hours not specified'}
                                                  {activity.activityStartDate && (() => {
                                                    try {
                                                      const start = format(new Date(activity.activityStartDate), 'MMM d, yyyy');
                                                      return ' • ' + start;
                                                    } catch {
                                                      return '';
                                                    }
                                                  })()}
                                                </div>
                                              </div>
                                            </div>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// Review Change History Component - Shows audit trail of status/outcome changes
function ReviewChangeHistory({ reviewId }: { reviewId: string }) {
  const { data: changeHistory = [], isLoading } = useQuery({
    queryKey: ['/api/redetermination-reviews', reviewId, 'history'],
    queryFn: async () => {
      const response = await fetch(`/api/redetermination-reviews/${reviewId}/history`);
      if (!response.ok) throw new Error('Failed to fetch review history');
      return response.json();
    }
  });

  if (isLoading) {
    return (
      <div className="p-4 border-t border-border bg-muted/10">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>Loading change history...</span>
        </div>
      </div>
    );
  }

  if (changeHistory.length === 0) {
    return (
      <div className="p-4 border-t border-border bg-muted/10">
        <p className="text-xs text-muted-foreground">No status changes recorded</p>
      </div>
    );
  }

  return (
    <div className="border-t border-border bg-muted/10">
      <div className="p-4 space-y-2">
        <p className="text-xs font-medium text-muted-foreground mb-3">Change History</p>
        {changeHistory.map((change: any) => (
          <div key={change.id} className="pl-4 border-l-2 border-border py-2 text-xs">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="h-3 w-3 text-muted-foreground" />
              <span className="font-medium">
                {change.changedByFirstName} {change.changedByLastName}
              </span>
              <span className="text-muted-foreground">
                {format(new Date(change.changedAt), 'MMM d, yyyy h:mm a')}
              </span>
            </div>
            {change.previousStatus && change.newStatus && (
              <p className="text-muted-foreground ml-5">
                Status: <span className="font-medium">{change.previousStatus}</span> → <span className="font-medium">{change.newStatus}</span>
              </p>
            )}
            {change.previousOutcome && change.newOutcome && (
              <p className="text-muted-foreground ml-5">
                Outcome: <span className="font-medium">{change.previousOutcome.replace(/_/g, ' ')}</span> → <span className="font-medium">{change.newOutcome.replace(/_/g, ' ')}</span>
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Enrollee Redetermination Tab Component - Review History and Status Management
export function EnrolleeRedeterminationTab({ enrollee }: { enrollee: any }) {
  const { toast } = useToast();
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [selectedOutcome, setSelectedOutcome] = useState<string>('');
  const [expandedReviews, setExpandedReviews] = useState<Set<string>>(new Set());

  // Fetch redetermination reviews for this enrollee
  const { data: reviews = [], isLoading } = useQuery({
    queryKey: ['/api/redetermination-reviews', enrollee?.id],
    queryFn: async () => {
      if (!enrollee?.id) return [];
      const response = await fetch(`/api/redetermination-reviews/${enrollee.id}`);
      if (!response.ok) throw new Error('Failed to fetch reviews');
      return response.json();
    },
    enabled: !!enrollee?.id
  });

  // Sort reviews: most recent first
  const sortedReviews = useMemo(() => {
    return [...reviews].sort((a, b) => 
      new Date(b.reviewPeriodEnd).getTime() - new Date(a.reviewPeriodEnd).getTime()
    );
  }, [reviews]);

  // Current review is the most recent one
  const currentReview = sortedReviews[0] || null;
  const reviewHistory = sortedReviews.slice(1); // All reviews except the current one

  // Initialize selected values when current review loads
  useEffect(() => {
    if (currentReview) {
      setSelectedStatus(currentReview.status || '');
      setSelectedOutcome(currentReview.outcome || '');
    }
  }, [currentReview?.id]);

  // Mutation to update review status
  const updateStatusMutation = useMutation({
    mutationFn: async ({ reviewId, status, outcome }: { reviewId: string; status?: string; outcome?: string }) => {
      const response = await fetch(`/api/redetermination-reviews/${reviewId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, outcome }),
        headers: { 'Content-Type': 'application/json' }
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to update status');
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/redetermination-reviews', enrollee?.id] });
      toast({
        title: 'Status Updated',
        description: 'Review status has been successfully updated.'
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Update Failed',
        description: error.message || 'Failed to update review status',
        variant: 'destructive'
      });
    }
  });

  const handleStatusChange = (newStatus: string) => {
    if (!currentReview) return;
    
    setSelectedStatus(newStatus);
    updateStatusMutation.mutate({
      reviewId: currentReview.id,
      status: newStatus,
    });
  };

  const handleOutcomeChange = (newOutcome: string) => {
    if (!currentReview) return;
    
    setSelectedOutcome(newOutcome);
    updateStatusMutation.mutate({
      reviewId: currentReview.id,
      outcome: newOutcome,
    });
  };

  const getOutcomeIcon = (outcome: string) => {
    switch (outcome) {
      case 'auto_approved':
      case 'approved':
        return <CheckCircle className="h-5 w-5 text-green-600" />;
      case 'flagged_for_action':
        return <AlertTriangle className="h-5 w-5 text-yellow-600" />;
      case 'notice_sent':
        return <AlertCircle className="h-5 w-5 text-orange-600" />;
      case 'suspended':
      case 'denied':
        return <XCircle className="h-5 w-5 text-red-600" />;
      case 'pending_appeal':
        return <Clock className="h-5 w-5 text-blue-600" />;
      case 'closed_no_response':
        return <AlertCircle className="h-5 w-5 text-gray-600" />;
      default:
        return <AlertCircle className="h-5 w-5 text-gray-600" />;
    }
  };

  const getOutcomeBadgeClass = (outcome: string) => {
    switch (outcome) {
      case 'auto_approved':
      case 'approved':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300';
      case 'flagged_for_action':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300';
      case 'notice_sent':
        return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300';
      case 'suspended':
      case 'denied':
        return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300';
      case 'pending_appeal':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300';
      case 'closed_no_response':
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
    }
  };

  const formatOutcome = (outcome: string) => {
    return outcome
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  // Check if current review is auto-approved (read-only)
  const isAutoApproved = currentReview?.outcome === 'auto_approved';

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-3 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Loading redetermination reviews...</p>
        </div>
      </div>
    );
  }

  if (!reviews || reviews.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="text-center">
          <Calendar className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">No redetermination reviews found for this enrollee.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Current Review Section */}
      {currentReview && (
        <div className="border border-border rounded-lg p-4 bg-muted/20">
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="h-5 w-5 text-muted-foreground" />
            <h3 className="text-lg font-semibold">Current Review</h3>
          </div>

          <div className="space-y-4">
            {/* Review Period */}
            <div>
              <label className="text-xs text-muted-foreground">Review Period</label>
              <p className="text-sm font-medium">
                {format(new Date(currentReview.reviewPeriodStart), 'MMM d, yyyy')} - {format(new Date(currentReview.reviewPeriodEnd), 'MMM d, yyyy')}
              </p>
            </div>

            {/* Compliance Summary */}
            <div>
              <label className="text-xs text-muted-foreground">Compliance Summary</label>
              <p className="text-sm font-medium">
                {currentReview.complianceSummary?.compliantMonths || 0} / {currentReview.complianceSummary?.totalMonths || 6} months compliant
              </p>
            </div>

            {/* Status Button Group */}
            <div>
              <label className="text-xs text-muted-foreground block mb-2">Change Status</label>
              <div className="flex gap-2 flex-wrap">
                <Button
                  variant={selectedStatus === 'pending' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => !isAutoApproved && handleStatusChange('pending')}
                  disabled={isAutoApproved || updateStatusMutation.isPending}
                  className={selectedStatus === 'pending' ? 'bg-blue-500 hover:bg-blue-600 text-white' : ''}
                  data-testid="button-status-pending"
                >
                  Pending
                </Button>
                <Button
                  variant={selectedStatus === 'in_progress' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => !isAutoApproved && handleStatusChange('in_progress')}
                  disabled={isAutoApproved || updateStatusMutation.isPending}
                  className={selectedStatus === 'in_progress' ? 'bg-blue-500 hover:bg-blue-600 text-white' : ''}
                  data-testid="button-status-in-progress"
                >
                  In Progress
                </Button>
                <Button
                  variant={selectedStatus === 'awaiting_enrollee' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => !isAutoApproved && handleStatusChange('awaiting_enrollee')}
                  disabled={isAutoApproved || updateStatusMutation.isPending}
                  className={selectedStatus === 'awaiting_enrollee' ? 'bg-yellow-500 hover:bg-yellow-600 text-white' : ''}
                  data-testid="button-status-awaiting-enrollee"
                >
                  Awaiting Enrollee
                </Button>
                <Button
                  variant={selectedStatus === 'escalated' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => !isAutoApproved && handleStatusChange('escalated')}
                  disabled={isAutoApproved || updateStatusMutation.isPending}
                  className={selectedStatus === 'escalated' ? 'bg-orange-500 hover:bg-orange-600 text-white' : ''}
                  data-testid="button-status-escalated"
                >
                  Escalated
                </Button>
                <Button
                  variant={selectedStatus === 'completed' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => !isAutoApproved && handleStatusChange('completed')}
                  disabled={isAutoApproved || updateStatusMutation.isPending}
                  className={selectedStatus === 'completed' ? 'bg-green-500 hover:bg-green-600 text-white' : ''}
                  data-testid="button-status-completed"
                >
                  Completed
                </Button>
              </div>
            </div>

            {/* Outcome Dropdown */}
            <div>
              <label className="text-xs text-muted-foreground block mb-2">Change Outcome</label>
              <Select
                value={selectedOutcome}
                onValueChange={(value) => !isAutoApproved && handleOutcomeChange(value)}
                disabled={isAutoApproved || updateStatusMutation.isPending}
              >
                <SelectTrigger className="w-full" data-testid="select-outcome">
                  <SelectValue placeholder="Select outcome" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto_approved" disabled>Auto-Approved</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="flagged_for_action">Flagged for Action</SelectItem>
                  <SelectItem value="notice_sent">Notice Sent</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                  <SelectItem value="pending_appeal">Pending Appeal</SelectItem>
                  <SelectItem value="denied">Denied</SelectItem>
                  <SelectItem value="closed_no_response">Closed - No Response</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Auto-approved notice */}
            {isAutoApproved && (
              <div className="flex items-center gap-2 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded text-sm text-green-800 dark:text-green-300">
                <CheckCircle className="h-4 w-4" />
                <span>Auto-approved reviews cannot be modified</span>
              </div>
            )}

            {/* Saving indicator */}
            {updateStatusMutation.isPending && (
              <div className="flex items-center gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded text-sm text-blue-800 dark:text-blue-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Updating review...</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Review History Section */}
      {reviewHistory.length > 0 && (
        <div>
          <h3 className="text-lg font-semibold mb-4">Review History</h3>
          <div className="space-y-3">
            {reviewHistory.map((review) => {
              const isExpanded = expandedReviews.has(review.id);
              
              return (
                <Collapsible
                  key={review.id}
                  open={isExpanded}
                  onOpenChange={() => {
                    const newExpanded = new Set(expandedReviews);
                    if (isExpanded) {
                      newExpanded.delete(review.id);
                    } else {
                      newExpanded.add(review.id);
                    }
                    setExpandedReviews(newExpanded);
                  }}
                >
                  <div className="border border-border rounded-lg bg-background">
                    <CollapsibleTrigger className="w-full">
                      <div 
                        className="p-4 cursor-pointer hover:bg-muted/30 transition-colors"
                        data-testid={`review-history-${review.id}`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex-shrink-0 mt-0.5">
                            {getOutcomeIcon(review.outcome)}
                          </div>
                          <div className="flex-1 min-w-0 text-left">
                            <div className="flex items-center gap-2 mb-2">
                              <Badge className={getOutcomeBadgeClass(review.outcome)}>
                                {formatOutcome(review.outcome)}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {format(new Date(review.reviewPeriodEnd), 'MMM d, yyyy')}
                              </span>
                            </div>
                            <p className="text-sm text-muted-foreground">
                              Review Period: {format(new Date(review.reviewPeriodStart), 'MMM d, yyyy')} - {format(new Date(review.reviewPeriodEnd), 'MMM d, yyyy')}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Compliance: {review.complianceSummary?.compliantMonths || 0} / {review.complianceSummary?.totalMonths || 6} months
                            </p>
                          </div>
                        </div>
                      </div>
                    </CollapsibleTrigger>
                    
                    <CollapsibleContent>
                      <ReviewChangeHistory reviewId={review.id} />
                    </CollapsibleContent>
                  </div>
                </Collapsible>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
