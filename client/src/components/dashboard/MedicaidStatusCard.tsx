import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { User, Edit2, ChevronDown, ChevronRight, Save, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { UserWithEnrolleeData } from "@shared/schema";

interface MedicaidStatusCardProps {
  user: UserWithEnrolleeData | null;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  isEditing: boolean;
  onEditingChange: (editing: boolean) => void;
  medicaidState: string;
  onMedicaidStateChange: (state: string) => void;
  medicaidId: string;
  onMedicaidIdChange: (id: string) => void;
  medicaidStartDate: string;
  onMedicaidStartDateChange: (date: string) => void;
  medicaidEnrolledThroughDate: string;
  onMedicaidEnrolledThroughDateChange: (date: string) => void;
  formatDateWithoutTimezone: (date: string | Date | null | undefined, t: any) => string;
  US_STATES: { value: string; label: string }[];
  onSaveSuccess?: () => void;
}

export function MedicaidStatusCard({
  user,
  expanded,
  onExpandedChange,
  isEditing,
  onEditingChange,
  medicaidState,
  onMedicaidStateChange,
  medicaidId,
  onMedicaidIdChange,
  medicaidStartDate,
  onMedicaidStartDateChange,
  medicaidEnrolledThroughDate,
  onMedicaidEnrolledThroughDateChange,
  formatDateWithoutTimezone,
  US_STATES,
  onSaveSuccess,
}: MedicaidStatusCardProps) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const updateMedicaidAccountMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiRequest("PATCH", "/api/user/medicaid-account", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      toast({
        title: t("success"),
        description: t("medicaidInfoUpdated"),
      });
      onEditingChange(false);
      onSaveSuccess?.();
    },
    onError: (error: any) => {
      toast({
        title: t("error"),
        description: error?.message || t("failedToUpdateMedicaidInfo"),
        variant: "destructive",
      });
    },
  });

  const handleMedicaidAccountCancel = () => {
    onEditingChange(false);
  };

  const handleMedicaidAccountSave = async () => {
    updateMedicaidAccountMutation.mutate({
      medicaidState,
      medicaidId,
      medicaidStartDate,
      medicaidEnrolledThroughDate,
    });
  };

  return (
    <div className="mt-6 border-t pt-6">
      <Card className="bg-white border border-gray-200">
        <Collapsible open={expanded} onOpenChange={onExpandedChange}>
          <CollapsibleTrigger asChild>
            <div className="w-full cursor-pointer">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <User className="w-5 h-5 text-blue-600" aria-hidden="true" />
                    {t("medicaidAccount")}
                  </div>
                  <div className="flex items-center gap-2">
                    {!isEditing && expanded && !user?.id?.includes("view-as") && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditingChange(true);
                        }}
                        className="flex items-center gap-2"
                        data-testid="button-edit-medicaid"
                      >
                        <Edit2 className="w-4 h-4" />
                        {t("edit")}
                      </Button>
                    )}
                    {expanded ? (
                      <ChevronDown className="w-4 h-4 ml-2" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-4 h-4 ml-2" aria-hidden="true" />
                    )}
                  </div>
                </CardTitle>
                <CardDescription>
                  {t("viewEditMedicaidAccountInfo")}
                </CardDescription>
              </CardHeader>
            </div>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="medicaid-state" className="text-sm font-medium text-gray-700">
                    {t("medicaidState")}
                  </Label>
                  {isEditing ? (
                    <select 
                      value={medicaidState}
                      onChange={(e) => onMedicaidStateChange(e.target.value)}
                      data-testid="select-medicaid-state"
                      className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <option value="">{t("selectState")}</option>
                      {US_STATES.map((state) => (
                        <option key={state.value} value={state.value} data-testid={`option-medicaid-state-${state.value}`}>
                          {state.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="mt-1 p-2 bg-gray-50 rounded border min-h-[40px] flex items-center">
                      <span className="text-gray-900" data-testid="text-medicaid-state">
                        {user?.medicaidState ? US_STATES.find(s => s.value === user.medicaidState)?.label : user?.state ? US_STATES.find(s => s.value === user.state)?.label : t("notSpecified")}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <Label htmlFor="medicaid-id" className="text-sm font-medium text-gray-700">
                    {t("medicaidIdField")}
                  </Label>
                  {isEditing ? (
                    <Input
                      id="medicaid-id"
                      value={medicaidId}
                      onChange={(e) => onMedicaidIdChange(e.target.value)}
                      placeholder={t("enterMedicaidId")}
                      className="mt-1"
                      data-testid="input-medicaid-id"
                    />
                  ) : (
                    <div className="mt-1 p-2 bg-gray-50 rounded border min-h-[40px] flex items-center">
                      <span className="text-gray-900" data-testid="text-medicaid-id">
                        {user?.medicaidId || t("notSpecified")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Second row for date fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div>
                  <Label htmlFor="medicaid-start-date" className="text-sm font-medium text-gray-700">
                    {t("startDate")}
                  </Label>
                  {isEditing ? (
                    <Input
                      id="medicaid-start-date"
                      type="date"
                      value={medicaidStartDate}
                      onChange={(e) => onMedicaidStartDateChange(e.target.value)}
                      className="mt-1"
                      data-testid="input-medicaid-start-date"
                    />
                  ) : (
                    <div className="mt-1 p-2 bg-gray-50 rounded border min-h-[40px] flex items-center">
                      <span className="text-gray-900" data-testid="text-medicaid-start-date">
                        {formatDateWithoutTimezone(user?.medicaidStartDate, t)}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <Label htmlFor="medicaid-enrolled-through-date" className="text-sm font-medium text-gray-700">
                    {t("enrolledThroughDate")}
                  </Label>
                  {isEditing ? (
                    <div className="space-y-1">
                      <Input
                        id="medicaid-enrolled-through-date"
                        type="date"
                        value={medicaidEnrolledThroughDate}
                        onChange={(e) => onMedicaidEnrolledThroughDateChange(e.target.value)}
                        min={medicaidStartDate || undefined}
                        className="mt-1"
                        data-testid="input-medicaid-enrolled-through-date"
                      />
                      {medicaidStartDate && (
                        <p className="text-xs text-gray-500">
                          {t("mustBeAfterStartDate")} ({formatDateWithoutTimezone(medicaidStartDate, t)})
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-1 p-2 bg-gray-50 rounded border min-h-[40px] flex items-center">
                      <span className="text-gray-900" data-testid="text-medicaid-enrolled-through-date">
                        {formatDateWithoutTimezone(user?.medicaidEnrolledThroughDate, t)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {isEditing && (
                <div className="flex items-center justify-end gap-3 mt-6">
                  <Button
                    variant="outline"
                    onClick={handleMedicaidAccountCancel}
                    disabled={updateMedicaidAccountMutation.isPending}
                    className="flex items-center gap-2"
                    data-testid="button-cancel-medicaid"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    Cancel
                  </Button>
                  <Button
                    onClick={handleMedicaidAccountSave}
                    disabled={updateMedicaidAccountMutation.isPending}
                    className="flex items-center gap-2"
                    data-testid="button-save-medicaid"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    {updateMedicaidAccountMutation.isPending ? t("saving") : t("save")}
                  </Button>
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>
    </div>
  );
}
