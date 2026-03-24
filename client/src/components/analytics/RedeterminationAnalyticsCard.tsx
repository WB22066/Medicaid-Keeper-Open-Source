import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Users, CheckCircle, Clock, AlertTriangle, ExternalLink, ChevronDown, ChevronUp } from "lucide-react";
import { Tooltip as UITooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as ChartTooltip, ResponsiveContainer, Legend } from "recharts";
import { format, subMonths, endOfMonth, differenceInMonths, addMonths, startOfMonth } from "date-fns";

interface RedeterminationAnalytics {
  summary: {
    total: number;
    pending: number;
    approved: number;
    flagged: number;
  };
  monthlyTrend: { month: string; count: number }[];
  monthlyByStatus: { month: string; auto_approved: number; flagged_for_review: number; awaiting_enrollee: number; approved: number; denied: number; closed: number }[];
  byStatus: { status: string; count: number }[];
}

interface DrilldownReview {
  id: string;
  firstName: string | null;
  lastName: string | null;
  status: string;
  statusLabel: string;
  reviewPeriodStart: string;
  reviewPeriodEnd: string;
  compliancePercentage: number | null;
  monthlyCompliance: Array<{ year: number; month: number; status?: string; complianceStatus?: string }>;
  createdAt: string;
}

// Monthly Progress Bar Component for drilldown
function DrilldownMonthlyBar({ 
  startDate, 
  endDate, 
  monthlyCompliance 
}: { 
  startDate: Date; 
  endDate: Date; 
  monthlyCompliance: Array<{ year: number; month: number; status?: string; complianceStatus?: string }>;
}) {
  const rawStart = new Date(startDate);
  const rawEnd = new Date(endDate);
  
  if (isNaN(rawStart.getTime()) || isNaN(rawEnd.getTime())) {
    return null;
  }
  
  const [minDate, maxDate] = rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];
  const start = startOfMonth(minDate);
  const end = endOfMonth(maxDate);
  const totalMonths = Math.max(1, differenceInMonths(end, start) + 1);
  
  const months = Array.from({ length: totalMonths }, (_, i) => {
    const monthDate = addMonths(start, i);
    return {
      date: monthDate,
      year: monthDate.getFullYear(),
      month: monthDate.getMonth() + 1,
    };
  });

  const getComplianceStatus = (year: number, month: number) => {
    const compliance = monthlyCompliance.find(
      (m) => m.year === year && m.month === month
    );
    return compliance?.complianceStatus || compliance?.status || 'unknown';
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'compliant':
        return 'bg-green-500';
      case 'non-compliant':
      case 'non_compliant':
        return 'bg-chinese-red';
      case 'exempt':
        return 'bg-blue-500';
      case 'not_required':
      case 'not required':
        return 'bg-gray-400';
      default:
        return 'bg-gray-300';
    }
  };

  const formatStatusLabel = (status: string) => {
    const normalizedStatus = status.toLowerCase().replace(/\s+/g, '_');
    switch (normalizedStatus) {
      case 'compliant':
        return 'Compliant';
      case 'non-compliant':
      case 'non_compliant':
        return 'Non-Compliant';
      case 'exempt':
        return 'Exempt';
      case 'not_required':
      case 'not required':
        return 'Not Required';
      default:
        return 'Unknown';
    }
  };

  return (
    <TooltipProvider>
      <div className="flex gap-px">
        {months.map((monthInfo, idx) => {
          const status = getComplianceStatus(monthInfo.year, monthInfo.month);
          const colorClass = getStatusColor(status);
          
          return (
            <UITooltip key={idx}>
              <TooltipTrigger asChild>
                <div
                  className={`w-3 h-3 rounded-sm ${colorClass} cursor-pointer transition-opacity hover:opacity-80`}
                />
              </TooltipTrigger>
              <TooltipContent>
                <p className="text-xs font-medium">
                  {format(monthInfo.date, 'MMM yyyy')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatStatusLabel(status)}
                </p>
              </TooltipContent>
            </UITooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}

const CHART_COLORS = [
  "#1e3a5f", "#2d5a87", "#3d7aaf", "#4a9ac7", "#5fb8d9",
  "#0d4f4f", "#1a6b6b", "#2a8787", "#3aa3a3", "#4abfbf"
];

const STATUS_LABELS: Record<string, string> = {
  auto_approved: "Auto Approved",
  flagged_for_review: "Flagged for Review",
  awaiting_enrollee: "Awaiting Enrollee",
  approved: "Approved",
  denied: "Denied",
  closed: "Closed"
};

const STATUS_COLORS: Record<string, string> = {
  auto_approved: "bg-slate-100 text-slate-700",
  flagged_for_review: "bg-slate-100 text-slate-700",
  awaiting_enrollee: "bg-slate-100 text-slate-700",
  approved: "bg-slate-100 text-slate-700",
  denied: "bg-slate-100 text-slate-700",
  closed: "bg-slate-100 text-slate-600"
};

const STACKED_BAR_COLORS: Record<string, string> = {
  auto_approved: "#1e3a5f",
  flagged_for_review: "#2d5a87",
  awaiting_enrollee: "#3d7aaf",
  approved: "#4a9ac7",
  denied: "#5fb8d9",
  closed: "#0d4f4f"
};

const STATUS_KEYS = ['auto_approved', 'flagged_for_review', 'awaiting_enrollee', 'approved', 'denied', 'closed'] as const;

interface RedeterminationAnalyticsCardProps {
  userState: string;
  defaultOpen?: boolean;
}

export function RedeterminationAnalyticsCard({ userState, defaultOpen = true }: RedeterminationAnalyticsCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const now = new Date();
  const [startDate, setStartDate] = useState(() => format(subMonths(now, 12), "yyyy-MM"));
  const [endDate, setEndDate] = useState(() => format(now, "yyyy-MM"));
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [stackedMode, setStackedMode] = useState(false);
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null);

  const [drilldownOpen, setDrilldownOpen] = useState(false);
  const [drilldownMonth, setDrilldownMonth] = useState<string | null>(null);
  const [drilldownStatus, setDrilldownStatus] = useState<string | null>(null);
  const [drilldownSummaryType, setDrilldownSummaryType] = useState<string | null>(null);
  const [drilldownTitle, setDrilldownTitle] = useState("");

  const dateOptions = useMemo(() => {
    const options = [];
    for (let i = 0; i < 36; i++) {
      const date = subMonths(now, i);
      options.push({
        value: format(date, "yyyy-MM"),
        label: format(date, "MMMM yyyy")
      });
    }
    return options;
  }, []);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    params.set("startDate", `${startDate}-01`);
    const endDateObj = new Date(`${endDate}-01`);
    params.set("endDate", format(endOfMonth(endDateObj), "yyyy-MM-dd"));
    if (statusFilter !== "all") {
      params.set("status", statusFilter);
    }
    return params.toString();
  }, [startDate, endDate, statusFilter]);

  const { data: analytics, isLoading, error } = useQuery<RedeterminationAnalytics>({
    queryKey: ["/api/redetermination-analytics?" + queryParams],
  });

  const drilldownQueryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (drilldownMonth) params.set("month", drilldownMonth);
    if (drilldownStatus) params.set("status", drilldownStatus);
    if (drilldownSummaryType) params.set("summaryType", drilldownSummaryType);
    return params.toString();
  }, [drilldownMonth, drilldownStatus, drilldownSummaryType]);

  const { data: drilldownData, isLoading: drilldownLoading } = useQuery<DrilldownReview[]>({
    queryKey: ["/api/redetermination-analytics/drilldown?" + drilldownQueryParams],
    enabled: drilldownOpen
  });

  const formatMonth = (monthStr: string) => {
    const [year, month] = monthStr.split("-");
    const date = new Date(parseInt(year), parseInt(month) - 1);
    return format(date, "MMM yy");
  };

  const formatMonthFull = (monthStr: string) => {
    const [year, month] = monthStr.split("-");
    const date = new Date(parseInt(year), parseInt(month) - 1);
    return format(date, "MMMM yyyy");
  };

  const chartData = useMemo(() => {
    if (!analytics?.monthlyTrend) return [];
    return analytics.monthlyTrend.map(item => ({
      month: formatMonth(item.month),
      fullMonth: item.month,
      count: item.count
    }));
  }, [analytics]);

  const getFilterLabels = (overrideStatus?: string) => {
    const labels: string[] = [];
    const statusToUse = overrideStatus !== undefined ? overrideStatus : (statusFilter !== "all" ? statusFilter : null);
    if (statusToUse) labels.push(STATUS_LABELS[statusToUse] || statusToUse);
    return labels.length > 0 ? ` (${labels.join(", ")})` : "";
  };

  const handleBarClick = (data: any) => {
    if (data && data.activePayload && data.activePayload[0]) {
      const item = data.activePayload[0].payload;
      setDrilldownMonth(item.fullMonth);
      setDrilldownStatus(statusFilter !== "all" ? statusFilter : null);
      setDrilldownSummaryType(null);
      setDrilldownTitle(`Redeterminations for ${formatMonthFull(item.fullMonth)}${getFilterLabels()}`);
      setDrilldownOpen(true);
    }
  };

  const handleStackedBarClick = (status: string, monthData: any) => {
    const month = monthData?.payload?.month || monthData?.month;
    if (month) {
      setDrilldownMonth(month);
      setDrilldownStatus(status);
      setDrilldownSummaryType(null);
      setDrilldownTitle(`${STATUS_LABELS[status] || status} Redeterminations for ${formatMonthFull(month)}${getFilterLabels()}`);
      setDrilldownOpen(true);
    }
  };

  const handleSummaryCardClick = (summaryType: string, title: string) => {
    setDrilldownMonth(null);
    setDrilldownStatus(null);
    setDrilldownSummaryType(summaryType);
    setDrilldownTitle(title);
    setDrilldownOpen(true);
  };

  const handleStatusCardClick = (status: string) => {
    setDrilldownMonth(null);
    setDrilldownStatus(status);
    setDrilldownSummaryType(null);
    setDrilldownTitle(`${STATUS_LABELS[status] || status} Redeterminations${getFilterLabels(status)}`);
    setDrilldownOpen(true);
  };

  const handleReviewClick = (reviewId: string) => {
    window.open(`/state-dashboard?openRedetermination=${reviewId}`, '_blank');
  };

  const closeDrilldown = () => {
    setDrilldownOpen(false);
    setDrilldownMonth(null);
    setDrilldownStatus(null);
    setDrilldownSummaryType(null);
  };

  return (
    <>
      <Card>
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CardHeader className="cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
            <CollapsibleTrigger asChild>
              <div className="w-full">
                <div className="flex items-center gap-2">
                  {isOpen ? <ChevronUp className="h-5 w-5 text-gray-500" /> : <ChevronDown className="h-5 w-5 text-gray-500" />}
                  <CardTitle className="text-lg">Redetermination Analytics</CardTitle>
                </div>
                <CardDescription className="ml-7">
                  Track redetermination reviews and compliance trends for enrollees in {userState}. Click on chart elements to drill down.
                </CardDescription>
              </div>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="space-y-6">
              <div className="flex flex-wrap gap-4 items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="redetermStartDate">From</Label>
                  <Select value={startDate} onValueChange={setStartDate}>
                    <SelectTrigger id="redetermStartDate" className="w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {dateOptions.map(opt => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="redetermEndDate">To</Label>
                  <Select value={endDate} onValueChange={setEndDate}>
                    <SelectTrigger id="redetermEndDate" className="w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {dateOptions.map(opt => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="redetermStatusFilter">Status</Label>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger id="redetermStatusFilter" className="w-[200px]">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="auto_approved">Auto Approved</SelectItem>
                      <SelectItem value="flagged_for_review">Flagged for Review</SelectItem>
                      <SelectItem value="awaiting_enrollee">Awaiting Enrollee</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="denied">Denied</SelectItem>
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {isLoading ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-24 rounded-lg" />
                    ))}
                  </div>
                  <Skeleton className="h-64 rounded-lg" />
                </div>
              ) : error ? (
                <div className="text-center py-8 text-red-600">
                  Failed to load analytics data. Please try again.
                </div>
              ) : analytics ? (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Card 
                      className="bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => handleSummaryCardClick("total", "All Redeterminations")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <Users className="h-5 w-5" />
                          <span className="text-sm font-medium">Total</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.total}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">reviews</p>
                      </CardContent>
                    </Card>
                    <Card 
                      className="bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => handleSummaryCardClick("pending", "Pending Reviews")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <Clock className="h-5 w-5" />
                          <span className="text-sm font-medium">Pending</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.pending}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">reviews</p>
                      </CardContent>
                    </Card>
                    <Card 
                      className="bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => handleSummaryCardClick("approved", "Approved Reviews")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <CheckCircle className="h-5 w-5" />
                          <span className="text-sm font-medium">Approved</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.approved}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">reviews</p>
                      </CardContent>
                    </Card>
                    <Card 
                      className="bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => handleSummaryCardClick("flagged", "Flagged Reviews")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <AlertTriangle className="h-5 w-5" />
                          <span className="text-sm font-medium">Flagged</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.flagged}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">reviews</p>
                      </CardContent>
                    </Card>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-semibold text-gray-900 dark:text-white">Redeterminations Over Time</h3>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setStackedMode(!stackedMode)}
                        className="text-xs"
                      >
                        {stackedMode ? "Simple View" : "Stack by Status"}
                      </Button>
                    </div>
                    <p className="text-xs text-gray-500 mb-2">Click a bar{stackedMode ? " segment" : ""} to see details</p>
                    {(stackedMode ? analytics?.monthlyByStatus?.length : chartData.length) ? (
                      <ResponsiveContainer width="100%" height={280}>
                        {stackedMode ? (
                          <BarChart 
                            data={analytics?.monthlyByStatus?.map(d => ({
                              ...d,
                              displayMonth: formatMonth(d.month)
                            })) || []} 
                            style={{ cursor: 'pointer' }}
                          >
                            <CartesianGrid strokeDasharray="3 3" className="stroke-gray-200 dark:stroke-gray-700" />
                            <XAxis 
                              dataKey="displayMonth" 
                              tick={{ fontSize: 12 }}
                              className="fill-gray-600 dark:fill-gray-400"
                            />
                            <YAxis 
                              tick={{ fontSize: 12 }}
                              className="fill-gray-600 dark:fill-gray-400"
                            />
                            <ChartTooltip 
                              contentStyle={{ 
                                backgroundColor: 'var(--background)', 
                                border: '1px solid var(--border)',
                                borderRadius: '8px'
                              }}
                              content={({ active, payload, label }) => {
                                if (!active || !payload || payload.length === 0 || !hoveredStatus) return null;
                                const item = payload.find((p: any) => p.dataKey === hoveredStatus);
                                if (!item) return null;
                                return (
                                  <div className="bg-white dark:bg-gray-800 p-2 border rounded-lg shadow-sm">
                                    <p className="font-medium text-sm">{label}</p>
                                    <p className="text-sm" style={{ color: item.color }}>
                                      {STATUS_LABELS[item.dataKey as string] || item.name}: {item.value}
                                    </p>
                                  </div>
                                );
                              }}
                            />
                            <Legend 
                              wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
                              formatter={(value: string) => STATUS_LABELS[value] || value}
                            />
                            {STATUS_KEYS.map((status) => (
                              <Bar 
                                key={status}
                                dataKey={status}
                                stackId="status"
                                fill={STACKED_BAR_COLORS[status]}
                                name={STATUS_LABELS[status]}
                                onClick={(data: any) => handleStackedBarClick(status, data)}
                                onMouseEnter={() => setHoveredStatus(status)}
                                onMouseLeave={() => setHoveredStatus(null)}
                              />
                            ))}
                          </BarChart>
                        ) : (
                          <BarChart data={chartData} onClick={handleBarClick} style={{ cursor: 'pointer' }}>
                            <CartesianGrid strokeDasharray="3 3" className="stroke-gray-200 dark:stroke-gray-700" />
                            <XAxis 
                              dataKey="month" 
                              tick={{ fontSize: 12 }}
                              className="fill-gray-600 dark:fill-gray-400"
                            />
                            <YAxis 
                              tick={{ fontSize: 12 }}
                              className="fill-gray-600 dark:fill-gray-400"
                            />
                            <ChartTooltip 
                              contentStyle={{ 
                                backgroundColor: 'var(--background)', 
                                border: '1px solid var(--border)',
                                borderRadius: '8px'
                              }}
                            />
                            <Bar dataKey="count" fill="#1e3a5f" radius={[4, 4, 0, 0]} name="Redeterminations" />
                          </BarChart>
                        )}
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-64 flex items-center justify-center text-gray-500">
                        No data available for selected period
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="font-semibold mb-4 text-gray-900 dark:text-white">By Status</h3>
                    <p className="text-xs text-gray-500 mb-2">Click a status to see details</p>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
                      {analytics.byStatus.map((item) => (
                        <div 
                          key={item.status} 
                          className="p-3 rounded-lg bg-gray-100 dark:bg-gray-800 text-center cursor-pointer hover:shadow-md transition-shadow hover:bg-gray-200 dark:hover:bg-gray-700"
                          onClick={() => handleStatusCardClick(item.status)}
                        >
                          <p className="text-lg font-bold text-gray-900 dark:text-white">{item.count}</p>
                          <p className="text-xs text-gray-600 dark:text-gray-400">
                            {STATUS_LABELS[item.status] || item.status}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      <Dialog open={drilldownOpen} onOpenChange={(open) => { if (!open) closeDrilldown(); }}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{drilldownTitle}</DialogTitle>
          </DialogHeader>
          
          {drilldownLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : drilldownData && drilldownData.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Enrollee</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Review Period</TableHead>
                  <TableHead>Compliance</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {drilldownData.map((review) => (
                  <TableRow 
                    key={review.id}
                    className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800"
                    onClick={() => handleReviewClick(review.id)}
                  >
                    <TableCell className="font-medium">
                      {review.firstName} {review.lastName}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_COLORS[review.status] || 'bg-gray-100'}>
                        {review.statusLabel || STATUS_LABELS[review.status] || review.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {review.reviewPeriodStart && review.reviewPeriodEnd 
                        ? `${format(new Date(review.reviewPeriodStart), 'MMM d')} - ${format(new Date(review.reviewPeriodEnd), 'MMM d, yyyy')}`
                        : '-'}
                    </TableCell>
                    <TableCell>
                      {review.reviewPeriodStart && review.reviewPeriodEnd && review.monthlyCompliance?.length > 0 ? (
                        <div className="flex items-center gap-2 min-w-[120px]">
                          <DrilldownMonthlyBar 
                            startDate={new Date(review.reviewPeriodStart)} 
                            endDate={new Date(review.reviewPeriodEnd)}
                            monthlyCompliance={review.monthlyCompliance}
                          />
                          <span className="text-xs text-gray-600 dark:text-gray-400 w-10 text-right">
                            {review.compliancePercentage !== null ? `${review.compliancePercentage}%` : '-'}
                          </span>
                        </div>
                      ) : review.compliancePercentage !== null ? (
                        <span className="text-xs text-gray-600 dark:text-gray-400">
                          {review.compliancePercentage}%
                        </span>
                      ) : '-'}
                    </TableCell>
                    <TableCell>
                      {review.createdAt ? format(new Date(review.createdAt), 'MMM d, yyyy') : '-'}
                    </TableCell>
                    <TableCell>
                      <ExternalLink className="h-4 w-4 text-gray-400" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-8 text-gray-500">
              No redeterminations found for this filter.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
