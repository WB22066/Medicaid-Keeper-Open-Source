import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { format } from "date-fns";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ChevronDown, ChevronUp, Loader2, Plus, Save, User as UserIcon } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { queryClient } from "@/lib/queryClient";

export interface CaseWorker {
  id: string;
  userId: string;
  exemptionFilters: string[];
  invitationToken?: string | null;
  invitationStatus: 'pending' | 'accepted';
  invitedBy?: string | null;
  invitedAt?: string | null;
  isActive: boolean;
  lastLogin?: string | null;
  email?: string;
  firstName?: string;
  lastName?: string;
  role?: string;
  enrolleeCount?: number;
}

// Validation schema for invite case worker form
const inviteCaseWorkerSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address" }),
  firstName: z.string().min(1, { message: "First name is required" }),
  lastName: z.string().min(1, { message: "Last name is required" }),
  exemptionFilters: z.array(z.string()).min(1, { message: "Please select at least one exemption type" }),
});

type InviteCaseWorkerFormData = z.infer<typeof inviteCaseWorkerSchema>;

// Exemption Filters Popover Component
function ExemptionFiltersPopover({ caseWorker, exemptionTypes, onSave, getExemptionName, isPending }: {
  caseWorker: CaseWorker;
  exemptionTypes: any[];
  onSave: (filters: string[]) => void;
  getExemptionName: (id: string) => string;
  isPending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selectedFilters, setSelectedFilters] = useState<string[]>(caseWorker.exemptionFilters || []);

  // Reset selected filters when popover opens
  useEffect(() => {
    if (open) {
      setSelectedFilters(caseWorker.exemptionFilters || []);
    }
  }, [open, caseWorker.exemptionFilters]);

  const toggleFilter = (filterId: string) => {
    setSelectedFilters(prev =>
      prev.includes(filterId)
        ? prev.filter(id => id !== filterId)
        : [...prev, filterId]
    );
  };

  const handleSave = () => {
    onSave(selectedFilters);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          className="h-auto p-2 hover:bg-muted/50 w-full justify-start"
          data-testid={`button-view-filters-${caseWorker.userId}`}
        >
          {caseWorker.exemptionFilters.length === 0 ? (
            <span className="text-xs text-muted-foreground">All exemptions</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {caseWorker.exemptionFilters.map((filter, idx) => (
                <Badge key={idx} variant="outline" className="text-xs">
                  {getExemptionName(filter)}
                </Badge>
              ))}
            </div>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[500px] p-4" align="start">
        <div className="space-y-4">
          <div>
            <h4 className="font-semibold text-sm mb-2">Edit Exemption Filters</h4>
            <p className="text-xs text-muted-foreground">
              Select which exemption types {caseWorker.firstName} {caseWorker.lastName} can view
            </p>
          </div>
          <div className="max-h-[300px] overflow-y-auto border rounded-md p-3 bg-muted/30">
            <div className="grid grid-cols-2 gap-2">
              {exemptionTypes
                ?.filter((exemption: any) => exemption.isActive)
                .sort((a: any, b: any) => a.sortOrder - b.sortOrder)
                .map((exemption: any) => (
                  <div key={exemption.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`popover-exemption-${caseWorker.userId}-${exemption.id}`}
                      checked={selectedFilters.includes(exemption.id)}
                      onCheckedChange={() => toggleFilter(exemption.id)}
                      data-testid={`checkbox-exemption-${exemption.id}`}
                    />
                    <label
                      htmlFor={`popover-exemption-${caseWorker.userId}-${exemption.id}`}
                      className="text-sm cursor-pointer select-none flex-1"
                    >
                      {exemption.exemptionName}
                    </label>
                  </div>
                ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
              data-testid="button-cancel-filters"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={isPending}
              data-testid="button-save-filters"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-3 w-3 mr-1" />
                  Save
                </>
              )}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface CaseWorkerManagementCardProps {
  user: any;
  caseWorkers: CaseWorker[];
  caseWorkersLoading: boolean;
  medicaidExemptionTypes: any[];
  getExemptionName: (id: string) => string;
}

export function CaseWorkerManagementCard({
  user,
  caseWorkers,
  caseWorkersLoading,
  medicaidExemptionTypes,
  getExemptionName,
}: CaseWorkerManagementCardProps) {
  const { toast } = useToast();
  const [isCaseWorkerManagementCollapsed, setIsCaseWorkerManagementCollapsed] = useState(true);
  
  // Filter exemption types by user's state (assignedState for case workers, or state for enrollees)
  // For admins (no specific state), show all exemption types
  // Falls back to all exemption types if no state-specific ones exist
  const userState = user?.assignedState || user?.state;
  const stateSpecificExemptions = userState 
    ? medicaidExemptionTypes?.filter(
        (exemption: any) => exemption.state === userState || exemption.state === "Default"
      ) || []
    : medicaidExemptionTypes || [];
  // Use state-filtered list if available, otherwise fall back to all exemption types
  const stateFilteredExemptionTypes = stateSpecificExemptions.length > 0 
    ? stateSpecificExemptions 
    : (medicaidExemptionTypes || []);
  const [showInviteCaseWorkerDialog, setShowInviteCaseWorkerDialog] = useState(false);
  const [showRoleToggleConfirm, setShowRoleToggleConfirm] = useState(false);
  const [roleToggleCaseWorker, setRoleToggleCaseWorker] = useState<CaseWorker | null>(null);

  const inviteCaseWorkerForm = useForm<InviteCaseWorkerFormData>({
    resolver: zodResolver(inviteCaseWorkerSchema),
    defaultValues: {
      email: "",
      firstName: "",
      lastName: "",
      exemptionFilters: [],
    },
  });

  const inviteCaseWorkerMutation = useMutation({
    mutationFn: (data: InviteCaseWorkerFormData) =>
      apiRequest("POST", "/api/admin/case-workers/invite", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/case-workers"] });
      inviteCaseWorkerForm.reset();
      setShowInviteCaseWorkerDialog(false);
      toast({
        title: "Success",
        description: "Case worker invitation sent successfully. They will receive an email with setup instructions.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to send invitation",
        variant: "destructive",
      });
    },
  });

  const handleInviteCaseWorker = (data: InviteCaseWorkerFormData) => {
    inviteCaseWorkerMutation.mutate(data);
  };

  // Edit exemption filters mutation
  const editFiltersMutation = useMutation({
    mutationFn: ({ userId, filters }: { userId: string; filters: string[] }) =>
      apiRequest("PUT", `/api/admin/case-workers/${userId}/filters`, { exemptionFilters: filters }),
    onSuccess: (_, { userId, filters }) => {
      // Update cache directly without triggering refetch
      queryClient.setQueryData<CaseWorker[]>(["/api/admin/case-workers"], (old) => {
        if (!old) return old;
        return old.map(cw => 
          cw.userId === userId 
            ? { ...cw, exemptionFilters: filters }
            : cw
        );
      });
      // No toast notification - user gets immediate visual feedback from badge updates
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update filters",
        variant: "destructive",
      });
    },
  });

  // Toggle role mutation and handlers
  const toggleRoleMutation = useMutation({
    mutationFn: ({ userId, newRole }: { userId: string; newRole: string }) =>
      apiRequest("PUT", `/api/admin/case-workers/${userId}/role`, { newRole }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/case-workers"] });
      setShowRoleToggleConfirm(false);
      setRoleToggleCaseWorker(null);
      toast({
        title: "Success",
        description: "Role updated successfully",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update role",
        variant: "destructive",
      });
    },
  });

  const handleToggleRole = (caseWorker: CaseWorker) => {
    console.log('🔄 Toggle role clicked for:', caseWorker.email, 'current role:', caseWorker.role);
    setRoleToggleCaseWorker(caseWorker);
    setShowRoleToggleConfirm(true);
  };

  const confirmToggleRole = () => {
    if (roleToggleCaseWorker) {
      const newRole = roleToggleCaseWorker.role === 'case_worker' ? 'state_portal' : 'case_worker';
      console.log('✅ Confirming role toggle:', roleToggleCaseWorker.email, 'from', roleToggleCaseWorker.role, 'to', newRole);
      toggleRoleMutation.mutate({
        userId: roleToggleCaseWorker.userId,
        newRole,
      });
    }
  };

  // Toggle active status mutation
  const toggleActiveMutation = useMutation({
    mutationFn: ({ userId, isActive }: { userId: string; isActive: boolean }) =>
      apiRequest("PUT", `/api/admin/case-workers/${userId}/active`, { isActive }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/case-workers"] });
      toast({
        title: "Success",
        description: variables.isActive ? "Case worker account enabled" : "Case worker account disabled",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update status",
        variant: "destructive",
      });
    },
  });

  const handleToggleActive = (caseWorker: CaseWorker) => {
    const action = caseWorker.isActive ? "disable" : "enable";
    const confirmMessage = caseWorker.isActive
      ? `Are you sure you want to disable ${caseWorker.firstName} ${caseWorker.lastName}'s account? They will not be able to log in, but their data will be preserved.`
      : `Are you sure you want to enable ${caseWorker.firstName} ${caseWorker.lastName}'s account? They will be able to log in again.`;
    
    if (confirm(confirmMessage)) {
      toggleActiveMutation.mutate({
        userId: caseWorker.userId,
        isActive: !caseWorker.isActive,
      });
    }
  };

  if (user?.userRole === 'case_worker') {
    return null;
  }

  return (
    <>
      <Card className="h-fit">
        <CardHeader 
          className="cursor-pointer hover:bg-muted/50 transition-colors border-b select-none"
          onClick={() => setIsCaseWorkerManagementCollapsed(!isCaseWorkerManagementCollapsed)}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <UserIcon className="h-5 w-5" />
                <CardTitle className="text-lg">
                  Case Worker Management
                </CardTitle>
              </div>
              <div className="flex items-center gap-1 text-muted-foreground">
                <span className="text-xs">Click to {isCaseWorkerManagementCollapsed ? 'expand' : 'collapse'}</span>
                {isCaseWorkerManagementCollapsed ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronUp className="h-4 w-4" />
                )}
              </div>
            </div>
            <div className="text-right">
              <CardDescription className="text-sm">
                Manage case workers and their exemption-based enrollee access
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        {!isCaseWorkerManagementCollapsed && (
          <CardContent className="pt-6">
            <div className="flex justify-between items-center mb-4">
              <p className="text-sm text-muted-foreground">
                Case workers can view all enrollees in their assigned state. Exemption filters are used for categorization and reporting.
              </p>
              <Button 
                onClick={() => setShowInviteCaseWorkerDialog(true)}
                data-testid="button-invite-case-worker"
              >
                <Plus className="h-4 w-4 mr-2" />
                Invite Case Worker
              </Button>
            </div>

            {caseWorkersLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : caseWorkers.length === 0 ? (
              <div className="text-center py-8 border rounded-lg bg-muted/30">
                <UserIcon className="h-12 w-12 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm text-muted-foreground">No case workers have been invited yet.</p>
                <p className="text-xs text-muted-foreground mt-1">Click "Invite Case Worker" to get started.</p>
              </div>
            ) : (
              <div className="border rounded-lg">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Exemption Filters</TableHead>
                      <TableHead>Last Login</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {caseWorkers.map((cw) => (
                      <TableRow key={cw.id} data-testid={`row-case-worker-${cw.userId}`}>
                        <TableCell className="font-medium">
                          {cw.firstName} {cw.lastName}
                        </TableCell>
                        <TableCell>{cw.email}</TableCell>
                        <TableCell>
                          <Select 
                            value={cw.role} 
                            onValueChange={(newRole) => {
                              if (newRole !== cw.role) {
                                setRoleToggleCaseWorker(cw);
                                setShowRoleToggleConfirm(true);
                              }
                            }}
                            disabled={cw.invitationStatus === 'pending'}
                          >
                            <SelectTrigger className="w-[150px]" data-testid={`select-role-${cw.userId}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="case_worker">Case Worker</SelectItem>
                              <SelectItem value="state_portal">State Admin</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <ExemptionFiltersPopover
                            caseWorker={cw}
                            exemptionTypes={stateFilteredExemptionTypes}
                            onSave={(filters) => {
                              editFiltersMutation.mutate({
                                userId: cw.userId,
                                filters,
                              });
                            }}
                            getExemptionName={getExemptionName}
                            isPending={editFiltersMutation.isPending}
                          />
                        </TableCell>
                        <TableCell>
                          {cw.lastLogin ? (
                            <span className="text-xs">{format(new Date(cw.lastLogin), 'MMM d, yyyy h:mm a')}</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">Never</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={cw.isActive}
                              onCheckedChange={() => handleToggleActive(cw)}
                              disabled={cw.invitationStatus === 'pending'}
                              data-testid={`switch-active-${cw.userId}`}
                            />
                            <span className="text-sm">
                              {cw.invitationStatus === 'pending' ? 'Pending' : cw.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Invite Case Worker Dialog */}
      <Dialog 
        open={showInviteCaseWorkerDialog} 
        onOpenChange={(open) => {
          if (!open) {
            inviteCaseWorkerForm.reset();
          }
          setShowInviteCaseWorkerDialog(open);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Invite Case Worker</DialogTitle>
            <DialogDescription>
              Send an invitation to a new case worker. They'll receive an email with instructions to set up their account.
            </DialogDescription>
          </DialogHeader>

          <Form {...inviteCaseWorkerForm}>
            <form onSubmit={inviteCaseWorkerForm.handleSubmit(handleInviteCaseWorker)} className="space-y-4">
              {/* Email Field */}
              <FormField
                control={inviteCaseWorkerForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email Address</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="email"
                        placeholder="caseworker@example.com"
                        data-testid="input-case-worker-email"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* First Name Field */}
              <FormField
                control={inviteCaseWorkerForm.control}
                name="firstName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>First Name</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="John"
                        data-testid="input-case-worker-first-name"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Last Name Field */}
              <FormField
                control={inviteCaseWorkerForm.control}
                name="lastName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Last Name</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="Doe"
                        data-testid="input-case-worker-last-name"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Exemption Filters Field */}
              <FormField
                control={inviteCaseWorkerForm.control}
                name="exemptionFilters"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Exemption Types</FormLabel>
                    <FormDescription>
                      Select exemption types for this case worker. Case workers can view all enrollees in their state.
                    </FormDescription>
                    <div className="space-y-2 mt-2">
                      {stateFilteredExemptionTypes?.map((exemption: any) => (
                        <div key={exemption.id} className="flex items-center space-x-2">
                          <Checkbox
                            checked={field.value?.includes(exemption.id)}
                            onCheckedChange={(checked) => {
                              const newValue = checked
                                ? [...(field.value || []), exemption.id]
                                : (field.value || []).filter((id: string) => id !== exemption.id);
                              field.onChange(newValue);
                            }}
                            data-testid={`checkbox-exemption-${exemption.id}`}
                          />
                          <label className="text-sm font-normal cursor-pointer flex-1">
                            {exemption.exemptionName}
                          </label>
                        </div>
                      ))}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    inviteCaseWorkerForm.reset();
                    setShowInviteCaseWorkerDialog(false);
                  }}
                  disabled={inviteCaseWorkerMutation.isPending}
                  data-testid="button-cancel-invite"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={inviteCaseWorkerMutation.isPending}
                  data-testid="button-confirm-invite"
                >
                  {inviteCaseWorkerMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 mr-2" />
                      Send Invitation
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Role Toggle Confirmation Dialog */}
      <AlertDialog open={showRoleToggleConfirm} onOpenChange={setShowRoleToggleConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {roleToggleCaseWorker?.role === 'case_worker' ? 'Promote to State Admin?' : 'Demote to Case Worker?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {roleToggleCaseWorker?.role === 'case_worker' ? (
                <>
                  Are you sure you want to promote <strong>{roleToggleCaseWorker?.firstName} {roleToggleCaseWorker?.lastName}</strong> to State Admin?
                  <br /><br />
                  They will gain access to all state admin controls including:
                  <ul className="list-disc ml-6 mt-2">
                    <li>View all enrollees (not limited by exemption filters)</li>
                    <li>Manage fraud rules and alert settings</li>
                    <li>Access redetermination configuration</li>
                    <li>Invite and manage case workers</li>
                  </ul>
                  <br />
                  Their case manager record and exemption filters will be preserved for audit purposes.
                </>
              ) : (
                <>
                  Are you sure you want to demote <strong>{roleToggleCaseWorker?.firstName} {roleToggleCaseWorker?.lastName}</strong> to Case Worker?
                  <br /><br />
                  They will lose access to state admin controls and will only see enrollees matching their exemption filters.
                  <br /><br />
                  Their case manager record and exemption filters will be restored.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggleRoleMutation.isPending} data-testid="button-cancel-role-toggle">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmToggleRole}
              disabled={toggleRoleMutation.isPending}
              data-testid="button-confirm-role-toggle"
            >
              {toggleRoleMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                roleToggleCaseWorker?.role === 'case_worker' ? 'Promote' : 'Demote'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
