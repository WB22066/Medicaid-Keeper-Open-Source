import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Checkbox } from "@/components/ui/checkbox";
import { Key, Plus, Trash2, Copy, Check, Ban, Eye, EyeOff, RefreshCw, History, Clock, AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  state: string;
  scopes: string[];
  isActive: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  usageCount: number;
  rateLimitPerMinute: number;
  createdAt: string;
  revokedAt: string | null;
}

interface ApiCallLog {
  id: string;
  apiKeyId: string | null;
  keyPrefix: string;
  endpoint: string;
  method: string;
  path: string;
  queryParams: string | null;
  enrolleeId: string | null;
  activityId: string | null;
  statusCode: number;
  responseTimeMs: number;
  errorCode: string | null;
  errorMessage: string | null;
  state: string;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}

interface CallLogsResponse {
  logs: ApiCallLog[];
  total: number;
  filters: {
    apiKeyId: string | null;
    state: string | null;
    startDate: string | null;
    endDate: string | null;
    limit: number;
  };
}

const US_STATES = [
  { code: "AL", name: "Alabama" }, { code: "AK", name: "Alaska" }, { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" }, { code: "CA", name: "California" }, { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" }, { code: "DE", name: "Delaware" }, { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" }, { code: "HI", name: "Hawaii" }, { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" }, { code: "IN", name: "Indiana" }, { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" }, { code: "KY", name: "Kentucky" }, { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" }, { code: "MD", name: "Maryland" }, { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" }, { code: "MN", name: "Minnesota" }, { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" }, { code: "MT", name: "Montana" }, { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" }, { code: "NH", name: "New Hampshire" }, { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" }, { code: "NY", name: "New York" }, { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" }, { code: "OH", name: "Ohio" }, { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" }, { code: "PA", name: "Pennsylvania" }, { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" }, { code: "SD", name: "South Dakota" }, { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" }, { code: "UT", name: "Utah" }, { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" }, { code: "WA", name: "Washington" }, { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" }, { code: "WY", name: "Wyoming" },
];

const AVAILABLE_SCOPES = [
  { id: "enrollees:read", label: "Enrollees Read", description: "View enrollee profiles, compliance data, and redetermination reviews" },
  { id: "enrollees:write", label: "Enrollees Write", description: "Create enrollees, update redetermination status and notes" },
  { id: "activities:read", label: "Activities Read", description: "View activity records and history" },
  { id: "activities:write", label: "Activities Write", description: "Create and modify activities (required for document intake)" },
  { id: "exemptions:read", label: "Exemptions Read", description: "View exemption records, notes, and attachments" },
  { id: "exemptions:write", label: "Exemptions Write", description: "Create and modify exemptions, add notes" },
];

interface ApiKeyManagementCardProps {
  isEmbedded?: boolean;
}

export function ApiKeyManagementCard({ isEmbedded = false }: ApiKeyManagementCardProps) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("keys");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyState, setNewKeyState] = useState("");
  const [newKeyRateLimit, setNewKeyRateLimit] = useState("60");
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>(["enrollees:read", "activities:read"]);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  
  const [logFilter, setLogFilter] = useState<{
    apiKeyId: string;
    state: string;
    limit: string;
  }>({ apiKeyId: "all", state: "all", limit: "100" });

  const { data: apiKeys = [], isLoading, refetch } = useQuery<ApiKey[]>({
    queryKey: ["/api/admin/api-keys"],
  });

  const buildLogsQueryUrl = () => {
    const params = new URLSearchParams();
    if (logFilter.apiKeyId !== "all") params.set("apiKeyId", logFilter.apiKeyId);
    if (logFilter.state !== "all") params.set("state", logFilter.state);
    params.set("limit", logFilter.limit);
    return `/api/admin/api-keys/call-logs?${params.toString()}`;
  };

  const { data: callLogsData, isLoading: isLoadingLogs, refetch: refetchLogs } = useQuery<CallLogsResponse>({
    queryKey: ["/api/admin/api-keys/call-logs", logFilter],
    queryFn: async () => {
      const response = await fetch(buildLogsQueryUrl(), { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch logs");
      return response.json();
    },
    enabled: activeTab === "history",
  });

  const createMutation = useMutation({
    mutationFn: async (data: { name: string; state: string; scopes: string[]; rateLimitPerMinute: number }) => {
      const response = await apiRequest("POST", "/api/admin/api-keys", data);
      return response.json();
    },
    onSuccess: (data) => {
      setCreatedKey(data.plaintextKey);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/api-keys"] });
      toast({
        title: "API Key Created",
        description: "Copy the key now - you won't be able to see it again!",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create API key",
        variant: "destructive",
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("POST", `/api/admin/api-keys/${id}/revoke`, {});
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/api-keys"] });
      toast({
        title: "API Key Revoked",
        description: "The API key has been revoked and can no longer be used.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to revoke API key",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/admin/api-keys/${id}`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/api-keys"] });
      toast({
        title: "API Key Deleted",
        description: "The API key has been permanently deleted.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete API key",
        variant: "destructive",
      });
    },
  });

  const handleCreate = () => {
    if (!newKeyName.trim() || !newKeyState) {
      toast({
        title: "Missing Information",
        description: "Please enter a name and select a state.",
        variant: "destructive",
      });
      return;
    }
    if (newKeyScopes.length === 0) {
      toast({
        title: "Missing Scopes",
        description: "Please select at least one permission scope.",
        variant: "destructive",
      });
      return;
    }
    createMutation.mutate({
      name: newKeyName.trim(),
      state: newKeyState,
      scopes: newKeyScopes,
      rateLimitPerMinute: parseInt(newKeyRateLimit, 10) || 60,
    });
  };

  const handleScopeChange = (scopeId: string, checked: boolean) => {
    if (checked) {
      setNewKeyScopes(prev => [...prev, scopeId]);
    } else {
      setNewKeyScopes(prev => prev.filter(s => s !== scopeId));
    }
  };

  const handleCopyKey = () => {
    if (createdKey) {
      navigator.clipboard.writeText(createdKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    }
  };

  const handleCloseCreateDialog = () => {
    setIsCreateDialogOpen(false);
    setNewKeyName("");
    setNewKeyState("");
    setNewKeyRateLimit("60");
    setNewKeyScopes(["enrollees:read", "activities:read"]);
    setCreatedKey(null);
    setCopiedKey(false);
    setShowKey(false);
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "Never";
    try {
      return format(new Date(dateStr), "MMM d, yyyy h:mm a");
    } catch {
      return "Invalid date";
    }
  };

  const formatRelativeTime = (dateStr: string) => {
    try {
      return formatDistanceToNow(new Date(dateStr), { addSuffix: true });
    } catch {
      return "Unknown";
    }
  };

  const getStatusBadge = (statusCode: number) => {
    if (statusCode >= 200 && statusCode < 300) {
      return (
        <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" data-testid="badge-status-success">
          <CheckCircle2 className="w-3 h-3 mr-1" />
          {statusCode}
        </Badge>
      );
    } else if (statusCode >= 400 && statusCode < 500) {
      return (
        <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400" data-testid="badge-status-client-error">
          <AlertCircle className="w-3 h-3 mr-1" />
          {statusCode}
        </Badge>
      );
    } else if (statusCode >= 500) {
      return (
        <Badge className="bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400" data-testid="badge-status-server-error">
          <XCircle className="w-3 h-3 mr-1" />
          {statusCode}
        </Badge>
      );
    }
    return <Badge variant="outline">{statusCode}</Badge>;
  };

  const getMethodBadge = (method: string) => {
    const colors: Record<string, string> = {
      GET: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
      POST: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
      PUT: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400",
      DELETE: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
    };
    return <Badge className={colors[method] || "bg-gray-100 text-gray-800"}>{method}</Badge>;
  };

  const createDialogContent = (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{createdKey ? "API Key Created" : "Create New API Key"}</DialogTitle>
        <DialogDescription>
          {createdKey
            ? "Copy this key now. You won't be able to see it again."
            : "Create an API key for external system access."}
        </DialogDescription>
      </DialogHeader>

      {createdKey ? (
        <div className="space-y-4">
          <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
            <p className="text-sm text-yellow-800 dark:text-yellow-200 font-medium mb-2">
              Store this key securely - it will only be shown once!
            </p>
            <div className="flex items-center gap-2">
              <Input
                type={showKey ? "text" : "password"}
                value={createdKey}
                readOnly
                className="font-mono text-sm"
                data-testid="input-created-key"
              />
              <Button variant="outline" size="icon" onClick={() => setShowKey(!showKey)} data-testid="button-toggle-key-visibility">
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button variant="outline" size="icon" onClick={handleCopyKey} data-testid="button-copy-key">
                {copiedKey ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleCloseCreateDialog} data-testid="button-close-key-dialog">Done</Button>
          </DialogFooter>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="keyName">Key Name</Label>
            <Input
              id="keyName"
              placeholder="e.g., Georgia Power Apps Production"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              data-testid="input-key-name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="keyState">State Access</Label>
            <Select value={newKeyState} onValueChange={setNewKeyState}>
              <SelectTrigger data-testid="select-key-state">
                <SelectValue placeholder="Select state" />
              </SelectTrigger>
              <SelectContent>
                {US_STATES.map((state) => (
                  <SelectItem key={state.code} value={state.code}>
                    {state.name} ({state.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              This key will only be able to access enrollees from this state.
            </p>
          </div>
          <div className="space-y-3">
            <Label>Permissions</Label>
            <div className="space-y-2 border rounded-md p-3">
              {AVAILABLE_SCOPES.map((scope) => (
                <div key={scope.id} className="flex items-start space-x-2">
                  <Checkbox
                    id={`scope-${scope.id}`}
                    checked={newKeyScopes.includes(scope.id)}
                    onCheckedChange={(checked) => handleScopeChange(scope.id, checked === true)}
                    data-testid={`checkbox-scope-${scope.id}`}
                  />
                  <div className="grid gap-1 leading-none">
                    <label
                      htmlFor={`scope-${scope.id}`}
                      className="text-sm font-medium cursor-pointer"
                    >
                      {scope.label}
                    </label>
                    <p className="text-xs text-muted-foreground">
                      {scope.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="rateLimit">Rate Limit (requests/minute)</Label>
            <Input
              id="rateLimit"
              type="number"
              min="1"
              max="1000"
              value={newKeyRateLimit}
              onChange={(e) => setNewKeyRateLimit(e.target.value)}
              data-testid="input-rate-limit"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCloseCreateDialog} data-testid="button-cancel-create">
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={createMutation.isPending}
              data-testid="button-confirm-create"
            >
              {createMutation.isPending ? "Creating..." : "Create Key"}
            </Button>
          </DialogFooter>
        </div>
      )}
    </DialogContent>
  );

  const apiKeysTable = (
    <>
      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground">Loading API keys...</div>
      ) : apiKeys.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          No API keys created yet. Create one to enable external integrations.
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Key Prefix</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Scopes</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Usage</TableHead>
              <TableHead>Last Used</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {apiKeys.map((key) => (
              <TableRow key={key.id} data-testid={`row-api-key-${key.id}`}>
                <TableCell className="font-medium">{key.name}</TableCell>
                <TableCell>
                  <code className="text-xs bg-muted px-1 py-0.5 rounded">{key.keyPrefix}...</code>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{key.state}</Badge>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {key.scopes?.map((scope) => (
                      <Badge key={scope} variant="secondary" className="text-xs">
                        {scope.split(':')[1]}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  {key.revokedAt ? (
                    <Badge variant="destructive">Revoked</Badge>
                  ) : key.isActive ? (
                    <Badge variant="default" className="bg-green-600">Active</Badge>
                  ) : (
                    <Badge variant="secondary">Inactive</Badge>
                  )}
                </TableCell>
                <TableCell>{key.usageCount.toLocaleString()} requests</TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatDate(key.lastUsedAt)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatDate(key.createdAt)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    {key.isActive && !key.revokedAt && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="sm" className="text-yellow-600" data-testid={`button-revoke-${key.id}`}>
                            <Ban className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Revoke API Key?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will immediately disable the API key "{key.name}". External systems using this key will no longer be able to authenticate.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => revokeMutation.mutate(key.id)}
                              className="bg-yellow-600 hover:bg-yellow-700"
                            >
                              Revoke Key
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="sm" className="text-destructive" data-testid={`button-delete-${key.id}`}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete API Key?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will permanently delete the API key "{key.name}". This action cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => deleteMutation.mutate(key.id)}
                            className="bg-destructive hover:bg-destructive/90"
                          >
                            Delete Key
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );

  const callHistoryContent = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Label htmlFor="filter-key" className="text-sm whitespace-nowrap">API Key:</Label>
          <Select 
            value={logFilter.apiKeyId} 
            onValueChange={(value) => setLogFilter(prev => ({ ...prev, apiKeyId: value }))}
          >
            <SelectTrigger id="filter-key" className="w-40" data-testid="select-filter-key">
              <SelectValue placeholder="All keys" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Keys</SelectItem>
              {apiKeys.map((key) => (
                <SelectItem key={key.id} value={key.id}>
                  {key.keyPrefix}... ({key.name})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        
        <div className="flex items-center gap-2">
          <Label htmlFor="filter-state" className="text-sm whitespace-nowrap">State:</Label>
          <Select 
            value={logFilter.state} 
            onValueChange={(value) => setLogFilter(prev => ({ ...prev, state: value }))}
          >
            <SelectTrigger id="filter-state" className="w-32" data-testid="select-filter-state">
              <SelectValue placeholder="All states" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All States</SelectItem>
              {US_STATES.map((state) => (
                <SelectItem key={state.code} value={state.code}>{state.code}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        
        <div className="flex items-center gap-2">
          <Label htmlFor="filter-limit" className="text-sm whitespace-nowrap">Show:</Label>
          <Select 
            value={logFilter.limit} 
            onValueChange={(value) => setLogFilter(prev => ({ ...prev, limit: value }))}
          >
            <SelectTrigger id="filter-limit" className="w-24" data-testid="select-filter-limit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
              <SelectItem value="250">250</SelectItem>
              <SelectItem value="500">500</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button 
          variant="outline" 
          size="sm" 
          onClick={() => refetchLogs()}
          data-testid="button-refresh-logs"
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {isLoadingLogs ? (
        <div className="text-center py-8 text-muted-foreground">Loading call history...</div>
      ) : !callLogsData || callLogsData.logs.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <History className="h-12 w-12 mx-auto mb-3 opacity-50" />
          <p>No API calls recorded yet.</p>
          <p className="text-sm mt-1">API call history will appear here once external systems start making requests.</p>
        </div>
      ) : (
        <ScrollArea className="h-[400px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Endpoint</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Response Time</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>State</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {callLogsData.logs.map((log) => (
                <TableRow key={log.id} data-testid={`row-call-log-${log.id}`}>
                  <TableCell className="text-sm">
                    <div className="flex items-center gap-1">
                      <Clock className="h-3 w-3 text-muted-foreground" />
                      <span title={formatDate(log.createdAt)}>{formatRelativeTime(log.createdAt)}</span>
                    </div>
                  </TableCell>
                  <TableCell>{getMethodBadge(log.method)}</TableCell>
                  <TableCell className="max-w-[200px]">
                    <div className="truncate font-mono text-xs" title={log.path}>
                      {log.endpoint}
                    </div>
                    {log.queryParams && (
                      <div className="text-xs text-muted-foreground truncate" title={log.queryParams}>
                        ?{log.queryParams}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {getStatusBadge(log.statusCode)}
                    {log.errorMessage && (
                      <div className="text-xs text-red-600 dark:text-red-400 mt-1 truncate max-w-[150px]" title={log.errorMessage}>
                        {log.errorMessage}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className={`text-sm ${log.responseTimeMs > 1000 ? 'text-yellow-600' : log.responseTimeMs > 500 ? 'text-yellow-500' : 'text-green-600'}`}>
                      {log.responseTimeMs}ms
                    </span>
                  </TableCell>
                  <TableCell>
                    <code className="text-xs bg-muted px-1 py-0.5 rounded">{log.keyPrefix}...</code>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{log.state}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ScrollArea>
      )}
      
      {callLogsData && callLogsData.logs.length > 0 && (
        <div className="text-sm text-muted-foreground text-center">
          Showing {callLogsData.logs.length} of {callLogsData.total} calls
        </div>
      )}
    </div>
  );

  const tabsContent = (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <div className="flex items-center justify-between mb-4">
        <TabsList>
          <TabsTrigger value="keys" data-testid="tab-keys">
            <Key className="h-4 w-4 mr-2" />
            API Keys
          </TabsTrigger>
          <TabsTrigger value="history" data-testid="tab-history">
            <History className="h-4 w-4 mr-2" />
            Call History
          </TabsTrigger>
        </TabsList>
        
        {activeTab === "keys" && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} data-testid="button-refresh-keys">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" data-testid="button-create-api-key">
                  <Plus className="h-4 w-4 mr-2" />
                  Create Key
                </Button>
              </DialogTrigger>
              {createDialogContent}
            </Dialog>
          </div>
        )}
      </div>

      <TabsContent value="keys" className="mt-0">
        {apiKeysTable}
      </TabsContent>

      <TabsContent value="history" className="mt-0">
        {callHistoryContent}
      </TabsContent>
    </Tabs>
  );

  if (isEmbedded) {
    return <div>{tabsContent}</div>;
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Key className="h-5 w-5" />
          <div>
            <CardTitle>External API Keys</CardTitle>
            <CardDescription>Manage API keys for Power Apps and external integrations</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {tabsContent}
      </CardContent>
    </Card>
  );
}
