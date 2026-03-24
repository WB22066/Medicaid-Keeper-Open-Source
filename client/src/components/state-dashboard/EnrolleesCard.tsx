import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { 
  ChevronDown, 
  ChevronUp, 
  Users, 
  Search,
  Download,
  LayoutDashboard,
} from "lucide-react";
import { MonthlyComplianceProgressBar } from "@/components/monthly-compliance-progress-bar";
import { EnrolleeActivitiesTab, EnrolleeAlertsTab } from "@/components/enrollee-compliance-tabs";
import { format } from "date-fns";
import type { Activity, User } from "@shared/schema";
import type { Enrollee } from "@/pages/state-dashboard";

// Extended type for redetermination review with API fields
type RedeterminationReviewWithStatus = {
  id: string;
  status?: string;
  outcome?: string;
  reviewDate?: Date | string | null;
  nextReviewDue?: Date | string | null;
};

// Redetermination Summary Component for Summary Tab
function RedeterminationSummary({ enrollee }: { enrollee: Enrollee | null }) {
  const { data: reviews = [] } = useQuery<RedeterminationReviewWithStatus[]>({
    queryKey: ['/api/redetermination-reviews', enrollee?.id],
    queryFn: async () => {
      if (!enrollee?.id) return [];
      const response = await fetch(`/api/redetermination-reviews/${enrollee.id}`);
      if (!response.ok) return [];
      return response.json();
    },
    enabled: !!enrollee?.id,
  });

  const latestReview = reviews.length > 0 ? reviews[0] : null;

  const formatOutcome = (outcome: string) => {
    return outcome
      ?.split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ') || 'N/A';
  };

  const formatStatus = (status: string) => {
    return status
      ?.split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ') || 'N/A';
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

  return (
    <div>
      <h3 className="text-sm font-medium text-muted-foreground mb-3">Redetermination Status</h3>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-xs text-muted-foreground">Next Review Due</label>
          <p className="text-sm font-medium mt-1">
            {enrollee?.nextRedeterminationDue 
              ? format(new Date(enrollee.nextRedeterminationDue), 'MMM d, yyyy') 
              : 'Not scheduled'}
          </p>
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Last Review Date</label>
          <p className="text-sm font-medium mt-1">
            {enrollee?.lastRedeterminationDate 
              ? format(new Date(enrollee.lastRedeterminationDate), 'MMM d, yyyy') 
              : 'Never'}
          </p>
        </div>
        {latestReview && latestReview.status && (
          <>
            <div>
              <label className="text-xs text-muted-foreground">Current Status</label>
              <p className="text-sm font-medium mt-1">{formatStatus(latestReview.status)}</p>
            </div>
            {latestReview.outcome && (
              <div>
                <label className="text-xs text-muted-foreground">Last Outcome</label>
                <div className="mt-1">
                  <Badge className={getOutcomeBadgeClass(latestReview.outcome)}>
                    {formatOutcome(latestReview.outcome)}
                  </Badge>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface EnrolleesCardProps {
  user: User | null | undefined;
  onActivityClick: (activity: Activity) => void;
  onExportClick: () => void;
}

export function EnrolleesCard({ user, onActivityClick, onExportClick }: EnrolleesCardProps) {
  // State variables
  const [isEnrolleeReviewCollapsed, setIsEnrolleeReviewCollapsed] = useState(true);
  const [enrolleesSearch, setEnrolleesSearch] = useState("");
  const [debouncedEnrolleesSearch, setDebouncedEnrolleesSearch] = useState("");
  const [enrolleesStatusFilter, setEnrolleesStatusFilter] = useState("all");
  const [enrolleesDateRange, setEnrolleesDateRange] = useState("currentMonth");
  const [enrolleesCustomStartDate, setEnrolleesCustomStartDate] = useState("");
  const [enrolleesCustomEndDate, setEnrolleesCustomEndDate] = useState("");
  const [enrolleesPage, setEnrolleesPage] = useState(1);
  const [enrolleesLimit, setEnrolleesLimit] = useState(50);
  const [selectedEnrolleeForDetails, setSelectedEnrolleeForDetails] = useState<Enrollee | null>(null);
  const [enrolleeDetailsActiveTab, setEnrolleeDetailsActiveTab] = useState("activities");
  const [enrolleesSortBy, setEnrolleesSortBy] = useState("name");

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedEnrolleesSearch(enrolleesSearch);
      setEnrolleesPage(1); // Reset to page 1 on search
    }, 300);
    return () => clearTimeout(handler);
  }, [enrolleesSearch]);

  // Fetch enrollees with 12-month timeline using state portal endpoint
  const { data: enrolleesData, isLoading: enrolleesDataLoading } = useQuery<{
    enrollees: Enrollee[];
    total: number;
    page: number;
    totalPages: number;
  }>({
    queryKey: ["/api/state/enrollees-timeline", {
      search: debouncedEnrolleesSearch,
      viewTab: enrolleesStatusFilter !== "all" ? enrolleesStatusFilter : undefined,
      dateRange: enrolleesDateRange,
      customStartDate: enrolleesDateRange === "custom" ? enrolleesCustomStartDate : undefined,
      customEndDate: enrolleesDateRange === "custom" ? enrolleesCustomEndDate : undefined,
      page: enrolleesPage,
      limit: enrolleesLimit,
      sortBy: enrolleesSortBy,
    }],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (debouncedEnrolleesSearch) params.append("search", debouncedEnrolleesSearch);
      if (enrolleesStatusFilter !== "all") params.append("viewTab", enrolleesStatusFilter);
      if (enrolleesDateRange) params.append("dateRange", enrolleesDateRange);
      if (enrolleesDateRange === "custom" && enrolleesCustomStartDate) params.append("startDate", enrolleesCustomStartDate);
      if (enrolleesDateRange === "custom" && enrolleesCustomEndDate) params.append("endDate", enrolleesCustomEndDate);
      params.append("page", enrolleesPage.toString());
      params.append("limit", enrolleesLimit.toString());
      if (enrolleesSortBy) params.append("sortBy", enrolleesSortBy);

      console.log('[ENROLLEES] Fetching page:', enrolleesPage, 'limit:', enrolleesLimit, 'filters:', {
        search: debouncedEnrolleesSearch,
        viewTab: enrolleesStatusFilter,
        dateRange: enrolleesDateRange,
        sortBy: enrolleesSortBy
      });

      const response = await fetch(`/api/state/enrollees-timeline?${params.toString()}`, {
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Failed to fetch enrollees');
      const data = await response.json();
      
      console.log('[ENROLLEES] Received:', {
        page: data.page,
        limit: data.limit,
        total: data.total,
        totalPages: data.totalPages,
        recordsOnPage: data.enrollees.length
      });
      
      return data;
    },
    enabled: !!user,
  });

  return (
    <Card className="h-fit">
      <CardHeader 
        className="cursor-pointer hover:bg-muted/50 transition-colors border-b select-none"
        onClick={() => setIsEnrolleeReviewCollapsed(!isEnrolleeReviewCollapsed)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              <CardTitle className="text-lg">Enrollees</CardTitle>
            </div>
            <div className="flex items-center gap-1 text-muted-foreground">
              <span className="text-xs">Click to {isEnrolleeReviewCollapsed ? 'expand' : 'collapse'}</span>
              {isEnrolleeReviewCollapsed ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </div>
          </div>
        </div>
      </CardHeader>
      {!isEnrolleeReviewCollapsed && (
      <CardContent className="p-6 space-y-4">
        {/* Search and Filters */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Search by name, Medicaid ID, email..."
                className="pl-10"
                value={enrolleesSearch}
                onChange={(e) => {
                  setEnrolleesSearch(e.target.value);
                  setEnrolleesPage(1);
                }}
                data-testid="input-search-enrollees"
              />
            </div>
            <div>
              <Select value={enrolleesSortBy} onValueChange={setEnrolleesSortBy}>
                <SelectTrigger data-testid="select-sort-by">
                  <SelectValue placeholder="Sort by..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="name">Name (Last, First)</SelectItem>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="username">Username</SelectItem>
                  <SelectItem value="medicaidId">Medicaid ID</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Select value={enrolleesDateRange} onValueChange={(value) => {
                setEnrolleesDateRange(value);
                setEnrolleesPage(1);
              }}>
                <SelectTrigger data-testid="select-date-range">
                  <SelectValue placeholder="Select date range" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="currentMonth">This Month</SelectItem>
                  <SelectItem value="lastMonth">Last Month</SelectItem>
                  <SelectItem value="last3Months">Last 3 Months</SelectItem>
                  <SelectItem value="last6Months">Last 6 Months</SelectItem>
                  <SelectItem value="last12Months">Last 12 Months</SelectItem>
                  <SelectItem value="custom">Custom Range</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {enrolleesDateRange === "custom" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="custom-start-date" className="text-sm text-muted-foreground">Start Date</Label>
                <Input
                  id="custom-start-date"
                  type="date"
                  value={enrolleesCustomStartDate}
                  onChange={(e) => {
                    setEnrolleesCustomStartDate(e.target.value);
                    setEnrolleesPage(1);
                  }}
                  data-testid="input-custom-start-date"
                />
              </div>
              <div>
                <Label htmlFor="custom-end-date" className="text-sm text-muted-foreground">End Date</Label>
                <Input
                  id="custom-end-date"
                  type="date"
                  value={enrolleesCustomEndDate}
                  onChange={(e) => {
                    setEnrolleesCustomEndDate(e.target.value);
                    setEnrolleesPage(1);
                  }}
                  data-testid="input-custom-end-date"
                />
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant={enrolleesStatusFilter === "all" ? "secondary" : "outline"}
              size="sm"
              onClick={() => {
                setEnrolleesStatusFilter("all");
                setEnrolleesPage(1);
              }}
              data-testid="chip-all"
            >
              All
            </Button>
            <Button
              variant={enrolleesStatusFilter === "compliant" ? "secondary" : "outline"}
              size="sm"
              onClick={() => {
                setEnrolleesStatusFilter("compliant");
                setEnrolleesPage(1);
              }}
              data-testid="chip-compliant"
            >
              Compliant
            </Button>
            <Button
              variant={enrolleesStatusFilter === "non-compliant" ? "secondary" : "outline"}
              size="sm"
              onClick={() => {
                setEnrolleesStatusFilter("non-compliant");
                setEnrolleesPage(1);
              }}
              data-testid="chip-non-compliant"
            >
              Non-Compliant
            </Button>
            <Button
              variant={enrolleesStatusFilter === "alerts" ? "secondary" : "outline"}
              size="sm"
              onClick={() => {
                setEnrolleesStatusFilter("alerts");
                setEnrolleesPage(1);
              }}
              data-testid="chip-alerts"
            >
              Alerts
            </Button>
            <Button
              variant={enrolleesStatusFilter === "exempt" ? "secondary" : "outline"}
              size="sm"
              onClick={() => {
                setEnrolleesStatusFilter("exempt");
                setEnrolleesPage(1);
              }}
              data-testid="chip-exempt"
            >
              Exempt
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onExportClick}
              data-testid="button-export-enrollees"
            >
              <Download className="h-4 w-4 mr-2" />
              Export
            </Button>
          </div>
        </div>

        {/* Two-Panel Layout */}
        <div className="grid grid-cols-12 gap-2 min-h-[600px]">
          {/* Left Panel - Enrollee List */}
          <div className="col-span-5 border border-border rounded-lg overflow-hidden flex flex-col">
            <div className="flex-1 overflow-y-auto">
              {enrolleesDataLoading ? (
                <div className="p-4 text-center text-muted-foreground">
                  Loading enrollees...
                </div>
              ) : enrolleesData?.enrollees && enrolleesData.enrollees.length > 0 ? (
                <div className="divide-y">
                  {enrolleesData.enrollees.map((enrollee: any) => (
                    <button
                      key={enrollee.id}
                      onClick={() => {
                        console.log('🔍 Clicked enrollee, redetermination fields:', {
                          id: enrollee.id,
                          firstName: enrollee.firstName,
                          nextRedeterminationDue: enrollee.nextRedeterminationDue,
                          lastRedeterminationDate: enrollee.lastRedeterminationDate,
                          hasNextDue: !!enrollee.nextRedeterminationDue,
                          hasLastDate: !!enrollee.lastRedeterminationDate
                        });
                        setSelectedEnrolleeForDetails(enrollee);
                      }}
                      className={`w-full p-3 text-left hover:bg-muted/50 transition-colors ${
                        selectedEnrolleeForDetails?.id === enrollee.id ? 'bg-muted' : ''
                      }`}
                      data-testid={`enrollee-row-${enrollee.id}`}
                    >
                      <div className="flex items-center gap-3">
                        {/* Dashboard Link Icon */}
                        <a
                          href={`/enrollee-dashboard/${enrollee.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-muted-foreground hover:text-primary transition-colors"
                          title="View enrollee dashboard (opens in new tab)"
                          data-testid={`link-dashboard-${enrollee.id}`}
                        >
                          <LayoutDashboard className="h-4 w-4" />
                        </a>
                        
                        {/* Display field based on sort selection */}
                        <div className="flex-shrink-0 min-w-[160px] font-medium text-sm truncate">
                          {enrolleesSortBy === 'email' && (enrollee.email || 'No email')}
                          {enrolleesSortBy === 'username' && (enrollee.username || 'No username')}
                          {enrolleesSortBy === 'medicaidId' && (enrollee.medicaidId || 'No ID')}
                          {enrolleesSortBy === 'name' && `${enrollee.lastName}, ${enrollee.firstName}`}
                        </div>
                        
                        {/* 12-Month Progress Bar - Compact */}
                        <MonthlyComplianceProgressBar months={enrollee.monthlyStatus || []} className="ml-auto" />
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-4 text-center text-muted-foreground">
                  No enrollees found
                </div>
              )}
            </div>
            {/* Pagination */}
            <div className="border-t border-border p-3 bg-muted/30">
              <div className="flex items-center justify-between text-sm gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-muted-foreground whitespace-nowrap">
                    Showing ({((enrolleesData?.page || 1) - 1) * enrolleesLimit + 1}-{Math.min((enrolleesData?.page || 1) * enrolleesLimit, enrolleesData?.total || 0)} of {enrolleesData?.total || 0})
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">Per page:</span>
                    <Select
                      value={enrolleesLimit.toString()}
                      onValueChange={(value) => {
                        setEnrolleesLimit(parseInt(value));
                        setEnrolleesPage(1);
                      }}
                    >
                      <SelectTrigger className="h-8 w-[80px]" data-testid="select-per-page">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10">10</SelectItem>
                        <SelectItem value="50">50</SelectItem>
                        <SelectItem value="100">100</SelectItem>
                        <SelectItem value="250">250</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!enrolleesData || enrolleesData.page <= 1}
                    onClick={() => setEnrolleesPage((p) => Math.max(1, p - 1))}
                    data-testid="button-prev-page"
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!enrolleesData || enrolleesData.page >= enrolleesData.totalPages}
                    onClick={() => setEnrolleesPage((p) => p + 1)}
                    data-testid="button-next-page"
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel - Enrollee Details with Tabs */}
          <div className="col-span-7 border border-border rounded-lg overflow-hidden flex flex-col">
            {selectedEnrolleeForDetails ? (
              <>
                {/* Header */}
                <div className="border-b border-border p-4 bg-muted/30">
                  <h3 className="text-lg font-semibold">
                    {selectedEnrolleeForDetails.firstName} {selectedEnrolleeForDetails.lastName}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {selectedEnrolleeForDetails.medicaidId} • {selectedEnrolleeForDetails.medicaidState}
                  </p>
                </div>

                {/* Tabs */}
                <Tabs value={enrolleeDetailsActiveTab} onValueChange={setEnrolleeDetailsActiveTab} className="flex-1 flex flex-col">
                  <TabsList className="w-full justify-start rounded-none border-b bg-gray-50 dark:bg-gray-900 h-auto p-1 gap-1">
                    <TabsTrigger 
                      value="activities" 
                      className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground"
                      data-testid="tab-activities"
                    >
                      Activities
                    </TabsTrigger>
                    <TabsTrigger 
                      value="alerts" 
                      className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground"
                      data-testid="tab-alerts"
                    >
                      Alerts
                    </TabsTrigger>
                    <TabsTrigger 
                      value="summary" 
                      className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground"
                      data-testid="tab-summary"
                    >
                      Summary
                    </TabsTrigger>
                  </TabsList>

                  <div className="flex-1 overflow-hidden">
                    <TabsContent value="summary" className="h-full p-4 m-0 overflow-y-auto">
                      <div className="space-y-6">
                        <div>
                          <h3 className="text-sm font-medium text-muted-foreground mb-3">Profile Information</h3>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="text-xs text-muted-foreground">Full Name</label>
                              <p className="text-sm font-medium mt-1">
                                {selectedEnrolleeForDetails?.firstName} {selectedEnrolleeForDetails?.lastName}
                              </p>
                            </div>
                            <div>
                              <label className="text-xs text-muted-foreground">Username</label>
                              <p className="text-sm font-medium mt-1">{selectedEnrolleeForDetails?.username || 'Not provided'}</p>
                            </div>
                            <div>
                              <label className="text-xs text-muted-foreground">Email</label>
                              <p className="text-sm font-medium mt-1">{selectedEnrolleeForDetails?.email || 'Not provided'}</p>
                            </div>
                            <div>
                              <label className="text-xs text-muted-foreground">Medicaid Number</label>
                              <p className="text-sm font-medium mt-1">{selectedEnrolleeForDetails?.medicaidId || 'Not provided'}</p>
                            </div>
                            <div>
                              <label className="text-xs text-muted-foreground">State</label>
                              <p className="text-sm font-medium mt-1">{selectedEnrolleeForDetails?.medicaidState || 'Not provided'}</p>
                            </div>
                          </div>
                        </div>


                        <RedeterminationSummary enrollee={selectedEnrolleeForDetails} />
                      </div>
                    </TabsContent>

                    <TabsContent value="activities" className="h-full p-0 m-0">
                      <EnrolleeActivitiesTab 
                        enrollee={selectedEnrolleeForDetails} 
                        onActivityClick={onActivityClick}
                      />
                    </TabsContent>

                    <TabsContent value="alerts" className="h-full p-0 m-0">
                      <EnrolleeAlertsTab 
                        enrollee={selectedEnrolleeForDetails} 
                        onActivityClick={onActivityClick}
                      />
                    </TabsContent>
                  </div>
                </Tabs>
              </>
            ) : (
              <div className="flex items-center justify-center h-full p-8">
                <div className="text-center">
                  <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">Select an enrollee to view details</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </CardContent>
      )}
      </Card>
  );
}
