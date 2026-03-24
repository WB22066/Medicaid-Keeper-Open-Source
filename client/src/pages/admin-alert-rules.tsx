import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import { ArrowLeft, Save, X, RotateCcw } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import type { AlertRule } from "@shared/schema";

export default function AdminAlertRules() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<AlertRule>>({});

  // System admins (userRole='admin') edit DEFAULT rules, state admins edit their state's rules
  const targetState = user?.userRole === 'admin' ? 'DEFAULT' : (user?.assignedState || user?.medicaidState || 'DEFAULT');

  const { data: rulesData, isLoading } = useQuery<AlertRule[]>({
    queryKey: ["/api/admin/alert-rules", targetState],
    queryFn: async () => {
      const response = await fetch(`/api/admin/alert-rules/${targetState}`);
      if (!response.ok) throw new Error("Failed to fetch alert rules");
      const data = await response.json();
      console.log('[ALERT-RULES] Response:', data);
      // Ensure we always return an array
      return Array.isArray(data) ? data : [];
    },
  });
  
  const rules = rulesData || [];

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<AlertRule> }) =>
      apiRequest("PATCH", `/api/admin/alert-rules/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/alert-rules", targetState] });
      setEditingId(null);
      toast({ title: "Success", description: "Rule updated successfully" });
    },
    onError: (error: any) => {
      // Rollback optimistic update on error
      queryClient.invalidateQueries({ queryKey: ["/api/admin/alert-rules", targetState] });
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", `/api/admin/alert-rules/${targetState}/reset`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/alert-rules", targetState] });
      toast({ title: "Success", description: "Rules reset to defaults successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handleEdit = (rule: AlertRule) => {
    setEditingId(rule.id);
    setFormData({
      ruleName: rule.ruleName,
      description: rule.description,
      thresholds: rule.thresholds,
      points: rule.points,
      active: rule.active,
    });
  };

  const handleUpdate = (id: string) => {
    updateMutation.mutate({ id, data: formData });
  };

  const handleCancel = () => {
    setEditingId(null);
    setFormData({});
  };

  const handleReset = () => {
    if (confirm("Are you sure you want to reset all alert rules to defaults? This will discard all your customizations.")) {
      resetMutation.mutate();
    }
  };

  // Helper to render threshold inputs based on rule code
  const renderThresholdInputs = (rule: AlertRule) => {
    const isEditing = editingId === rule.id;
    const thresholds = (isEditing ? formData.thresholds : rule.thresholds) as any;

    switch (rule.ruleCode) {
      case 'multiple_employers_excessive':
      case 'multiple_employers_warning':
        return (
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400">Employer Count:</span>
            {isEditing ? (
              <Input
                type="number"
                value={thresholds?.employerCount || 0}
                onChange={(e) => setFormData({
                  ...formData,
                  thresholds: { ...thresholds, employerCount: parseInt(e.target.value) }
                })}
                className="w-20"
                min="1"
              />
            ) : (
              <span className="font-medium">{thresholds?.employerCount}</span>
            )}
          </div>
        );
      
      case 'out_of_range_hours':
        return (
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400">Max Hours/Day:</span>
            {isEditing ? (
              <Input
                type="number"
                value={thresholds?.maxHoursPerDay || 24}
                onChange={(e) => setFormData({
                  ...formData,
                  thresholds: { ...thresholds, maxHoursPerDay: parseInt(e.target.value) }
                })}
                className="w-20"
                min="1"
              />
            ) : (
              <span className="font-medium">{thresholds?.maxHoursPerDay}</span>
            )}
          </div>
        );
      
      case 'suspicious_timing_late_month':
        return (
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600 dark:text-gray-400">Day of Month ≥:</span>
              {isEditing ? (
                <Input
                  type="number"
                  value={thresholds?.dayThreshold || 25}
                  onChange={(e) => setFormData({
                    ...formData,
                    thresholds: { ...thresholds, dayThreshold: parseInt(e.target.value) }
                  })}
                  className="w-20"
                  min="1"
                  max="31"
                />
              ) : (
                <span className="font-medium">{thresholds?.dayThreshold}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600 dark:text-gray-400">Min Activities:</span>
              {isEditing ? (
                <Input
                  type="number"
                  value={thresholds?.minActivities || 5}
                  onChange={(e) => setFormData({
                    ...formData,
                    thresholds: { ...thresholds, minActivities: parseInt(e.target.value) }
                  })}
                  className="w-20"
                  min="1"
                />
              ) : (
                <span className="font-medium">{thresholds?.minActivities}</span>
              )}
            </div>
          </div>
        );
      
      case 'suspicious_timing_same_weekday':
      case 'suspiciously_round_hours':
        return (
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400">Min Activities:</span>
            {isEditing ? (
              <Input
                type="number"
                value={thresholds?.minActivities || 5}
                onChange={(e) => setFormData({
                  ...formData,
                  thresholds: { ...thresholds, minActivities: parseInt(e.target.value) }
                })}
                className="w-20"
                min="1"
              />
            ) : (
              <span className="font-medium">{thresholds?.minActivities}</span>
            )}
          </div>
        );
      
      case 'overlapping_hours':
        return <span className="text-sm text-gray-500 dark:text-gray-400">Auto-detect</span>;
      
      default:
        return <span className="text-sm text-gray-500 dark:text-gray-400">N/A</span>;
    }
  };

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  // Group rules by type
  const activityRules = rules?.filter(r => r.ruleType === 'activity') || [];
  const monthlyRules = rules?.filter(r => r.ruleType === 'monthly') || [];

  return (
    <div className="container max-w-7xl mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <div className="flex items-center gap-4 mb-4">
            <Link href={user?.userRole === 'admin' ? '/admin' : '/state-dashboard'}>
              <Button variant="outline" className="flex items-center gap-2">
                <ArrowLeft className="h-4 w-4" />
                {user?.userRole === 'admin' ? 'Back to Admin Dashboard' : 'Back to State Dashboard'}
              </Button>
            </Link>
          </div>
          <h1 className="text-3xl font-bold">Alert Rules</h1>
          <p className="text-gray-600 dark:text-gray-300 mt-2">
            Configure alert rules for {targetState}
          </p>
        </div>
        <Button
          onClick={handleReset}
          variant="outline"
          className="flex items-center gap-2"
          disabled={resetMutation.isPending}
        >
          <RotateCcw className="h-4 w-4" />
          {resetMutation.isPending ? "Resetting..." : "Reset to Defaults"}
        </Button>
      </div>

      {/* Activity-level Rules */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Activity-Level Rules</CardTitle>
          <p className="text-sm text-muted-foreground">
            These rules flag individual activities with issues (0 points - informational only)
          </p>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {activityRules.map((rule) => (
              <div
                key={rule.id}
                className="p-3 border rounded-lg hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex-1">
                    <div className="font-medium">{rule.ruleName}</div>
                    <div className="text-sm text-muted-foreground">{rule.ruleCode}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={editingId === rule.id ? formData.active : rule.active}
                      onCheckedChange={(checked) => {
                        if (editingId === rule.id) {
                          setFormData({ ...formData, active: checked });
                        } else {
                          // Optimistic update
                          queryClient.setQueryData(["/api/admin/alert-rules", targetState], (old: AlertRule[] | undefined) => {
                            if (!old) return old;
                            return old.map(r => r.id === rule.id ? { ...r, active: checked } : r);
                          });
                          updateMutation.mutate({ id: rule.id, data: { active: checked } });
                        }
                      }}
                    />
                    <span className="text-sm w-16">
                      {(editingId === rule.id ? formData.active : rule.active) ? "Active" : "Inactive"}
                    </span>
                    {editingId === rule.id ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => handleUpdate(rule.id)}
                          disabled={updateMutation.isPending}
                        >
                          <Save className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={handleCancel}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleEdit(rule)}
                      >
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
                <div className="text-sm text-muted-foreground">
                  {editingId === rule.id ? (
                    <Textarea
                      value={formData.description || ''}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Description"
                      className="min-h-[60px]"
                      data-testid={`textarea-description-${rule.id}`}
                    />
                  ) : (
                    <p>{rule.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Monthly-level Rules */}
      <Card>
        <CardHeader>
          <CardTitle>Monthly-Level Rules</CardTitle>
          <p className="text-sm text-muted-foreground">
            These rules analyze patterns across all activities in a month and contribute points to alert score
          </p>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {monthlyRules.map((rule) => (
              <div
                key={rule.id}
                className="p-3 border rounded-lg hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-4 mb-2">
                  <div className="flex-1">
                    <div className="font-medium">{rule.ruleName}</div>
                    <div className="text-sm text-muted-foreground">{rule.ruleCode}</div>
                  </div>
                  <div className="flex items-center gap-4 flex-shrink-0">
                  <div className="min-w-[200px]">
                    {renderThresholdInputs(rule)}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-600 dark:text-gray-400 w-16">Points:</span>
                    {editingId === rule.id ? (
                      <Input
                        type="number"
                        value={formData.points || 0}
                        onChange={(e) => setFormData({ ...formData, points: parseInt(e.target.value) })}
                        className="w-20"
                        min="0"
                        max="100"
                      />
                    ) : (
                      <span className="font-medium w-20">{rule.points}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={editingId === rule.id ? formData.active : rule.active}
                      onCheckedChange={(checked) => {
                        if (editingId === rule.id) {
                          setFormData({ ...formData, active: checked });
                        } else {
                          updateMutation.mutate({ id: rule.id, data: { active: checked } });
                        }
                      }}
                      disabled={editingId === rule.id && editingId !== rule.id}
                    />
                    <span className="text-sm w-16">
                      {(editingId === rule.id ? formData.active : rule.active) ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {editingId === rule.id ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => handleUpdate(rule.id)}
                          disabled={updateMutation.isPending}
                        >
                          <Save className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={handleCancel}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleEdit(rule)}
                      >
                        Edit
                      </Button>
                    )}
                  </div>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground mt-2">
                  {editingId === rule.id ? (
                    <Textarea
                      value={formData.description || ''}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Description"
                      className="min-h-[60px]"
                      data-testid={`textarea-description-${rule.id}`}
                    />
                  ) : (
                    <p>{rule.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
