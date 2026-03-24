import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Loader2, ClipboardList, RotateCcw, Plus, Edit2, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface RedeterminationSettingsCardProps {
  user: any;
}

export function RedeterminationSettingsCard({ user }: RedeterminationSettingsCardProps) {
  const { toast } = useToast();
  const targetState = user?.userRole === 'admin' ? 'DEFAULT' : (user?.assignedState || user?.medicaidState || 'DEFAULT');

  // Collapsible state
  const [isCollapsed, setIsCollapsed] = useState(true);

  // Redetermination config state
  const [editingRedetermination, setEditingRedetermination] = useState(false);
  const [redeterminationFormData, setRedeterminationFormData] = useState<any>({});

  // Redetermination states state
  const [editingState, setEditingState] = useState<any | null>(null);
  const [showAddStateDialog, setShowAddStateDialog] = useState(false);

  // Fetch redetermination config
  const { data: redeterminationConfig, isLoading: redeterminationConfigLoading } = useQuery({
    queryKey: ["/api/admin/redetermination-config", targetState],
    queryFn: () => fetch(`/api/admin/redetermination-config/${targetState}`).then(res => res.json()),
    enabled: !!user,
  });

  // Fetch redetermination states
  const { data: redeterminationStates, isLoading: statesLoading } = useQuery<any[]>({
    queryKey: ['/api/redetermination-states'],
    enabled: !!user,
  });

  // Update config mutation
  const updateRedeterminationMutation = useMutation({
    mutationFn: (data: any) =>
      apiRequest("PUT", `/api/admin/redetermination-config/${targetState}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/redetermination-config", targetState] });
      setEditingRedetermination(false);
      setRedeterminationFormData({});
      toast({ title: "Success", description: "Redetermination settings updated successfully" });
    },
    onError: (error: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/redetermination-config", targetState] });
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Reset config mutation
  const resetRedeterminationMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", `/api/admin/redetermination-config/${targetState}/reset`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/redetermination-config", targetState] });
      toast({ title: "Success", description: "Redetermination settings reset to defaults successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Recalculate reviews mutation
  const recalculateRedeterminationsMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/admin/trigger-redetermination-review", {}),
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Redetermination review process triggered successfully. Check the server logs for execution details.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to trigger redetermination review process",
        variant: "destructive",
      });
    },
  });

  // State form for editing
  const editStateForm = useForm({
    defaultValues: {
      code: '',
      label: '',
      description: '',
      slaDays: 0,
      alertDaysBefore: 0,
      color: '',
      icon: '',
      commentRequired: false,
      finalFlag: false,
    },
  });

  // Update state mutation
  const updateStateMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string, updates: any }) =>
      apiRequest("PUT", `/api/redetermination-states/${id}`, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/redetermination-states'] });
      setEditingState(null);
      toast({ title: "Success", description: "State updated successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Toggle state active mutation
  const toggleStateActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string, active: boolean }) =>
      apiRequest("PATCH", `/api/redetermination-states/${id}/toggle`, { active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/redetermination-states'] });
      toast({ title: "Success", description: "State status updated" });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Reset states mutation
  const resetStatesMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/redetermination-states/reset", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/redetermination-states'] });
      toast({ title: "Success", description: "States reset to defaults successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handleEditRedetermination = () => {
    setEditingRedetermination(true);
    setRedeterminationFormData({
      reviewFrequencyMonths: redeterminationConfig?.reviewFrequencyMonths || 6,
      minCompliantMonthsToApprove: redeterminationConfig?.minCompliantMonthsToApprove || 5,
      minCompliantMonthsToFlag: redeterminationConfig?.minCompliantMonthsToFlag || 2,
      verificationMonthsRequired: redeterminationConfig?.verificationMonthsRequired || 6,
    });
  };

  const handleSaveRedetermination = () => {
    if (redeterminationFormData.minCompliantMonthsToApprove < redeterminationFormData.minCompliantMonthsToFlag) {
      toast({
        title: "Validation Error",
        description: "Auto-approval threshold must be greater than or equal to flagging threshold",
        variant: "destructive"
      });
      return;
    }
    updateRedeterminationMutation.mutate(redeterminationFormData);
  };

  return (
    <Card className="h-fit">
      <CardHeader 
        className="cursor-pointer hover:bg-muted/50 transition-colors border-b select-none"
        onClick={() => setIsCollapsed(!isCollapsed)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5" />
              <CardTitle className="text-lg">Redetermination Settings</CardTitle>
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
              ({targetState === 'DEFAULT' ? 'Federal Defaults' : `${targetState} State Settings`})
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      {!isCollapsed && (
      <CardContent className="pt-6 space-y-6">
        <div className="p-4 bg-muted rounded-lg mb-4">
          <p className="text-sm text-muted-foreground">
            Configure automated 6-month eligibility reviews for Medicaid enrollees. These settings determine when enrollees are automatically approved for continued coverage versus flagged for manual review based on their compliance history.
          </p>
        </div>
        {redeterminationConfigLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : redeterminationConfig ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 border rounded-lg">
                <Label className="text-xs font-semibold mb-1 block">Review Frequency (months)</Label>
                {editingRedetermination ? (
                  <Input
                    type="number"
                    min="1"
                    max="12"
                    value={redeterminationFormData.reviewFrequencyMonths || 6}
                    onChange={(e) => setRedeterminationFormData({
                      ...redeterminationFormData,
                      reviewFrequencyMonths: parseInt(e.target.value)
                    })}
                    className="w-20"
                    data-testid="input-review-frequency"
                  />
                ) : (
                  <span className="text-2xl font-bold" data-testid="text-review-frequency">{redeterminationConfig.reviewFrequencyMonths}</span>
                )}
              </div>

              <div className="p-3 border rounded-lg">
                <Label className="text-xs font-semibold mb-1 block">Auto-Approval Threshold (months)</Label>
                {editingRedetermination ? (
                  <Input
                    type="number"
                    min="0"
                    max="12"
                    value={redeterminationFormData.minCompliantMonthsToApprove || 5}
                    onChange={(e) => setRedeterminationFormData({
                      ...redeterminationFormData,
                      minCompliantMonthsToApprove: parseInt(e.target.value)
                    })}
                    className="w-20"
                    data-testid="input-auto-approval-threshold"
                  />
                ) : (
                  <span className="text-2xl font-bold" data-testid="text-auto-approval-threshold">{redeterminationConfig.minCompliantMonthsToApprove}</span>
                )}
              </div>

              <div className="p-3 border rounded-lg">
                <Label className="text-xs font-semibold mb-1 block">Flagging Threshold (months)</Label>
                {editingRedetermination ? (
                  <Input
                    type="number"
                    min="0"
                    max="12"
                    value={redeterminationFormData.minCompliantMonthsToFlag || 2}
                    onChange={(e) => setRedeterminationFormData({
                      ...redeterminationFormData,
                      minCompliantMonthsToFlag: parseInt(e.target.value)
                    })}
                    className="w-20"
                    data-testid="input-flagging-threshold"
                  />
                ) : (
                  <span className="text-2xl font-bold" data-testid="text-flagging-threshold">{redeterminationConfig.minCompliantMonthsToFlag}</span>
                )}
              </div>

              <div className="p-3 border rounded-lg">
                <Label className="text-xs font-semibold mb-1 block">Verification Period (months)</Label>
                {editingRedetermination ? (
                  <Input
                    type="number"
                    min="1"
                    max="12"
                    value={redeterminationFormData.verificationMonthsRequired || 6}
                    onChange={(e) => setRedeterminationFormData({
                      ...redeterminationFormData,
                      verificationMonthsRequired: parseInt(e.target.value)
                    })}
                    className="w-20"
                    data-testid="input-verification-period"
                  />
                ) : (
                  <span className="text-2xl font-bold" data-testid="text-verification-period">{redeterminationConfig.verificationMonthsRequired}</span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {editingRedetermination ? (
                  <>
                    <Button onClick={handleSaveRedetermination} data-testid="button-save-settings">
                      Save Changes
                    </Button>
                    <Button variant="outline" onClick={() => setEditingRedetermination(false)} data-testid="button-cancel-edit">
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button onClick={handleEditRedetermination} variant="outline" data-testid="button-edit-settings">
                    <Edit2 className="h-4 w-4 mr-2" />
                    Edit Settings
                  </Button>
                )}

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" data-testid="button-reset-to-defaults">
                      <RotateCcw className="h-4 w-4 mr-2" />
                      Reset to Defaults
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Reset to Defaults?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will reset all redetermination settings to federal default values. This action cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => resetRedeterminationMutation.mutate()}>
                        Reset Settings
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>

              {redeterminationConfig.updatedAt && (
                <span className="text-xs text-muted-foreground" data-testid="text-last-updated">
                  Last updated: {new Date(redeterminationConfig.updatedAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No configuration found</p>
        )}

        {/* Redetermination States Configuration Section */}
        <div className="border-t pt-6">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <ClipboardList className="h-4 w-4" />
            Redetermination States Configuration
          </h3>
          <div className="p-4 bg-muted rounded-lg mb-4">
            <p className="text-sm text-muted-foreground">
              Manage the workflow states available for redetermination reviews. Configure state metadata including colors, icons, SLA timers, and comment requirements.
            </p>
          </div>

          <div className="mb-4 flex items-center gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="w-full md:w-auto" data-testid="button-recalculate-redeterminations">
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Recalculate All Redetermination Reviews
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="flex items-center gap-2">
                    Recalculate Redetermination Reviews?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    This will regenerate all redetermination reviews for all enrollees in your state using the current configuration settings.
                    <br /><br />
                    <strong>Use this when:</strong>
                    <ul className="list-disc ml-4 mt-2 space-y-1">
                      <li>Redetermination settings have been updated</li>
                      <li>You need to apply new thresholds retroactively</li>
                      <li>Review data needs to be refreshed</li>
                    </ul>
                    <br />
                    This process may take several minutes.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => recalculateRedeterminationsMutation.mutate()}
                    disabled={recalculateRedeterminationsMutation.isPending}
                    className="bg-blue-600 text-white hover:bg-blue-700"
                  >
                    {recalculateRedeterminationsMutation.isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Recalculating...
                      </>
                    ) : (
                      'Recalculate Reviews'
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="text-destructive" data-testid="button-reset-states">
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset to Defaults
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset All States to Defaults?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will delete all custom state configurations and restore the default system states. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => resetStatesMutation.mutate()} className="bg-destructive">
                    Reset All States
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <Button onClick={() => setShowAddStateDialog(true)} data-testid="button-add-state">
              <Plus className="h-4 w-4 mr-2" />
              Add State
            </Button>
          </div>

          {statesLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : !redeterminationStates || redeterminationStates.length === 0 ? (
            <div className="border rounded-lg p-4">
              <p className="text-sm text-muted-foreground">No states configured</p>
            </div>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>State</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Requirements</TableHead>
                    <TableHead>SLA Days</TableHead>
                    <TableHead>Color</TableHead>
                    <TableHead>Icon</TableHead>
                    <TableHead>Active</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {redeterminationStates
                    ?.sort((a: any, b: any) => a.sortOrder - b.sortOrder)
                    .map((state: any) => (
                      <TableRow key={state.id} className={!state.active ? "opacity-50 bg-muted/30" : ""}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold" data-testid={`text-state-label-${state.code}`}>{state.label}</span>
                            <span className="text-xs text-muted-foreground">{state.code}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className={`inline-block px-2 py-1 rounded text-xs ${state.medicaidState === 'DEFAULT' ? 'bg-gray-100 text-gray-700' : 'bg-blue-100 text-blue-700'}`}>
                            {state.medicaidState === 'DEFAULT' ? 'System' : `${state.medicaidState} Custom`}
                          </span>
                        </TableCell>
                        <TableCell>
                          {state.finalFlag && (
                            <span className="inline-block px-2 py-1 rounded text-xs bg-purple-100 text-purple-700">Final</span>
                          )}
                          {!state.finalFlag && (
                            <span className="text-xs text-muted-foreground">In-Progress</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {state.commentRequired ? (
                            <span className="text-xs">✓ Comment required</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">No requirements</span>
                          )}
                        </TableCell>
                        <TableCell data-testid={`text-sla-${state.code}`}>{state.slaDays || '-'}</TableCell>
                        <TableCell>
                          <span className="inline-block px-2 py-1 rounded text-xs" style={{ backgroundColor: `var(--${state.color})`, color: 'white' }}>
                            {state.color}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-xs" data-testid={`text-icon-${state.code}`}>{state.icon}</TableCell>
                        <TableCell>
                          <Switch
                            checked={state.active}
                            onCheckedChange={(checked) => toggleStateActiveMutation.mutate({ id: state.id, active: checked })}
                            data-testid={`switch-active-${state.code}`}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingState(state);
                                editStateForm.reset({
                                  code: state.code,
                                  label: state.label,
                                  description: state.description || '',
                                  slaDays: state.slaDays || 0,
                                  alertDaysBefore: state.alertDaysBefore || 0,
                                  color: state.color,
                                  icon: state.icon,
                                  commentRequired: state.commentRequired || false,
                                  finalFlag: state.finalFlag || false,
                                });
                              }}
                              data-testid={`button-edit-state-${state.code}`}
                            >
                              <Edit2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </CardContent>
      )}

      {/* Edit State Dialog */}
      <Dialog open={!!editingState} onOpenChange={(open) => !open && setEditingState(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit State: {editingState?.label}</DialogTitle>
            <DialogDescription>
              Customize workflow state properties for your state. System-controlled states cannot be edited.
            </DialogDescription>
          </DialogHeader>
          <Form {...editStateForm}>
            <form onSubmit={editStateForm.handleSubmit((data) => {
              updateStateMutation.mutate({ id: editingState.id, updates: data });
            })} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={editStateForm.control}
                  name="label"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Label</FormLabel>
                      <FormControl>
                        <Input {...field} data-testid="input-edit-state-label" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editStateForm.control}
                  name="slaDays"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>SLA Days</FormLabel>
                      <FormControl>
                        <Input type="number" {...field} onChange={(e) => field.onChange(parseInt(e.target.value))} data-testid="input-edit-state-sla" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={editStateForm.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Input {...field} data-testid="input-edit-state-description" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={editStateForm.control}
                  name="color"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Color</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="e.g., green, yellow, blue" data-testid="input-edit-state-color" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editStateForm.control}
                  name="icon"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Icon</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="e.g., check-circle, flag" data-testid="input-edit-state-icon" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={editStateForm.control}
                  name="commentRequired"
                  render={({ field }) => (
                    <FormItem className="flex items-center gap-2">
                      <FormLabel>Comment Required</FormLabel>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} data-testid="switch-edit-state-comment-required" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editStateForm.control}
                  name="finalFlag"
                  render={({ field }) => (
                    <FormItem className="flex items-center gap-2">
                      <FormLabel>Final State</FormLabel>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} data-testid="switch-edit-state-final" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingState(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateStateMutation.isPending} data-testid="button-save-state">
                  {updateStateMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
