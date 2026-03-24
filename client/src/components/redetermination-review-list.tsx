import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Search, Download, LayoutDashboard, ArrowUpDown, ShieldCheck, CheckCircle, AlertTriangle, Clock, UserCheck, Ban, FileX, XCircle, CircleOff, LucideIcon } from "lucide-react";
import { format, differenceInMonths, addMonths, startOfMonth, endOfMonth } from "date-fns";
import { useLanguage } from "@/contexts/LanguageContext";
import { RedeterminationReviewDetail } from "./redetermination-review-detail";

interface RedeterminationReview {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  medicaid_id: string | null;
  email: string | null;
  username: string | null;
  review_period_start: string;
  review_period_end: string;
  review_date: string | null;
  next_review_due: string;
  updated_at: string | null;
  last_modified_by_username: string | null;
  state_id: string | null;
  state_code: string | null;
  state_label: string | null;
  state_description: string | null;
  state_color: string | null;
  state_icon: string | null;
  state_is_final: boolean | null;
  compliance_summary: {
    compliantMonths: number;
    totalMonths: number;
    compliancePercentage: number;
    monthlyResults: Array<{ year: number; month: number; complianceStatus: string }>;
  };
  monthly_compliance: Array<{ year: number; month: number; complianceStatus: string }>;
  compliant_months: number | null;
  eligible_months: number | null;
  compliance_percentage: number | null;
  reviewed_by_first_name: string | null;
  reviewed_by_last_name: string | null;
  review_frequency_months: number;
}

// Icon registry for mapping state icon names to Lucide React components
const iconRegistry: Record<string, LucideIcon> = {
  'shield-check': ShieldCheck,
  'check-circle': CheckCircle,
  'alert-triangle': AlertTriangle,
  'clock': Clock,
  'user-check': UserCheck,
  'ban': Ban,
  'file-x': FileX,
  'x-circle': XCircle,
  'circle-off': CircleOff,
};

// State Badge Component
function StateBadge({ 
  stateLabel, 
  stateColor, 
  stateIcon, 
  stateDescription,
  isFinal,
  onClick
}: { 
  stateLabel: string | null; 
  stateColor: string | null; 
  stateIcon: string | null; 
  stateDescription: string | null;
  isFinal: boolean | null;
  onClick?: () => void;
}) {
  if (!stateLabel) return <span className="text-sm text-muted-foreground">-</span>;
  
  // Get icon component from registry
  const IconComponent = stateIcon ? iconRegistry[stateIcon] : null;
  
  // Normalize color - convert Tailwind utilities, color names, or hex codes to hex
  const normalizeColor = (color: string | null): string => {
    if (!color) return '#6b7280'; // default gray
    
    // If it's already a hex code, return it
    if (color.startsWith('#')) return color;
    
    // Strip Tailwind utility prefixes (bg-, text-, border-)
    let cleanColor = color.replace(/^(bg-|text-|border-)/, '');
    
    // Map Tailwind color classes to hex codes
    const tailwindColorMap: Record<string, string> = {
      // Green shades
      'green-50': '#f0fdf4',
      'green-100': '#dcfce7',
      'green-200': '#bbf7d0',
      'green-300': '#86efac',
      'green-400': '#4ade80',
      'green-500': '#22c55e',
      'green-600': '#16a34a',
      'green-700': '#15803d',
      'green-800': '#166534',
      'green-900': '#14532d',
      // Blue shades
      'blue-50': '#eff6ff',
      'blue-100': '#dbeafe',
      'blue-200': '#bfdbfe',
      'blue-300': '#93c5fd',
      'blue-400': '#60a5fa',
      'blue-500': '#3b82f6',
      'blue-600': '#2563eb',
      'blue-700': '#1d4ed8',
      'blue-800': '#1e40af',
      'blue-900': '#1e3a8a',
      // Red shades
      'red-50': '#fef2f2',
      'red-100': '#fee2e2',
      'red-200': '#fecaca',
      'red-300': '#fca5a5',
      'red-400': '#f87171',
      'red-500': '#ef4444',
      'red-600': '#dc2626',
      'red-700': '#b91c1c',
      'red-800': '#991b1b',
      'red-900': '#7f1d1d',
      // Yellow/Amber shades
      'yellow-50': '#fefce8',
      'yellow-100': '#fef9c3',
      'yellow-200': '#fef08a',
      'yellow-300': '#fde047',
      'yellow-400': '#facc15',
      'yellow-500': '#eab308',
      'yellow-600': '#ca8a04',
      'yellow-700': '#a16207',
      'yellow-800': '#854d0e',
      'yellow-900': '#713f12',
      // Orange shades
      'orange-50': '#fff7ed',
      'orange-100': '#ffedd5',
      'orange-200': '#fed7aa',
      'orange-300': '#fdba74',
      'orange-400': '#fb923c',
      'orange-500': '#f97316',
      'orange-600': '#ea580c',
      'orange-700': '#c2410c',
      'orange-800': '#9a3412',
      'orange-900': '#7c2d12',
      // Gray shades
      'gray-50': '#f9fafb',
      'gray-100': '#f3f4f6',
      'gray-200': '#e5e7eb',
      'gray-300': '#d1d5db',
      'gray-400': '#9ca3af',
      'gray-500': '#6b7280',
      'gray-600': '#4b5563',
      'gray-700': '#374151',
      'gray-800': '#1f2937',
      'gray-900': '#111827',
      // Purple shades
      'purple-50': '#faf5ff',
      'purple-100': '#f3e8ff',
      'purple-200': '#e9d5ff',
      'purple-300': '#d8b4fe',
      'purple-400': '#c084fc',
      'purple-500': '#a855f7',
      'purple-600': '#9333ea',
      'purple-700': '#7e22ce',
      'purple-800': '#6b21a8',
      'purple-900': '#581c87',
      // Base color names without shades
      'green': '#22c55e',
      'blue': '#3b82f6',
      'red': '#ef4444',
      'yellow': '#eab308',
      'orange': '#f97316',
      'gray': '#6b7280',
      'purple': '#a855f7',
    };
    
    // Try to find the color in the map (case-insensitive)
    const mappedColor = tailwindColorMap[cleanColor.toLowerCase()];
    if (mappedColor) return mappedColor;
    
    // If not found, return default gray
    return '#6b7280';
  };
  
  const normalizedColor = normalizeColor(stateColor);
  
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div 
            className={`inline-flex items-center gap-1.5 text-sm ${onClick ? 'cursor-pointer hover:underline' : ''}`}
            onClick={onClick}
          >
            <span>{stateLabel}</span>
            {isFinal && <span className="text-xs text-muted-foreground">(Final)</span>}
          </div>
        </TooltipTrigger>
        {stateDescription && (
          <TooltipContent>
            <p className="text-xs max-w-xs">{stateDescription}</p>
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
}

// Monthly Progress Bar Component
function MonthlyProgressBar({ 
  startDate, 
  endDate, 
  monthlyCompliance,
  t
}: { 
  startDate: Date; 
  endDate: Date; 
  monthlyCompliance: Array<{ year: number; month: number; complianceStatus: string }>;
  t: (key: string) => string;
}) {
  const rawStart = new Date(startDate);
  const rawEnd = new Date(endDate);
  
  // Guard against invalid date ranges
  if (isNaN(rawStart.getTime()) || isNaN(rawEnd.getTime())) {
    return null;
  }
  
  // Ensure start ≤ end before normalizing (handles backfilled/reversed data)
  const [minDate, maxDate] = rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];
  
  // Normalize to month boundaries to ensure inclusive month counting
  const start = startOfMonth(minDate);
  const end = endOfMonth(maxDate);
  
  // Calculate total months, ensuring at least 1 month
  const totalMonths = Math.max(1, differenceInMonths(end, start) + 1);
  
  // Generate array of months from start to end
  const months = Array.from({ length: totalMonths }, (_, i) => {
    const monthDate = addMonths(start, i);
    return {
      date: monthDate,
      year: monthDate.getFullYear(),
      month: monthDate.getMonth() + 1, // 1-indexed for comparison
    };
  });

  // Helper to get compliance status for a specific month
  const getComplianceStatus = (year: number, month: number) => {
    const compliance = monthlyCompliance.find(
      (m) => m.year === year && m.month === month
    );
    return compliance?.complianceStatus || 'unknown';
  };

  // Color mapping for compliance statuses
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

  // Format status for display using translations
  const formatStatusLabel = (status: string) => {
    const normalizedStatus = status.toLowerCase().replace(/\s+/g, '_');
    switch (normalizedStatus) {
      case 'compliant':
        return t('compliant');
      case 'non-compliant':
      case 'non_compliant':
        return t('nonCompliant');
      case 'exempt':
        return t('exempt');
      case 'not_required':
      case 'not required':
        return t('notRequired');
      case 'unknown':
      default:
        return t('unknown');
    }
  };

  return (
    <TooltipProvider>
      <div className="flex gap-px mt-1.5" data-testid="progress-bar-months">
        {months.map((monthInfo, idx) => {
          const status = getComplianceStatus(monthInfo.year, monthInfo.month);
          const colorClass = getStatusColor(status);
          
          return (
            <Tooltip key={idx}>
              <TooltipTrigger asChild>
                <div
                  className={`w-3 h-3 rounded-sm ${colorClass} cursor-pointer transition-opacity hover:opacity-80`}
                  data-testid={`month-block-${idx}`}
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
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}

interface RedeterminationReviewListProps {
  onReviewClick?: (review: RedeterminationReview) => void;
}

export function RedeterminationReviewList({ onReviewClick }: RedeterminationReviewListProps = {}) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isFinalFilter, setIsFinalFilter] = useState("all");
  const [dateRangeFilter, setDateRangeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportType, setExportType] = useState<'current' | 'current_with_history'>('current');
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);

  // Handle column sort with direction toggle
  const handleSort = (column: string) => {
    if (sortBy === column) {
      // Toggle direction if clicking same column
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      // New column - set to desc for most columns (asc for name/email)
      setSortBy(column);
      setSortDirection(column === "name" || column === "email" || column === "username" ? "asc" : "desc");
    }
  };

  // Calculate date range based on filter
  const getDateRange = () => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    if (dateRangeFilter === "last_month") {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 1);
      return { start, end: today };
    } else if (dateRangeFilter === "last_6_months") {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 6);
      return { start, end: today };
    } else if (dateRangeFilter === "last_12_months") {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 12);
      return { start, end: today };
    }
    return null;
  };

  const dateRange = getDateRange();

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Fetch redetermination reviews with server-side pagination (Pattern A)
  const { data: reviewsData, isLoading } = useQuery<{
    reviews: RedeterminationReview[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }>({
    queryKey: ['/api/redetermination-reviews/list', {
      search: debouncedSearch,
      status: statusFilter,
      isFinal: isFinalFilter,
      dateRange: dateRangeFilter,
      sortBy,
      sortDirection,
      page,
      limit
    }],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append("search", debouncedSearch);
      if (statusFilter !== "all") params.append("status", statusFilter);
      if (isFinalFilter !== "all") params.append("isFinal", isFinalFilter);
      if (dateRange) {
        params.append("dateFrom", dateRange.start.toISOString().split('T')[0]);
        params.append("dateTo", dateRange.end.toISOString().split('T')[0]);
      }
      if (sortBy) {
        params.append("sortBy", sortBy);
        params.append("sortDirection", sortDirection);
      }
      // Add pagination params
      params.append("page", page.toString());
      params.append("limit", limit.toString());

      console.log('[REVIEWS] Fetching page:', page, 'limit:', limit, 'filters:', {
        search: debouncedSearch,
        status: statusFilter,
        isFinal: isFinalFilter,
        dateRange: dateRange ? { start: dateRange.start.toISOString(), end: dateRange.end.toISOString() } : null,
        sortBy,
        sortDirection
      });

      const response = await fetch(`/api/redetermination-reviews/list?${params.toString()}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch reviews');
      }

      const data = await response.json();
      
      console.log('[REVIEWS] Received:', {
        page: data.page,
        limit: data.limit,
        total: data.total,
        totalPages: data.totalPages,
        recordsOnPage: data.reviews.length
      });
      
      return data;
    },
  });

  // Fetch active redetermination states for filter dropdown
  const { data: redeterminationStates = [] } = useQuery({
    queryKey: ['/api/redetermination-states'],
    queryFn: async () => {
      const response = await fetch('/api/redetermination-states', {
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Failed to fetch states');
      return response.json();
    },
  });

  // Get data from server response (no client-side slicing needed)
  const reviews = reviewsData?.reviews || [];
  const totalReviews = reviewsData?.total || 0;
  const totalPages = reviewsData?.totalPages || 1;
  const startIndex = (page - 1) * limit;
  const endIndex = Math.min(startIndex + limit, totalReviews);


  const getDisplayName = (review: RedeterminationReview) => {
    if (sortBy === 'email') return review.email || 'No email';
    if (sortBy === 'username') return review.username || 'No username';
    if (sortBy === 'medicaidId') return review.medicaid_id || 'No Medicaid ID';
    // Default to name (Last, First)
    return review.first_name && review.last_name 
      ? `${review.last_name}, ${review.first_name}`
      : review.username || 'Unknown User';
  };

  // Use stored compliance percentage from the review snapshot
  const getStoredCompliancePercentage = (review: RedeterminationReview) => {
    // Use the stored percentage from the review snapshot (historical data at time of review)
    return review.compliance_percentage ?? 0;
  };

  // Handle export with dialog options
  const handleExport = async () => {
    if (exportType === 'current') {
      await handleExportCurrentSnapshot(exportFormat);
    } else if (exportType === 'current_with_history') {
      await handleExportCurrentWithHistory(exportFormat);
    }
    setShowExportDialog(false);
  };

  // Export current snapshot (redetermination records)
  const handleExportCurrentSnapshot = async (exportFormat: 'csv' | 'json') => {
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append("search", debouncedSearch);
      if (statusFilter !== "all") params.append("status", statusFilter);
      if (sortBy) params.append("sortBy", sortBy);
      
      // Fetch ALL records matching filters (no pagination limit for export)
      params.append("limit", "9999");

      const response = await fetch(`/api/redetermination-reviews/list?${params.toString()}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to export');
      }

      const data = await response.json();
      const reviews = data.reviews || []; // Handle paginated response format

      if (exportFormat === 'json') {
        const blob = new Blob([JSON.stringify(reviews, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `redetermination-reviews-current-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        // CSV export
        const csvRows = [];
        csvRows.push([
          t('enrolleeName'),
          t('medicaidIdField'),
          t('email'),
          t('reviewDate'),
          t('compliancePercent'),
          t('status'),
          t('nextReviewDue')
        ].join(','));

        for (const review of reviews) {
          const percentage = getStoredCompliancePercentage(review);
          csvRows.push([
            `"${review.last_name}, ${review.first_name}"`,
            review.medicaid_id || '',
            review.email || '',
            review.review_date ? format(new Date(review.review_date), 'yyyy-MM-dd') : '',
            percentage == null ? '-' : `${percentage}%`,
            review.state_label || t('na'),
            format(new Date(review.next_review_due), 'yyyy-MM-dd')
          ].join(','));
        }

        const csv = csvRows.join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `redetermination-reviews-current-${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      console.error('Export failed:', error);
    }
  };

  // Export current snapshot with change history
  const handleExportCurrentWithHistory = async (exportFormat: 'csv' | 'json') => {
    try {
      const params = new URLSearchParams();
      params.append("format", exportFormat);
      if (debouncedSearch) params.append("search", debouncedSearch);
      if (statusFilter !== "all") params.append("status", statusFilter);
      if (isFinalFilter !== "all") params.append("isFinal", isFinalFilter);
      if (dateRange) {
        params.append("dateFrom", dateRange.start.toISOString().split('T')[0]);
        params.append("dateTo", dateRange.end.toISOString().split('T')[0]);
      }
      if (sortBy) {
        params.append("sortBy", sortBy);
        params.append("sortDirection", sortDirection);
      }

      const response = await fetch(`/api/redetermination-reviews/export-with-history?${params.toString()}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to export with history');
      }

      if (exportFormat === 'json') {
        const data = await response.json();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `redetermination-reviews-with-history-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        // CSV is returned directly from the server
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `redetermination-reviews-with-history-${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      console.error('Export with history failed:', error);
    }
  };

  // LIST VIEW - Show filters and table
  console.log('📋 REDETERMINATION LIST MODE - reviews count:', reviews.length);
  return (
    <div className="space-y-4">
      {/* Search and Filters */}
      <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder={t('searchByNameIdEmail')}
            className="pl-10"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            data-testid="input-search-reviews"
          />
        </div>

        {/* Sort Dropdown */}
        <Select value={sortBy} onValueChange={setSortBy}>
          <SelectTrigger data-testid="select-sort-by">
            <SelectValue placeholder={t('sortBy')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">{t('nameLastFirst')}</SelectItem>
            <SelectItem value="email">{t('email')}</SelectItem>
            <SelectItem value="username">{t('username')}</SelectItem>
            <SelectItem value="medicaidId">{t('medicaidIdField')}</SelectItem>
            <SelectItem value="reviewDate">{t('reviewDate')}</SelectItem>
            <SelectItem value="status">{t('status')}</SelectItem>
          </SelectContent>
        </Select>

        {/* Status Filter - Dynamic from States Table */}
        <Select value={statusFilter} onValueChange={(value) => {
          setStatusFilter(value);
          setPage(1);
        }}>
          <SelectTrigger data-testid="select-status-filter">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            {redeterminationStates
              .filter((state: any) => state.active)
              .map((state: any) => (
                <SelectItem key={state.id} value={state.id}>
                  {state.label}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>

        {/* Date Range Filter */}
        <Select value={dateRangeFilter} onValueChange={(value) => {
          setDateRangeFilter(value);
          setPage(1);
        }}>
          <SelectTrigger data-testid="select-date-range-filter">
            <SelectValue placeholder="All Dates" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Dates</SelectItem>
            <SelectItem value="last_month">Last Month</SelectItem>
            <SelectItem value="last_6_months">Last 6 Months</SelectItem>
            <SelectItem value="last_12_months">Last 12 Months</SelectItem>
          </SelectContent>
        </Select>

        {/* Final Status Filter */}
        <Select value={isFinalFilter} onValueChange={(value) => {
          setIsFinalFilter(value);
          setPage(1);
        }}>
          <SelectTrigger data-testid="select-final-filter">
            <SelectValue placeholder="All Reviews" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Reviews</SelectItem>
            <SelectItem value="false">In Progress</SelectItem>
            <SelectItem value="true">Final</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Display filtered date range */}
      {dateRange && (
        <div className="text-sm text-muted-foreground">
          Showing reviews from {format(dateRange.start, 'MMM d, yyyy')} to {format(dateRange.end, 'MMM d, yyyy')}
        </div>
      )}

      {/* Export Button */}
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowExportDialog(true)}
          data-testid="button-export-reviews"
        >
          <Download className="h-4 w-4 mr-2" />
          {t('export')}
        </Button>
      </div>

      {/* Reviews Table */}
      <div className="border border-border rounded-lg overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <button
                  onClick={() => handleSort('name')}
                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                  data-testid="header-sort-enrollee"
                >
                  {t('enrollee')}
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort('reviewDate')}
                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                  data-testid="header-sort-eval-period"
                >
                  {t('evalPeriod')}
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort('updatedAt')}
                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                  data-testid="header-sort-updated-at"
                >
                  Last Updated
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort('updatedBy')}
                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                  data-testid="header-sort-updated-by"
                >
                  Updated By
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort('compliance')}
                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                  data-testid="header-sort-compliance"
                >
                  {t('compliancePercent')}
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort('status')}
                  className="flex items-center gap-1 hover:text-foreground transition-colors"
                  data-testid="header-sort-status"
                >
                  {t('status')}
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto"></div>
                  <p className="mt-2 text-sm text-muted-foreground">{t('loadingReviews')}</p>
                </TableCell>
              </TableRow>
            ) : reviews.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  <p className="text-muted-foreground">{t('noReviewsFound')}</p>
                </TableCell>
              </TableRow>
            ) : (
              reviews.map((review) => {
                const percentage = getStoredCompliancePercentage(review);
                return (
                  <TableRow 
                    key={review.id} 
                    data-testid={`row-review-${review.id}`} 
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => {
                      console.log('🖱️ REVIEW CLICKED:', {
                        reviewId: review.id,
                        userId: review.user_id,
                        name: `${review.first_name} ${review.last_name}`,
                        periodStart: review.review_period_start,
                        periodEnd: review.review_period_end
                      });
                      // Persist to localStorage for full-page view
                      localStorage.setItem('redetermination-detail-id', review.id);
                      localStorage.setItem('redetermination-detail-open', 'true');
                      // Notify parent if callback provided (pass full review object)
                      if (onReviewClick) {
                        onReviewClick(review);
                      }
                    }}
                  >
                    {/* Enrollee with Dashboard Link */}
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <a
                          href={`/enrollee-dashboard/${review.user_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-muted-foreground hover:text-foreground transition-colors"
                          title="View enrollee dashboard"
                          data-testid={`link-dashboard-${review.id}`}
                        >
                          <LayoutDashboard className="h-4 w-4" />
                        </a>
                        <span className="font-medium text-sm">
                          {getDisplayName(review)}
                        </span>
                      </div>
                    </TableCell>

                    {/* Eval Period (date range) */}
                    <TableCell>
                      <span className="text-sm whitespace-nowrap">
                        {review.review_period_start && review.review_period_end
                          ? `${format(new Date(review.review_period_start), 'MMM yyyy')} → ${format(new Date(review.review_period_end), 'MMM yyyy')}`
                          : t('na')
                        }
                      </span>
                    </TableCell>

                    {/* Last Updated */}
                    <TableCell data-testid={`text-review-updated-${review.id}`}>
                      <span className="text-sm whitespace-nowrap">
                        {review.updated_at ? format(new Date(review.updated_at), 'MM/dd/yyyy') : '—'}
                      </span>
                    </TableCell>

                    {/* Updated By */}
                    <TableCell data-testid={`text-review-updated-by-${review.id}`}>
                      <span className="text-sm text-muted-foreground">
                        {review.last_modified_by_username || '—'}
                      </span>
                    </TableCell>

                    {/* Compliance % with progress bar */}
                    <TableCell>
                      {review.review_period_start && review.review_period_end ? (
                        <div className="flex items-center gap-2">
                          <MonthlyProgressBar
                            startDate={new Date(review.review_period_start)}
                            endDate={new Date(review.review_period_end)}
                            monthlyCompliance={review.monthly_compliance || []}
                            t={t}
                          />
                          <span className="text-sm font-medium whitespace-nowrap">
                            {percentage == null ? '-' : `${percentage}%`}
                          </span>
                        </div>
                      ) : (
                        <span className="text-sm">-</span>
                      )}
                    </TableCell>

                    {/* Status (state badge with color and icon) */}
                    <TableCell>
                      <StateBadge
                        stateLabel={review.state_label}
                        stateColor={review.state_color}
                        stateIcon={review.state_icon}
                        stateDescription={review.state_description}
                        isFinal={review.state_is_final}
                      />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Controls */}
      {totalReviews > 0 && (
        <div className="border border-border rounded-lg p-3 bg-muted/30">
          <div className="flex items-center justify-between text-sm gap-4">
            <div className="flex items-center gap-3">
              <span className="text-muted-foreground whitespace-nowrap">
                Showing ({startIndex + 1}-{Math.min(endIndex, totalReviews)} of {totalReviews})
              </span>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-xs">Per page:</span>
                <Select
                  value={limit.toString()}
                  onValueChange={(value) => {
                    setLimit(parseInt(value));
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 w-[80px]" data-testid="select-reviews-per-page">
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
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                data-testid="button-reviews-prev-page"
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                data-testid="button-reviews-next-page"
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Export Dialog */}
      <Dialog open={showExportDialog} onOpenChange={setShowExportDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('exportRedeterminationReviews')}</DialogTitle>
            <DialogDescription>
              {t('chooseExportData')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Export Type Selection */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">Export Type</Label>
              <RadioGroup value={exportType} onValueChange={(value) => setExportType(value as 'current' | 'current_with_history')}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="current" id="export-current" data-testid="radio-export-current" />
                  <Label htmlFor="export-current" className="font-normal cursor-pointer">
                    Current Snapshot - Redetermination Records
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="current_with_history" id="export-with-history" data-testid="radio-export-with-history" />
                  <Label htmlFor="export-with-history" className="font-normal cursor-pointer">
                    Current Snapshot - Redetermination Records with Change History
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {/* Format Selection */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">{t('format')}</Label>
              <RadioGroup value={exportFormat} onValueChange={(value) => setExportFormat(value as 'csv' | 'json')}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="csv" id="format-csv" data-testid="radio-format-csv" />
                  <Label htmlFor="format-csv" className="font-normal cursor-pointer">
                    {t('csv')}
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="json" id="format-json" data-testid="radio-format-json" />
                  <Label htmlFor="format-json" className="font-normal cursor-pointer">
                    {t('json')}
                  </Label>
                </div>
              </RadioGroup>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setShowExportDialog(false)}
              data-testid="button-cancel-export"
            >
              {t('cancel')}
            </Button>
            <Button
              onClick={handleExport}
              data-testid="button-confirm-export"
            >
              <Download className="h-4 w-4 mr-2" />
              {t('export')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
