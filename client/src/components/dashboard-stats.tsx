import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle, Clock, Plus, X, Shield, FileText, Download, Calendar, ChevronDown, ChevronRight, AlertTriangle, Mail, MessageSquare, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/contexts/LanguageContext";
import { useReportingHours } from "@/hooks/useReportingHours";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLocation } from "wouter";
import { NotificationPreferencesDialog } from "@/components/notification-preferences-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface ActiveExemption {
  id: string;
  displayName: string;
  effectiveDate?: Date | null;
  expirationDate?: Date | null;
}

interface DashboardStatsProps {
  stats?: {
    currentHours: number;
    requiredHours: number;
    progressPercentage: number;
    isCompliant: boolean;
    daysUntilDeadline: number;
    totalActivities: number;
    complianceStatus: string;
  };
  isLoading: boolean;
  activeExemptions?: ActiveExemption[];
  isExemptionsLoading?: boolean;
  showActivityManagement?: boolean;
  setShowActivityManagement?: (value: boolean) => void;
  onOpenExemptionCard?: () => void;
  onOpenComplianceReviewCard?: () => void;
  onOpenMedicaidStatusAlerts?: () => void;
}

// Current month alerts component
function CurrentMonthAlerts({ 
  activeExemptions, 
  showActivityManagement,
  onOpenExemptionCard,
  onOpenComplianceReviewCard,
  onOpenMedicaidStatusAlerts
}: { 
  activeExemptions: any[]; 
  showActivityManagement: boolean;
  onOpenExemptionCard?: () => void;
  onOpenComplianceReviewCard?: () => void;
  onOpenMedicaidStatusAlerts?: () => void;
}) {
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  
  // Fetch fraud alerts
  const { data: monthsData, isLoading: isFraudLoading } = useQuery<Array<{
    month: number;
    year: number;
    alerts: Array<{ id: string; message: string; severity: string }>;
  }>>({
    queryKey: ['/api/user/months', 'last-12-months'],
  });
  
  // Fetch unread message counts
  const { data: unreadCounts, isLoading: isUnreadLoading } = useQuery<{
    exemptionNotes: number;
    reviewNotes: number;
  }>({
    queryKey: ['/api/user/unread-count'],
  });
  
  // Fetch user's exemptions
  const { data: userExemptions, isLoading: isExemptionsLoading } = useQuery<Array<{
    id: string;
    status: string;
  }>>({
    queryKey: ['/api/exemptions'],
  });
  
  // Fetch user's redetermination reviews
  const { data: userReviews, isLoading: isReviewsLoading } = useQuery<Array<{
    id: string;
    currentStateCode: string;
    isFinal: boolean;
  }>>({
    queryKey: ['/api/user/redetermination-reviews'],
  });
  
  if (isFraudLoading || isUnreadLoading || isExemptionsLoading || isReviewsLoading) {
    return <Skeleton className="h-8 w-full" />;
  }
  
  // Calculate different alert types
  const currentMonthData = monthsData?.find(m => m.year === currentYear && m.month === currentMonth);
  const fraudAlertCount = currentMonthData?.alerts?.length || 0;
  const unreadExemptionMessages = unreadCounts?.exemptionNotes || 0;
  const unreadReviewMessages = unreadCounts?.reviewNotes || 0;
  
  // Filter for active exemption requests
  const activeExemptionRequests = userExemptions?.filter(ex => 
    ['requested', 'under_review', 'waiting_on_enrollee'].includes(ex.status)
  ) || [];
  
  // Filter for open redetermination reviews (not in a final state like auto_approved, closed, etc.)
  const openReviews = userReviews?.filter(review => 
    !review.isFinal
  ) || [];
  
  // Calculate total alerts
  const totalAlerts = fraudAlertCount + unreadExemptionMessages + unreadReviewMessages + 
                      activeExemptionRequests.length + openReviews.length;
  
  if (totalAlerts === 0) {
    return (
      <div className="text-lg">
        <span className="text-gray-600">{t("noAlertsThisMonth")}</span>
      </div>
    );
  }
  
  return (
    <div className="space-y-2">
      {/* Fraud Alerts */}
      {fraudAlertCount > 0 && (
        <button
          onClick={() => {
            if (onOpenMedicaidStatusAlerts) {
              onOpenMedicaidStatusAlerts();
            } else {
              setLocation('/compliance-review');
            }
          }}
          className="w-full text-left hover:bg-gray-50 rounded p-2 transition-colors"
          data-testid="alert-fraud-alerts"
        >
          <div className="flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span className="font-medium text-gray-900">
              {fraudAlertCount === 1 ? '1 compliance alert' : `${fraudAlertCount} compliance alerts`}
            </span>
          </div>
        </button>
      )}
      
      {/* Unread Exemption Messages */}
      {unreadExemptionMessages > 0 && (
        <button
          onClick={() => {
            if (onOpenExemptionCard) {
              onOpenExemptionCard();
            } else {
              setLocation('/exemptions');
            }
          }}
          className="w-full text-left hover:bg-gray-50 rounded p-2 transition-colors"
          data-testid="alert-unread-exemption-messages"
        >
          <div className="flex items-center gap-2 text-sm">
            <Mail className="h-4 w-4 text-blue-600" />
            <span className="font-medium text-gray-900">
              {unreadExemptionMessages === 1 ? '1 unread exemption message' : `${unreadExemptionMessages} unread exemption messages`}
            </span>
          </div>
        </button>
      )}
      
      {/* Unread Review Messages */}
      {unreadReviewMessages > 0 && (
        <button
          onClick={() => {
            if (onOpenComplianceReviewCard) {
              onOpenComplianceReviewCard();
            } else {
              setLocation('/compliance-review');
            }
          }}
          className="w-full text-left hover:bg-gray-50 rounded p-2 transition-colors"
          data-testid="alert-unread-review-messages"
        >
          <div className="flex items-center gap-2 text-sm">
            <MessageSquare className="h-4 w-4 text-purple-600" />
            <span className="font-medium text-gray-900">
              {unreadReviewMessages === 1 ? '1 unread review message' : `${unreadReviewMessages} unread review messages`}
            </span>
          </div>
        </button>
      )}
      
      {/* Active Exemption Requests */}
      {activeExemptionRequests.length > 0 && (
        <button
          onClick={() => {
            if (onOpenExemptionCard) {
              onOpenExemptionCard();
            } else {
              setLocation('/exemptions');
            }
          }}
          className="w-full text-left hover:bg-gray-50 rounded p-2 transition-colors"
          data-testid="alert-active-exemption-requests"
        >
          <div className="flex items-center gap-2 text-sm">
            <Shield className="h-4 w-4 text-green-600" />
            <span className="font-medium text-gray-900">
              {activeExemptionRequests.length === 1 ? '1 exemption request in progress' : `${activeExemptionRequests.length} exemption requests in progress`}
            </span>
          </div>
        </button>
      )}
      
      {/* Open Redetermination Reviews */}
      {openReviews.length > 0 && (
        <button
          onClick={() => {
            if (onOpenComplianceReviewCard) {
              onOpenComplianceReviewCard();
            } else {
              setLocation('/compliance-review');
            }
          }}
          className="w-full text-left hover:bg-gray-50 rounded p-2 transition-colors"
          data-testid="alert-open-reviews"
        >
          <div className="flex items-center gap-2 text-sm">
            <FileText className="h-4 w-4 text-indigo-600" />
            <span className="font-medium text-gray-900">
              {openReviews.length === 1 ? '1 open review' : `${openReviews.length} open reviews`}
            </span>
          </div>
        </button>
      )}
    </div>
  );
}

export function DashboardStats({ 
  stats, 
  isLoading, 
  activeExemptions = [], 
  isExemptionsLoading = false,
  showActivityManagement = false,
  setShowActivityManagement,
  onOpenExemptionCard,
  onOpenComplianceReviewCard,
  onOpenMedicaidStatusAlerts
}: DashboardStatsProps) {
  const { t } = useLanguage();
  const { hours: reportingHours, reason: reportingReason, isLoading: isReportingHoursLoading } = useReportingHours();
  
  // Get current month name
  const currentMonth = new Date().toLocaleDateString('en-US', { month: 'long' });
  
  // Reports state
  const [customRangeExpanded, setCustomRangeExpanded] = useState(false);
  
  // Notification preferences dialog state
  const [notificationPreferencesOpen, setNotificationPreferencesOpen] = useState(false);
  const currentYear = new Date().getFullYear();
  const currentMonthIndex = new Date().getMonth() + 1; // Convert to 1-12 for consistency with fraud system
  
  // Query for available months with activities
  const { data: availableMonths } = useQuery<Array<{ year: number; month: number; count: number; monthName: string }>>({
    queryKey: ["/api/reports/available-months"],
  });
  
  
  const generateReport = async (type: 'monthly' | 'custom', year?: number, month?: number) => {
    if (type === 'monthly') {
      const url = `/api/reports/monthly/${currentYear}/${currentMonthIndex}`; // currentMonthIndex is now 1-12
      window.open(url, '_blank');
    } else if (type === 'custom' && year !== undefined && month !== undefined) {
      const url = `/api/reports/monthly/${year}/${month}`; // month from availableMonths is now 1-12
      window.open(url, '_blank');
    }
  };
  
  if (isLoading) {
    return (
      <div className="mb-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <Skeleton className="h-8 w-24 mb-2" />
                <Skeleton className="h-6 w-32 mb-4" />
                <Skeleton className="h-4 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="mb-8">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        {/* Merged Compliance & Hours Card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-2xl font-bold text-gray-900">
                  {currentMonth} {stats.currentHours}/{stats.requiredHours} Hours
                </p>
                <p className="text-sm font-semibold mt-1 text-gray-700">
                  {stats.complianceStatus}
                </p>
              </div>
              <div className="w-12 h-12 rounded-full flex items-center justify-center border border-gray-300">
                {stats.complianceStatus === 'Exempt' ? (
                  <Shield className="text-xl text-gray-900" />
                ) : stats.isCompliant ? (
                  <CheckCircle className="text-xl text-gray-900" />
                ) : (
                  <X className="text-xl text-gray-900" />
                )}
              </div>
            </div>
            
            <div className="flex items-center text-sm text-gray-600 mb-3">
              <span className="font-bold text-lg text-primary mr-2">{stats.daysUntilDeadline}</span>
              <span>{t("daysUntilDeadline")}</span>
            </div>
            
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div 
                className="bg-primary h-2 rounded-full transition-all duration-300" 
                style={{ 
                  width: `${stats.progressPercentage}%` 
                }}
              ></div>
            </div>
            
            {/* Reporting Hours Explanation - hide when showing exemption checkbox */}
            {isReportingHoursLoading ? (
              <div className="mt-3">
                <Skeleton className="h-3 w-full" />
              </div>
            ) : reportingReason && activeExemptions.length === 0 && (
              <div className="mt-3">
                <p className="text-xs text-gray-600">
                  {reportingReason}
                </p>
              </div>
            )}
            
            {/* Active Exemption Notice with Checkbox */}
            {activeExemptions.length > 0 && setShowActivityManagement && (
              <div className="mt-4 pt-4 border-t border-gray-200">
                <p className="text-sm text-gray-700 mb-3">
                  Active Medicaid exemption ({activeExemptions.length} exemption{activeExemptions.length !== 1 ? 's' : ''})
                </p>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="show-activity-management-stats"
                    checked={showActivityManagement}
                    onCheckedChange={(checked) => setShowActivityManagement(checked as boolean)}
                    data-testid="checkbox-show-activity-management"
                  />
                  <Label
                    htmlFor="show-activity-management-stats"
                    className="text-sm font-normal text-gray-700 cursor-pointer"
                  >
                    Show Activity Management
                  </Label>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Your Activity Alerts */}
        <Card data-testid="card-activity-alerts">
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                  <AlertTriangle className="text-primary text-xl" />
                </div>
                <p className="text-2xl font-bold text-gray-900">{t("yourActivityAlerts")}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setNotificationPreferencesOpen(true)}
                className="flex items-center gap-2"
                data-testid="button-notification-settings"
              >
                <Settings className="h-4 w-4" />
                <span className="text-sm">Settings</span>
              </Button>
            </div>
            
            <div>
              <CurrentMonthAlerts 
                activeExemptions={activeExemptions} 
                showActivityManagement={showActivityManagement}
                onOpenExemptionCard={onOpenExemptionCard}
                onOpenComplianceReviewCard={onOpenComplianceReviewCard}
                onOpenMedicaidStatusAlerts={onOpenMedicaidStatusAlerts}
              />
            </div>
          </CardContent>
        </Card>

        {/* Reports Card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-2xl font-bold text-gray-900">{t("reports")}</p>
              </div>
              <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center">
                <FileText className="text-primary text-xl" />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <Button 
                className="w-full justify-start" 
                onClick={() => generateReport('monthly')}
                data-testid="button-monthly-report"
                size="sm"
              >
                <Download className="mr-2 flex-shrink-0" size={16} />
                <span className="text-left">
                  {new Date(currentYear, currentMonthIndex - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </span>
              </Button>
              
              {/* Custom Range with Available Months */}
              <Collapsible 
                open={customRangeExpanded} 
                onOpenChange={setCustomRangeExpanded}
                className="w-full"
              >
                <CollapsibleTrigger asChild>
                  <Button 
                    className="w-full flex items-center justify-between"
                    data-testid="button-custom-range-toggle"
                    size="sm"
                  >
                    <div className="flex items-center">
                      <Calendar className="mr-2 flex-shrink-0" size={16} />
                      <span className="text-left">
                        {t("customRange")}
                      </span>
                    </div>
                    {customRangeExpanded ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-1 space-y-1">
                  {availableMonths && availableMonths.length > 0 ? (
                    <div className="max-h-32 overflow-y-auto">
                      {availableMonths.slice(0, 3).map(({ year, month, count, monthName }) => (
                        <Button
                          key={`${year}-${month}`}
                          variant="ghost"
                          size="sm"
                          className="w-full justify-between text-left h-auto py-1 px-2 text-xs"
                          onClick={() => generateReport('custom', year, month)}
                          data-testid={`button-report-${year}-${month}`}
                        >
                          <span className="text-xs font-medium">
                            {monthName} {year}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {count}
                          </span>
                        </Button>
                      ))}
                      {availableMonths.length > 3 && (
                        <div className="text-xs text-gray-500 text-center py-1">
                          +{availableMonths.length - 3} more...
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 text-center py-1">
                      No previous months found
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </div>
          </CardContent>
        </Card>

      </div>
      
      {/* Notification Preferences Dialog */}
      <NotificationPreferencesDialog 
        open={notificationPreferencesOpen}
        onOpenChange={setNotificationPreferencesOpen}
      />
    </div>
  );
}
