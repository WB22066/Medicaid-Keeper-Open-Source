import { useState, useMemo, useEffect } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest } from "@/lib/queryClient";
import { insertActivitySchema, type InsertActivity, type ActivityType } from "@shared/schema";

// Use the InsertActivity type from the schema for proper type alignment
import { Wrench, Briefcase, GraduationCap, Heart, Upload, X, Trash2, AlertTriangle, ChevronDown } from "lucide-react";
import { RecordingPlaybackLink } from "@/components/activity-list";
import { useLanguage } from "@/contexts/LanguageContext";

interface ActivityFormProps {
  onCancel?: () => void;
  activity?: any; // For editing existing activities
  readOnly?: boolean; // Force read-only mode
  enrolleeData?: any; // Enrollee data for validation (when caseworker views enrollee's activity)
}

export function ActivityForm({ onCancel, activity, readOnly = false, enrolleeData }: ActivityFormProps = {}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isOrgDetailsOpen, setIsOrgDetailsOpen] = useState(false);
  const [isVerificationOpen, setIsVerificationOpen] = useState(false);
  const { t } = useLanguage();

  // Check if activity is editable (web, sms, email, document_upload, case_manager_intake, voice sources are editable, unless readOnly is forced)
  const isEditable = !readOnly && (!activity || ['web', 'sms', 'email', 'document_upload', 'case_manager_intake', 'voice'].includes(activity.source));
  
  // Determine if user is a caseworker (admin or state_portal)
  const isCaseworker = user?.userRole === 'admin' || user?.userRole === 'state_portal';

  // Load existing attachments when editing
  const { data: existingAttachments = [], isLoading: attachmentsLoading } = useQuery<any[]>({
    queryKey: [`/api/activities/${activity?.id}/attachments`],
    enabled: !!activity?.id,
  });

  // Fetch alert rules for displaying alert names
  const { data: alertRules } = useQuery<{ [key: string]: { name: string; description: string } }>({
    queryKey: ['/api/alert-rules'],
    queryFn: async () => {
      const res = await fetch('/api/alert-rules');
      if (!res.ok) throw new Error('Failed to fetch alert rules');
      return res.json();
    }
  });

  const activityTypes: { value: ActivityType; label: string; icon: any }[] = [
    { value: "employment", label: t("employment"), icon: Briefcase },
    { value: "work-programs", label: t("workPrograms"), icon: Wrench },
    { value: "educational-programs", label: t("educationalPrograms"), icon: GraduationCap },
    { value: "community-service", label: t("communityService"), icon: Heart },
  ];

  // Helper function to safely convert a date to YYYY-MM-DD format
  const formatDateForInput = (date: any): string => {
    if (!date) return "";
    try {
      const dateObj = typeof date === 'string' ? new Date(date) : date;
      if (isNaN(dateObj.getTime())) return "";
      return dateObj.toISOString().split('T')[0];
    } catch {
      return "";
    }
  };

  // Prepare default values
  const getDefaultValues = () => {
    if (activity) {
      return {
        type: activity.type,
        description: activity.description,
        hours: activity.hours,
        activityStartDate: formatDateForInput(activity.activityStartDate),
        activityEndDate: formatDateForInput(activity.activityEndDate),
        organizationName: activity.organizationName || "",
        organizationType: activity.organizationType || "",
        organizationAddress: activity.organizationAddress || "",
        organizationPhone: activity.organizationPhone || "",
        recipientName: activity.recipientName || "",
        supervisorName: activity.supervisorName || "",
        supervisorPhone: activity.supervisorPhone || "",
        supervisorEmail: activity.supervisorEmail || "",
        positionTitle: activity.positionTitle || "",
        payRate: activity.payRate || "",
        enrolleeComments: activity.enrolleeComments || "",
        reviewComments: activity.reviewComments || "",
        verificationStatus: activity.verificationStatus || "",
        verificationDate: formatDateForInput(activity.verificationDate),
        verifiedBy: activity.verifiedBy || "",
      };
    }
    
    // Default empty form
    return {
      type: "employment" as const,
      description: "",
      hours: 1,
      activityStartDate: new Date().toISOString().split('T')[0],
      activityEndDate: "",
      organizationName: "",
      organizationType: "",
      organizationAddress: "",
      organizationPhone: "",
      recipientName: "",
      supervisorName: "",
      supervisorPhone: "",
      supervisorEmail: "",
      positionTitle: "",
      payRate: "",
      enrolleeComments: "",
      reviewComments: "",
      verificationStatus: "",
      verificationDate: "",
      verifiedBy: "",
    };
  };

  // Define form type with date strings for HTML input compatibility
  type ActivityFormData = Omit<InsertActivity, 'activityStartDate' | 'activityEndDate'> & {
    activityStartDate: string;
    activityEndDate: string;
  };

  const form = useForm<ActivityFormData>({
    resolver: zodResolver(insertActivitySchema),
    defaultValues: getDefaultValues(),
    mode: "onChange",
  });

  // Reset form when activity prop changes (fixes second activity auto-close issue)
  useEffect(() => {
    if (activity) {
      form.reset(getDefaultValues());
    } else {
      form.reset(getDefaultValues());
    }
  }, [activity?.id, form]);

  // Fetch user enrollment date for validation (only if enrolleeData is not provided)
  const { data: userData } = useQuery<{ medicaidStartDate?: string | Date | null; createdAt?: string | Date | null }>({
    queryKey: ['/api/user'],
    enabled: !!user?.id && !enrolleeData,
  });
  
  const enrollmentDate = useMemo(() => {
    // If enrolleeData is provided (caseworker viewing enrollee's activity), use enrollee's dates
    if (enrolleeData) {
      const date = enrolleeData.medicaidStartDate || enrolleeData.createdAt;
      return date ? new Date(date) : null;
    }
    
    // Otherwise use logged-in user's dates
    if (!userData) return null;
    const date = userData.medicaidStartDate || userData.createdAt;
    return date ? new Date(date) : null;
  }, [userData, enrolleeData]);

  // Watch the type field and dates for reactive updates
  const selectedType = form.watch("type");
  const startDate = form.watch("activityStartDate");
  const endDate = form.watch("activityEndDate");
  
  // Validate activity start date is not before enrollment date
  useEffect(() => {
    if (!enrollmentDate || !startDate) {
      // Clear any existing enrollment date error if no date to validate
      if (form.formState.errors.activityStartDate?.message?.includes('enrollment')) {
        form.clearErrors('activityStartDate');
      }
      return;
    }
    
    // Parse the start date from YYYY-MM-DD format
    const startParts = startDate.split('-');
    if (startParts.length === 3) {
      const startYear = parseInt(startParts[0], 10);
      const startMonth = parseInt(startParts[1], 10) - 1; // 0-indexed for JS Date
      const startDay = parseInt(startParts[2], 10);
      const activityDate = new Date(startYear, startMonth, startDay);
      
      // Normalize enrollment date to start of day
      const enrollmentDay = new Date(enrollmentDate.getFullYear(), enrollmentDate.getMonth(), enrollmentDate.getDate());
      
      if (activityDate < enrollmentDay) {
        const formatDate = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
        form.setError('activityStartDate', {
          type: 'manual',
          message: `Activity start date cannot be before enrollment date (${formatDate(enrollmentDate)})`,
        });
      } else {
        // Clear the error if date is valid
        if (form.formState.errors.activityStartDate?.message?.includes('enrollment')) {
          form.clearErrors('activityStartDate');
        }
      }
    }
  }, [startDate, enrollmentDate, form]);
  
  // Check if dates span multiple months
  const [showMultiMonthAlert, setShowMultiMonthAlert] = useState(false);
  
  useEffect(() => {
    // Clear alert if end date is empty (single-day activity is valid)
    if (!endDate || endDate === '') {
      setShowMultiMonthAlert(false);
      if (form.formState.errors.activityEndDate?.message?.includes('same month')) {
        form.clearErrors('activityEndDate');
      }
      return;
    }
    
    if (startDate && endDate) {
      // Parse dates directly from YYYY-MM-DD string to avoid timezone issues
      const startParts = startDate.split('-');
      const endParts = endDate.split('-');
      
      if (startParts.length === 3 && endParts.length === 3) {
        const startYear = parseInt(startParts[0], 10);
        const startMonth = parseInt(startParts[1], 10);
        const endYear = parseInt(endParts[0], 10);
        const endMonth = parseInt(endParts[1], 10);
        
        if (startYear !== endYear || startMonth !== endMonth) {
          setShowMultiMonthAlert(true);
          form.setError('activityEndDate', {
            type: 'manual',
            message: 'Activities must be within the same month'
          });
        } else {
          setShowMultiMonthAlert(false);
          if (form.formState.errors.activityEndDate?.message?.includes('same month')) {
            form.clearErrors('activityEndDate');
          }
        }
      }
    }
  }, [startDate, endDate, form]);

  // Delete activity mutation
  const deleteActivityMutation = useMutation({
    mutationFn: async (activityId: string) => {
      const response = await fetch(`/api/activities/${activityId}`, {
        method: "DELETE",
        credentials: "include",
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`${response.status}: ${errorText}`);
      }
      
      // Delete endpoints typically return 204 No Content, so don't try to parse JSON
      return { success: true };
    },
    onSuccess: () => {
      // Close the modal first to trigger parent restoration before query invalidations cause re-renders
      onCancel?.();
      
      // Then invalidate queries in a microtask to avoid racing with restoration
      Promise.resolve().then(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/activities"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/activity-alerts"] });
        // Invalidate enrollee alerts and activities to refresh both tabs after activity deletion
        queryClient.invalidateQueries({ queryKey: ["/api/enrollee-alerts"] });
        queryClient.invalidateQueries({ queryKey: ["/api/enrollee-activities"] });
        // Invalidate compliance timeline to refresh hours in header
        queryClient.invalidateQueries({ 
          predicate: (query) => {
            const key = query.queryKey;
            return Array.isArray(key) && typeof key[0] === 'string' && key[0].startsWith('/api/dashboard/compliance-timeline');
          }
        });
      });
      
      toast({
        title: t("success"),
        description: "Activity deleted successfully!",
        duration: 5000,
      });
    },
    onError: (error: any) => {
      toast({
        title: t("unableToDeleteActivity"),
        description: error.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const createActivityMutation = useMutation({
    mutationFn: async (data: ActivityFormData) => {
      const formData = new FormData();
      
      // Add activity data to FormData with proper date handling
      Object.entries(data).forEach(([key, value]) => {
        if (value !== null && value !== undefined) {
          // Only append activityEndDate if it's truthy (not empty string)
          if (key === 'activityEndDate' && (!value || value === '')) {
            return; // Skip empty end dates
          }
          // Handle date fields - convert Date objects or date strings to YYYY-MM-DD format
          if (key === 'activityStartDate' || key === 'activityEndDate') {
            if (value instanceof Date) {
              // Convert Date object to YYYY-MM-DD string
              formData.append(key, value.toISOString().split('T')[0]);
            } else if (typeof value === 'string') {
              // If it's already a string, extract just the date part if it's an ISO string
              const dateOnly = value.includes('T') ? value.split('T')[0] : value;
              formData.append(key, dateOnly);
            }
          } else {
            formData.append(key, value.toString());
          }
        }
      });
      
      // Add files if selected
      selectedFiles.forEach((file) => {
        formData.append('files', file);
      });
      
      // Use PATCH for editing, POST for creating
      const url = activity ? `/api/activities/${activity.id}` : "/api/activities";
      const method = activity ? "PATCH" : "POST";
      
      const response = await fetch(url, {
        method: method,
        body: formData,
        credentials: "include",
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`${response.status}: ${errorText}`);
      }
      
      return response.json();
    },
    onSuccess: async (newActivity) => {
      // Show success toast
      toast({
        title: t("success"),
        description: activity ? "Activity updated successfully!" : "Activity logged successfully!",
      });
      
      // Close modal after successful save (both add and edit modes)
      onCancel?.();
      
      // Clear the selected files since they've been uploaded  
      setSelectedFiles([]);
      
      // Then invalidate queries in a microtask to avoid racing with modal closure
      Promise.resolve().then(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/activities"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/activity-alerts"] });
        // Invalidate enrollee alerts and activities to refresh both tabs
        queryClient.invalidateQueries({ queryKey: ["/api/enrollee-alerts"] });
        queryClient.invalidateQueries({ queryKey: ["/api/enrollee-activities"] });
        // Invalidate compliance timeline to refresh hours in header
        queryClient.invalidateQueries({ 
          predicate: (query) => {
            const key = query.queryKey;
            return Array.isArray(key) && typeof key[0] === 'string' && key[0].startsWith('/api/dashboard/compliance-timeline');
          }
        });
        if (activity?.id) {
          queryClient.invalidateQueries({ queryKey: [`/api/activities/${activity.id}/attachments`] });
        }
        if (newActivity?.id) {
          queryClient.invalidateQueries({ queryKey: [`/api/activities/${newActivity.id}/attachments`] });
        }
      });
    },
    onError: (error: any) => {
      // Parse JSON error response if available
      let errorData = error;
      if (typeof error.message === 'string' && error.message.includes('{')) {
        try {
          const jsonMatch = error.message.match(/\{.*\}/);
          if (jsonMatch) {
            errorData = JSON.parse(jsonMatch[0]);
          }
        } catch (e) {
          // If parsing fails, use original error
        }
      }
      
      // Handle field-specific errors
      if (errorData.fieldErrors) {
        Object.entries(errorData.fieldErrors).forEach(([field, message]) => {
          form.setError(field as any, {
            type: "manual",
            message: message as string,
          });
        });
      }
      
      // Check for multi-month activity error and provide clearer message
      const errorMessage = errorData.message || error.message || "";
      let friendlyMessage = errorMessage;
      
      if (errorMessage.includes('same month') || errorMessage.includes('same year')) {
        friendlyMessage = "Activities cannot span multiple months. Please split multi-month activities into separate entries (one for each month) or adjust the end date to stay within the same month as the start date.";
      }
      
      toast({
        title: t("unableToSaveActivity"),
        description: friendlyMessage || "Please check your information and try again.",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: ActivityFormData) => {
    createActivityMutation.mutate(data as any);
  };

  const clearForm = () => {
    form.reset({
      type: "employment" as const,
      description: "",
      hours: 1,
      activityStartDate: new Date().toISOString().split('T')[0],
      activityEndDate: "", // Optional end date
    });
    setSelectedFiles([]);
  };

  const handleCancel = () => {
    clearForm();
    onCancel?.();
  };

  const handleDelete = () => {
    if (activity && confirm("Are you sure you want to delete this activity? This action cannot be undone.")) {
      deleteActivityMutation.mutate(activity.id);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    
    // Check each file size (5MB limit)
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: t("fileTooLarge"),
          description: `File "${file.name}" is too large. Please select files smaller than 5MB`,
          variant: "destructive",
        });
        return;
      }
    }
    
    setSelectedFiles(prev => [...prev, ...files]);
    // Clear the input so the same files can be selected again
    event.target.value = '';
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const removeExistingAttachment = async (attachmentId: string) => {
    try {
      const response = await fetch(`/api/attachments/${attachmentId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      
      if (response.ok) {
        queryClient.invalidateQueries({ queryKey: [`/api/activities/${activity?.id}/attachments`] });
        toast({
          title: t("fileRemoved"),
          description: t("attachmentDeletedSuccessfully"),
        });
      } else {
        throw new Error('Failed to delete attachment');
      }
    } catch (error) {
      toast({
        title: t("error"),
        description: t("failedToDeleteAttachment"),
        variant: "destructive",
      });
    }
  };

  const handleAttachmentClick = async (attachment: any) => {
    try {
      const response = await fetch(`/api/activity-attachments/${attachment.id}/download`, {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Accept': 'application/json'
        }
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Download failed: ${response.status} ${errorText}`);
      }

      const data = await response.json();
      
      if (data.downloadUrl) {
        // Check if it's an image and show in modal/new tab for images
        const isImage = attachment.fileType?.startsWith('image/');
        
        if (isImage) {
          // For images, open in new tab to view
          window.open(data.downloadUrl, '_blank');
        } else {
          // For other files, force download
          const link = document.createElement('a');
          link.href = data.downloadUrl;
          link.download = data.fileName || attachment.originalName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      } else {
        throw new Error('No download URL provided');
      }
    } catch (error) {
      toast({
        title: t("downloadFailed"),
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: "destructive",
      });
    }
  };

  return (
    <Card className="mb-6" id="activity-form">
      <CardContent className="p-3 sm:p-6">
        <form onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit(onSubmit)(e);
        }} className="space-y-4">
          
          {/* Alert Banner - TEMPORARILY DISABLED per user request */}
          {/* {activity && activity.alertFlagDetails && activity.alertFlagDetails.length > 0 && (
            <div className="border-l-4 border-gray-900 p-4 mb-4 bg-gray-50" role="alert">
              <div className="flex items-start">
                <AlertTriangle className="w-5 h-5 text-gray-900 mt-0.5 mr-3 flex-shrink-0" aria-hidden="true" />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-gray-900 mb-3">
                    Activity Issues Found
                  </h3>
                  <div className="space-y-2 mb-3">
                    {activity.alertFlagDetails.map((flag: any, index: number) => {
                      const flagLabel = alertRules && alertRules[flag.type] 
                        ? alertRules[flag.type].name
                        : flag.type.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
                      
                      return (
                        <div key={index} className="text-sm text-gray-800">
                          <strong>{flagLabel}:</strong> {flag.details}
                        </div>
                      );
                    })}
                  </div>
                  <div className="bg-white rounded p-3 border border-gray-300">
                    <p className="text-xs text-gray-700">Review the activity details and dates carefully</p>
                  </div>
                </div>
              </div>
            </div>
          )} */}

          {/* Multi-Month Alert Banner */}
          {showMultiMonthAlert && (
            <div className="border-l-4 border-red-600 p-4 mb-4 bg-red-50" role="alert">
              <div className="flex items-start">
                <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 mr-3 flex-shrink-0" aria-hidden="true" />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-red-800 mb-2">
                    Activities Cannot Span Multiple Months
                  </h3>
                  <p className="text-sm text-red-700 mb-3">
                    Your start date and end date are in different months. Activities must be within the same month for accurate monthly tracking.
                  </p>
                  <div className="bg-white rounded p-3 border border-red-200">
                    <p className="text-xs font-semibold text-red-900 mb-2">Fix this by:</p>
                    <ul className="text-xs text-red-800 space-y-1 list-disc list-inside">
                      <li>Adjust the end date to stay within the same month as the start date</li>
                      <li>OR remove the end date to create a single-day activity</li>
                      <li>OR create separate activities for each month (one for {startDate && new Date(startDate).toLocaleDateString('en-US', { month: 'long' })}, another for {endDate && new Date(endDate).toLocaleDateString('en-US', { month: 'long' })})</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Activity Type and Organization - Side by Side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <Label htmlFor="type" className="block text-sm font-medium text-gray-700 mb-2">{t("activityType")}</Label>
              <select
                id="type"
                {...form.register("type")}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!isEditable}
                data-testid="select-type"
                required
                aria-required="true"
                aria-describedby={form.formState.errors.type ? "type-error" : undefined}
                aria-invalid={form.formState.errors.type ? "true" : "false"}
              >
                {activityTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
              {form.formState.errors.type && (
                <p id="type-error" className="text-sm text-destructive mt-1" role="alert">{form.formState.errors.type.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="organizationName" className="block text-sm font-medium text-gray-700 mb-2">
                Organization (Optional)
              </Label>
              <Input
                id="organizationName"
                {...form.register("organizationName")}
                placeholder="Enter organization name"
                className="w-full"
                data-testid="input-organizationName"
                readOnly={!isEditable}
              />
              {form.formState.errors.organizationName && (
                <p className="text-sm text-destructive mt-1">{form.formState.errors.organizationName.message}</p>
              )}
            </div>
          </div>

          {/* Activity Details */}
          <fieldset className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <legend className="sr-only">Activity Date and Duration</legend>
            <div>
              <Label htmlFor="activityStartDate" className="block text-sm font-medium text-gray-700 mb-2">Start Date</Label>
              <Input
                id="activityStartDate"
                type="date"
                {...form.register("activityStartDate")}
                className="w-full"
                data-testid="input-activityStartDate"
                readOnly={!isEditable}
                required
                aria-required="true"
                aria-describedby={form.formState.errors.activityStartDate ? "activityStartDate-error" : undefined}
                aria-invalid={form.formState.errors.activityStartDate ? "true" : "false"}
              />
              {form.formState.errors.activityStartDate && (
                <p id="activityStartDate-error" className="text-sm text-destructive mt-1" role="alert">{form.formState.errors.activityStartDate.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="activityEndDate" className="block text-sm font-medium text-gray-700 mb-2">End Date (Optional)</Label>
              <Input
                id="activityEndDate"
                type="date"
                {...form.register("activityEndDate")}
                className="w-full"
                data-testid="input-activityEndDate"
                readOnly={!isEditable}
                aria-describedby={form.formState.errors.activityEndDate ? "activityEndDate-error" : undefined}
                aria-invalid={form.formState.errors.activityEndDate ? "true" : "false"}
              />
              {form.formState.errors.activityEndDate && (
                <p id="activityEndDate-error" className="text-sm text-destructive mt-1" role="alert">{form.formState.errors.activityEndDate.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="recipientName" className="block text-sm font-medium text-gray-700 mb-2">Recipient Name</Label>
              <Input
                id="recipientName"
                type="text"
                {...form.register("recipientName")}
                placeholder="Name on document"
                className="w-full"
                data-testid="input-recipientName"
                readOnly={!isEditable}
              />
              {form.formState.errors.recipientName && (
                <p className="text-sm text-destructive mt-1">{form.formState.errors.recipientName.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="hours" className="block text-sm font-medium text-gray-700 mb-2">{t("hours")}</Label>
              <Input
                id="hours"
                type="number"
                step="0.01"
                min="0.01"
                max="500"
                placeholder="2.5"
                {...form.register("hours", { valueAsNumber: true })}
                className="w-full"
                readOnly={!isEditable}
                required
                aria-required="true"
                aria-describedby={form.formState.errors.hours ? "hours-error" : undefined}
                aria-invalid={form.formState.errors.hours ? "true" : "false"}
              />
              {form.formState.errors.hours && (
                <p id="hours-error" className="text-sm text-destructive mt-1" role="alert">{form.formState.errors.hours.message}</p>
              )}
            </div>
          </fieldset>

          <div>
            <Label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-2">{t("description")}</Label>
            <Textarea
              id="description"
              placeholder={t("describeActivity")}
              {...form.register("description")}
              className="w-full resize-none"
              rows={3}
              readOnly={!isEditable}
              required
              aria-required="true"
              aria-describedby={form.formState.errors.description ? "description-error" : undefined}
              aria-invalid={form.formState.errors.description ? "true" : "false"}
            />
            {form.formState.errors.description && (
              <p id="description-error" className="text-sm text-destructive mt-1" role="alert">{form.formState.errors.description.message}</p>
            )}
            {activity?.recordingS3Key && (
              <div className="mt-2 p-3 bg-gray-50 rounded-lg border">
                <p className="text-sm font-medium text-gray-700 mb-1">🎙️ Voice Recording</p>
                <RecordingPlaybackLink recordingUrl={`s3://${activity.recordingS3Key}`} />
              </div>
            )}
          </div>

          {/* Organization Details - Switch Toggle */}
          <div className="flex items-center gap-2 py-2">
            <Switch
              id="org-details-toggle"
              checked={isOrgDetailsOpen}
              onCheckedChange={setIsOrgDetailsOpen}
              data-testid="switch-org-details"
            />
            <Label htmlFor="org-details-toggle" className="text-sm font-medium cursor-pointer">
              Organization Details
            </Label>
          </div>

          <Collapsible open={isOrgDetailsOpen} onOpenChange={setIsOrgDetailsOpen}>
            <CollapsibleContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="organizationType">Organization Type</Label>
                  <select
                    id="organizationType"
                    {...form.register("organizationType")}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!isEditable}
                    data-testid="select-organizationType"
                  >
                    <option value="">Select type</option>
                    <option value="Business">Business</option>
                    <option value="Nonprofit">Nonprofit</option>
                    <option value="Government">Government</option>
                    <option value="School">School</option>
                  </select>
                </div>
                
                <div>
                  <Label htmlFor="organizationPhone">Organization Phone</Label>
                  <Input
                    id="organizationPhone"
                    {...form.register("organizationPhone")}
                    placeholder="(555) 123-4567"
                    readOnly={!isEditable}
                    data-testid="input-organizationPhone"
                    type="tel"
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="organizationAddress">Organization Address</Label>
                <Input
                  id="organizationAddress"
                  {...form.register("organizationAddress")}
                  placeholder="123 Main St, City, State ZIP"
                  readOnly={!isEditable}
                  data-testid="input-organizationAddress"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="supervisorName">Supervisor/Contact Name</Label>
                  <Input
                    id="supervisorName"
                    {...form.register("supervisorName")}
                    placeholder="John Smith"
                    readOnly={!isEditable}
                    data-testid="input-supervisorName"
                  />
                </div>
                
                <div>
                  <Label htmlFor="supervisorPhone">Supervisor Phone</Label>
                  <Input
                    id="supervisorPhone"
                    {...form.register("supervisorPhone")}
                    placeholder="(555) 987-6543"
                    readOnly={!isEditable}
                    data-testid="input-supervisorPhone"
                    type="tel"
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="supervisorEmail">Supervisor Email</Label>
                <Input
                  id="supervisorEmail"
                  type="email"
                  {...form.register("supervisorEmail")}
                  placeholder="supervisor@company.com"
                  readOnly={!isEditable}
                  data-testid="input-supervisorEmail"
                  autoComplete="email"
                  aria-describedby={form.formState.errors.supervisorEmail ? "supervisorEmail-error" : undefined}
                  aria-invalid={form.formState.errors.supervisorEmail ? "true" : "false"}
                />
                {form.formState.errors.supervisorEmail && (
                  <p id="supervisorEmail-error" className="text-sm text-destructive mt-1" role="alert">{form.formState.errors.supervisorEmail.message}</p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="positionTitle">Your Position/Title</Label>
                  <Input
                    id="positionTitle"
                    {...form.register("positionTitle")}
                    placeholder="Cashier, Assistant, etc."
                    readOnly={!isEditable}
                    data-testid="input-positionTitle"
                  />
                </div>
                
                {selectedType === "employment" && (
                  <div>
                    <Label htmlFor="payRate">Pay Rate ($/hour)</Label>
                    <Input
                      id="payRate"
                      type="number"
                      step="0.01"
                      min="0"
                      {...form.register("payRate")}
                      placeholder="15.00"
                      readOnly={!isEditable}
                      data-testid="input-payRate"
                    />
                    {form.formState.errors.payRate && (
                      <p className="text-sm text-destructive mt-1">{form.formState.errors.payRate.message}</p>
                    )}
                  </div>
                )}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Verification & Review - Switch Toggle */}
          <div className="flex items-center gap-2 py-2">
            <Switch
              id="verification-toggle"
              checked={isVerificationOpen}
              onCheckedChange={setIsVerificationOpen}
              data-testid="switch-verification"
            />
            <Label htmlFor="verification-toggle" className="text-sm font-medium cursor-pointer">
              Verification & Review
            </Label>
          </div>

          <Collapsible open={isVerificationOpen} onOpenChange={setIsVerificationOpen}>
            <CollapsibleContent className="space-y-4">
              <div>
                <Label htmlFor="enrolleeComments">Your Comments</Label>
                <Textarea
                  id="enrolleeComments"
                  {...form.register("enrolleeComments")}
                  placeholder="Add any explanation or notes about this activity..."
                  rows={3}
                  readOnly={!isEditable || isCaseworker}
                  data-testid="input-enrolleeComments"
                  className={isCaseworker ? "bg-gray-100 cursor-not-allowed" : ""}
                />
                <p className="text-xs text-gray-500 mt-1">
                  {isCaseworker 
                    ? "Read-only: Enrollee's comments" 
                    : "Use this to explain unusual circumstances or provide additional context"}
                </p>
              </div>

              <div>
                <Label htmlFor="reviewComments">Caseworker Review Notes</Label>
                <Textarea
                  id="reviewComments"
                  {...form.register("reviewComments")}
                  placeholder="Caseworker notes will appear here..."
                  rows={3}
                  readOnly={!isEditable || !isCaseworker}
                  data-testid="input-reviewComments"
                  className={!isCaseworker ? "bg-gray-100 cursor-not-allowed" : ""}
                />
                <p className="text-xs text-gray-500 mt-1">
                  {isCaseworker 
                    ? "This section is for caseworker use" 
                    : "Read-only: Caseworker notes"}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="verificationStatus">Verification Status</Label>
                  <select
                    id="verificationStatus"
                    {...form.register("verificationStatus")}
                    className={`flex h-10 w-full rounded-md border border-input px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${!isCaseworker ? 'bg-gray-100 cursor-not-allowed' : 'bg-background'}`}
                    disabled={!isEditable || !isCaseworker}
                    data-testid="select-verificationStatus"
                  >
                    <option value="">Select status</option>
                    <option value="Pending">Pending</option>
                    <option value="Verified">Verified</option>
                    <option value="Unverified">Unverified</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    {isCaseworker 
                      ? "Caseworker only" 
                      : "Read-only: Only caseworkers can change status"}
                  </p>
                </div>
                
                <div>
                  <Label htmlFor="verificationDate">Verification Date</Label>
                  <Input
                    id="verificationDate"
                    type="date"
                    {...form.register("verificationDate")}
                    readOnly={!isEditable || !isCaseworker}
                    data-testid="input-verificationDate"
                    className={!isCaseworker ? "bg-gray-100 cursor-not-allowed" : ""}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    {isCaseworker 
                      ? "Caseworker only" 
                      : "Read-only: Only caseworkers can change date"}
                  </p>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* File Upload Section */}
          <div>
            {/* Upload button - only show if editable */}
            {isEditable && (
              <>
                <Label className="block text-sm font-medium text-gray-700 mb-2">
                  Attach Documents (Optional)
                </Label>
                <p className="text-xs text-gray-500 mb-2">
                  Upload payroll stubs, certificates, or other supporting documents (Max 5MB each)
                </p>
                
                <div className="space-y-2">
                  <div>
                    <input
                      type="file"
                      id="file-upload"
                      className="hidden"
                      accept=".jpg,.jpeg,.png,.gif,.pdf,.doc,.docx,.txt,.csv,.xls,.xlsx"
                      multiple
                      onChange={handleFileChange}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                      type="button"
                    >
                      <label
                        htmlFor="file-upload"
                        className="cursor-pointer flex items-center gap-1"
                      >
                        <Upload size={14} aria-hidden="true" />
                        <span className="text-xs">Add Files</span>
                      </label>
                    </Button>
                  </div>
                </div>
              </>
            )}
            
            {/* Existing Attachments - show always if they exist, but hide delete button in readOnly */}
            {activity && Array.isArray(existingAttachments) && existingAttachments.length > 0 && !attachmentsLoading && (
              <div className="space-y-2 mt-4">
                <h4 className="text-sm font-medium text-gray-700">
                  {readOnly ? 'Attachments' : 'Existing Attachments'}
                </h4>
                {existingAttachments.map((attachment: any) => (
                  <div key={attachment.id} className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <div className="flex items-center">
                      <Upload className="text-blue-500 mr-3" size={20} aria-hidden="true" />
                      <div>
                        <button
                          type="button"
                          onClick={() => handleAttachmentClick(attachment)}
                          className="text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer text-left"
                        >
                          {attachment.originalName}
                        </button>
                        <p className="text-xs text-gray-500">
                          {attachment.fileSize ? (attachment.fileSize / 1024 / 1024).toFixed(2) + ' MB' : 'Unknown size'}
                          {attachment.uploadedAt && (
                            <> • {new Date(attachment.uploadedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</>
                          )}
                        </p>
                      </div>
                    </div>
                    {isEditable && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeExistingAttachment(attachment.id)}
                        className="text-gray-400 hover:text-red-5000"
                        aria-label={`Remove ${attachment.originalName}`}
                      >
                        <X size={16} aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* New Selected Files - only show if editable */}
            {isEditable && selectedFiles.length > 0 && (
              <div className="space-y-2 mt-4">
                {existingAttachments.length > 0 && <h4 className="text-sm font-medium text-gray-700">New Files</h4>}
                {selectedFiles.map((file, index) => (
                  <div key={index} className="flex items-center justify-between p-3 bg-gray-50 border border-gray-200 rounded-lg">
                    <div className="flex items-center">
                      <Upload className="text-green-500 mr-3" size={20} aria-hidden="true" />
                      <div>
                        <p className="text-sm font-medium text-gray-900">{file.name}</p>
                        <p className="text-xs text-gray-500">
                          {(file.size / 1024 / 1024).toFixed(2)} MB
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeFile(index)}
                      className="text-gray-400 hover:text-red-500"
                      aria-label={`Remove ${file.name}`}
                    >
                      <X size={16} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <div className="flex flex-wrap gap-3 justify-end">
              {activity && isEditable && (
                <Button 
                  type="button" 
                  variant="destructive"
                  onClick={handleDelete}
                  disabled={deleteActivityMutation.isPending}
                  data-testid="button-delete-activity"
                  aria-label={t("delete")}
                >
                  <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
                  {deleteActivityMutation.isPending ? t("deleting") : t("delete")}
                </Button>
              )}
              <Button 
                type="button" 
                variant="outline"
                onClick={handleCancel}
                data-testid="button-cancel-activity"
                aria-label={t("cancel")}
              >
                {t("cancel")}
              </Button>
              {isEditable && (
                <Button 
                  type="submit" 
                  disabled={createActivityMutation.isPending || showMultiMonthAlert}
                  data-testid="button-save-activity"
                  aria-label={t("save")}
                >
                  {createActivityMutation.isPending ? t("saving") : t("save")}
                </Button>
              )}
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
