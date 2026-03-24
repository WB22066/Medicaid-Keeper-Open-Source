import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Loader2, Paperclip } from "lucide-react";
import { format } from "date-fns";
import type { Activity } from "@shared/schema";

interface MonthData {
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
}

interface MonthlyComplianceCardProps {
  monthsData: MonthData[];
  enrollee: any;
  monthActivities: Record<string, Activity[]>;
  loadingMonths: Set<string>;
  expandedMonths: Set<string>;
  onToggleMonth: (monthKey: string) => void;
  onActivityClick: (activity: Activity) => void;
  title?: string;
}

export function MonthlyComplianceCard({
  monthsData,
  enrollee,
  monthActivities,
  loadingMonths,
  expandedMonths,
  onToggleMonth,
  onActivityClick,
  title = "Monthly Compliance Status"
}: MonthlyComplianceCardProps) {
  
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
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
          {monthsData.map((monthData) => {
            const activitiesData = monthActivities[monthData.monthKey];
            const activities = Array.isArray(activitiesData) ? activitiesData : [];
            const isExpanded = expandedMonths.has(monthData.monthKey);
            const isLoading = loadingMonths.has(monthData.monthKey);

            // Color mapping for small color indicator box
            const colorBoxClass = 
              monthData.color === 'green' ? 'bg-green-500' :
              monthData.color === 'yellow' ? 'bg-yellow-500' :
              monthData.color === 'red' ? 'bg-chinese-red' :
              monthData.color === 'blue' ? 'bg-blue-500' :
              'bg-gray-300 dark:bg-gray-600';
            
            // Always use monthData hours from enrollee.monthlyStatus for accuracy
            const totalHours = monthData.reportedHours;
            const requiredHours = monthData.requiredHours;
            
            // Check if this is a partial exemption (has hours and exemption name)
            const isPartialExemption = monthData.monthStatus && monthData.monthStatus.exemptionName && requiredHours > 0 && requiredHours < 80;
            
            // For partial exemptions, determine if it's a start or end month
            let exemptionDateNote = '';
            if (isPartialExemption) {
              // Check previous and next months
              const prevMonth = enrollee.monthlyStatus?.find((m: any) => {
                if (monthData.month === 1) {
                  return m.year === monthData.year - 1 && m.month === 12;
                } else {
                  return m.year === monthData.year && m.month === monthData.month - 1;
                }
              });
              const nextMonth = enrollee.monthlyStatus?.find((m: any) => {
                if (monthData.month === 12) {
                  return m.year === monthData.year + 1 && m.month === 1;
                } else {
                  return m.year === monthData.year && m.month === monthData.month + 1;
                }
              });
              
              const sameExemptionAsPrev = prevMonth?.exemptionName === monthData.monthStatus.exemptionName;
              const sameExemptionAsNext = nextMonth?.exemptionName === monthData.monthStatus.exemptionName;
              
              // Format dates from monthStatus (if available)
              const formatDate = (dateStr: string | null | undefined): string => {
                if (!dateStr) return '';
                const d = new Date(dateStr);
                return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
              };
              
              // Single-month exemption (starts and ends in this month)
              if (!sameExemptionAsPrev && !sameExemptionAsNext && monthData.monthStatus.exemptionEffectiveDate && monthData.monthStatus.exemptionExpirationDate) {
                const startDate = formatDate(monthData.monthStatus.exemptionEffectiveDate);
                const endDate = formatDate(monthData.monthStatus.exemptionExpirationDate);
                exemptionDateNote = ` • ${monthData.monthStatus.exemptionName} ${startDate} - ${endDate}`;
              }
              // Start of multi-month exemption
              else if (!sameExemptionAsPrev && monthData.monthStatus.exemptionEffectiveDate) {
                const startDate = formatDate(monthData.monthStatus.exemptionEffectiveDate);
                exemptionDateNote = ` • ${monthData.monthStatus.exemptionName} started ${startDate}`;
              }
              // End of multi-month exemption
              else if (!sameExemptionAsNext && monthData.monthStatus.exemptionExpirationDate) {
                const endDate = formatDate(monthData.monthStatus.exemptionExpirationDate);
                exemptionDateNote = ` • ${monthData.monthStatus.exemptionName} through ${endDate}`;
              }
            }

            // Fully exempt months are non-clickable
            if (monthData.exemption) {
              return (
                <div key={monthData.monthKey} className="flex items-center gap-3 p-3 bg-background border-b border-border">
                  <div className={`w-3 h-3 rounded-sm flex-shrink-0 ${colorBoxClass}`} />
                  <span className="font-medium text-sm text-primary">{monthData.label}</span>
                  <span className="text-sm text-muted-foreground">
                    {monthData.exemption.name}
                  </span>
                </div>
              );
            }

            // Regular months with activities (including partial exemptions)
            return (
              <Collapsible key={monthData.monthKey} open={isExpanded} onOpenChange={() => onToggleMonth(monthData.monthKey)}>
                <CollapsibleTrigger className="w-full">
                  <div className="flex items-center gap-3 p-3 bg-background hover:bg-muted/30 transition-colors border-b border-border cursor-pointer group">
                    <div className={`w-3 h-3 rounded-sm flex-shrink-0 ${colorBoxClass}`} />
                    <span className="font-medium text-sm text-primary hover:underline cursor-pointer">{monthData.label}</span>
                    <span className="text-sm text-muted-foreground">
                      {isLoading ? 'Loading...' : `${totalHours}/${requiredHours} hrs${exemptionDateNote}`}
                    </span>
                  </div>
                </CollapsibleTrigger>
                
                <CollapsibleContent>
                  <div className="p-2 bg-muted/20">
                    {isLoading ? (
                      <div className="p-4 text-center text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin mx-auto mb-2" />
                        Loading activities...
                      </div>
                    ) : activities.length === 0 ? (
                      <div className="p-4 text-center text-muted-foreground text-sm">
                        No activities reported this month
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {activities.map((activity) => (
                          <button
                            key={activity.id}
                            onClick={() => onActivityClick(activity)}
                            className="w-full p-3 bg-background hover:bg-muted/50 rounded border border-border transition-colors text-left"
                            data-testid={`activity-item-${activity.id}`}
                          >
                            <div className="flex items-start gap-2">
                              <Badge className={`${getActivityTypeBadge(activity.type || 'other')} text-xs flex-shrink-0`}>
                                {activity.type ? activity.type.replace('_', ' ') : 'Other'}
                              </Badge>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium flex items-center gap-2">
                                  <span>{activity.description || 'No description'}</span>
                                  {(activity as any).attachments && (activity as any).attachments.length > 0 && (
                                    <Paperclip className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                                  )}
                                </div>
                                <div className="text-xs text-muted-foreground mt-1">
                                  {activity.hours ? `${activity.hours} hrs` : 'Hours not specified'}
                                  {activity.activityStartDate && activity.activityEndDate && (() => {
                                    try {
                                      const start = format(new Date(activity.activityStartDate), 'MMM d, yyyy');
                                      const end = format(new Date(activity.activityEndDate), 'MMM d, yyyy');
                                      return ' • ' + start + ' - ' + end;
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
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
