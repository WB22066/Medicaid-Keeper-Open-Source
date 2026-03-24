import { useState } from "react";
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, isSameMonth, isSameDay, addMonths, subMonths } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

import { Briefcase, Wrench, GraduationCap, Heart, Download, ChevronLeft, ChevronRight, Search, AlertTriangle, Loader2 } from "lucide-react";

import { useLanguage } from "@/contexts/LanguageContext";
import { useQuery } from "@tanstack/react-query";
import type { Activity, ActivityType, ActivityAttachment } from "@shared/schema";

const activityIcons: Record<ActivityType, any> = {
  employment: Briefcase,
  "work-programs": Wrench,
  "educational-programs": GraduationCap,
  "community-service": Heart,
};

const activityColors: Record<ActivityType, string> = {
  employment: "bg-blue-50 text-blue-600",
  "work-programs": "bg-blue-100 text-blue-700",
  "educational-programs": "bg-blue-200 text-blue-800",
  "community-service": "bg-blue-300 text-blue-900",
};

// Individual activity list item component
interface ActivityListItemProps {
  activity: Activity & { suspicionScore?: number; flagsDetected?: number };
  Icon: any;
  colorClass: string;
  formatDate: (date: string | Date) => string;
  t: (key: string) => string;
  onDescriptionClick?: (activity: Activity, event?: React.MouseEvent) => void;
  onFraudClick?: (activity: Activity & { suspicionScore?: number; flagsDetected?: number }) => void;
}

export function RecordingPlaybackLink({ recordingUrl }: { recordingUrl: string }) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const handlePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (audioUrl) return;
    setLoading(true);
    setError(false);
    try {
      if (recordingUrl.startsWith("s3://")) {
        const resp = await fetch(`/api/voice/recording-playback?url=${encodeURIComponent(recordingUrl)}`);
        if (!resp.ok) throw new Error("Failed to get playback URL");
        const data = await resp.json();
        setAudioUrl(data.playbackUrl);
      } else {
        const proxyUrl = `/api/voice/recording-playback?url=${encodeURIComponent(recordingUrl)}`;
        setAudioUrl(proxyUrl);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  if (audioUrl) {
    return (
      <audio controls src={audioUrl} className="inline-block ml-2 h-8 align-middle" preload="none">
        Your browser does not support audio playback.
      </audio>
    );
  }

  return (
    <button
      onClick={handlePlay}
      disabled={loading}
      className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 underline disabled:opacity-50"
      aria-label="Play voice recording"
    >
      {loading ? "Loading..." : error ? "Retry" : "🎙️ Play Recording"}
    </button>
  );
}

function renderDescription(description: string, recordingS3Key?: string | null) {
  if (recordingS3Key) {
    return (
      <>
        {description}
        <span className="inline-flex items-center gap-1 ml-1 text-gray-400 text-xs" title="Voice recording available — click to view details">
          🎙️ Voice
        </span>
      </>
    );
  }

  const callTagMatch = description.match(/\[Voice Call: [^\]]+\]/);
  if (callTagMatch) {
    const cleanText = description.replace(callTagMatch[0], "").trim();
    return (
      <>
        {cleanText}
        <span className="inline-flex items-center gap-1 ml-1 text-gray-400 text-xs" title="Logged by phone call">
          📞 Voice
        </span>
      </>
    );
  }

  return description;
}

export function ActivityListItem({ 
  activity, 
  Icon: ProvidedIcon, 
  colorClass: providedColorClass, 
  formatDate, 
  t,
  onDescriptionClick,
  onFraudClick
}: ActivityListItemProps) {
  // Check if this is a failed parsing activity (0 hours with "Document parsing failed" description)
  const isFailedParsing = Number(activity.hours) === 0 && activity.description?.toLowerCase().includes('document parsing failed');
  
  // Override icon and color for failed parsing activities
  const Icon = isFailedParsing ? AlertTriangle : ProvidedIcon;
  const colorClass = isFailedParsing ? "bg-orange-100 text-orange-600" : providedColorClass;
  
  // Call useQuery directly instead of receiving hook as prop (fixes React hooks violation)
  const { data: attachments = [], isLoading: attachmentsLoading } = useQuery<ActivityAttachment[]>({
    queryKey: [`/api/activities/${activity.id}/attachments`],
    enabled: !!activity.id,
  });
  
  const formatDateRange = (activity: Activity) => {
    const startDate = formatDate(activity.activityStartDate);
    
    if (activity.activityEndDate) {
      const endDate = formatDate(activity.activityEndDate);
      return `${startDate} to ${endDate}`;
    }
    
    return startDate;
  };
  
  
  const handleAttachmentClick = async (attachment: ActivityAttachment) => {
    try {

      
      const response = await fetch(`/api/activity-attachments/${attachment.id}/download`, {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Accept': 'application/json'
        }
      });
      

      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Download failed:', response.status, errorText);
        throw new Error(`Download failed: ${response.status} ${errorText}`);
      }

      const data = await response.json();

      
      if (data.downloadUrl) {
        // Check if it's an image and show in modal/new tab for images
        const isImage = attachment.fileType?.startsWith('image/');
        
        if (isImage) {
          // For images, open in new tab to view
          window.open(data.downloadUrl, '_blank');
        } else {
          // For other files, force download
          const link = document.createElement('a');
          link.href = data.downloadUrl;
          link.download = data.fileName || attachment.originalName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
        

      } else {
        throw new Error('No download URL provided');
      }
    } catch (error) {
      console.error('Error downloading attachment:', error);
      alert(`Error downloading file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };


  // Simple view mode - clean layout with clickable description
  return (
    <div className="p-2 sm:p-3 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
      <div className="flex items-center gap-2">
        {/* Activity icon */}
        <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${colorClass}`}>
          <Icon size={12} aria-hidden="true" />
        </div>
        
        {/* Main content - clickable description */}
        <div className="flex-1 min-w-0">
          <p className="font-medium text-gray-900 text-sm leading-tight">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (onDescriptionClick) {
                  onDescriptionClick(activity, e);
                }
              }}
              className="text-gray-900 hover:text-blue-600 transition-colors cursor-pointer underline-offset-2 hover:underline"
              data-testid="button-activity-description"
              aria-label="View activity details"
            >
              {renderDescription(activity.description, activity.recordingS3Key)}
            </button>
          </p>
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-gray-500 mt-0.5">
            <span className="text-gray-600">{
              activity.type === 'employment' ? t('employment') : 
              activity.type === 'work-programs' ? t('workPrograms') : 
              activity.type === 'educational-programs' ? t('educationalPrograms') : 
              activity.type === 'community-service' ? t('communityService') : 
              activity.type
            }</span>
            <span className="flex-shrink-0">•</span>
            <span className="flex-shrink-0">{activity.hours} hrs</span>
            <span className="flex-shrink-0">•</span>
            <span className="text-gray-500">{formatDateRange(activity)}</span>
            {activity.source === 'voice' && (
              <>
                <span className="flex-shrink-0">•</span>
                <span className="inline-flex items-center gap-0.5 text-purple-600 flex-shrink-0" title="Logged via phone call">
                  📞 <span className="hidden sm:inline">Voice</span>
                </span>
              </>
            )}
            
            {/* Inline attachments - download only */}
            {!attachmentsLoading && attachments && attachments.length > 0 && (
              <>
                <span className="flex-shrink-0">•</span>
                {attachments.map((attachment: ActivityAttachment, index: number) => (
                  <button
                    key={attachment.id}
                    onClick={() => handleAttachmentClick(attachment)}
                    className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 transition-colors flex-shrink-0"
                    title={attachment.originalName}
                    aria-label={`Download ${attachment.originalName}`}
                  >
                    <Download size={10} aria-hidden="true" />
                    <span className="truncate max-w-[50px] sm:max-w-[60px]">
                      {attachment.originalName}
                    </span>
                    {index < attachments.length - 1 && <span className="text-gray-400 ml-1">,</span>}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ActivityListProps {
  activities: (Activity & { suspicionScore?: number; flagsDetected?: number })[];
  isLoading: boolean;
  totalActivities?: number;
  onDescriptionClick?: (activity: Activity, event?: React.MouseEvent) => void;
  onFraudClick?: (activity: Activity & { suspicionScore?: number; flagsDetected?: number }) => void;
  dateFilter?: string;
  searchTerm?: string;
  typeFilter?: string;
  viewMode?: 'list' | 'calendar';
  currentMonth?: Date;
  setCurrentMonth?: (date: Date) => void;
  onExport?: () => void;
  pendingUploads?: Array<{ tempId: string; fileName: string }>;
}

export function ActivityList({ activities: activitiesProp, isLoading, totalActivities, onDescriptionClick, onFraudClick, dateFilter = 'this-month', searchTerm = '', typeFilter = 'all', viewMode = 'list', currentMonth, setCurrentMonth, onExport, pendingUploads = [] }: ActivityListProps) {
  const { t } = useLanguage();
  
  // Ensure activities is always an array
  const activities = Array.isArray(activitiesProp) ? activitiesProp : [];

  // Handler for when description is clicked (will open modal)
  const handleDescriptionClick = (activity: Activity) => {
    if (onDescriptionClick) {
      onDescriptionClick(activity);
    }
  };

  // Helper function to parse date consistently (avoiding timezone issues)
  const parseActivityDate = (date: string | Date): Date => {
    if (typeof date === 'string') {
      // Extract just the date part (handle both "YYYY-MM-DD" and "YYYY-MM-DD HH:MM:SS" formats)
      let datePart = date;
      if (date.includes('T')) {
        datePart = date.split('T')[0];
      } else if (date.includes(' ')) {
        datePart = date.split(' ')[0]; // Handle "YYYY-MM-DD HH:MM:SS" format
      }
      
      const [year, month, day] = datePart.split('-').map(Number);
      return new Date(year, month - 1, day);
    } else {
      return date;
    }
  };

  // Helper function to check if date is in current month
  const isCurrentMonth = (date: string | Date) => {
    const activityDate = parseActivityDate(date);
    const now = new Date();
    return activityDate.getMonth() === now.getMonth() && 
           activityDate.getFullYear() === now.getFullYear();
  };

  // Helper function to check if date is in last month
  const isLastMonth = (date: string | Date) => {
    const activityDate = parseActivityDate(date);
    const now = new Date();
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1);
    return activityDate.getMonth() === lastMonth.getMonth() && 
           activityDate.getFullYear() === lastMonth.getFullYear();
  };

  // Calendar helper functions
  const getMonthActivities = (month: Date) => {
    const monthStart = startOfMonth(month);
    const monthEnd = endOfMonth(month);
    
    return activities.filter(activity => {
      const startDate = parseActivityDate(activity.activityStartDate);
      const endDate = activity.activityEndDate ? parseActivityDate(activity.activityEndDate) : startDate;
      
      // Activity overlaps with the month if it starts before month end and ends after month start
      return startDate <= monthEnd && endDate >= monthStart;
    });
  };

  const getActivitiesForDate = (date: Date, monthActivities: Activity[], currentMonth: Date) => {
    // Only show activities on days that are in the current month
    if (!isSameMonth(date, currentMonth)) {
      return [];
    }
    
    return monthActivities.filter(activity => {
      const startDate = parseActivityDate(activity.activityStartDate);
      const endDate = activity.activityEndDate ? parseActivityDate(activity.activityEndDate) : startDate;
      
      return date >= startDate && date <= endDate;
    });
  };

  // Activity type label helper
  const getActivityTypeLabel = (type: Activity['type']) => {
    switch (type) {
      case 'employment': return t('employment');
      case 'work-programs': return t('workPrograms');
      case 'educational-programs': return t('educationalPrograms');
      case 'community-service': return t('communityService');
      default: return type;
    }
  };

  // Filter activities based on selected date filter, search term, and type filter
  const filteredActivities = activities.filter((activity) => {
    // Date filtering - SKIP when in calendar mode (calendar handles its own date logic)
    let matchesDateFilter = true;
    if (viewMode !== 'calendar') {
      if (dateFilter === 'this-month') {
        matchesDateFilter = isCurrentMonth(activity.activityStartDate);
      } else if (dateFilter === 'last-month') {
        matchesDateFilter = isLastMonth(activity.activityStartDate);
      }
      // For 'all', matchesDateFilter remains true
    }
    
    // Search filtering
    const matchesSearch = searchTerm === '' || 
      activity.description.toLowerCase().includes(searchTerm.toLowerCase());
    
    // Type filtering
    const matchesType = typeFilter === 'all' || activity.type === typeFilter;
    
    return matchesDateFilter && matchesSearch && matchesType;
  });

  const formatDate = (date: string | Date) => {
    // Parse date properly to avoid timezone issues
    let activityDate: Date;
    
    if (typeof date === 'string') {
      // If date is in ISO format, parse as local date to avoid timezone conversion
      if (date.includes('T')) {
        // Extract just the date part and parse as local
        const datePart = date.split('T')[0];
        const [year, month, day] = datePart.split('-').map(Number);
        activityDate = new Date(year, month - 1, day);
      } else {
        activityDate = new Date(date);
      }
    } else {
      activityDate = date;
    }
    
    // Always return the actual date in a short format
    return activityDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  // CalendarMonthView component for calendar view mode
  const CalendarMonthView = () => {
    if (!currentMonth) return null;
    
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const calendarStart = startOfWeek(monthStart);
    const calendarEnd = endOfWeek(monthEnd);
    
    const monthActivities = getMonthActivities(currentMonth);
    const days = [];
    let currentDate = calendarStart;

    while (currentDate <= calendarEnd) {
      days.push(new Date(currentDate));
      currentDate = addDays(currentDate, 1);
    }

    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    return (
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-xl">
              {format(currentMonth, 'MMMM yyyy')}
            </CardTitle>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentMonth?.(subMonths(currentMonth, 1))}
                data-testid="button-prev-month"
                aria-label={t('previousMonth')}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentMonth?.(addMonths(currentMonth, 1))}
                data-testid="button-next-month"
                aria-label={t('nextMonth')}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1 mb-4">
            {/* Days of week header */}
            {daysOfWeek.map(day => (
              <div key={day} className="text-center text-sm font-medium text-muted-foreground p-2">
                <span className="hidden sm:inline">{day}</span>
                <span className="sm:hidden">{day.charAt(0)}</span>
              </div>
            ))}
            
            {/* Calendar days */}
            {days.map((day, index) => {
              const isCurrentMonth = isSameMonth(day, currentMonth);
              // Belt-and-suspenders: only get activities for current month days
              const dayActivities = isCurrentMonth ? getActivitiesForDate(day, monthActivities, currentMonth) : [];
              const isToday = isSameDay(day, new Date());
              
              return (
                <div
                  key={index}
                  className={`min-h-[120px] sm:min-h-[140px] border rounded-lg p-1 sm:p-2 ${
                    isCurrentMonth ? 'bg-background' : 'bg-muted/30'
                  } ${isToday ? 'ring-2 ring-primary' : ''}`}
                  data-testid={`calendar-day-${format(day, 'yyyy-MM-dd')}`}
                >
                  <div className={`text-xs sm:text-sm font-medium mb-2 ${
                    isCurrentMonth ? 'text-foreground' : 'text-muted-foreground'
                  }`}>
                    {isCurrentMonth ? format(day, 'd') : ''}
                  </div>
                  
                  <div className="space-y-1">
                    {dayActivities.slice(0, 4).map((activity, activityIndex) => {
                      const Icon = activityIcons[activity.type];
                      // Parse dates more carefully to avoid timezone issues
                      const parseActivityDate = (dateStr: string | Date) => {
                        if (!dateStr) return new Date();
                        if (dateStr instanceof Date) return dateStr;
                        // If ISO string, parse as local date to avoid timezone conversion
                        if (dateStr.includes('T')) {
                          const datePart = dateStr.split('T')[0];
                          const [year, month, day] = datePart.split('-').map(Number);
                          return new Date(year, month - 1, day);
                        }
                        return new Date(dateStr);
                      };
                      
                      const startDate = parseActivityDate(activity.activityStartDate);
                      const endDate = activity.activityEndDate ? parseActivityDate(activity.activityEndDate) : startDate;
                      const isMultiDay = !isSameDay(startDate, endDate);
                      
                      // Format date range for tooltip
                      const formatDateRange = (activity: Activity) => {
                        const startDate = format(new Date(activity.activityStartDate), 'MMM dd, yyyy');
                        if (activity.activityEndDate) {
                          const endDate = format(new Date(activity.activityEndDate), 'MMM dd, yyyy');
                          return `${startDate} to ${endDate}`;
                        }
                        return startDate;
                      };

                      const activityTooltipContent = (
                        <div className="space-y-1">
                          <div className="font-medium">{getActivityTypeLabel(activity.type)}</div>
                          <div className="text-sm">{activity.description}</div>
                          <div className="text-xs text-muted-foreground">
                            {activity.hours} hours • {formatDateRange(activity)}
                          </div>
                        </div>
                      );
                      
                      const activityButton = (
                        <button
                          onClick={() => onDescriptionClick?.(activity)}
                          className={`w-full text-left text-xs p-2 rounded text-white hover:opacity-80 transition-opacity touch-manipulation ${
                            activity.type === 'employment' ? 'activity-employment' :
                            activity.type === 'work-programs' ? 'activity-work-programs' :
                            activity.type === 'educational-programs' ? 'activity-educational-programs' :
                            'activity-community-service'
                          } ${isMultiDay ? 'border-l-4 border-white/40' : ''}`}
                          data-testid={`calendar-activity-${activity.id}`}
                          aria-label={`${getActivityTypeLabel(activity.type)}: ${activity.description}, ${activity.hours} hours`}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onDescriptionClick?.(activity);
                            }
                          }}
                        >
                          <div className="flex items-start gap-2">
                            <Icon className="w-3 h-3 flex-shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <div className="font-medium line-clamp-2 break-words text-sm leading-tight">
                                {activity.description}
                              </div>
                              {isMultiDay && (
                                <div className="relative my-1 h-3 w-full">
                                  {/* Always show horizontal line for continuity */}
                                  <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2px] bg-white/90"></div>
                                  
                                  {/* Start day: vertical bar on left */}
                                  {isSameDay(day, startDate) && (
                                    <div className="absolute left-0 top-0 bottom-0 w-[2px] bg-white/90"></div>
                                  )}
                                  
                                  {/* End day: vertical bar on right */}
                                  {isSameDay(day, endDate) && (
                                    <div className="absolute right-0 top-0 bottom-0 w-[2px] bg-white/90"></div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </button>
                      );

                      // Check if device supports hover (better than just screen size)
                      const supportsHover = typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;
                      
                      // Only show tooltips on devices that support hover
                      if (!supportsHover) {
                        return <div key={activityIndex}>{activityButton}</div>;
                      }

                      return (
                        <Tooltip key={activityIndex} delayDuration={300}>
                          <TooltipTrigger asChild>
                            {activityButton}
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs">
                            {activityTooltipContent}
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                    {dayActivities.length > 4 && (
                      <div className="text-xs text-muted-foreground text-center py-1">
                        +{dayActivities.length - 4} {t('more')}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          
          {/* Legend */}
          <div className="flex flex-wrap gap-4 text-xs pt-4 border-t">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded legend-employment"></div>
              <span>{t('employment')}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded legend-work-programs"></div>
              <span>{t('workPrograms')}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded legend-educational-programs"></div>
              <span>{t('educationalPrograms')}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded legend-community-service"></div>
              <span>{t('communityService')}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-between mb-6">
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-5 w-16" />
          </div>
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                <div className="flex items-center">
                  <Skeleton className="w-10 h-10 rounded-full mr-4" />
                  <div>
                    <Skeleton className="h-5 w-48 mb-2" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                </div>
                <Skeleton className="w-6 h-6" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  // Render calendar view if viewMode is 'calendar'
  if (viewMode === 'calendar') {
    return (
      <TooltipProvider>
        <CalendarMonthView />
      </TooltipProvider>
    );
  }

  // Render list view (default)
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-center gap-3 mb-6">
          {totalActivities !== undefined && (
            <p className="text-sm text-gray-500">
              {t("showing")} {filteredActivities.length} {t("of")} {totalActivities} {t("activities")}
            </p>
          )}
          {onExport && (
            <Button
              variant="outline"
              size="sm"
              onClick={onExport}
              data-testid="button-export"
            >
              <Download className="w-4 h-4 mr-2" aria-hidden="true" />
              {t("export")}
            </Button>
          )}
        </div>

        {filteredActivities.length === 0 && pendingUploads.length === 0 ? (
          <div className="text-center py-8">
            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Search className="text-gray-400" size={24} />
            </div>
            <p className="text-gray-500 text-sm">
              {activities.length === 0 ? t("noActivitiesYet") : "No activities found for the selected time period"}
            </p>
            <p className="text-gray-400 text-xs mt-1">
              {activities.length === 0 ? t("startLogging") : "Try selecting a different time period"}
            </p>
          </div>
        ) : (
          <div className="space-y-2 mt-2 max-h-96 scrollbar-always-visible">
            {pendingUploads.map((pending) => (
              <div 
                key={pending.tempId}
                className="p-2 sm:p-3 border border-gray-200 rounded-lg bg-gray-50 opacity-75 cursor-not-allowed"
                data-testid={`pending-upload-${pending.tempId}`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 bg-blue-100 text-blue-600">
                    <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-500 text-sm leading-tight">
                      Processing document...
                    </p>
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-gray-400 mt-0.5">
                      <span className="truncate max-w-[200px]">{pending.fileName}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {filteredActivities.map((activity) => {
              const Icon = activityIcons[activity.type];
              const colorClass = activityColors[activity.type];
              
              return (
                <ActivityListItem 
                  key={activity.id} 
                  activity={activity}
                  Icon={Icon}
                  colorClass={colorClass}
                  formatDate={formatDate}
                  t={t}
                  onDescriptionClick={() => onDescriptionClick?.(activity)}
                  onFraudClick={onFraudClick}
                />
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
