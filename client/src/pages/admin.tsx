import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Shield, UserPlus, Crown, LogOut, Trash2, Flag, Search, History, Clock, Globe, Monitor, User as UserIcon, Calendar, Mail, ChevronUp, ChevronDown, Database, Play, Trash, AlertTriangle, CheckCircle, Loader2, Upload as UploadIcon, Key, RotateCcw, LayoutDashboard, Sparkles, Settings } from "lucide-react";
import { DeleteButton } from "@/components/ui/action-buttons";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiRequest } from "@/lib/queryClient";
import type { User, UserLogin, UserRole } from "@shared/schema";
import { ApiKeyManagementCard } from "@/components/admin/ApiKeyManagementCard";

export default function AdminDashboard() {
  const { user, logout, isLoggingOut } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  usePageTitle("Admin Dashboard");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<keyof User | 'lastLogin'>('firstName');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');
  
  // Pagination state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  
  // S3 Audit state
  const [auditResults, setAuditResults] = useState<any>(null);
  const [auditProgress, setAuditProgress] = useState<string>("");
  
  // Alert Detection state
  const [alertDetectionResults, setAlertDetectionResults] = useState<any>(null);
  const [alertDetectionProgress, setAlertDetectionProgress] = useState<string>("");
  
  // Alert Recalculation state
  const [alertRecalcResults, setAlertRecalcResults] = useState<any>(null);
  const [alertRecalcProgress, setAlertRecalcProgress] = useState<string>("");
  const [monthsBack, setMonthsBack] = useState<number>(3);
  
  // Collapsible section state
  const [isSystemConfigOpen, setIsSystemConfigOpen] = useState(false);
  const [isSystemMaintenanceOpen, setIsSystemMaintenanceOpen] = useState(false);
  const [isApiKeysOpen, setIsApiKeysOpen] = useState(false);
  const [isUserManagementOpen, setIsUserManagementOpen] = useState(false);

  // UserRoleManagement component
  const UserRoleManagement = ({ userData }: { userData: User }) => {
    const [selectedRole, setSelectedRole] = useState<UserRole>(userData.userRole || 'enrollee');
    const [selectedState, setSelectedState] = useState<string>(userData.assignedState || '');
    const [isOpen, setIsOpen] = useState(false);

    const currentRole = userData.userRole || 'enrollee';
    const roleLabels = {
      enrollee: "Enrollee",
      admin: "Admin", 
      state_portal: "State Portal",
      case_worker: "Case Worker"
    };

    const roleBadgeColors = {
      enrollee: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
      admin: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
      state_portal: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
      case_worker: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200"
    };

    const handleRoleUpdate = () => {
      updateUserRoleMutation.mutate({ 
        userId: userData.id, 
        userRole: selectedRole,
        assignedState: selectedRole === 'state_portal' ? selectedState : undefined
      });
      setIsOpen(false);
    };

    const canEditRole = userData.emailVerified && userData.id !== user?.id;

    if (!canEditRole) {
      return (
        <Badge className={roleBadgeColors[currentRole]}>
          {roleLabels[currentRole]}
          {(currentRole === 'state_portal' || currentRole === 'case_worker') && userData.assignedState && ` (${userData.assignedState})`}
        </Badge>
      );
    }

    return (
      <div className="flex items-center gap-2">
        <Badge className={roleBadgeColors[currentRole]}>
          {roleLabels[currentRole]}
          {(currentRole === 'state_portal' || currentRole === 'case_worker') && userData.assignedState && ` (${userData.assignedState})`}
        </Badge>
        
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              title="Change Role"
              className="h-8 w-8 p-0"
              data-testid={`button-change-role-${userData.id}`}
            >
              <UserIcon className="w-3 h-3" />
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Change User Role</DialogTitle>
              <DialogDescription>
                Update the role for {userData.firstName} {userData.lastName}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label htmlFor="role-select" className="text-sm font-medium">
                  User Role
                </label>
                <Select value={selectedRole} onValueChange={(value: UserRole) => setSelectedRole(value)}>
                  <SelectTrigger id="role-select">
                    <SelectValue placeholder="Select a role" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="enrollee">Enrollee</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="state_portal">State Portal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              {selectedRole === 'state_portal' && (
                <div className="space-y-2">
                  <label htmlFor="state-select" className="text-sm font-medium">
                    Assigned State <span className="text-red-500">*</span>
                  </label>
                  <Select value={selectedState} onValueChange={setSelectedState}>
                    <SelectTrigger id="state-select">
                      <SelectValue placeholder="Select a state" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AL">Alabama</SelectItem>
                      <SelectItem value="AK">Alaska</SelectItem>
                      <SelectItem value="AZ">Arizona</SelectItem>
                      <SelectItem value="AR">Arkansas</SelectItem>
                      <SelectItem value="CA">California</SelectItem>
                      <SelectItem value="CO">Colorado</SelectItem>
                      <SelectItem value="CT">Connecticut</SelectItem>
                      <SelectItem value="DE">Delaware</SelectItem>
                      <SelectItem value="DC">District of Columbia</SelectItem>
                      <SelectItem value="FL">Florida</SelectItem>
                      <SelectItem value="GA">Georgia</SelectItem>
                      <SelectItem value="HI">Hawaii</SelectItem>
                      <SelectItem value="ID">Idaho</SelectItem>
                      <SelectItem value="IL">Illinois</SelectItem>
                      <SelectItem value="IN">Indiana</SelectItem>
                      <SelectItem value="IA">Iowa</SelectItem>
                      <SelectItem value="KS">Kansas</SelectItem>
                      <SelectItem value="KY">Kentucky</SelectItem>
                      <SelectItem value="LA">Louisiana</SelectItem>
                      <SelectItem value="ME">Maine</SelectItem>
                      <SelectItem value="MD">Maryland</SelectItem>
                      <SelectItem value="MA">Massachusetts</SelectItem>
                      <SelectItem value="MI">Michigan</SelectItem>
                      <SelectItem value="MN">Minnesota</SelectItem>
                      <SelectItem value="MS">Mississippi</SelectItem>
                      <SelectItem value="MO">Missouri</SelectItem>
                      <SelectItem value="MT">Montana</SelectItem>
                      <SelectItem value="NE">Nebraska</SelectItem>
                      <SelectItem value="NV">Nevada</SelectItem>
                      <SelectItem value="NH">New Hampshire</SelectItem>
                      <SelectItem value="NJ">New Jersey</SelectItem>
                      <SelectItem value="NM">New Mexico</SelectItem>
                      <SelectItem value="NY">New York</SelectItem>
                      <SelectItem value="NC">North Carolina</SelectItem>
                      <SelectItem value="ND">North Dakota</SelectItem>
                      <SelectItem value="OH">Ohio</SelectItem>
                      <SelectItem value="OK">Oklahoma</SelectItem>
                      <SelectItem value="OR">Oregon</SelectItem>
                      <SelectItem value="PA">Pennsylvania</SelectItem>
                      <SelectItem value="RI">Rhode Island</SelectItem>
                      <SelectItem value="SC">South Carolina</SelectItem>
                      <SelectItem value="SD">South Dakota</SelectItem>
                      <SelectItem value="TN">Tennessee</SelectItem>
                      <SelectItem value="TX">Texas</SelectItem>
                      <SelectItem value="UT">Utah</SelectItem>
                      <SelectItem value="VT">Vermont</SelectItem>
                      <SelectItem value="VA">Virginia</SelectItem>
                      <SelectItem value="WA">Washington</SelectItem>
                      <SelectItem value="WV">West Virginia</SelectItem>
                      <SelectItem value="WI">Wisconsin</SelectItem>
                      <SelectItem value="WY">Wyoming</SelectItem>
                      <SelectItem value="AS">American Samoa</SelectItem>
                      <SelectItem value="GU">Guam</SelectItem>
                      <SelectItem value="MP">Northern Mariana Islands</SelectItem>
                      <SelectItem value="PR">Puerto Rico</SelectItem>
                      <SelectItem value="VI">US Virgin Islands</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button 
                onClick={handleRoleUpdate}
                disabled={updateUserRoleMutation.isPending || (selectedRole === 'state_portal' && !selectedState)}
              >
                {updateUserRoleMutation.isPending ? "Updating..." : "Update Role"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  };

  // UserLoginHistoryDialog component
  const UserLoginHistoryDialog = ({ userId, userName }: { userId: string; userName: string }) => {
    const { data: loginHistory = [], isLoading: isLoadingLogins } = useQuery<UserLogin[]>({
      queryKey: ["/api/admin/user-logins", userId],
      queryFn: async () => {
        const response = await fetch(`/api/admin/user-logins/${userId}?limit=50`, {
          credentials: "include"
        });
        if (!response.ok) throw new Error("Failed to fetch login history");
        return response.json();
      },
    });

    const formatLoginDate = (date: string | Date) => {
      const loginDate = new Date(date);
      return loginDate.toLocaleDateString() + " " + loginDate.toLocaleTimeString();
    };

    const getLocationString = (login: UserLogin) => {
      const parts = [];
      if (login.city) parts.push(login.city);
      if (login.country) parts.push(login.country);
      return parts.length > 0 ? parts.join(", ") : "Unknown";
    };

    const getDeviceString = (login: UserLogin) => {
      const parts = [];
      if (login.browser && login.browserVersion) {
        parts.push(`${login.browser} ${login.browserVersion}`);
      } else if (login.browser) {
        parts.push(login.browser);
      }
      if (login.operatingSystem) parts.push(login.operatingSystem);
      if (login.device) parts.push(login.device);
      return parts.length > 0 ? parts.join(" • ") : "Unknown";
    };

    return (
      <Dialog>
        <DialogTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            title="View Login History"
          >
            <History className="w-4 h-4" />
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="w-5 h-5" />
              Login History for {userName}
            </DialogTitle>
            <DialogDescription>
              Recent login activity and security information
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-hidden">
            {isLoadingLogins ? (
              <div className="space-y-4 p-4">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="flex items-center gap-4">
                      <Skeleton className="w-10 h-10 rounded-full" />
                      <div>
                        <Skeleton className="w-48 h-4 mb-2" />
                        <Skeleton className="w-32 h-3" />
                      </div>
                    </div>
                    <Skeleton className="w-24 h-6" />
                  </div>
                ))}
              </div>
            ) : loginHistory.length === 0 ? (
              <div className="text-center py-8">
                <UserIcon className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">No login history found for this user.</p>
              </div>
            ) : (
              <div className="h-full">
                {/* Fixed Header row */}
                <div className="grid grid-cols-12 gap-3 p-3 bg-muted/30 rounded-lg text-sm font-medium text-muted-foreground border-b mb-3">
                  <div className="col-span-1"></div>
                  <div className="col-span-3">Date & Time</div>
                  <div className="col-span-2">Location</div>
                  <div className="col-span-3">Device</div>
                  <div className="col-span-2">Method</div>
                  <div className="col-span-1">Status</div>
                </div>
                
                {/* Scrollable Login entries */}
                <ScrollArea className="h-[50vh] pr-4">
                  <div className="space-y-2">
                    {loginHistory.map((login) => (
                    <div key={login.id} className="grid grid-cols-12 gap-3 p-3 border rounded-lg hover:bg-muted/50 transition-colors text-sm">
                      {/* Status indicator */}
                      <div className="col-span-1 flex items-center justify-center">
                        <div className={`w-2 h-2 rounded-full ${login.successful ? 'bg-green-500' : 'bg-red-500'}`} />
                      </div>
                      
                      {/* Date & Time */}
                      <div className="col-span-3 flex flex-col">
                        <span className="font-medium text-foreground">{new Date(login.createdAt).toLocaleDateString()}</span>
                        <span className="text-muted-foreground text-xs">{new Date(login.createdAt).toLocaleTimeString()}</span>
                      </div>
                      
                      {/* Location */}
                      <div className="col-span-2 flex items-center gap-1">
                        <Globe className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                        <span className="truncate">{getLocationString(login)}</span>
                      </div>
                      
                      {/* Device */}
                      <div className="col-span-3 flex items-center gap-1">
                        <Monitor className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                        <span className="truncate">{getDeviceString(login)}</span>
                      </div>
                      
                      {/* Method */}
                      <div className="col-span-2 flex items-center gap-1">
                        <UserIcon className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                        <span className="truncate">{login.loginMethod || "username"}</span>
                      </div>
                      
                      {/* Status */}
                      <div className="col-span-1 flex items-center">
                        <Badge variant={login.successful ? "default" : "destructive"} className="text-xs py-0">
                          {login.successful ? "✓" : "✗"}
                        </Badge>
                      </div>
                      
                      {/* Failure reason & IP on separate row if needed */}
                      {(!login.successful && login.failureReason) && (
                        <div className="col-span-12 mt-1 p-2 bg-red-50 border border-red-200 rounded text-red-700 text-xs">
                          <strong>Failed:</strong> {login.failureReason}
                        </div>
                      )}
                      <div className="col-span-12 text-xs text-muted-foreground font-mono border-t pt-1 mt-1">
                        IP: {login.ipAddress} {login.timezone && `• ${login.timezone}`}
                      </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    );
  };

  useEffect(() => {
    // Add page-loaded class to re-enable borders
    document.body.classList.add('page-loaded');
  }, []);
  
  // Debounced search term for pagination reset
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState(searchTerm);
  
  useEffect(() => {
    // Debounce searchTerm changes to avoid resetting page on every keystroke
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    
    searchDebounceRef.current = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 300); // 300ms debounce
    
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
    };
  }, [searchTerm]);
  
  // Reset to page 1 when filters change (using debounced search term)
  useEffect(() => {
    setPage(1);
  }, [debouncedSearchTerm, roleFilter, stateFilter]);

  const { data: usersData, isLoading } = useQuery({
    queryKey: ["/api/admin/users", { page, limit, search: debouncedSearchTerm, role: roleFilter, state: stateFilter, sortBy: sortField, sortDirection }],
    queryFn: async () => {
      // Map frontend sortField to backend sortBy - preserve firstName/lastName distinction
      let backendSortBy = 'lastName'; // default
      if (sortField === 'firstName') {
        backendSortBy = 'firstName';
      } else if (sortField === 'lastName') {
        backendSortBy = 'lastName';
      } else if (sortField === 'email') {
        backendSortBy = 'email';
      } else if (sortField === 'createdAt') {
        backendSortBy = 'createdAt';
      }
      
      const params = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
        sortBy: backendSortBy,
        sortDirection: sortDirection
      });
      
      if (debouncedSearchTerm.trim()) {
        params.append('search', debouncedSearchTerm.trim());
      }
      if (roleFilter !== 'all') {
        params.append('role', roleFilter);
      }
      if (stateFilter !== 'all') {
        params.append('state', stateFilter);
      }
      
      console.log('[ADMIN-USERS] Frontend - Fetching page:', page, 'limit:', limit, 'filters:', { search: debouncedSearchTerm, role: roleFilter, state: stateFilter, sortBy: backendSortBy, sortDirection });
      
      const response = await fetch(`/api/admin/users?${params}`, {
        credentials: "include"
      });
      if (!response.ok) throw new Error("Failed to fetch users");
      const data = await response.json();
      
      console.log('[ADMIN-USERS] Frontend - Response:', {
        page: data.page,
        limit: data.limit,
        total: data.total,
        totalPages: data.totalPages,
        recordsOnPage: data.users?.length
      });
      
      return data;
    },
  });
  
  const users = usersData?.users || [];
  const totalUsers = usersData?.total || 0;
  const totalPages = usersData?.totalPages || 1;

  // Fetch last login for each user
  const { data: lastLogins = {} } = useQuery({
    queryKey: ["/api/admin/last-logins"],
    queryFn: async () => {
      const response = await fetch("/api/admin/last-logins", {
        credentials: "include"
      });
      if (!response.ok) throw new Error("Failed to fetch last logins");
      return response.json();
    },
    enabled: users.length > 0,
  });

  // Sort function - now just updates state, server handles actual sorting
  const handleSort = (field: keyof User | 'lastLogin') => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setPage(1); // Reset to page 1 when sorting changes
  };

  // Server-side filtering/sorting - no client-side processing needed
  const filteredUsers = users;

  // Sortable Table Header Component
  const SortableTableHead = ({ field, children, className = "" }: { 
    field: keyof User | 'lastLogin', 
    children: React.ReactNode,
    className?: string 
  }) => {
    const isActive = sortField === field;
    const ariaSortValue = isActive ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';
    const nextDirection = isActive && sortDirection === 'asc' ? 'descending' : 'ascending';
    
    return (
      <TableHead 
        scope="col"
        className={`cursor-pointer hover:bg-muted/50 select-none ${className}`}
        onClick={() => handleSort(field)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleSort(field);
          }
        }}
        tabIndex={0}
        aria-sort={ariaSortValue}
        aria-label={`Sort by ${children}, currently ${ariaSortValue}, click to sort ${nextDirection}`}
        data-testid={`sort-header-${field}`}
      >
        <div className="flex items-center justify-between">
          <span>{children}</span>
          <div className="ml-2 flex flex-col" aria-hidden="true">
            <ChevronUp 
              className={`w-3 h-3 -mb-1 ${isActive && sortDirection === 'asc' ? 'text-primary' : 'text-muted-foreground'}`}
            />
            <ChevronDown 
              className={`w-3 h-3 ${isActive && sortDirection === 'desc' ? 'text-primary' : 'text-muted-foreground'}`}
            />
          </div>
        </div>
      </TableHead>
    );
  };


  const makeAdminMutation = useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiRequest("POST", `/api/admin/make-admin/${userId}`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Admin Created",
        description: "User has been granted admin privileges.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const removeAdminMutation = useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiRequest("POST", `/api/admin/remove-admin/${userId}`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Admin Removed",
        description: "User admin privileges have been removed.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const updateUserRoleMutation = useMutation({
    mutationFn: async ({ userId, userRole, assignedState }: { userId: string; userRole: UserRole; assignedState?: string }) => {
      const response = await apiRequest("PATCH", `/api/admin/user/${userId}/role`, {
        userRole,
        assignedState: assignedState || null,
      });
      return response.json();
    },
    onSuccess: (data, variables) => {
      const roleLabels: Record<UserRole, string> = {
        enrollee: "Enrollee",
        admin: "Admin", 
        state_portal: "State Portal",
        case_worker: "Case Worker"
      };
      toast({
        title: "User Role Updated",
        description: `User role changed to ${roleLabels[variables.userRole]}.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update user role",
        variant: "destructive",
      });
    },
  });



  const deleteUserMutation = useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiRequest("DELETE", `/api/admin/delete-user/${userId}`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "User Deleted",
        description: "User account has been permanently deleted.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const resendVerificationMutation = useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiRequest("POST", `/api/admin/resend-verification/${userId}`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Verification Email Sent",
        description: "A new verification email has been sent to the user.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const sendPasswordResetMutation = useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiRequest("POST", `/api/admin/send-password-reset/${userId}`, {});
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Password Reset Sent",
        description: `Password reset email has been sent to ${data.sentTo}`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // S3 Audit mutations
  const auditS3Mutation = useMutation({
    mutationFn: async (dryRun: boolean = true) => {
      setAuditProgress(dryRun ? "Running audit (dry-run)..." : "Running audit...");
      const response = await apiRequest("POST", "/api/admin/s3-audit", { dryRun });
      return response.json();
    },
    onSuccess: (data) => {
      setAuditResults(data);
      setAuditProgress("");
      toast({
        title: "S3 Audit Complete",
        description: `Found ${data.orphanCount || 0} orphaned files and ${data.brokenReferenceCount || 0} broken references.`,
      });
    },
    onError: (error: Error) => {
      setAuditProgress("");
      toast({
        title: "Audit Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const cleanupS3Mutation = useMutation({
    mutationFn: async () => {
      setAuditProgress("Cleaning up orphaned files...");
      const response = await apiRequest("POST", "/api/admin/s3-cleanup", {});
      return response.json();
    },
    onSuccess: (data) => {
      setAuditResults(null); // Clear previous results
      setAuditProgress("");
      toast({
        title: "Cleanup Complete",
        description: `Successfully deleted ${data.deletedCount || 0} orphaned files.`,
      });
    },
    onError: (error: Error) => {
      setAuditProgress("");
      toast({
        title: "Cleanup Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Run alert detection mutation
  const runAlertDetectionMutation = useMutation({
    mutationFn: async () => {
      setAlertDetectionProgress("Running fraud detection on all activities...");
      const response = await apiRequest("POST", "/api/alert-detection/process-now", {});
      return response.json();
    },
    onSuccess: (data) => {
      setAlertDetectionResults(data);
      setAlertDetectionProgress("");
      toast({
        title: "Alert Detection Complete",
        description: data.message || "Fraud detection has been triggered.",
      });
    },
    onError: (error: Error) => {
      setAlertDetectionProgress("");
      toast({
        title: "Alert Detection Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Recalculate all alerts mutation
  const recalculateAlertsMutation = useMutation({
    mutationFn: async (monthsBackValue: number) => {
      setAlertRecalcProgress(`Recalculating alerts for the last ${monthsBackValue} month${monthsBackValue > 1 ? 's' : ''}...`);
      const response = await apiRequest("POST", "/api/admin/recalculate-all-alerts", { monthsBack: monthsBackValue });
      return response.json();
    },
    onSuccess: (data) => {
      setAlertRecalcResults(data);
      setAlertRecalcProgress("");
      toast({
        title: "Alert Recalculation Complete",
        description: `Successfully recalculated alerts for ${data.enrolleesProcessed || 0} enrollees across ${data.monthsProcessed || 0} months.`,
      });
    },
    onError: (error: Error) => {
      setAlertRecalcProgress("");
      toast({
        title: "Alert Recalculation Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Recalculate redetermination reviews mutation
  const recalculateRedeterminationsMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/redetermination/recalculate", {}),
    onSuccess: (response) => {
      response.json().then((data) => {
        toast({
          title: "Redetermination Recalculation Complete",
          description: `Successfully recalculated reviews for ${data.enrolleesProcessed || 0} enrollees.`,
        });
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Recalculation Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  if (!((user as any)?.userRole === 'admin' || user?.isAdmin)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <Shield className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <CardTitle>Access Denied</CardTitle>
            <CardDescription>
              You need admin privileges to access this page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/">
              <Button className="w-full">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Dashboard
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <main id="main-content" tabIndex={-1} className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
              <Shield className="text-blue-600" />
              Admin Dashboard
            </h1>
            <p className="text-muted-foreground">Manage users and configure system options</p>
          </div>
          
          <div className="flex items-center gap-2">
            <Link href="/batch-updates">
              <Button
                variant="default"
                size="sm"
                className="flex items-center gap-2"
                data-testid="button-batch-import"
              >
                <UploadIcon className="w-4 h-4" />
                Batch Import
              </Button>
            </Link>
            <Link href="/profile">
              <Button
                variant="outline"
                size="sm"
                className="flex items-center gap-2"
                data-testid="button-profile"
              >
                <UserIcon className="w-4 h-4" />
                Profile
              </Button>
            </Link>
            <Button
              onClick={() => logout()}
              disabled={isLoggingOut}
              variant="outline"
              size="sm"
              className="flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              {isLoggingOut ? "Logging out..." : "Logout"}
            </Button>
          </div>
        </div>

        {/* System Configuration Card */}
        <Collapsible open={isSystemConfigOpen} onOpenChange={setIsSystemConfigOpen}>
          <Card className="mb-6">
            <CollapsibleTrigger asChild>
              <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
                <CardTitle className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="w-5 h-5" />
                    System Configuration
                  </div>
                  <ChevronDown className={`w-4 h-4 transition-transform ${isSystemConfigOpen ? 'rotate-180' : ''}`} />
                </CardTitle>
                <CardDescription>
                  Manage system settings and configuration options
                </CardDescription>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  <Link to="/admin/medicaid-exemptions">
                    <Button variant="outline" className="w-full justify-start h-auto py-3">
                      <div className="text-left">
                        <div className="font-medium">Medicaid Exemptions</div>
                        <div className="text-sm text-muted-foreground">
                          Manage work requirement exemptions
                        </div>
                      </div>
                    </Button>
                  </Link>
                  <Link to="/admin/templates">
                    <Button variant="outline" className="w-full justify-start h-auto py-3" data-testid="button-manage-templates">
                      <div className="text-left">
                        <div className="font-medium">Notification Templates</div>
                        <div className="text-sm text-muted-foreground">
                          Customize email and SMS templates
                        </div>
                      </div>
                    </Button>
                  </Link>
                  <Link to="/state-ai-config">
                    <Button variant="outline" className="w-full justify-start h-auto py-3" data-testid="button-ai-configuration">
                      <div className="flex items-start gap-3 text-left">
                        <Sparkles className="w-5 h-5 mt-0.5 text-purple-500" />
                        <div>
                          <div className="font-medium">AI Configuration</div>
                          <div className="text-sm text-muted-foreground">
                            Configure document parsing AI engines
                          </div>
                        </div>
                      </div>
                    </Button>
                  </Link>
                  <Link to="/admin/settings">
                    <Button variant="outline" className="w-full justify-start h-auto py-3" data-testid="button-app-settings">
                      <div className="text-left">
                        <div className="font-medium">App Settings</div>
                        <div className="text-sm text-muted-foreground">
                          Branding, email addresses, and config
                        </div>
                      </div>
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>

        {/* External API Keys Card */}
        <Collapsible open={isApiKeysOpen} onOpenChange={setIsApiKeysOpen}>
          <Card className="mb-6">
            <CollapsibleTrigger asChild>
              <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
                <CardTitle className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Key className="w-5 h-5" />
                    External API Keys
                  </div>
                  <ChevronDown className={`w-4 h-4 transition-transform ${isApiKeysOpen ? 'rotate-180' : ''}`} />
                </CardTitle>
                <CardDescription>
                  Manage API keys for Power Apps and external integrations
                </CardDescription>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent>
                <ApiKeyManagementCard isEmbedded />
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>

        {/* System Maintenance Card */}
        <Collapsible open={isSystemMaintenanceOpen} onOpenChange={setIsSystemMaintenanceOpen}>
          <Card className="mb-6">
            <CollapsibleTrigger asChild>
              <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
                <CardTitle className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database className="w-5 h-5" />
                    System Maintenance
                  </div>
                  <ChevronDown className={`w-4 h-4 transition-transform ${isSystemMaintenanceOpen ? 'rotate-180' : ''}`} />
                </CardTitle>
                <CardDescription>
                  S3 bucket maintenance and compliance history management
                </CardDescription>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent>
            <div className="space-y-6">
              {/* S3 Bucket Maintenance Section */}
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold mb-2">S3 Bucket Maintenance</h2>
                  <p className="text-xs text-muted-foreground mb-3">
                    Audit and cleanup operations for orphaned files in the S3 bucket
                  </p>
                </div>

                {/* Audit Progress */}
                {auditProgress && (
                  <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg dark:bg-blue-950 dark:border-blue-800">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span className="text-sm text-blue-700 dark:text-blue-300">{auditProgress}</span>
                  </div>
                )}

                {/* Audit Results */}
                {auditResults && (
                  <div className="p-4 border rounded-lg space-y-3">
                    <div className="flex items-center gap-2">
                      {auditResults.orphanCount > 0 ? (
                        <AlertTriangle className="w-5 h-5 text-yellow-500" />
                      ) : (
                        <CheckCircle className="w-5 h-5 text-green-500" />
                      )}
                      <h3 className="font-medium">Audit Results</h3>
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                      <div className="p-3 bg-gray-50 rounded dark:bg-gray-900">
                        <div className="font-medium text-gray-600 dark:text-gray-400">Total S3 Objects</div>
                        <div className="text-lg font-bold">{auditResults.totalS3Objects || 0}</div>
                      </div>
                      <div className="p-3 border rounded">
                        <div className="font-medium text-gray-600 dark:text-gray-400">Orphaned Files</div>
                        <div className="text-lg font-bold">
                          {auditResults.orphanCount || 0}
                        </div>
                      </div>
                      <div className="p-3 border rounded">
                        <div className="font-medium text-gray-600 dark:text-gray-400">Broken References</div>
                        <div className="text-lg font-bold">
                          {auditResults.brokenReferenceCount || 0}
                        </div>
                      </div>
                    </div>

                    {auditResults.executionTimeMs && (
                      <div className="text-xs text-muted-foreground">
                        Audit completed in {(auditResults.executionTimeMs / 1000).toFixed(2)} seconds
                      </div>
                    )}
                  </div>
                )}

                {/* S3 Action Buttons */}
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={() => auditS3Mutation.mutate(true)}
                    disabled={auditS3Mutation.isPending || cleanupS3Mutation.isPending}
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-2"
                    data-testid="button-audit-s3-dry-run"
                  >
                    <Play className="w-4 h-4" />
                    Run Audit (Dry Run)
                  </Button>

                  {auditResults && auditResults.orphanCount > 0 && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          disabled={auditS3Mutation.isPending || cleanupS3Mutation.isPending}
                          variant="destructive"
                          size="sm"
                          className="flex items-center gap-2"
                          data-testid="button-cleanup-s3"
                        >
                          <Trash className="w-4 h-4" />
                          Clean Up Orphaned Files ({auditResults.orphanCount})
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-red-500" />
                            Confirm S3 Cleanup
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            This will permanently delete <strong>{auditResults.orphanCount} orphaned files</strong> from the S3 bucket.
                            This action cannot be undone.
                            <br /><br />
                            Only files older than 24 hours without corresponding database records will be deleted.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => cleanupS3Mutation.mutate()}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Delete {auditResults.orphanCount} Files
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                  
                  <Button
                    onClick={() => setAuditResults(null)}
                    disabled={auditS3Mutation.isPending || cleanupS3Mutation.isPending || !auditResults}
                    variant="ghost"
                    size="sm"
                    className="flex items-center gap-2"
                    data-testid="button-clear-results"
                  >
                    Clear Results
                  </Button>
                </div>

                {/* S3 Info */}
                <div className="text-xs text-muted-foreground space-y-1 p-3 bg-muted/50 rounded-lg">
                  <p><strong>S3 Maintenance:</strong></p>
                  <p>• <strong>Dry Run:</strong> Analyzes S3 bucket and database references without making changes</p>
                  <p>• <strong>Cleanup:</strong> Permanently removes orphaned files older than 24 hours</p>
                  <p>• <strong>Safety:</strong> Only files without database records are considered for deletion</p>
                </div>
              </div>

              {/* Alert Detection Section */}
              <div className="space-y-4 pt-6 border-t">
                <div>
                  <h2 className="text-sm font-semibold mb-2">Fraud Detection</h2>
                  <p className="text-xs text-muted-foreground mb-3">
                    Manually trigger fraud detection analysis on all activities
                  </p>
                </div>

                {/* Alert Detection Progress */}
                {alertDetectionProgress && (
                  <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg dark:bg-blue-950 dark:border-blue-800">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span className="text-sm text-blue-700 dark:text-blue-300">{alertDetectionProgress}</span>
                  </div>
                )}

                {/* Alert Detection Results */}
                {alertDetectionResults && (
                  <div className="p-4 border rounded-lg space-y-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5 text-green-500" />
                      <h3 className="font-medium">Detection Results</h3>
                    </div>
                    
                    <div className="text-sm">
                      <p>{alertDetectionResults.message}</p>
                    </div>
                  </div>
                )}

                {/* Alert Detection Action Button */}
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={() => runAlertDetectionMutation.mutate()}
                    disabled={runAlertDetectionMutation.isPending}
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-2"
                    data-testid="button-run-alert-detection"
                  >
                    <Play className="w-4 h-4" />
                    Run Alert Detection
                  </Button>

                  {alertDetectionResults && (
                    <Button
                      onClick={() => setAlertDetectionResults(null)}
                      disabled={runAlertDetectionMutation.isPending}
                      variant="ghost"
                      size="sm"
                      className="flex items-center gap-2"
                      data-testid="button-clear-alert-results"
                    >
                      Clear Results
                    </Button>
                  )}
                </div>

                {/* Alert Recalculation Section */}
                <div className="space-y-4 pt-6 border-t">
                  <div>
                    <h2 className="text-sm font-semibold mb-2">Recalculate All Alerts</h2>
                    <p className="text-xs text-muted-foreground mb-3">
                      Regenerate all fraud alerts using current fraud detection rules
                    </p>
                  </div>

                  {/* Alert Recalculation Progress */}
                  {alertRecalcProgress && (
                    <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg dark:bg-blue-950 dark:border-blue-800">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span className="text-sm text-blue-700 dark:text-blue-300">{alertRecalcProgress}</span>
                    </div>
                  )}

                  {/* Alert Recalculation Results */}
                  {alertRecalcResults && (
                    <div className="p-4 border rounded-lg space-y-3">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-5 h-5 text-green-500" />
                        <h3 className="font-medium">Recalculation Results</h3>
                      </div>
                      
                      <div className="text-sm space-y-1">
                        <p>Successfully recalculated alerts for <strong>{alertRecalcResults.usersProcessed || 0}</strong> enrollees</p>
                        <p className="text-muted-foreground">All alerts have been regenerated using current fraud detection rules</p>
                      </div>
                    </div>
                  )}

                  {/* Alert Recalculation Action Button */}
                  <div className="flex flex-wrap gap-3">
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          disabled={recalculateAlertsMutation.isPending}
                          variant="outline"
                          size="sm"
                          className="flex items-center gap-2"
                          data-testid="button-recalculate-all-alerts"
                        >
                          <Database className="w-4 h-4" />
                          Recalculate All Alerts
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-orange-500" />
                            Recalculate All Fraud Alerts?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            This will regenerate <strong>all fraud alerts for all enrollees</strong> using the current fraud detection rules.
                            <br /><br />
                            <strong>Use this when:</strong>
                            <ul className="list-disc ml-4 mt-2 space-y-1">
                              <li>Fraud detection rules have been updated</li>
                              <li>You need to apply new alert thresholds retroactively</li>
                              <li>Alert data needs to be refreshed after system changes</li>
                            </ul>
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        
                        <div className="py-4">
                          <label htmlFor="months-back-admin" className="text-sm font-medium">
                            How many months back to recalculate?
                          </label>
                          <Select 
                            value={monthsBack.toString()} 
                            onValueChange={(value) => setMonthsBack(parseInt(value))}
                          >
                            <SelectTrigger id="months-back-admin" className="w-full mt-2">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="1">Current month only</SelectItem>
                              <SelectItem value="3">Last 3 months</SelectItem>
                              <SelectItem value="6">Last 6 months</SelectItem>
                              <SelectItem value={(() => {
                                const now = new Date();
                                return (now.getMonth() + 1).toString();
                              })()}>This Year (YTD)</SelectItem>
                              <SelectItem value="12">Last 12 months (1 year)</SelectItem>
                              <SelectItem value="24">Last 24 months (2 years)</SelectItem>
                              <SelectItem value="36">Last 36 months (3 years)</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground mt-2">
                            This process may take several minutes depending on the data volume.
                          </p>
                        </div>
                        
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => recalculateAlertsMutation.mutate(monthsBack)}
                            className="bg-orange-600 text-white hover:bg-orange-700"
                          >
                            Recalculate Alerts
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>

                    {alertRecalcResults && (
                      <Button
                        onClick={() => setAlertRecalcResults(null)}
                        disabled={recalculateAlertsMutation.isPending}
                        variant="ghost"
                        size="sm"
                        className="flex items-center gap-2"
                        data-testid="button-clear-recalc-results"
                      >
                        Clear Results
                      </Button>
                    )}
                  </div>
                </div>

                {/* Redetermination Review Recalculation Section */}
                <div className="space-y-4 pt-6 border-t">
                  <div>
                    <h2 className="text-sm font-semibold mb-2">Recalculate All Redetermination Reviews</h2>
                    <p className="text-xs text-muted-foreground mb-3">
                      Regenerate all redetermination reviews using current configuration and rules
                    </p>
                  </div>

                  {/* Redetermination Recalculation Action Button */}
                  <div className="flex flex-wrap gap-3">
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          disabled={recalculateRedeterminationsMutation.isPending}
                          variant="outline"
                          size="sm"
                          className="flex items-center gap-2"
                          data-testid="button-recalculate-redeterminations-admin"
                        >
                          <RotateCcw className="w-4 h-4" />
                          Recalculate All Reviews
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-orange-500" />
                            Recalculate Redetermination Reviews?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            This will regenerate <strong>all redetermination reviews for all enrollees</strong> based on their 6-month compliance history.
                            <br /><br />
                            <strong>Use this when:</strong>
                            <ul className="list-disc ml-4 mt-2 space-y-1">
                              <li>Redetermination state rules have been updated</li>
                              <li>Configuration thresholds have changed</li>
                              <li>Testing new workflow states</li>
                              <li>Review data needs to be refreshed after system changes</li>
                            </ul>
                            <br />
                            <strong className="text-orange-600">Warning:</strong> This process will create new review records for all enrollees.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => recalculateRedeterminationsMutation.mutate()}
                            disabled={recalculateRedeterminationsMutation.isPending}
                            className="bg-orange-600 text-white hover:bg-orange-700"
                          >
                            {recalculateRedeterminationsMutation.isPending ? (
                              <>
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                Recalculating...
                              </>
                            ) : (
                              "Recalculate Reviews"
                            )}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </div>
            </div>
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>

        {/* User Management Card */}
        <Collapsible open={isUserManagementOpen} onOpenChange={setIsUserManagementOpen}>
          <Card>
            <CollapsibleTrigger asChild>
              <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
                <CardTitle className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <UserPlus className="w-5 h-5" />
                    User Management
                  </div>
                  <ChevronDown className={`w-4 h-4 transition-transform ${isUserManagementOpen ? 'rotate-180' : ''}`} />
                </CardTitle>
                <CardDescription>
                  {isLoading ? 'Loading...' : `Showing ${filteredUsers.length} of ${totalUsers} users (Page ${page}/${totalPages})`}
                </CardDescription>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent>
            {/* Search and Filter Controls */}
            <div className="mb-6 space-y-4">
              {/* Search Input */}
              <div className="relative">
                <label htmlFor="user-search" className="sr-only">Search users by username, email, name, or location</label>
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" aria-hidden="true" />
                <Input
                  id="user-search"
                  placeholder="Search by username, email, name, or location..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                  aria-label="Search users"
                />
              </div>

              {/* Role and State Filters */}
              <div className="flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                  <label htmlFor="role-filter" className="text-sm font-medium text-muted-foreground">
                    Role:
                  </label>
                  <Select value={roleFilter} onValueChange={(value: UserRole | 'all') => setRoleFilter(value)}>
                    <SelectTrigger id="role-filter" className="w-40" data-testid="select-role-filter">
                      <SelectValue placeholder="All roles" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Roles</SelectItem>
                      <SelectItem value="enrollee">Enrollee</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="state_portal">State Portal</SelectItem>
                      <SelectItem value="case_worker">Case Worker</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="state-filter" className="text-sm font-medium text-muted-foreground">
                    State:
                  </label>
                  <Select value={stateFilter} onValueChange={setStateFilter}>
                    <SelectTrigger id="state-filter" className="w-40" data-testid="select-state-filter">
                      <SelectValue placeholder="All states" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All States</SelectItem>
                      <SelectItem value="AL">Alabama</SelectItem>
                      <SelectItem value="AK">Alaska</SelectItem>
                      <SelectItem value="AZ">Arizona</SelectItem>
                      <SelectItem value="AR">Arkansas</SelectItem>
                      <SelectItem value="CA">California</SelectItem>
                      <SelectItem value="CO">Colorado</SelectItem>
                      <SelectItem value="CT">Connecticut</SelectItem>
                      <SelectItem value="DE">Delaware</SelectItem>
                      <SelectItem value="DC">District of Columbia</SelectItem>
                      <SelectItem value="FL">Florida</SelectItem>
                      <SelectItem value="GA">Georgia</SelectItem>
                      <SelectItem value="HI">Hawaii</SelectItem>
                      <SelectItem value="ID">Idaho</SelectItem>
                      <SelectItem value="IL">Illinois</SelectItem>
                      <SelectItem value="IN">Indiana</SelectItem>
                      <SelectItem value="IA">Iowa</SelectItem>
                      <SelectItem value="KS">Kansas</SelectItem>
                      <SelectItem value="KY">Kentucky</SelectItem>
                      <SelectItem value="LA">Louisiana</SelectItem>
                      <SelectItem value="ME">Maine</SelectItem>
                      <SelectItem value="MD">Maryland</SelectItem>
                      <SelectItem value="MA">Massachusetts</SelectItem>
                      <SelectItem value="MI">Michigan</SelectItem>
                      <SelectItem value="MN">Minnesota</SelectItem>
                      <SelectItem value="MS">Mississippi</SelectItem>
                      <SelectItem value="MO">Missouri</SelectItem>
                      <SelectItem value="MT">Montana</SelectItem>
                      <SelectItem value="NE">Nebraska</SelectItem>
                      <SelectItem value="NV">Nevada</SelectItem>
                      <SelectItem value="NH">New Hampshire</SelectItem>
                      <SelectItem value="NJ">New Jersey</SelectItem>
                      <SelectItem value="NM">New Mexico</SelectItem>
                      <SelectItem value="NY">New York</SelectItem>
                      <SelectItem value="NC">North Carolina</SelectItem>
                      <SelectItem value="ND">North Dakota</SelectItem>
                      <SelectItem value="OH">Ohio</SelectItem>
                      <SelectItem value="OK">Oklahoma</SelectItem>
                      <SelectItem value="OR">Oregon</SelectItem>
                      <SelectItem value="PA">Pennsylvania</SelectItem>
                      <SelectItem value="RI">Rhode Island</SelectItem>
                      <SelectItem value="SC">South Carolina</SelectItem>
                      <SelectItem value="SD">South Dakota</SelectItem>
                      <SelectItem value="TN">Tennessee</SelectItem>
                      <SelectItem value="TX">Texas</SelectItem>
                      <SelectItem value="UT">Utah</SelectItem>
                      <SelectItem value="VT">Vermont</SelectItem>
                      <SelectItem value="VA">Virginia</SelectItem>
                      <SelectItem value="WA">Washington</SelectItem>
                      <SelectItem value="WV">West Virginia</SelectItem>
                      <SelectItem value="WI">Wisconsin</SelectItem>
                      <SelectItem value="WY">Wyoming</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                {(searchTerm || roleFilter !== 'all' || stateFilter !== 'all') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchTerm('');
                      setRoleFilter('all');
                      setStateFilter('all');
                    }}
                    className="text-muted-foreground hover:text-foreground"
                    data-testid="button-clear-filters"
                  >
                    Clear filters
                  </Button>
                )}
              </div>
            </div>
            {isLoading ? (
              <div className="space-y-4">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="flex items-center gap-4">
                      <Skeleton className="w-10 h-10 rounded-full" />
                      <div>
                        <Skeleton className="w-32 h-4 mb-2" />
                        <Skeleton className="w-24 h-3" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Skeleton className="w-20 h-8" />
                      <Skeleton className="w-24 h-8" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border rounded-lg overflow-hidden">
                {filteredUsers.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Search className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    {searchTerm && roleFilter !== 'all' ? (
                      <>
                        <p>No users found matching "{searchTerm}" with role "{roleFilter}"</p>
                        <p className="text-sm">Try adjusting your search terms or filters</p>
                      </>
                    ) : searchTerm ? (
                      <>
                        <p>No users found matching "{searchTerm}"</p>
                        <p className="text-sm">Try adjusting your search terms</p>
                      </>
                    ) : roleFilter !== 'all' ? (
                      <>
                        <p>No users found with role "{roleFilter}"</p>
                        <p className="text-sm">Try selecting a different role filter</p>
                      </>
                    ) : (
                      <>
                        <p>No users found</p>
                        <p className="text-sm">No users match the current filters</p>
                      </>
                    )}
                  </div>
                ) : (
                  <Table>
                    <caption className="sr-only">System users with administrative controls and role management</caption>
                    <TableHeader>
                      <TableRow>
                        <SortableTableHead field="firstName">Name</SortableTableHead>
                        <TableHead scope="col">Username</TableHead>
                        <SortableTableHead field="email">Email</SortableTableHead>
                        <TableHead scope="col">Location</TableHead>
                        <TableHead scope="col" className="w-32">Last Login</TableHead>
                        <TableHead scope="col" className="w-20">Status</TableHead>
                        <TableHead scope="col" className="w-48">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredUsers.map((userData: User) => (
                        <TableRow key={userData.id} className="group h-12">
                          <TableCell className="font-medium py-2">
                            <div className="flex items-center gap-2">
                              {userData.firstName} {userData.lastName}
                              {userData.isAdmin && (
                                <Badge variant="secondary" className="flex items-center gap-1">
                                  <Crown className="w-3 h-3" />
                                  Admin
                                </Badge>
                              )}
                              {!userData.emailVerified && (
                                <Badge variant="destructive" className="flex items-center gap-1">
                                  <Flag className="w-3 h-3" />
                                  Unverified
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-gray-600 dark:text-gray-300 py-2">
                            @{userData.username}
                          </TableCell>
                          <TableCell className="text-sm text-gray-600 dark:text-gray-300 py-2">
                            {userData.email || <span className="text-gray-400 italic">No email</span>}
                          </TableCell>
                          <TableCell className="text-sm text-gray-600 dark:text-gray-300 py-2">
                            {userData.city}, {userData.state}
                          </TableCell>
                          <TableCell className="text-sm py-2">
                            {lastLogins[userData.id] 
                              ? new Date(lastLogins[userData.id]).toLocaleDateString()
                              : 'Never'
                            }
                          </TableCell>
                          <TableCell className="py-2">
                            {userData.emailVerified ? (
                              <Badge variant="default" className="text-xs">Verified</Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">Pending</Badge>
                            )}
                          </TableCell>
                          <TableCell className="py-2">
                            <div className="flex items-center gap-1">
                              {!userData.emailVerified && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => resendVerificationMutation.mutate(userData.id)}
                                  disabled={resendVerificationMutation.isPending}
                                  title="Resend Verification Email"
                                  className="h-8 w-8 p-0"
                                  data-testid={`button-resend-verification-${userData.id}`}
                                >
                                  <Mail className="w-3 h-3" />
                                </Button>
                              )}
                              
                              <UserRoleManagement userData={userData} />
                              
                              {userData.email && (
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Send Password Reset Email"
                                      className="h-8 w-8 p-0"
                                      data-testid={`button-send-password-reset-${userData.id}`}
                                    >
                                      <Key className="w-3 h-3" />
                                    </Button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>Send Password Reset Email?</AlertDialogTitle>
                                      <AlertDialogDescription>
                                        This will send a password reset email to{" "}
                                        <strong>{userData.firstName} {userData.lastName}</strong> at{" "}
                                        <strong>{userData.email}</strong>.
                                        <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded text-blue-800 dark:bg-blue-950 dark:border-blue-800 dark:text-blue-200">
                                          The reset link will be valid for 1 hour.
                                        </div>
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                                      <AlertDialogAction
                                        onClick={() => sendPasswordResetMutation.mutate(userData.id)}
                                      >
                                        Send Reset Email
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              )}

                              <UserLoginHistoryDialog 
                                userId={userData.id} 
                                userName={`${userData.firstName} ${userData.lastName}`} 
                              />

                              {/* Only show dashboard link for enrollees */}
                              {(userData.userRole === 'enrollee' || !userData.userRole) && (
                                <a
                                  href={`/dashboard?viewAsUserId=${userData.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="View enrollee dashboard (opens in new tab)"
                                  className="text-muted-foreground hover:text-primary transition-colors"
                                  data-testid={`link-view-as-${userData.id}`}
                                >
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 w-8 p-0"
                                  >
                                    <LayoutDashboard className="w-4 h-4" />
                                  </Button>
                                </a>
                              )}

                              {userData.username !== "demo" && userData.id !== user?.id && (
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <DeleteButton
                                      onClick={() => {}}
                                      disabled={deleteUserMutation.isPending}
                                      title={!userData.emailVerified ? "Delete unverified user account" : "Delete user account"}
                                      className="h-8 w-8 hover:bg-red-50 dark:hover:bg-red-950"
                                    />
                                  </AlertDialogTrigger>
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>
                                        {!userData.emailVerified ? "Delete Unverified Account?" : "Are you absolutely sure?"}
                                      </AlertDialogTitle>
                                      <AlertDialogDescription>
                                        This action cannot be undone. This will permanently delete{" "}
                                        <strong>{userData.firstName} {userData.lastName}</strong>'s 
                                        {!userData.emailVerified ? " unverified " : " "}account
                                        and remove all their data from our servers.
                                        {!userData.emailVerified && (
                                          <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded text-yellow-800">
                                            <strong>Note:</strong> This user has not verified their email address and cannot access the system.
                                          </div>
                                        )}
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() => deleteUserMutation.mutate(userData.id)}
                                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                    >
                                      {!userData.emailVerified ? "Delete Unverified User" : "Delete User"}
                                    </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            )}
            
            {/* Pagination Controls */}
            {!isLoading && filteredUsers.length > 0 && (
              <div className="flex items-center justify-between px-2 py-4 border-t">
                <div className="text-sm text-muted-foreground">
                  Showing {Math.min((page - 1) * limit + 1, totalUsers)}-{Math.min(page * limit, totalUsers)} of {totalUsers} users
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={limit.toString()}
                    onValueChange={(value) => {
                      setLimit(Number(value));
                      setPage(1);
                    }}
                  >
                    <SelectTrigger className="w-32" data-testid="select-page-limit">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="50">50 / page</SelectItem>
                      <SelectItem value="100">100 / page</SelectItem>
                      <SelectItem value="250">250 / page</SelectItem>
                    </SelectContent>
                  </Select>
                  
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(page - 1)}
                    disabled={page <= 1}
                    data-testid="button-prev-page"
                  >
                    Previous
                  </Button>
                  
                  <span className="text-sm px-2" data-testid="text-page-info">
                    Page {page} of {totalPages}
                  </span>
                  
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(page + 1)}
                    disabled={page >= totalPages}
                    data-testid="button-next-page"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      </main>
    </div>
  );
}