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
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import { format, subMonths, endOfMonth } from "date-fns";

interface ExemptionAnalytics {
  summary: {
    total: number;
    active: number;
    expired: number;
    newThisMonth: number;
  };
  monthlyTrend: { month: string; count: number }[];
  monthlyByStatus: { month: string; requested: number; under_review: number; waiting_on_enrollee: number; approved: number; denied: number; expired: number; withdrawn: number }[];
  byType: { type: string; count: number; percentage: number }[];
  byStatus: { status: string; count: number }[];
}

interface DrilldownExemption {
  id: string;
  firstName: string | null;
  lastName: string | null;
  exemptionName: string | null;
  status: string;
  requestDate: string;
  effectiveDate: string | null;
  expirationDate: string | null;
}

const CHART_COLORS = [
  "#1e3a5f", "#2d5a87", "#3d7aaf", "#4a9ac7", "#5fb8d9",
  "#0d4f4f", "#1a6b6b", "#2a8787", "#3aa3a3", "#4abfbf"
];

const STATUS_LABELS: Record<string, string> = {
  requested: "Requested",
  under_review: "Under Review",
  waiting_on_enrollee: "Waiting on Enrollee",
  approved: "Approved",
  denied: "Denied",
  expired: "Expired",
  withdrawn: "Withdrawn"
};

const STATUS_COLORS: Record<string, string> = {
  requested: "bg-slate-100 text-slate-700",
  under_review: "bg-slate-100 text-slate-700",
  waiting_on_enrollee: "bg-slate-100 text-slate-700",
  approved: "bg-slate-100 text-slate-700",
  denied: "bg-slate-100 text-slate-700",
  expired: "bg-slate-100 text-slate-700",
  withdrawn: "bg-slate-100 text-slate-600"
};

const STACKED_BAR_COLORS: Record<string, string> = {
  requested: "#1e3a5f",
  under_review: "#2d5a87",
  waiting_on_enrollee: "#3d7aaf",
  approved: "#4a9ac7",
  denied: "#5fb8d9",
  expired: "#0d4f4f",
  withdrawn: "#1a6b6b"
};

const STATUS_KEYS = ['requested', 'under_review', 'waiting_on_enrollee', 'approved', 'denied', 'expired', 'withdrawn'] as const;

interface ExemptionsAnalyticsCardProps {
  userState: string;
  defaultOpen?: boolean;
}

export function ExemptionsAnalyticsCard({ userState, defaultOpen = true }: ExemptionsAnalyticsCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const now = new Date();
  const [startDate, setStartDate] = useState(() => format(subMonths(now, 12), "yyyy-MM"));
  const [endDate, setEndDate] = useState(() => format(now, "yyyy-MM"));
  const [exemptionType, setExemptionType] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [stackedMode, setStackedMode] = useState(false);
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null);

  const [drilldownOpen, setDrilldownOpen] = useState(false);
  const [drilldownMonth, setDrilldownMonth] = useState<string | null>(null);
  const [drilldownType, setDrilldownType] = useState<string | null>(null);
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
    if (exemptionType !== "all") {
      params.set("exemptionType", exemptionType);
    }
    if (statusFilter !== "all") {
      params.set("status", statusFilter);
    }
    return params.toString();
  }, [startDate, endDate, exemptionType, statusFilter]);

  const { data: analytics, isLoading, error } = useQuery<ExemptionAnalytics>({
    queryKey: ["/api/exemption-analytics?" + queryParams],
  });

  const { data: exemptionTypes } = useQuery<{ id: string; exemptionName: string }[]>({
    queryKey: ["/api/medicaid-exemptions"]
  });

  const drilldownQueryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (drilldownMonth) params.set("month", drilldownMonth);
    if (drilldownType) params.set("exemptionType", drilldownType);
    if (drilldownStatus) params.set("status", drilldownStatus);
    if (drilldownSummaryType) params.set("summaryType", drilldownSummaryType);
    return params.toString();
  }, [drilldownMonth, drilldownType, drilldownStatus, drilldownSummaryType]);

  const { data: drilldownData, isLoading: drilldownLoading } = useQuery<DrilldownExemption[]>({
    queryKey: ["/api/exemption-analytics/drilldown?" + drilldownQueryParams],
    enabled: drilldownOpen
  });

  const uniqueExemptionTypes = useMemo(() => {
    if (!exemptionTypes) return [];
    return Array.from(new Set(exemptionTypes.map(e => e.exemptionName)));
  }, [exemptionTypes]);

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

  const getFilterLabels = (overrideType?: string, overrideStatus?: string) => {
    const labels: string[] = [];
    const typeToUse = overrideType !== undefined ? overrideType : (exemptionType !== "all" ? exemptionType : null);
    const statusToUse = overrideStatus !== undefined ? overrideStatus : (statusFilter !== "all" ? statusFilter : null);
    if (typeToUse) labels.push(typeToUse);
    if (statusToUse) labels.push(STATUS_LABELS[statusToUse] || statusToUse);
    return labels.length > 0 ? ` (${labels.join(", ")})` : "";
  };

  const handleBarClick = (data: any) => {
    if (data && data.activePayload && data.activePayload[0]) {
      const item = data.activePayload[0].payload;
      setDrilldownMonth(item.fullMonth);
      setDrilldownType(exemptionType !== "all" ? exemptionType : null);
      setDrilldownStatus(statusFilter !== "all" ? statusFilter : null);
      setDrilldownSummaryType(null);
      setDrilldownTitle(`Exemptions for ${formatMonthFull(item.fullMonth)}${getFilterLabels()}`);
      setDrilldownOpen(true);
    }
  };

  const handleStackedBarClick = (status: string, monthData: any) => {
    const month = monthData?.payload?.month || monthData?.month;
    if (month) {
      setDrilldownMonth(month);
      setDrilldownType(exemptionType !== "all" ? exemptionType : null);
      setDrilldownStatus(status);
      setDrilldownSummaryType(null);
      setDrilldownTitle(`${STATUS_LABELS[status] || status} Exemptions for ${formatMonthFull(month)}${getFilterLabels()}`);
      setDrilldownOpen(true);
    }
  };

  const handlePieClick = (data: any) => {
    if (data && data.type) {
      setDrilldownMonth(null);
      setDrilldownType(data.type);
      setDrilldownStatus(statusFilter !== "all" ? statusFilter : null);
      setDrilldownSummaryType(null);
      setDrilldownTitle(`${data.type} Exemptions${getFilterLabels(data.type)}`);
      setDrilldownOpen(true);
    }
  };

  const handleSummaryCardClick = (summaryType: string, title: string) => {
    setDrilldownMonth(null);
    setDrilldownType(exemptionType !== "all" ? exemptionType : null);
    setDrilldownStatus(null);
    setDrilldownSummaryType(summaryType);
    const typeLabel = exemptionType !== "all" ? ` (${exemptionType})` : "";
    setDrilldownTitle(`${title}${typeLabel}`);
    setDrilldownOpen(true);
  };

  const handleStatusCardClick = (status: string) => {
    setDrilldownMonth(null);
    setDrilldownType(exemptionType !== "all" ? exemptionType : null);
    setDrilldownStatus(status);
    setDrilldownSummaryType(null);
    setDrilldownTitle(`${STATUS_LABELS[status] || status} Exemptions${getFilterLabels(undefined, status)}`);
    setDrilldownOpen(true);
  };

  const handleExemptionClick = (exemptionId: string) => {
    window.open(`/state-dashboard?openExemption=${exemptionId}`, '_blank');
  };

  const closeDrilldown = () => {
    setDrilldownOpen(false);
    setDrilldownMonth(null);
    setDrilldownType(null);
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
                  <CardTitle className="text-lg">Exemptions Analytics</CardTitle>
                </div>
                <CardDescription className="ml-7">
                  Track exemption trends and distribution for enrollees in {userState}. Click on chart elements to drill down.
                </CardDescription>
              </div>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="space-y-6">
              <div className="flex flex-wrap gap-4 items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="startDate">From</Label>
                  <Select value={startDate} onValueChange={setStartDate}>
                    <SelectTrigger id="startDate" className="w-[180px]">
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
                  <Label htmlFor="endDate">To</Label>
                  <Select value={endDate} onValueChange={setEndDate}>
                    <SelectTrigger id="endDate" className="w-[180px]">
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
                  <Label htmlFor="exemptionType">Exemption Type</Label>
                  <Select value={exemptionType} onValueChange={setExemptionType}>
                    <SelectTrigger id="exemptionType" className="w-[200px]">
                      <SelectValue placeholder="All Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      {uniqueExemptionTypes.map(type => (
                        <SelectItem key={type} value={type}>{type}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="statusFilter">Status</Label>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger id="statusFilter" className="w-[180px]">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="requested">Requested</SelectItem>
                      <SelectItem value="under_review">Under Review</SelectItem>
                      <SelectItem value="waiting_on_enrollee">Waiting on Enrollee</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="denied">Denied</SelectItem>
                      <SelectItem value="expired">Expired</SelectItem>
                      <SelectItem value="withdrawn">Withdrawn</SelectItem>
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
                      onClick={() => handleSummaryCardClick("total", "All Exemptions")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <Users className="h-5 w-5" />
                          <span className="text-sm font-medium">Total</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.total}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">exemptions</p>
                      </CardContent>
                    </Card>
                    <Card 
                      className="bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => handleSummaryCardClick("active", "Active Exemptions")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <CheckCircle className="h-5 w-5" />
                          <span className="text-sm font-medium">Active</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.active}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">exemptions</p>
                      </CardContent>
                    </Card>
                    <Card 
                      className="bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => handleSummaryCardClick("expired", "Expired Exemptions")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <Clock className="h-5 w-5" />
                          <span className="text-sm font-medium">Expired</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.expired}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">exemptions</p>
                      </CardContent>
                    </Card>
                    <Card 
                      className="bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => handleSummaryCardClick("newThisMonth", "New This Month")}
                    >
                      <CardContent className="pt-4">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <AlertTriangle className="h-5 w-5" />
                          <span className="text-sm font-medium">New This Month</span>
                        </div>
                        <p className="text-3xl font-bold text-slate-700 dark:text-slate-200 mt-1">
                          {analytics.summary.newThisMonth}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">exemptions</p>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-semibold text-gray-900 dark:text-white">Exemptions Over Time</h3>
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
                              <Tooltip 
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
                              <Tooltip 
                                contentStyle={{ 
                                  backgroundColor: 'var(--background)', 
                                  border: '1px solid var(--border)',
                                  borderRadius: '8px'
                                }}
                              />
                              <Bar dataKey="count" fill="#1e3a5f" radius={[4, 4, 0, 0]} name="Exemptions" />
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
                      <h3 className="font-semibold mb-4 text-gray-900 dark:text-white">By Exemption Type</h3>
                      <p className="text-xs text-gray-500 mb-2">Click a slice to see details</p>
                      {analytics.byType.length > 0 ? (
                        <ResponsiveContainer width="100%" height={280}>
                          <PieChart>
                            <Pie
                              data={analytics.byType}
                              cx="50%"
                              cy="50%"
                              innerRadius={60}
                              outerRadius={100}
                              paddingAngle={2}
                              dataKey="count"
                              nameKey="type"
                              onClick={handlePieClick}
                              style={{ cursor: 'pointer' }}
                              label={({ type, percentage }) => `${type.substring(0, 12)}${type.length > 12 ? '..' : ''} (${percentage}%)`}
                              labelLine={false}
                            >
                              {analytics.byType.map((_, index) => (
                                <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip />
                          </PieChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-64 flex items-center justify-center text-gray-500">
                          No exemption type data available
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-semibold mb-4 text-gray-900 dark:text-white">By Status</h3>
                    <p className="text-xs text-gray-500 mb-2">Click a status to see details</p>
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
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
                  <TableHead>Exemption Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Request Date</TableHead>
                  <TableHead>Effective</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {drilldownData.map((exemption) => (
                  <TableRow 
                    key={exemption.id}
                    className="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800"
                    onClick={() => handleExemptionClick(exemption.id)}
                  >
                    <TableCell className="font-medium">
                      {exemption.firstName} {exemption.lastName}
                    </TableCell>
                    <TableCell>{exemption.exemptionName || 'Unknown'}</TableCell>
                    <TableCell>
                      <Badge className={STATUS_COLORS[exemption.status] || 'bg-gray-100'}>
                        {STATUS_LABELS[exemption.status] || exemption.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {exemption.requestDate ? format(new Date(exemption.requestDate), 'MMM d, yyyy') : '-'}
                    </TableCell>
                    <TableCell>
                      {exemption.effectiveDate ? format(new Date(exemption.effectiveDate), 'MMM d, yyyy') : '-'}
                    </TableCell>
                    <TableCell>
                      {exemption.expirationDate ? format(new Date(exemption.expirationDate), 'MMM d, yyyy') : 'Permanent'}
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
              No exemptions found for this filter.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
