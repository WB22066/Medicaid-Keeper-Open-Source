import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import {
  Card,
  CardContent,
  CardDescription,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  ChevronDown, 
  ChevronUp,
  FileText,
  Search,
  Download,
  LayoutDashboard,
  Clock,
  ClipboardList,
  CheckCircle,
  XCircle,
  AlertTriangle,
  ArrowUpDown,
} from "lucide-react";
import type { User } from "@shared/schema";
import type { StateExemption } from "@/pages/state-dashboard";

interface MedicaidExemptionType {
  id: string;
  exemptionName: string;
  isActive: boolean;
  sortOrder: number;
}

interface ExemptionsCardProps {
  user: User | null | undefined;
  selectedStateFilter: string;
  allowedExemptionTypes: MedicaidExemptionType[];
  onExemptionClick: (exemptionId: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export function ExemptionsCard({
  user,
  selectedStateFilter,
  allowedExemptionTypes,
  onExemptionClick,
  isCollapsed,
  onToggleCollapse,
}: ExemptionsCardProps) {
  const { t } = useLanguage();
  const { toast } = useToast();

  // State variables
  const [exemptionSearch, setExemptionSearch] = useState("");
  const [exemptionStatusFilter, setExemptionStatusFilter] = useState("all");
  const [exemptionTypeFilter, setExemptionTypeFilter] = useState("all");
  const [exemptionPage, setExemptionPage] = useState(1);
  const [exemptionLimit, setExemptionLimit] = useState(50);
  const [displayOption, setDisplayOption] = useState("name"); // name, email, username, medicaidId
  const [sortBy, setSortBy] = useState("updatedAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // Handle sort toggle
  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setSortDirection(column === "enrollee" ? "asc" : "desc");
    }
    setExemptionPage(1);
  };

  // Fetch exemptions with state filtering (server-side pagination)
  const { data: exemptionsData } = useQuery<{
    exemptions: StateExemption[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }>({
    queryKey: ["/api/state-dashboard/exemptions", {
      stateFilter: selectedStateFilter,
      isAdmin: user?.isAdmin,
      page: exemptionPage,
      limit: exemptionLimit,
      statusFilter: exemptionStatusFilter,
      typeFilter: exemptionTypeFilter,
      search: exemptionSearch,
      sortBy,
      sortDirection
    }],
    queryFn: async () => {
      const params = new URLSearchParams();
      
      // Add admin state filter if selected
      if (user?.isAdmin && selectedStateFilter !== "all") {
        params.append("adminStateFilter", selectedStateFilter);
      }
      
      // Add pagination params
      params.append("page", exemptionPage.toString());
      params.append("limit", exemptionLimit.toString());
      
      // Add search param
      if (exemptionSearch) {
        params.append("search", exemptionSearch);
      }
      
      // Add status and type filters
      if (exemptionStatusFilter && exemptionStatusFilter !== "all") {
        params.append("status", exemptionStatusFilter);
      }
      if (exemptionTypeFilter && exemptionTypeFilter !== "all") {
        params.append("exemptionType", exemptionTypeFilter);
      }
      
      // Add sort params
      if (sortBy) {
        params.append("sortBy", sortBy);
        params.append("sortDirection", sortDirection);
      }
      
      console.log('[EXEMPTIONS] Fetching page:', exemptionPage, 'limit:', exemptionLimit, 'filter:', selectedStateFilter, 'status:', exemptionStatusFilter, 'type:', exemptionTypeFilter, 'search:', exemptionSearch, 'sortBy:', sortBy, 'sortDirection:', sortDirection);
      
      const url = `/api/state-dashboard/exemptions${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to fetch exemptions');
      
      const data = await response.json();
      
      console.log('[EXEMPTIONS] Received:', {
        page: data.page,
        limit: data.limit,
        total: data.total,
        totalPages: data.totalPages,
        recordsOnPage: data.exemptions.length
      });
      
      return data;
    },
    enabled: !!user, // Wait for user data to be loaded
  });

  // Extract exemptions from paginated response
  const exemptions = exemptionsData?.exemptions || [];
  const totalExemptionsFromServer = exemptionsData?.total || 0;
  const exemptionTotalPagesFromServer = exemptionsData?.totalPages || 1;

  // Computed values for display
  const allExemptions = exemptions;
  const sortedPortalExemptions = exemptions;
  const totalExemptions = totalExemptionsFromServer;
  const exemptionTotalPages = exemptionTotalPagesFromServer;

  // Helper function to get display status (showing "expired" instead of "approved" for expired exemptions)
  const getExemptionDisplayStatus = (exemption: StateExemption) => {
    const status = (exemption.status || '').toLowerCase();
    if (status === 'approved') {
      // Check if the approved exemption has expired
      if (exemption.expirationDate) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const expirationDate = new Date(exemption.expirationDate);
        const expirationEnd = new Date(expirationDate.getFullYear(), expirationDate.getMonth(), expirationDate.getDate());
        
        if (today > expirationEnd) {
          return 'expired';
        }
      }
    }
    return status || 'requested';
  };

  // Helper function to get status badge
  const getStatusBadge = (status: string) => {
    const variants = {
      requested: { icon: Clock, label: t("requested") },
      under_review: { icon: ClipboardList, label: t("underReview") },
      waiting_on_enrollee: { icon: Clock, label: t("waitingOnEnrollee") },
      approved: { icon: CheckCircle, label: t("approved") },
      denied: { icon: XCircle, label: t("denied") },
      expired: { icon: AlertTriangle, label: t("expired") },
      withdrawn: { icon: AlertTriangle, label: t("withdrawn") }
    };
    
    const config = variants[status as keyof typeof variants] || variants.requested;
    const Icon = config.icon;
    
    return (
      <span className="text-sm text-gray-700 flex items-center">
        <Icon className="w-3 h-3 mr-1" />
        {config.label}
      </span>
    );
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return t("notSet");
    return new Date(dateString).toLocaleDateString();
  };

  // Helper function to format enrollee display based on selected option
  const getEnrolleeDisplay = (exemption: StateExemption): string => {
    switch (displayOption) {
      case "email":
        return exemption.userEmail || 'No email';
      case "username":
        return exemption.username || 'Unknown User';
      case "medicaidId":
        return exemption.userMedicaidId || 'No Medicaid ID';
      case "name":
      default:
        if (exemption.firstName && exemption.lastName) {
          return `${exemption.lastName}, ${exemption.firstName}`;
        }
        return exemption.username || 'Unknown User';
    }
  };


  // Handle exporting exemptions to CSV
  const handleExportExemptions = async () => {
    try {
      // Fetch ALL exemptions from the API with filters applied server-side
      const params = new URLSearchParams();
      
      // Add admin state filter if user is admin and a state is selected
      if (user?.isAdmin && selectedStateFilter !== "all") {
        params.append("adminStateFilter", selectedStateFilter);
      }
      
      // Add search param
      if (exemptionSearch) {
        params.append("search", exemptionSearch);
      }
      
      // Add status and type filters (server-side)
      if (exemptionStatusFilter && exemptionStatusFilter !== "all") {
        params.append("status", exemptionStatusFilter);
      }
      if (exemptionTypeFilter && exemptionTypeFilter !== "all") {
        params.append("exemptionType", exemptionTypeFilter);
      }
      
      // Use limit=9999 to fetch all matching records for export
      params.append("page", "1");
      params.append("limit", "9999");
      
      const url = `/api/state-dashboard/exemptions${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url, { credentials: 'include' });
      
      if (!response.ok) {
        throw new Error('Failed to fetch exemptions for export');
      }
      
      const data = await response.json();
      const filteredExemptions = data.exemptions || [];
      
      const csvHeaders = [
        'User',
        'Request Date',
        'Status',
        'Last Status Update',
        'Exemption Type',
        'Abbreviation',
        'Effective Date',
        'Expiration Date'
      ];

      const csvData = filteredExemptions.map((exemption: StateExemption) => [
        exemption.username || 'Unknown User',
        exemption.requestDate ? new Date(exemption.requestDate).toLocaleDateString() : '',
        exemption.status || '',
        exemption.updatedAt ? new Date(exemption.updatedAt).toLocaleDateString() : '',
        `"${exemption.medicaidExemptionName || 'Unknown Exemption'}"`,
        exemption.abbreviation || '',
        exemption.effectiveDate ? new Date(exemption.effectiveDate).toLocaleDateString() : '',
        exemption.expirationDate ? new Date(exemption.expirationDate).toLocaleDateString() : ''
      ]);

      const csvContent = [
        csvHeaders.join(','),
        ...csvData.map((row: string[]) => row.join(','))
      ].join('\n');

      // Create and download the file
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const downloadUrl = URL.createObjectURL(blob);
      link.setAttribute('href', downloadUrl);
      
      // Generate filename with current filter context
      const statusFilter = exemptionStatusFilter !== 'all' ? exemptionStatusFilter : 'all-statuses';
      const typeFilter = exemptionTypeFilter !== 'all' ? exemptionTypeFilter.replace(/[^a-zA-Z0-9]/g, '-') : 'all-types';
      const filename = `exemption-review-${statusFilter}-${typeFilter}-${new Date().toISOString().split('T')[0]}.csv`;
      
      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Error exporting exemptions:', error);
      toast({
        title: "Export Failed",
        description: "Failed to export exemptions. Please try again.",
        variant: "destructive"
      });
    }
  };

  return (
    <Card className="h-fit" id="exemptions-card">
      <CardHeader 
        className="cursor-pointer hover:bg-muted/50 transition-colors border-b select-none"
        onClick={onToggleCollapse}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              <CardTitle className="text-lg">
                Exemption Review
              </CardTitle>
            </div>
            <div className="flex items-center gap-1 text-muted-foreground">
              <span className="text-xs">Click to {isCollapsed ? 'expand' : 'collapse'}</span>
              {isCollapsed ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </div>
          </div>
          <div className="text-right">
            <CardDescription className="text-sm">
              Review and manage exemption requests for your state
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      {!isCollapsed && (
        <CardContent className="space-y-4 pt-6">
        {/* Search and Display Row */}
        <div className="flex gap-4 items-center">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by name, Medicaid ID, email..."
              value={exemptionSearch}
              onChange={(e) => {
                setExemptionSearch(e.target.value);
                setExemptionPage(1);
              }}
              className="pl-9"
              data-testid="input-exemption-search"
            />
          </div>

          {/* Display Option */}
          <Select value={displayOption} onValueChange={setDisplayOption}>
            <SelectTrigger data-testid="select-exemption-display-option" className="w-56">
              <SelectValue placeholder="Display by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="name">Name (Last, First)</SelectItem>
              <SelectItem value="email">Email</SelectItem>
              <SelectItem value="username">Username</SelectItem>
              <SelectItem value="medicaidId">Medicaid ID</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Filters */}
        <div className="flex gap-4 items-center flex-wrap">
          {/* Status Filter */}
          <Select value={exemptionStatusFilter} onValueChange={(value) => {
            setExemptionStatusFilter(value);
            setExemptionPage(1);
          }}>
            <SelectTrigger data-testid="select-exemption-status-filter" className="w-48">
              <SelectValue placeholder="Filter by status" />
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

          {/* Exemption Type Filter */}
          <Select value={exemptionTypeFilter} onValueChange={(value) => {
            setExemptionTypeFilter(value);
            setExemptionPage(1);
          }}>
            <SelectTrigger data-testid="select-exemption-type-filter" className="w-64">
              <SelectValue placeholder="Filter by exemption type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Exemption Types</SelectItem>
              {(allowedExemptionTypes || [])
                .filter(type => type.isActive)
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map(exemptionType => (
                  <SelectItem key={exemptionType.id} value={exemptionType.exemptionName}>
                    {exemptionType.exemptionName}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>

          {/* Export Button */}
          <Button
            variant="outline"
            onClick={handleExportExemptions}
            data-testid="button-export-exemptions"
            aria-label="Export exemptions to CSV"
            className="shrink-0 h-10 px-3 border-input bg-background hover:bg-accent hover:text-accent-foreground"
          >
            <Download className="h-4 w-4 mr-2" />
            Export CSV
          </Button>
        </div>

        {/* Portal Exemptions Table */}
        <div className="border border-border rounded-lg overflow-hidden">
          <Table>
            <caption className="sr-only">Exemption requests requiring state review and approval</caption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="font-semibold">
                  <button
                    onClick={() => handleSort('enrollee')}
                    className="flex items-center gap-1 hover:text-foreground transition-colors"
                    data-testid="header-sort-enrollee"
                  >
                    Enrollee
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </TableHead>
                <TableHead scope="col" className="font-semibold">
                  <button
                    onClick={() => handleSort('updatedAt')}
                    className="flex items-center gap-1 hover:text-foreground transition-colors"
                    data-testid="header-sort-updated"
                  >
                    Last Updated
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </TableHead>
                <TableHead scope="col" className="font-semibold">
                  <button
                    onClick={() => handleSort('updatedBy')}
                    className="flex items-center gap-1 hover:text-foreground transition-colors"
                    data-testid="header-sort-updated-by"
                  >
                    Updated By
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </TableHead>
                <TableHead scope="col" className="font-semibold">
                  <button
                    onClick={() => handleSort('status')}
                    className="flex items-center gap-1 hover:text-foreground transition-colors"
                    data-testid="header-sort-status"
                  >
                    Status
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </TableHead>
                <TableHead scope="col" className="font-semibold">
                  <button
                    onClick={() => handleSort('exemption')}
                    className="flex items-center gap-1 hover:text-foreground transition-colors"
                    data-testid="header-sort-exemption"
                  >
                    Exemption
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!allExemptions ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto"></div>
                    <p className="mt-2 text-sm text-muted-foreground">Loading exemptions...</p>
                  </TableCell>
                </TableRow>
              ) : sortedPortalExemptions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8">
                    <p className="text-muted-foreground">
                      {exemptionStatusFilter !== "all" ? 'No exemptions match the selected status.' : 'No exemptions found.'}
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                sortedPortalExemptions.map((exemption) => (
                  <TableRow 
                    key={exemption.id} 
                    data-testid={`row-exemption-${exemption.id}`}
                    className="hover:bg-muted/50"
                  >
                    <TableCell data-testid={`text-exemption-user-${exemption.id}`}>
                      <div className="flex items-center gap-2">
                        <a
                          href={`/enrollee-dashboard/${exemption.userId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-muted-foreground hover:text-foreground transition-colors"
                          title="View enrollee dashboard"
                          data-testid={`link-dashboard-${exemption.id}`}
                        >
                          <LayoutDashboard className="h-4 w-4" />
                        </a>
                        <span className="font-medium text-sm">
                          {getEnrolleeDisplay(exemption)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell data-testid={`text-exemption-updated-${exemption.id}`}>
                      {formatDate(exemption.updatedAt as any)}
                    </TableCell>
                    <TableCell data-testid={`text-exemption-updated-by-${exemption.id}`}>
                      <span className="text-sm text-muted-foreground">
                        {exemption.lastModifiedByName || '—'}
                      </span>
                    </TableCell>
                    <TableCell>
                      {getStatusBadge(getExemptionDisplayStatus(exemption))}
                    </TableCell>
                    <TableCell data-testid={`text-exemption-name-${exemption.id}`}>
                      <button
                        onClick={() => onExemptionClick(exemption.id)}
                        className="font-medium text-sm text-blue-600 dark:text-blue-400 hover:underline text-left"
                        data-testid={`link-exemption-details-${exemption.id}`}
                      >
                        {exemption.medicaidExemptionName || 'Unknown Exemption'}
                        {exemption.abbreviation && (
                          <span className="ml-2 text-xs text-muted-foreground">({exemption.abbreviation})</span>
                        )}
                      </button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        
        {/* Pagination Controls */}
        {totalExemptions > 0 && (
          <div className="border-t border-border p-3 bg-muted/30 rounded-b-lg">
            <div className="flex items-center justify-between text-sm gap-4">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground whitespace-nowrap">
                  Showing ({(exemptionPage - 1) * exemptionLimit + 1}-{Math.min(exemptionPage * exemptionLimit, totalExemptions)} of {totalExemptions})
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-xs">Per page:</span>
                  <Select
                    value={exemptionLimit.toString()}
                    onValueChange={(value) => {
                      setExemptionLimit(parseInt(value));
                      setExemptionPage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-[80px]" data-testid="select-exemption-per-page">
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
                  disabled={exemptionPage <= 1}
                  onClick={() => setExemptionPage((p) => Math.max(1, p - 1))}
                  data-testid="button-exemption-prev-page"
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exemptionPage >= exemptionTotalPages}
                  onClick={() => setExemptionPage((p) => p + 1)}
                  data-testid="button-exemption-next-page"
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
        </CardContent>
      )}
    </Card>
  );
}
