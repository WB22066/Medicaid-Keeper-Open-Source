import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ActivityList } from "@/components/activity-list";
import { List, Calendar, Plus, Upload, ChevronDown, ChevronRight, Search } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { Activity } from "@shared/schema";

interface ActivityManagementCardProps {
  activities: Activity[];
  recentActivities: Activity[];
  isLoading: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  viewMode: 'list' | 'calendar';
  onViewModeChange: (mode: 'list' | 'calendar') => void;
  dateFilter: string;
  onDateFilterChange: (filter: string) => void;
  searchTerm: string;
  onSearchTermChange: (term: string) => void;
  typeFilter: string;
  onTypeFilterChange: (filter: string) => void;
  thisMonthLabel: string;
  lastMonthLabel: string;
  currentMonth: Date;
  onCurrentMonthChange: (month: Date) => void;
  onAddActivity: () => void;
  onAddDocument: () => void;
  onActivityDescriptionClick: (activity: Activity, event: any) => void;
  onExport: () => void;
  viewAsUserId?: string;
  activityEverOpened: boolean;
  onActivityEverOpenedChange: (opened: boolean) => void;
  pendingUploads?: Array<{ tempId: string; fileName: string }>;
  activityEmail?: string;
  phoneNumber?: string;
}

export function ActivityManagementCard({
  activities,
  recentActivities,
  isLoading,
  expanded,
  onExpandedChange,
  viewMode,
  onViewModeChange,
  dateFilter,
  onDateFilterChange,
  searchTerm,
  onSearchTermChange,
  typeFilter,
  onTypeFilterChange,
  thisMonthLabel,
  lastMonthLabel,
  currentMonth,
  onCurrentMonthChange,
  onAddActivity,
  onAddDocument,
  onActivityDescriptionClick,
  onExport,
  viewAsUserId,
  activityEverOpened,
  onActivityEverOpenedChange,
  pendingUploads = [],
  activityEmail = '',
  phoneNumber = '',
}: ActivityManagementCardProps) {
  const { t } = useLanguage();

  const handleExpandChange = (open: boolean) => {
    onExpandedChange(open);
    if (open) {
      onActivityEverOpenedChange(true);
      localStorage.setItem('activityEverOpened', 'true');
    } else {
      onActivityEverOpenedChange(false);
      localStorage.removeItem('activityEverOpened');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <Card>
      <Collapsible open={expanded} onOpenChange={handleExpandChange}>
        <CollapsibleTrigger asChild>
          <div className="w-full cursor-pointer">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <List className="w-5 h-5 text-gray-900" aria-hidden="true" />
                    {t("activityReporting")}
                    {expanded ? (
                      <ChevronDown className="w-4 h-4 ml-2" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-4 h-4 ml-2" aria-hidden="true" />
                    )}
                  </CardTitle>
                  <CardDescription>
                    {t("logWorkActivities")}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
          </div>
        </CollapsibleTrigger>
        {expanded && (
          <div className="px-6 pb-2 space-y-4">
            {/* Action buttons and contact info */}
            <div className="flex items-center gap-3 flex-wrap">
              <Button 
                onClick={onAddActivity}
                size="sm"
                disabled={!!viewAsUserId}
                data-testid="button-add-activity"
                className={viewAsUserId ? "opacity-50 cursor-not-allowed" : ""}
              >
                <Plus className="w-4 h-4 mr-2" aria-hidden="true" />
                {t("addActivity")}
              </Button>

              <Button 
                onClick={onAddDocument}
                size="sm"
                variant="outline"
                disabled={!!viewAsUserId}
                data-testid="button-add-document"
                className={viewAsUserId ? "opacity-50 cursor-not-allowed" : ""}
              >
                <Upload className="w-4 h-4 mr-2" aria-hidden="true" />
                {t("addDocument")}
              </Button>
              
              {(phoneNumber || activityEmail) && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <span className="text-gray-500">|</span>
                  {phoneNumber && (
                    <>
                      <span className="text-xs font-medium text-gray-500 uppercase">Text or Call</span>
                      <a 
                        href={`tel:${phoneNumber}`}
                        className="font-mono font-medium text-blue-600 hover:text-blue-800 underline"
                        title="Text or call to log activity"
                      >
                        {phoneNumber}
                      </a>
                      <span className="text-gray-500">|</span>
                    </>
                  )}
                  {activityEmail && (
                    <a 
                      href={`mailto:${activityEmail}`}
                      className="font-mono font-medium text-blue-600 hover:text-blue-800 underline"
                      title="Email to add activity"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {activityEmail}
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* View toggle and filters */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap sm:gap-4">
              {/* View mode toggle */}
              <TooltipProvider>
                <div className="flex rounded-md border border-gray-200 overflow-hidden w-fit">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant={viewMode === 'list' ? 'default' : 'ghost'}
                        size="sm"
                        onClick={() => {
                          onViewModeChange('list');
                          localStorage.setItem('dashboard-activity-view-mode', 'list');
                        }}
                        className="rounded-none border-0 px-3"
                        data-testid="button-list-view"
                        aria-label={t("listView")}
                      >
                        <List className="w-4 h-4" aria-hidden="true" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{t("list")}</p>
                    </TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant={viewMode === 'calendar' ? 'default' : 'ghost'}
                        size="sm"
                        onClick={() => {
                          onViewModeChange('calendar');
                          localStorage.setItem('dashboard-activity-view-mode', 'calendar');
                        }}
                        className="rounded-none border-0 px-3 border-l border-gray-200"
                        data-testid="button-calendar-view"
                        aria-label={t("calendarView")}
                      >
                        <Calendar className="w-4 h-4" aria-hidden="true" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{t("calendar")}</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </TooltipProvider>
              
              {/* Date filtering and search */}
              {viewMode === 'list' && (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4 w-full sm:w-auto">
                  {/* Month filter pills - horizontal scroll on mobile */}
                  <div className="overflow-x-auto -mx-2 px-2 sm:mx-0 sm:px-0">
                    <RadioGroup 
                      value={dateFilter} 
                      onValueChange={onDateFilterChange}
                      className="flex flex-row gap-3 sm:gap-4 min-w-max"
                      data-testid="dashboard-date-filter"
                    >
                      <div className="flex items-center space-x-1">
                        <RadioGroupItem value="this-month" id="dash-this-month" data-testid="radio-dash-this-month" />
                        <Label htmlFor="dash-this-month" className="text-sm font-normal cursor-pointer whitespace-nowrap">
                          {thisMonthLabel}
                        </Label>
                      </div>
                      <div className="flex items-center space-x-1">
                        <RadioGroupItem value="last-month" id="dash-last-month" data-testid="radio-dash-last-month" />
                        <Label htmlFor="dash-last-month" className="text-sm font-normal cursor-pointer whitespace-nowrap">
                          {lastMonthLabel}
                        </Label>
                      </div>
                      <div className="flex items-center space-x-1">
                        <RadioGroupItem value="all" id="dash-all-dates" data-testid="radio-dash-all" />
                        <Label htmlFor="dash-all-dates" className="text-sm font-normal cursor-pointer">
                          All
                        </Label>
                      </div>
                    </RadioGroup>
                  </div>
                  
                  {/* Search input - full width on mobile */}
                  <div className="relative w-full sm:w-48">
                    <Input
                      type="text"
                      placeholder={t("searchActivities")}
                      value={searchTerm}
                      onChange={(e) => onSearchTermChange(e.target.value)}
                      className="w-full pl-9 pr-4 text-sm"
                      data-testid="input-search-activities"
                    />
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" aria-hidden="true" />
                  </div>
                  
                  {/* Activity type filter - full width on mobile */}
                  <select 
                    value={typeFilter} 
                    onChange={(e) => onTypeFilterChange(e.target.value)}
                    className="w-full sm:w-40 text-sm h-10 rounded-md border border-input bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                    data-testid="select-activity-type"
                  >
                    <option value="all">{t("allTypes")}</option>
                    <option value="employment">{t("employment")}</option>
                    <option value="work-programs">{t("workPrograms")}</option>
                    <option value="educational-programs">{t("educationalPrograms")}</option>
                    <option value="community-service">{t("communityService")}</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        )}
        <CollapsibleContent>
          <CardContent>
            <h2 className="sr-only">Activity Management</h2>
            <ActivityList 
              activities={recentActivities} 
              isLoading={isLoading} 
              totalActivities={activities.length}
              dateFilter={dateFilter}
              searchTerm={searchTerm}
              typeFilter={typeFilter}
              viewMode={viewMode}
              currentMonth={currentMonth}
              setCurrentMonth={onCurrentMonthChange}
              onDescriptionClick={onActivityDescriptionClick}
              onExport={onExport}
              pendingUploads={pendingUploads}
            />
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
