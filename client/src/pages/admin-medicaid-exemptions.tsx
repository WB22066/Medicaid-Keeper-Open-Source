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
import type { MedicaidExemption } from "@shared/schema";

export default function AdminMedicaidExemptions() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<MedicaidExemption>>({});

  // System admins (userRole='admin') edit DEFAULT exemptions, state admins edit their state's exemptions
  const targetState = user?.userRole === 'admin' ? 'DEFAULT' : (user?.assignedState || user?.medicaidState || 'DEFAULT');

  const { data: exemptionsData, isLoading } = useQuery<MedicaidExemption[]>({
    queryKey: ["/api/admin/medicaid-exemptions", targetState],
    queryFn: async () => {
      const response = await fetch(`/api/admin/medicaid-exemptions/${targetState}`);
      if (!response.ok) throw new Error("Failed to fetch medicaid exemptions");
      const data = await response.json();
      console.log('[MEDICAID-EXEMPTIONS] Response:', data);
      // Ensure we always return an array
      return Array.isArray(data) ? data : [];
    },
  });
  
  const exemptions = exemptionsData || [];

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<MedicaidExemption> }) =>
      apiRequest("PATCH", `/api/admin/medicaid-exemptions/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/medicaid-exemptions", targetState] });
      setEditingId(null);
      toast({ title: "Success", description: "Exemption updated successfully" });
    },
    onError: (error: any) => {
      // Rollback optimistic update on error
      queryClient.invalidateQueries({ queryKey: ["/api/admin/medicaid-exemptions", targetState] });
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", `/api/admin/medicaid-exemptions/${targetState}/reset`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/medicaid-exemptions", targetState] });
      toast({ title: "Success", description: "Exemptions reset to defaults successfully" });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handleEdit = (exemption: MedicaidExemption) => {
    setEditingId(exemption.id);
    setFormData({
      exemptionName: exemption.exemptionName,
      abbreviation: exemption.abbreviation,
      description: exemption.description,
      minDurationMonths: exemption.minDurationMonths,
      maxDurationMonths: exemption.maxDurationMonths,
      defaultDurationMonths: exemption.defaultDurationMonths,
      allowsPermanent: exemption.allowsPermanent,
      isRenewable: exemption.isRenewable,
      defaultAgeForExemption: exemption.defaultAgeForExemption,
      isActive: exemption.isActive,
      sortOrder: exemption.sortOrder,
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
    if (confirm("Are you sure you want to reset all Medicaid exemptions to defaults? This will discard all your customizations.")) {
      resetMutation.mutate();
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
          <h1 className="text-3xl font-bold">Medicaid Exemptions</h1>
          <p className="text-gray-600 dark:text-gray-300 mt-2">
            Manage Medicaid exemptions for {targetState}
          </p>
        </div>
        <Button
          onClick={handleReset}
          variant="outline"
          className="flex items-center gap-2"
          disabled={resetMutation.isPending || exemptions.length === 0}
          data-testid="button-reset-exemptions"
        >
          <RotateCcw className="h-4 w-4" />
          {resetMutation.isPending ? "Resetting..." : "Reset to Defaults"}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Exemptions</CardTitle>
          <p className="text-sm text-muted-foreground">
            Customize Medicaid exemptions for your state
          </p>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {exemptions.map((exemption) => (
              <div
                key={exemption.id}
                className="p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                data-testid={`exemption-row-${exemption.id}`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex-1">
                    <div className="font-medium text-lg">{exemption.exemptionName}</div>
                    {exemption.abbreviation && (
                      <div className="text-sm text-muted-foreground">Code: {exemption.abbreviation}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={editingId === exemption.id ? (formData.isActive ?? exemption.isActive) : exemption.isActive}
                      onCheckedChange={(checked) => {
                        if (editingId === exemption.id) {
                          setFormData({ ...formData, isActive: checked });
                        } else {
                          // Optimistic update
                          queryClient.setQueryData(["/api/admin/medicaid-exemptions", targetState], (old: MedicaidExemption[] | undefined) => {
                            if (!old) return old;
                            return old.map(e => e.id === exemption.id ? { ...e, isActive: checked } : e);
                          });
                          updateMutation.mutate({ id: exemption.id, data: { isActive: checked } });
                        }
                      }}
                    />
                    <span className="text-sm w-16">
                      {(editingId === exemption.id ? (formData.isActive ?? exemption.isActive) : exemption.isActive) ? "Active" : "Inactive"}
                    </span>
                    {editingId === exemption.id ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => handleUpdate(exemption.id)}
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
                        onClick={() => handleEdit(exemption)}
                      >
                        Edit
                      </Button>
                    )}
                  </div>
                </div>

                {/* Description */}
                <div className="mb-3">
                  <div className="text-sm text-muted-foreground font-medium mb-1">Description</div>
                  {editingId === exemption.id ? (
                    <Textarea
                      value={formData.description || ''}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Description"
                      className="min-h-[60px]"
                      data-testid={`textarea-description-${exemption.id}`}
                    />
                  ) : (
                    <p className="text-sm">{exemption.description || 'No description'}</p>
                  )}
                </div>

                {/* Duration Settings */}
                {editingId === exemption.id && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3 p-3 bg-muted rounded">
                    <div>
                      <label className="text-sm font-medium">Min Duration (months)</label>
                      <Input
                        type="number"
                        value={formData.minDurationMonths ?? ''}
                        onChange={(e) => setFormData({ ...formData, minDurationMonths: e.target.value ? parseInt(e.target.value) : undefined })}
                        className="mt-1"
                        min="0"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium">Max Duration (months)</label>
                      <Input
                        type="number"
                        value={formData.maxDurationMonths ?? ''}
                        onChange={(e) => setFormData({ ...formData, maxDurationMonths: e.target.value ? parseInt(e.target.value) : undefined })}
                        className="mt-1"
                        min="0"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium">Default Duration (months)</label>
                      <Input
                        type="number"
                        value={formData.defaultDurationMonths ?? ''}
                        onChange={(e) => setFormData({ ...formData, defaultDurationMonths: e.target.value ? parseInt(e.target.value) : undefined })}
                        className="mt-1"
                        min="0"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium">Age for Exemption</label>
                      <Input
                        type="number"
                        value={formData.defaultAgeForExemption ?? ''}
                        onChange={(e) => setFormData({ ...formData, defaultAgeForExemption: e.target.value ? parseInt(e.target.value) : undefined })}
                        className="mt-1"
                        min="0"
                      />
                    </div>
                  </div>
                )}

                {/* Flags */}
                {editingId === exemption.id && (
                  <div className="flex items-center gap-6 p-3 bg-muted rounded">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={formData.allowsPermanent ?? exemption.allowsPermanent}
                        onCheckedChange={(checked) => setFormData({ ...formData, allowsPermanent: checked })}
                      />
                      <span className="text-sm">Allows Permanent</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={formData.isRenewable ?? exemption.isRenewable}
                        onCheckedChange={(checked) => setFormData({ ...formData, isRenewable: checked })}
                      />
                      <span className="text-sm">Is Renewable</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {exemptions.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No exemptions found for {targetState}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
