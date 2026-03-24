import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { 
  ChevronDown, 
  ChevronUp,
  Search,
  Download,
  FileText,
  LogIn,
  Activity,
  Upload,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Shield,
  ClipboardList,
  ArrowRight,
} from "lucide-react";
import { format } from "date-fns";
import { useLanguage } from "@/contexts/LanguageContext";

interface AuditLog {
  id: string;
  log_type: 'login' | 'activity' | 'batch_import' | 'api_call' | 'exemption' | 'redetermination';
  user_id?: string;
  user_email: string;
  user_name: string;
  user_state: string;
  action: string;
  details: string;
  ip_address?: string;
  browser?: string;
  operating_system?: string;
  device?: string;
  country?: string;
  city?: string;
  timezone?: string;
  old_value?: string;
  new_value?: string;
  enrollee_name?: string;
  enrollee_medicaid_id?: string;
  changed_by_name?: string;
  created_at: string;
}

interface AuditLogsResponse {
  logs: AuditLog[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface AuditLogsCardProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  selectedStateFilter?: string;
}

export function AuditLogsCard({ 
  isCollapsed, 
  onToggleCollapse,
  selectedStateFilter = "all"
}: AuditLogsCardProps) {
  const { t } = useLanguage();
  const [selectedLogTypes, setSelectedLogTypes] = useState<string[]>(['logins', 'activities', 'batch_imports', 'exemptions', 'redeterminations']);
  const [search, setSearch] = useState("");
  
  const logTypeOptions = [
    { value: 'logins', label: 'Logins' },
    { value: 'activities', label: 'Activities' },
    { value: 'batch_imports', label: 'Batch Imports' },
    { value: 'exemptions', label: 'Exemptions' },
    { value: 'redeterminations', label: 'Redeterminations' },
  ];
  
  const toggleLogType = (type: string) => {
    setSelectedLogTypes(prev => {
      if (prev.includes(type)) {
        if (prev.length === 1) return prev;
        return prev.filter(t => t !== type);
      }
      return [...prev, type];
    });
    setPage(1);
  };
  
  const logType = selectedLogTypes.length === 5 ? 'all' : selectedLogTypes.join(',');
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const limit = 25;

  const toggleRowExpansion = (rowKey: string) => {
    setExpandedRows(prev => {
      const newSet = new Set(prev);
      if (newSet.has(rowKey)) {
        newSet.delete(rowKey);
      } else {
        newSet.add(rowKey);
      }
      return newSet;
    });
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setTimeout(() => {
      setDebouncedSearch(value);
      setPage(1);
    }, 300);
  };

  const { data, isLoading, refetch } = useQuery<AuditLogsResponse>({
    queryKey: ['/api/state-dashboard/audit-logs', { 
      logType, 
      search: debouncedSearch, 
      startDate, 
      endDate, 
      page, 
      limit,
      adminStateFilter: selectedStateFilter 
    }],
    queryFn: async () => {
      const params = new URLSearchParams({
        logType,
        page: String(page),
        limit: String(limit),
      });
      if (debouncedSearch) params.append('search', debouncedSearch);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      if (selectedStateFilter && selectedStateFilter !== 'all') {
        params.append('adminStateFilter', selectedStateFilter);
      }
      const response = await fetch(`/api/state-dashboard/audit-logs?${params}`);
      if (!response.ok) throw new Error('Failed to fetch audit logs');
      return response.json();
    },
    enabled: !isCollapsed,
  });

  const handleExport = async (format: 'csv' | 'json') => {
    const params = new URLSearchParams({ format, logType });
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (debouncedSearch) params.append('search', debouncedSearch);
    if (selectedStateFilter && selectedStateFilter !== 'all') {
      params.append('adminStateFilter', selectedStateFilter);
    }
    
    window.open(`/api/state-dashboard/audit-logs/export?${params}`, '_blank');
  };

  const getLogTypeIcon = (type: string) => {
    switch (type) {
      case 'login': return <LogIn className="h-4 w-4 text-blue-500" />;
      case 'activity': return <Activity className="h-4 w-4 text-green-500" />;
      case 'batch_import': return <Upload className="h-4 w-4 text-purple-500" />;
      case 'api_call': return <FileText className="h-4 w-4 text-orange-500" />;
      case 'exemption': return <Shield className="h-4 w-4 text-amber-500" />;
      case 'redetermination': return <ClipboardList className="h-4 w-4 text-indigo-500" />;
      default: return <FileText className="h-4 w-4" />;
    }
  };

  const getActionBadge = (action: string, logType: string) => {
    if (logType === 'login') {
      if (action === 'login_success') {
        return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300">Success</Badge>;
      } else {
        return <Badge className="bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300">Failed</Badge>;
      }
    }
    if (logType === 'activity') {
      switch (action) {
        case 'INSERT': return <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">Created</Badge>;
        case 'UPDATE': return <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300">Updated</Badge>;
        case 'DELETE': return <Badge className="bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300">Deleted</Badge>;
        default: return <Badge variant="outline">{action}</Badge>;
      }
    }
    if (logType === 'batch_import') {
      switch (action) {
        case 'completed': return <Badge className="bg-green-100 text-green-800">Completed</Badge>;
        case 'failed': return <Badge className="bg-red-100 text-red-800">Failed</Badge>;
        case 'partial': return <Badge className="bg-yellow-100 text-yellow-800">Partial</Badge>;
        default: return <Badge variant="outline">{action}</Badge>;
      }
    }
    if (logType === 'exemption') {
      switch (action) {
        case 'approved': return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300">Approved</Badge>;
        case 'denied': return <Badge className="bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300">Denied</Badge>;
        case 'requested': return <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">Requested</Badge>;
        case 'pending': return <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300">Pending</Badge>;
        case 'expired': return <Badge className="bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300">Expired</Badge>;
        case 'active': return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300">Active</Badge>;
        default: return <Badge variant="outline">{action}</Badge>;
      }
    }
    if (logType === 'redetermination') {
      return <Badge className="bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-300">Status Change</Badge>;
    }
    return <Badge variant="outline">{action}</Badge>;
  };

  const renderDetailsWithTransition = (log: AuditLog) => {
    if ((log.log_type === 'exemption' || log.log_type === 'redetermination' || log.log_type === 'activity') && log.old_value && log.new_value) {
      return (
        <div className="flex items-center gap-1 text-sm">
          <span className="text-muted-foreground">{log.old_value}</span>
          <ArrowRight className="h-3 w-3 text-muted-foreground" />
          <span className="font-medium">{log.new_value}</span>
        </div>
      );
    }
    return (
      <span className="text-sm truncate block" title={log.details}>
        {log.details}
      </span>
    );
  };

  const renderUserColumn = (log: AuditLog) => {
    if ((log.log_type === 'activity' || log.log_type === 'exemption' || log.log_type === 'redetermination') && (log.enrollee_name || log.changed_by_name)) {
      return (
        <div className="flex flex-col space-y-1">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">Enrollee:</span>
            <span className="text-sm font-medium">{log.enrollee_name || log.user_name || '-'}</span>
            {log.enrollee_medicaid_id && (
              <span className="text-xs text-muted-foreground">ID: {log.enrollee_medicaid_id}</span>
            )}
          </div>
          {log.changed_by_name && (
            <div className="flex flex-col border-t pt-1">
              <span className="text-xs text-muted-foreground">Changed by:</span>
              <span className="text-sm">{log.changed_by_name}</span>
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="flex flex-col">
        <span className="text-sm font-medium">{log.user_name || '-'}</span>
        <span className="text-xs text-muted-foreground">{log.user_email || '-'}</span>
      </div>
    );
  };

  return (
    <Card className="mt-4">
      <CardHeader 
        className="cursor-pointer hover:bg-muted/50 transition-colors"
        onClick={onToggleCollapse}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-lg">Audit Logs</CardTitle>
            {data?.pagination && (
              <Badge variant="secondary" className="ml-2">
                {data.pagination.total} records
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              Click to {isCollapsed ? 'expand' : 'collapse'}
            </span>
            {isCollapsed ? (
              <ChevronDown className="h-5 w-5 text-muted-foreground" />
            ) : (
              <ChevronUp className="h-5 w-5 text-muted-foreground" />
            )}
          </div>
        </div>
      </CardHeader>

      {!isCollapsed && (
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3 items-center pb-3 border-b">
            <Label className="text-sm font-medium">Log Types:</Label>
            {logTypeOptions.map((option) => (
              <div key={option.value} className="flex items-center space-x-1.5">
                <Checkbox
                  id={`log-type-${option.value}`}
                  checked={selectedLogTypes.includes(option.value)}
                  onCheckedChange={() => toggleLogType(option.value)}
                  data-testid={`checkbox-log-type-${option.value}`}
                />
                <label
                  htmlFor={`log-type-${option.value}`}
                  className="text-sm cursor-pointer select-none"
                >
                  {option.label}
                </label>
              </div>
            ))}
          </div>
          
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="audit-search">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="audit-search"
                  placeholder="Search by email, name, or details..."
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  className="pl-9"
                  data-testid="input-audit-search"
                />
              </div>
            </div>

            <div className="w-[140px]">
              <Label>Start Date</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
                data-testid="input-start-date"
              />
            </div>

            <div className="w-[140px]">
              <Label>End Date</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
                data-testid="input-end-date"
              />
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                data-testid="button-refresh-logs"
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExport('csv')}
                data-testid="button-export-csv"
              >
                <Download className="h-4 w-4 mr-1" />
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExport('json')}
                data-testid="button-export-json"
              >
                <Download className="h-4 w-4 mr-1" />
                JSON
              </Button>
            </div>
          </div>

          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="w-[100px]">Type</TableHead>
                  <TableHead className="w-[150px]">Timestamp</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead className="w-[80px]">State</TableHead>
                  <TableHead className="w-[100px]">Action</TableHead>
                  <TableHead>Details</TableHead>
                  <TableHead className="w-[120px]">IP Address</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8">
                      <div className="flex items-center justify-center gap-2">
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        Loading audit logs...
                      </div>
                    </TableCell>
                  </TableRow>
                ) : !data?.logs?.length ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No audit logs found matching your criteria
                    </TableCell>
                  </TableRow>
                ) : (
                  data.logs.map((log) => {
                    const rowKey = `${log.log_type}-${log.id}`;
                    const isExpanded = expandedRows.has(rowKey);
                    const hasExpandableContent = (log.details && log.details.length > 30) || 
                                                  (log.old_value && log.new_value) || 
                                                  log.browser ||
                                                  log.log_type === 'activity';
                    
                    const rows = [
                      <TableRow 
                        key={rowKey}
                        className={`hover:bg-muted/30 ${hasExpandableContent ? 'cursor-pointer' : ''}`}
                        onClick={() => hasExpandableContent && toggleRowExpansion(rowKey)}
                      >
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {hasExpandableContent && (
                              <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                            )}
                            {getLogTypeIcon(log.log_type)}
                            <span className="text-xs capitalize">{log.log_type.replace('_', ' ')}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          {log.created_at ? format(new Date(log.created_at), 'MMM d, yyyy h:mm a') : '-'}
                        </TableCell>
                        <TableCell>
                          {renderUserColumn(log)}
                        </TableCell>
                        <TableCell>
                          {log.user_state ? (
                            <Badge variant="outline">{log.user_state}</Badge>
                          ) : '-'}
                        </TableCell>
                        <TableCell>
                          {getActionBadge(log.action, log.log_type)}
                        </TableCell>
                        <TableCell className="max-w-[300px]">
                          {renderDetailsWithTransition(log)}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {log.ip_address || '-'}
                        </TableCell>
                      </TableRow>
                    ];
                    if (isExpanded) {
                      rows.push(
                        <TableRow key={`${rowKey}-expanded`} className="bg-muted/20">
                          <TableCell colSpan={7} className="py-3 px-6">
                            <div className="space-y-2 text-sm">
                              <div className="font-medium text-muted-foreground">Full Details:</div>
                              <div className="bg-background rounded p-3 border">
                                <p className="whitespace-pre-wrap">{log.details}</p>
                              </div>
                              {log.old_value && log.new_value && (
                                <div className="grid grid-cols-2 gap-4 mt-2">
                                  <div>
                                    <div className="font-medium text-muted-foreground mb-1">Old Value:</div>
                                    <div className="bg-red-50 dark:bg-red-900/20 rounded p-2 border border-red-200 dark:border-red-800">
                                      {log.old_value}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="font-medium text-muted-foreground mb-1">New Value:</div>
                                    <div className="bg-green-50 dark:bg-green-900/20 rounded p-2 border border-green-200 dark:border-green-800">
                                      {log.new_value}
                                    </div>
                                  </div>
                                </div>
                              )}
                              {log.browser && (
                                <div className="grid grid-cols-3 gap-4 mt-2 text-xs text-muted-foreground">
                                  <div><span className="font-medium">Browser:</span> {log.browser}</div>
                                  <div><span className="font-medium">OS:</span> {log.operating_system || '-'}</div>
                                  <div><span className="font-medium">Device:</span> {log.device || '-'}</div>
                                </div>
                              )}
                              {(log.country || log.city) && (
                                <div className="grid grid-cols-3 gap-4 mt-2 text-xs text-muted-foreground">
                                  <div><span className="font-medium">Location:</span> {log.country || log.city || '-'}</div>
                                  <div><span className="font-medium">City:</span> {log.city || '-'}</div>
                                  <div><span className="font-medium">Timezone:</span> {log.timezone || '-'}</div>
                                </div>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    }
                    return rows;
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {data?.pagination && data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-4">
              <div className="text-sm text-muted-foreground">
                Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, data.pagination.total)} of {data.pagination.total} records
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  data-testid="button-prev-page"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <span className="text-sm px-2">
                  Page {page} of {data.pagination.totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(p => Math.min(data.pagination.totalPages, p + 1))}
                  disabled={page >= data.pagination.totalPages}
                  data-testid="button-next-page"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
