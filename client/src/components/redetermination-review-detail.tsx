import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ArrowLeft, Calendar, CheckCircle, AlertCircle, User, Clock, ClipboardList, AlertTriangle, XCircle, Flag, ArrowUpCircle, Scale, Archive, Plus, Trash2, Download, FileText } from "lucide-react";
import { AttachmentUploadForm, type AttachmentUploadFormHandle } from "@/components/AttachmentUploadForm";
import { format } from "date-fns";
import { EnrolleeActivitiesTab, EnrolleeAlertsTab } from "@/components/enrollee-compliance-tabs";
import { ActivityForm } from "@/components/activity-form";
import { ActivityDetailDialog } from "@/components/activity-detail-dialog";
import type { Activity } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { formatDateOnly as formatDateOnlyUtil, parseDateOnly } from "@/utils/dateUtils";

interface RedeterminationReviewDetailProps {
  review: any; // Review object from the list
  onBack: () => void;
}

interface MonthlyResult {
  month: string;
  status: string;
  hours?: number;
  requiredHours?: number;
  activities?: number;
}

interface ComplianceSummary {
  monthlyResults: MonthlyResult[];
}

interface RedeterminationState {
  id: string;
  code: string;
  label: string;
  description: string;
  finalFlag: boolean;
  commentRequired: boolean;
  systemControlled: boolean;
  slaDays: number | null;
  alertDaysBefore: number | null;
  color: string;
  icon: string;
  sortOrder: number;
  active: boolean;
}

interface Review {
  id: string;
  userId: string;
  reviewPeriodStart: string;
  reviewPeriodEnd: string;
  nextReviewDue: string;
  reviewDate: string | null;
  reviewedBy: string | null;
  complianceSummary: ComplianceSummary;
  compliancePercentage: number;
  compliantMonths: number;
  eligibleMonths: number;
  activeExemptions: Array<{ id: string; name: string }>;
  stateId: string;
  reviewNotes: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  user: {
    firstName: string;
    lastName: string;
    email: string;
    medicaidId: string;
  };
  reviewHistory?: Array<{
    id: string;
    changedAt: string;
    changedByName: string;
    previousStateId?: string | null;
    newStateId?: string | null;
    changeNotes?: string;
  }>;
}

// Map icon names from database to Lucide React components
const iconMap: Record<string, any> = {
  'check-circle': CheckCircle,
  'flag': Flag,
  'clock': Clock,
  'arrow-up-circle': ArrowUpCircle,
  'alert-triangle': AlertTriangle,
  'scale': Scale,
  'check': CheckCircle,
  'x-circle': XCircle,
  'archive': Archive,
  'circle': Clock,
};

// Map color names from database to Tailwind classes
const colorMap: Record<string, { bg: string; text: string; border: string }> = {
  'green': { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200' },
  'yellow': { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200' },
  'blue': { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  'orange': { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  'red': { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  'purple': { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  'gray': { bg: 'bg-gray-50', text: 'text-gray-700', border: 'border-gray-200' },
};

// Helper to get state display with icon and color from state metadata
function getStateDisplay(state: RedeterminationState | null | undefined) {
  if (!state) {
    return (
      <span className="text-sm text-gray-700 flex items-center gap-1">
        <Clock className="w-4 h-4" />
        Unknown State
      </span>
    );
  }
  
  const Icon = iconMap[state.icon] || Clock;
  const colors = colorMap[state.color] || colorMap['gray'];
  
  return (
    <span className={`text-sm flex items-center gap-1 ${colors.text}`}>
      <Icon className="w-4 h-4" />
      {state.label}
    </span>
  );
}

// Helper to safely format dates (uses shared utility to avoid timezone conversion)
function safeFormatDate(dateValue: string | null | undefined, formatString: string = 'MMM d, yyyy'): string {
  return formatDateOnlyUtil(dateValue, formatString);
}


export function RedeterminationReviewDetail({ review, onBack }: RedeterminationReviewDetailProps) {
  const [activeTab, setActiveTab] = useState("activities");
  const [pendingStateId, setPendingStateId] = useState<string | null>(null);
  const [stateChangeNotes, setStateChangeNotes] = useState("");
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [isAddingEnrolleeNote, setIsAddingEnrolleeNote] = useState(false);
  const [newEnrolleeNote, setNewEnrolleeNote] = useState("");
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [isActivityDialogOpen, setIsActivityDialogOpen] = useState(false);
  const { toast } = useToast();
  const internalNoteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const enrolleeNoteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [attachmentToDelete, setAttachmentToDelete] = useState<{id: string; name: string} | null>(null);
  const attachmentFormRef = useRef<AttachmentUploadFormHandle>(null);
  
  // Fetch LIVE enrollee data from /api/state/enrollees/:id to get current exemption details
  const { data: liveEnrolleeData, isLoading: isLoadingEnrollee } = useQuery<{
    enrollee: any;
    complianceHistory: any[];
    alerts: any[];
    activities: any[];
  }>({
    queryKey: ["/api/state/enrollees", review.user_id],
    queryFn: async () => {
      const response = await fetch(`/api/state/enrollees/${review.user_id}`);
      if (!response.ok) throw new Error('Failed to fetch enrollee data');
      return response.json();
    },
    enabled: !!review.user_id,
  });

  // Extract the enrollee and compliance history from the response
  const liveEnrollee = liveEnrolleeData?.enrollee;
  const liveComplianceHistory = liveEnrolleeData?.complianceHistory || [];
  
  // Build monthlyStatus from compliance history with proper field mapping
  const liveMonthlyStatus = liveComplianceHistory.map((m: any) => ({
    year: m.year,
    month: m.month,
    complianceStatus: m.complianceStatus,
    reportedHours: m.reportedHours || 0,
    requiredHours: m.requiredHours || 80,
    exemptionName: m.exemptionName,
    exemptionEffectiveDate: m.exemptionEffectiveDate,
    exemptionExpirationDate: m.exemptionExpirationDate,
    color: m.complianceStatus === 'Exempt' ? 'blue' : 
           m.complianceStatus === 'Compliant' ? 'green' : 
           m.complianceStatus === 'Non-Compliant' ? 'red' : 'gray',
  }));
  
  // Filter months to only those within the review evaluation period
  // Use parseDateOnly to avoid timezone conversion issues (May 1 becoming Apr 30)
  const reviewStartDate = parseDateOnly(review.review_period_start);
  const reviewEndDate = parseDateOnly(review.review_period_end);
  
  // Use live data if available, otherwise fall back to stored snapshot
  const monthlyStatusSource = liveMonthlyStatus.length > 0 ? liveMonthlyStatus : (review.monthly_compliance || []);
  
  const filteredMonthlyStatus = monthlyStatusSource.filter((month: any) => {
    // Create monthDate at noon to match reviewStartDate/reviewEndDate (both are noon)
    const monthDate = new Date(month.year, month.month - 1, 1, 12, 0, 0);
    return reviewStartDate && reviewEndDate && monthDate >= reviewStartDate && monthDate <= reviewEndDate;
  });
  
  // Construct enrollee object using LIVE data with filtered months (fallback to review data if needed)
  const enrolleeData = liveEnrollee ? {
    ...liveEnrollee,
    monthlyStatus: filteredMonthlyStatus
  } : {
    id: review.user_id,
    firstName: review.first_name,
    lastName: review.last_name,
    email: review.user?.email,
    medicaidId: review.user?.medicaidId,
    medicaidState: review.medicaid_state,
    monthlyStatus: filteredMonthlyStatus
  };
  
  // Focus textarea when adding note
  useEffect(() => {
    if (isAddingNote && internalNoteTextareaRef.current) {
      internalNoteTextareaRef.current.focus();
    }
  }, [isAddingNote]);
  
  useEffect(() => {
    if (isAddingEnrolleeNote && enrolleeNoteTextareaRef.current) {
      enrolleeNoteTextareaRef.current.focus();
    }
  }, [isAddingEnrolleeNote]);

  console.log('📋 RedeterminationReviewDetail mounted with review:', {
    id: review?.id,
    userId: review?.user_id,
    firstName: review?.first_name,
    hasData: !!review
  });

  // Fetch full review detail with history
  const { data: fullReview } = useQuery<Review>({
    queryKey: [`/api/redetermination-reviews/${review.id}`],
    enabled: !!review.id,
  });

  // Use full review if available, otherwise use the list review
  const reviewWithHistory = fullReview || review;

  // Fetch available states
  const { data: states = [], isLoading: statesLoading } = useQuery<RedeterminationState[]>({
    queryKey: ['/api/redetermination-states'],
  });

  // Fetch review notes
  const { data: reviewNotes = [] } = useQuery<any[]>({
    queryKey: [`/api/redetermination-review-notes/${review.id}`],
    enabled: !!review.id,
  });

  // Mutation for updating state
  const updateStateMutation = useMutation({
    mutationFn: async ({ stateId, notes }: { stateId: string; notes?: string }) => {
      return apiRequest('PATCH', `/api/redetermination-reviews/${review.id}/state`, { stateId, notes });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/redetermination-reviews/list'] });
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-reviews/${review.id}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-review-notes/${review.id}`] });
      setPendingStateId(null);
      setStateChangeNotes("");
      toast({
        title: "State Updated",
        description: "Review state has been updated successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Update Failed",
        description: error.message || "Failed to update state",
        variant: "destructive",
      });
      setPendingStateId(null);
      setStateChangeNotes("");
    },
  });

  // Mutation for adding internal note
  const addNoteMutation = useMutation({
    mutationFn: async () => {
      return apiRequest('POST', '/api/redetermination-review-notes', {
        reviewId: review.id,
        noteText: newNote,
        isInternal: true
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-review-notes/${review.id}`] });
      setNewNote("");
      setIsAddingNote(false);
      toast({
        title: "Note Added",
        description: "Internal note has been saved successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to Add Note",
        description: error.message || "An error occurred",
        variant: "destructive",
      });
    },
  });

  // Mutation for adding enrollee note
  const addEnrolleeNoteMutation = useMutation({
    mutationFn: async () => {
      return apiRequest('POST', '/api/redetermination-review-notes', {
        reviewId: review.id,
        noteText: newEnrolleeNote,
        isInternal: false
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-review-notes/${review.id}`] });
      setNewEnrolleeNote("");
      setIsAddingEnrolleeNote(false);
      toast({
        title: "Message Sent",
        description: "Message has been sent to the enrollee.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to Send Message",
        description: error.message || "An error occurred",
        variant: "destructive",
      });
    },
  });

  // Mutation for deleting note
  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: string) => {
      return apiRequest('DELETE', `/api/redetermination-review-notes/${noteId}`, {
        reviewId: review.id
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-review-notes/${review.id}`] });
      toast({
        title: "Note Deleted",
        description: "Note has been removed successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Failed to Delete Note",
        description: error.message || "An error occurred",
        variant: "destructive",
      });
    },
  });

  const handleAddNote = () => {
    if (newNote.trim()) {
      addNoteMutation.mutate();
    }
  };

  const handleAddEnrolleeNote = () => {
    if (newEnrolleeNote.trim()) {
      addEnrolleeNoteMutation.mutate();
    }
  };

  // Fetch attachments for this review
  const { data: attachments, isLoading: isLoadingAttachments } = useQuery<any[]>({
    queryKey: [`/api/redetermination-reviews/${review.id}/attachments`],
    enabled: !!review.id,
  });

  // Mutation for uploading attachment (using proven pattern from activity-form.tsx)
  const uploadAttachmentMutation = useMutation({
    mutationFn: async ({ file, description }: { file: File; description?: string }) => {
      console.log('🔵 [MUTATION] mutationFn called with:', { fileName: file?.name, fileSize: file?.size, description });
      console.log('🔵 [MUTATION] Review ID:', review.id);
      
      const formData = new FormData();
      formData.append('file', file);
      if (description) {
        formData.append('description', description);
      }
      
      console.log('📤 [MUTATION] About to fetch:', `/api/redetermination-reviews/${review.id}/attachments`);
      console.log('📤 [MUTATION] FormData entries:', Array.from(formData.entries()).map(([k, v]) => [k, v instanceof File ? `File: ${v.name}` : v]));
      
      const response = await fetch(`/api/redetermination-reviews/${review.id}/attachments`, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      
      console.log('📥 [MUTATION] Response received:', { status: response.status, statusText: response.statusText, ok: response.ok });
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ [MUTATION] Upload failed:', errorText);
        throw new Error(`${response.status}: ${errorText}`);
      }
      
      const result = await response.json();
      console.log('✅ [MUTATION] Upload successful:', result);
      return result;
    },
    onSuccess: () => {
      console.log('✅ [SUCCESS] Upload mutation succeeded');
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-reviews/${review.id}/attachments`] });
      attachmentFormRef.current?.reset();
      toast({
        title: "File Uploaded",
        description: "Attachment has been uploaded successfully.",
      });
    },
    onError: (error: any) => {
      console.error('❌ [ERROR] Upload mutation failed:', error);
      toast({
        title: "Upload Failed",
        description: error.message || "Failed to upload file",
        variant: "destructive",
      });
    },
  });

  // Mutation for deleting attachment
  const deleteAttachmentMutation = useMutation({
    mutationFn: async (attachmentId: string) => {
      return apiRequest('DELETE', `/api/attachments/${attachmentId}`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-reviews/${review.id}/attachments`] });
      // Also invalidate notes cache to show the new audit note
      queryClient.invalidateQueries({ queryKey: [`/api/redetermination-review-notes/${review.id}`] });
      setAttachmentToDelete(null);
      toast({
        title: "Attachment Deleted",
        description: "File has been removed successfully.",
      });
    },
    onError: (error: any) => {
      setAttachmentToDelete(null);
      toast({
        title: "Failed to Delete",
        description: error.message || "An error occurred",
        variant: "destructive",
      });
    },
  });

  // Handler for file download
  const handleDownload = async (attachmentId: string, originalName: string) => {
    try {
      const response = await fetch(`/api/attachments/${attachmentId}/download`, {
        credentials: 'include',
      });
      
      if (!response.ok) throw new Error('Download failed');
      
      const data = await response.json();
      
      // Force download
      const link = document.createElement('a');
      link.href = data.downloadUrl;
      link.download = originalName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error: any) {
      toast({
        title: "Download Failed",
        description: error.message || "Failed to download file",
        variant: "destructive",
      });
    }
  };

  // Helper to format file size
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  if (!review) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <p className="text-lg font-semibold mb-2">Failed to load review</p>
          <p className="text-muted-foreground mb-4">Review data not available</p>
          <Button onClick={onBack} variant="outline">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to List
          </Button>
        </div>
      </div>
    );
  }

  // Helper to handle state changes with comment requirement check
  const handleStateChange = (newStateId: string) => {
    const targetState = states.find(s => s.id === newStateId);
    if (!targetState) return;

    // Check if state requires a comment
    if (targetState.commentRequired) {
      setPendingStateId(targetState.id);
    } else {
      updateStateMutation.mutate({ stateId: targetState.id });
    }
  };

  // Helper to submit state change with notes
  const submitStateChange = () => {
    if (!pendingStateId) return;
    const targetState = states.find(s => s.id === pendingStateId);
    
    if (targetState?.commentRequired && !stateChangeNotes.trim()) {
      toast({
        title: "Comment Required",
        description: `State "${targetState.label}" requires a comment explaining the change.`,
        variant: "destructive",
      });
      return;
    }
    
    updateStateMutation.mutate({ 
      stateId: pendingStateId, 
      notes: stateChangeNotes || undefined 
    });
  };

  // Get current state from states list (review data is snake_case from database)
  const currentState = states.find(s => s.id === review?.state_id);
  
  // System-controlled states generally cannot be edited, EXCEPT "Flagged for Review"
  // which is set by the system but needs to allow case manager transitions
  const isEditable = !currentState?.systemControlled || currentState?.code === 'flagged_for_review';

  return (
    <div className="space-y-6" data-testid="redetermination-review-detail">
      {/* Header with Back Button */}
      <div className="flex items-center gap-4">
        <Button 
          onClick={onBack} 
          variant="outline" 
          size="sm"
          data-testid="button-back"
        >
          <XCircle className="h-4 w-4 mr-2" />
          Close
        </Button>
        <div>
          <h1 className="text-2xl font-bold" data-testid="text-header">
            {currentState?.label || 'Loading...'}
          </h1>
          <p className="text-muted-foreground" data-testid="text-medicaid-id">
            {review.first_name || 'N/A'} {review.last_name || ''} - Medicaid ID: {review.medicaid_id || 'N/A'}
          </p>
        </div>
      </div>

      {/* 2-Column Grid: Months Reviewed and Review Information */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Months Reviewed Card */}
        <Card>
          <CardHeader>
            <CardTitle>Months Reviewed</CardTitle>
          </CardHeader>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col">
            <TabsList className="w-full justify-start rounded-none border-b bg-gray-50 dark:bg-gray-900 h-auto p-1 gap-1 px-6">
              <TabsTrigger 
                value="activities" 
                className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm"
                data-testid="tab-activities"
              >
                Activities
              </TabsTrigger>
              <TabsTrigger 
                value="alerts" 
                className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm"
                data-testid="tab-alerts"
              >
                Alerts
              </TabsTrigger>
              <TabsTrigger 
                value="summary" 
                className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm"
                data-testid="tab-summary"
              >
                Summary
              </TabsTrigger>
            </TabsList>

            <div className="flex-1 overflow-hidden">
              <TabsContent value="activities" className="h-full p-0 m-0">
                <EnrolleeActivitiesTab 
                  enrollee={enrolleeData}
                  onActivityClick={(activity: Activity) => {
                    setSelectedActivity(activity);
                    setIsActivityDialogOpen(true);
                  }}
                />
              </TabsContent>

              <TabsContent value="alerts" className="h-full p-0 m-0">
                <EnrolleeAlertsTab 
                  enrollee={enrolleeData}
                  onActivityClick={(activity: Activity) => {
                    setSelectedActivity(activity);
                    setIsActivityDialogOpen(true);
                  }}
                />
              </TabsContent>

              <TabsContent value="summary" className="h-full p-4 m-0 overflow-y-auto">
                <div className="space-y-6">
                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground mb-3">Profile Information</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs text-muted-foreground">Full Name</label>
                        <p className="text-sm font-medium mt-1">
                          {review.first_name || 'N/A'} {review.last_name || ''}
                        </p>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Email</label>
                        <p className="text-sm font-medium mt-1">{review.email || 'Not provided'}</p>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Medicaid ID</label>
                        <p className="text-sm font-medium mt-1">{review.medicaid_id || 'Not provided'}</p>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Review Period</label>
                        <p className="text-sm font-medium mt-1">
                          {safeFormatDate(review.review_period_start)} - {safeFormatDate(review.review_period_end)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-medium text-muted-foreground mb-3">Compliance Overview</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs text-muted-foreground">Compliant Months</label>
                        <p className="text-sm font-medium mt-1">{review.compliant_months} of {review.eligible_months}</p>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Compliance Rate</label>
                        <p className="text-sm font-medium mt-1">{review.compliance_percentage}%</p>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </Card>

        {/* Review Information Card */}
        <Card>
          <CardHeader>
            <CardTitle>Review Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Compliance Summary */}
            <div className="flex items-baseline gap-2">
              <Label className="font-semibold">Compliance Summary</Label>
              <span className="text-gray-700" data-testid="text-compliance-summary">
                {review.compliant_months} of {review.eligible_months} months ({review.compliance_percentage}%)
              </span>
            </div>

            {/* All fields in a single wrapping row */}
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              {review.review_date && (
                <div className="flex items-baseline gap-2">
                  <Label className="font-semibold">Review Date</Label>
                  <span data-testid="text-review-date">
                    {safeFormatDate(review.review_date)}
                  </span>
                </div>
              )}
              <div className="flex items-baseline gap-2">
                <Label className="font-semibold">Review Period</Label>
                <span data-testid="text-review-period">
                  {safeFormatDate(review.review_period_start)} → {safeFormatDate(review.review_period_end)}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <Label className="font-semibold">Next Review Due</Label>
                <span data-testid="text-next-review-due">
                  {safeFormatDate(review.next_review_due)}
                </span>
              </div>
              {review.reviewed_by && (
                <div className="flex items-baseline gap-2">
                  <Label className="font-semibold">Reviewed By</Label>
                  <span data-testid="text-reviewed-by">
                    {review.reviewed_by}
                  </span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Redetermination History */}
      <Card>
        <CardHeader>
          <CardTitle>Status Change</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Change State Buttons */}
          {isEditable && !statesLoading && (
            <div className="space-y-3">
              {/* In-Progress Statuses */}
              <div>
                <p className="text-xs text-muted-foreground mb-2">In Progress</p>
                <div className="flex flex-wrap gap-2">
                  {states
                    .filter(s => !s.systemControlled && s.id !== review?.state_id && !s.finalFlag)
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map(state => {
                      const Icon = iconMap[state.icon] || Clock;
                      const isSelected = pendingStateId === state.id;
                      return (
                        <Button
                          key={state.id}
                          onClick={() => handleStateChange(state.id)}
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          disabled={updateStateMutation.isPending}
                          data-testid={`button-state-${state.code}`}
                        >
                          <Icon className="h-4 w-4 mr-1" />
                          {state.label}
                        </Button>
                      );
                    })}
                </div>
              </div>

              {/* Final Resolutions */}
              <div>
                <p className="text-xs text-muted-foreground mb-2">Final Resolutions</p>
                <div className="flex flex-wrap gap-2">
                  {states
                    .filter(s => !s.systemControlled && s.id !== review?.state_id && s.finalFlag)
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map(state => {
                      const Icon = iconMap[state.icon] || Clock;
                      const isSelected = pendingStateId === state.id;
                      return (
                        <Button
                          key={state.id}
                          onClick={() => handleStateChange(state.id)}
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          disabled={updateStateMutation.isPending}
                          data-testid={`button-state-${state.code}`}
                        >
                          <Icon className="h-4 w-4 mr-1" />
                          {state.label}
                        </Button>
                      );
                    })}
                </div>
              </div>
            </div>
          )}

          {/* Comment input when state is selected */}
          {pendingStateId && (() => {
            const selectedState = states.find(s => s.id === pendingStateId);
            const isRequired = selectedState?.commentRequired;
            return (
              <div className={`space-y-2 p-3 border rounded-md ${isRequired ? 'bg-amber-50 border-amber-200' : 'bg-muted'}`}>
                <Label className="font-semibold flex items-center gap-2">
                  Comment {isRequired ? (
                    <span className="text-red-600">Required *</span>
                  ) : (
                    <span className="text-muted-foreground font-normal">(Optional)</span>
                  )}
                </Label>
                {isRequired && (
                  <p className="text-sm text-amber-800">
                    This state change requires a comment explaining the reason.
                  </p>
                )}
                <Textarea
                  value={stateChangeNotes}
                  onChange={(e) => setStateChangeNotes(e.target.value)}
                  placeholder={isRequired ? "Enter required notes..." : "Add optional notes (if any)..."}
                  rows={3}
                  data-testid="textarea-state-notes"
                  className={isRequired && !stateChangeNotes.trim() ? 'border-red-300' : ''}
                />
                <div className="flex gap-2">
                  <Button 
                    onClick={submitStateChange}
                    disabled={updateStateMutation.isPending}
                    size="sm"
                    data-testid="button-submit-state-change"
                  >
                    Submit Change
                  </Button>
                  <Button 
                    onClick={() => {
                      setPendingStateId(null);
                      setStateChangeNotes("");
                    }}
                    variant="outline"
                    size="sm"
                    data-testid="button-cancel-state-change"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            );
          })()}

          {/* History Section */}
          {reviewWithHistory.reviewHistory && reviewWithHistory.reviewHistory.length > 0 ? (
            <ul className="space-y-2 pt-4 border-t list-disc list-inside">
              {reviewWithHistory.reviewHistory.map((history: any) => {
                const newState = states.find(s => s.id === history.newStateId);
                const newStateLabel = newState?.label || 'Unknown';
                
                return (
                  <li key={history.id} className="text-sm text-gray-700">
                    <span className="font-medium">{safeFormatDate(history.changedAt)}</span>
                    {' - '}
                    <span>{history.changedByName || 'Unknown'}</span>
                    {' - '}
                    <span>Status changed to <span className="font-semibold">{newStateLabel}</span></span>
                    {history.changeNotes && (
                      <>
                        {' - '}
                        <span className="italic">{history.changeNotes}</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="text-sm text-muted-foreground" data-testid="text-no-history">
              No previous state changes recorded
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2-Column Grid: Messages with Enrollee and Internal Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Messages with Enrollee Section */}
        <Card>
        <CardHeader>
          <CardTitle>Messages with Enrollee</CardTitle>
          <p className="text-sm text-muted-foreground">Messages sent to the enrollee via email notification.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Add Enrollee Message Section */}
          {isAddingEnrolleeNote ? (
            <div className="space-y-2">
              <Textarea
                ref={enrolleeNoteTextareaRef}
                value={newEnrolleeNote}
                onChange={(e) => setNewEnrolleeNote(e.target.value)}
                placeholder="Enter message for the enrollee..."
                data-testid="textarea-new-enrollee-note"
              />
              <div className="flex gap-2">
                <Button
                  onClick={handleAddEnrolleeNote}
                  disabled={!newEnrolleeNote.trim() || addEnrolleeNoteMutation.isPending}
                  size="sm"
                  data-testid="button-save-enrollee-note"
                >
                  {addEnrolleeNoteMutation.isPending ? "Sending..." : "Send Message to Enrollee"}
                </Button>
                <Button
                  onClick={() => {
                    setIsAddingEnrolleeNote(false);
                    setNewEnrolleeNote("");
                  }}
                  variant="outline"
                  size="sm"
                  data-testid="button-cancel-enrollee-note"
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              onClick={() => setIsAddingEnrolleeNote(true)}
              variant="outline"
              size="sm"
              data-testid="button-add-enrollee-note"
            >
              <Plus className="w-4 h-4 mr-2" />
              Send Note to Enrollee
            </Button>
          )}

          {/* Display existing enrollee messages */}
          <div className="space-y-2">
            {reviewNotes?.filter(note => note.isInternal === false)
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
              .map(note => (
                <div key={note.id} className="p-3 bg-blue-50 dark:bg-blue-950 rounded border" data-testid={`enrollee-note-${note.id}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                        <span>{safeFormatDate(note.createdAt)}</span>
                        <span>•</span>
                        <span className="font-medium">{note.authorUsername || "Unknown"}</span>
                      </div>
                      <p className="text-sm">{note.noteText}</p>
                    </div>
                    <Button
                      onClick={() => deleteNoteMutation.mutate(note.id)}
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                      data-testid={`button-delete-enrollee-note-${note.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            {reviewNotes?.filter(note => note.isInternal === false).length === 0 && (
              <p className="text-muted-foreground text-sm">No messages sent to enrollee</p>
            )}
          </div>
        </CardContent>
      </Card>

        {/* Internal Notes Section */}
        <Card>
          <CardHeader>
            <CardTitle>Internal Notes</CardTitle>
            <p className="text-sm text-muted-foreground">Private notes for admin use only - not visible to enrollee.</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Add Internal Note Section */}
            {isAddingNote ? (
              <div className="space-y-2">
                <Textarea
                  ref={internalNoteTextareaRef}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Enter internal note (admin only)..."
                  data-testid="textarea-new-note"
                />
                <div className="flex gap-2">
                  <Button
                    onClick={handleAddNote}
                    disabled={!newNote.trim() || addNoteMutation.isPending}
                    size="sm"
                    data-testid="button-save-note"
                  >
                    {addNoteMutation.isPending ? "Saving..." : "Save Internal Note"}
                  </Button>
                  <Button
                    onClick={() => {
                      setIsAddingNote(false);
                      setNewNote("");
                    }}
                    variant="outline"
                    size="sm"
                    data-testid="button-cancel-note"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                onClick={() => setIsAddingNote(true)}
                variant="outline"
                size="sm"
                data-testid="button-add-note"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Internal Note
              </Button>
            )}

            {/* Display existing internal notes */}
            <div className="space-y-2">
              {reviewNotes?.filter(note => note.isInternal === true)
                .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                .map(note => {
                  // Audit notes cannot be deleted
                  const isAuditNote = note.noteText?.includes(' deleted on ') || 
                                      note.noteText?.includes('Attachment "') ||
                                      note.noteText?.includes('Status changed from');
                  
                  return (
                    <div key={note.id} className="p-3 bg-blue-50 dark:bg-blue-950 rounded border" data-testid={`note-${note.id}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                            <span>{safeFormatDate(note.createdAt)}</span>
                            <span>•</span>
                            <span className="font-medium">{note.authorUsername || "Unknown"}</span>
                            {isAuditNote && (
                              <span className="text-xs bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded">Audit</span>
                            )}
                          </div>
                          <p className="text-sm">{note.noteText}</p>
                        </div>
                        {!isAuditNote && (
                          <Button
                            onClick={() => deleteNoteMutation.mutate(note.id)}
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                            data-testid={`button-delete-note-${note.id}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              {reviewNotes?.filter(note => note.isInternal === true).length === 0 && (
                <p className="text-muted-foreground text-sm">No internal notes</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Attachments Card */}
      <Card>
        <CardHeader>
          <CardTitle>Attachments ({attachments?.length || 0})</CardTitle>
          <CardDescription>
            Supporting documents for this review
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* Uploaded Files List - FIRST */}
            <div className="space-y-2">
              {isLoadingAttachments ? (
                <p className="text-muted-foreground text-sm">Loading attachments...</p>
              ) : attachments && attachments.length > 0 ? (
                <div className="space-y-2">
                  {attachments.map((attachment) => (
                    <div
                      key={attachment.id}
                      className="flex flex-wrap items-start gap-2 text-sm py-2 px-2 hover:bg-gray-50 rounded border"
                      data-testid={`attachment-${attachment.id}`}
                    >
                      <span className="text-gray-600 whitespace-nowrap">
                        {safeFormatDate(attachment.uploadedAt)}
                      </span>
                      <span className="text-gray-400">•</span>
                      <span className="text-gray-600 whitespace-nowrap">
                        {attachment.uploaderFirstName} {attachment.uploaderLastName}
                      </span>
                      <span className="text-gray-400">•</span>
                      <button
                        onClick={() => handleDownload(attachment.id, attachment.originalName)}
                        className="text-primary hover:underline cursor-pointer"
                        data-testid={`link-download-${attachment.id}`}
                      >
                        {attachment.originalName}
                      </button>
                      <Button
                        onClick={() => setAttachmentToDelete({ id: attachment.id, name: attachment.originalName })}
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-destructive hover:text-destructive flex-shrink-0"
                        disabled={deleteAttachmentMutation.isPending}
                        data-testid={`button-delete-${attachment.id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                      {attachment.description && (
                        <div className="w-full text-muted-foreground text-xs mt-1">{attachment.description}</div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">No attachments uploaded</p>
              )}
            </div>

            {/* Upload Form - SECOND */}
            <div className="pt-4 border-t">
              <AttachmentUploadForm
                ref={attachmentFormRef}
                onUpload={(file, description) => {
                  uploadAttachmentMutation.mutate({ file, description });
                }}
                isUploading={uploadAttachmentMutation.isPending}
                testIdPrefix="attachment"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Activity Detail Dialog (Read-Only) */}
      <ActivityDetailDialog
        activity={selectedActivity}
        enrolleeData={enrolleeData}
        open={isActivityDialogOpen}
        onClose={() => {
          setIsActivityDialogOpen(false);
          setSelectedActivity(null);
        }}
      />

      {/* Attachment Delete Confirmation Dialog */}
      <AlertDialog open={!!attachmentToDelete} onOpenChange={(open) => !open && setAttachmentToDelete(null)}>
        <AlertDialogContent className="z-[100]">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Attachment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{attachmentToDelete?.name}"? This action cannot be undone and an audit note will be created.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-attachment">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => attachmentToDelete && deleteAttachmentMutation.mutate(attachmentToDelete.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-confirm-delete-attachment"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
