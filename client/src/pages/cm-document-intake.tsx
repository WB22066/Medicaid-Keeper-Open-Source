import { useState, useCallback, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useDropzone } from "react-dropzone";
import { 
  Upload, FileText, Search, Clock, CheckCircle, XCircle, AlertCircle, 
  ArrowLeft, User, Calendar, Eye, Archive, Loader2, RefreshCw, Save, Edit2, ImageIcon, Download
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { format } from "date-fns";
import { ActivityForm } from "@/components/activity-form";

interface DocumentIntakeJob {
  id: string;
  status: string;
  originalFilename: string;
  contentType: string;
  parsedData: any;
  enrolleeMatch: any;
  matchResult?: {
    status: string;
    method: string | null;
    confidence: number;
    autoCreated?: boolean;
    autoCreateError?: string;
    activityIds?: string[];
  };
  activityId?: string;
  errorMessage?: string;
  createdAt: string;
  processedAt?: string;
  archivedAt?: string;
  matchedEnrolleeId?: string;
  matchedEnrolleeName?: string;
  uploaderType?: string;
  uploaderDisplayName?: string;
}

interface EnrolleeSearchResult {
  id: string;
  firstName: string;
  lastName: string;
  medicaidId?: string;
  email?: string;
  address?: string;
  city?: string;
  zipCode?: string;
  phone?: string;
  birthdate?: string;
}

interface EnrolleePreview {
  enrollee: {
    id: string;
    firstName: string;
    lastName: string;
    medicaidId?: string;
    email?: string;
    phone?: string;
    birthdate?: string;
    address?: string;
    city?: string;
    state?: string;
    zipCode?: string;
  };
  compliance: {
    status: string;
    reportedHours: number;
    requiredHours: number;
    year: number;
    month: number;
  } | null;
  recentActivities: Array<{
    id: string;
    type: string;
    date: string;
    hours: number;
    organization?: string;
    status: string;
  }>;
  activeAlerts: Array<{
    id: string;
    severity: string;
    title: string;
    createdAt: string;
  }>;
  activeExemptions: Array<{
    id: string;
    type: string;
    startDate: string;
    endDate?: string;
  }>;
}

const statusConfig: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: any }> = {
  pending: { label: "Pending", variant: "secondary", icon: Clock },
  processing: { label: "Processing", variant: "secondary", icon: Loader2 },
  action_required: { label: "Needs Match", variant: "outline", icon: AlertCircle },
  completed: { label: "Ready", variant: "default", icon: CheckCircle },
  completed_auto: { label: "Auto-Created", variant: "default", icon: CheckCircle },
  approved: { label: "Approved", variant: "default", icon: CheckCircle },
  failed: { label: "Failed", variant: "destructive", icon: XCircle },
  archived: { label: "Archived", variant: "secondary", icon: Archive },
};

const uploaderTypeLabels: Record<string, string> = {
  case_manager: "Case Manager",
  state_admin: "State Admin",
  external_api: "External API",
};

const ACTIVITY_TYPES = [
  { value: "employment", label: "Employment" },
  { value: "work-programs", label: "Work Programs" },
  { value: "educational-programs", label: "Training/Education" },
  { value: "community-service", label: "Community Service" },
];

function getActivityTypeLabel(value: string): string {
  const type = ACTIVITY_TYPES.find(t => t.value === value);
  return type?.label || value;
}

function ConfidenceBadge({ confidence }: { confidence?: number }) {
  if (confidence === undefined || confidence === null) return null;
  const pct = Math.round(confidence * 100);
  const colorClass = pct >= 80 ? "bg-green-100 text-green-800" : 
                     pct >= 50 ? "bg-yellow-100 text-yellow-800" : 
                     "bg-red-100 text-red-800";
  return (
    <span className={`text-xs px-1.5 py-0.5 rounded ${colorClass}`}>
      {pct}%
    </span>
  );
}

function ExtractedField({ label, value, confidence, context }: { 
  label: string; 
  value: string | number | null | undefined; 
  confidence?: number;
  context?: string;
}) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="py-2 border-b">
      <div className="flex justify-between items-start">
        <span className="text-muted-foreground text-sm">{label}</span>
        <div className="flex items-center gap-2">
          <span className="font-medium text-right">{value}</span>
          <ConfidenceBadge confidence={confidence} />
        </div>
      </div>
      {context && (
        <p className="text-xs text-muted-foreground mt-1 italic truncate" title={context}>
          "{context}"
        </p>
      )}
    </div>
  );
}

function formatFieldLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]/g, ' ')
    .replace(/^\w/, c => c.toUpperCase())
    .trim();
}

function renderAllFields(data: any, prefix = ""): React.ReactNode[] {
  const items: React.ReactNode[] = [];
  
  if (!data || typeof data !== "object") return items;
  
  Object.entries(data).forEach(([key, value]) => {
    const label = prefix ? `${prefix} - ${formatFieldLabel(key)}` : formatFieldLabel(key);
    
    if (value === null || value === undefined || value === "") {
      return;
    }
    
    if (Array.isArray(value)) {
      if (value.length === 0) return;
      value.forEach((item, idx) => {
        if (typeof item === "object" && item !== null) {
          items.push(...renderAllFields(item, `${label} ${idx + 1}`));
        } else if (item !== null && item !== undefined && item !== "") {
          items.push(
            <div key={`${label}-${idx}`} className="flex justify-between py-1.5 border-b border-muted text-sm">
              <span className="text-muted-foreground">{label} {idx + 1}</span>
              <span className="font-medium text-right max-w-[60%] break-words">{String(item)}</span>
            </div>
          );
        }
      });
    } else if (typeof value === "object") {
      const obj = value as Record<string, any>;
      if (obj.value !== undefined) {
        items.push(
          <div key={label} className="flex justify-between py-1.5 border-b border-muted text-sm">
            <span className="text-muted-foreground">{label}</span>
            <div className="flex items-center gap-2">
              <span className="font-medium text-right max-w-[60%] break-words">{String(obj.value)}</span>
              {obj.confidence !== undefined && (
                <ConfidenceBadge confidence={obj.confidence} />
              )}
            </div>
          </div>
        );
      } else {
        items.push(...renderAllFields(value, label));
      }
    } else {
      items.push(
        <div key={label} className="flex justify-between py-1.5 border-b border-muted text-sm">
          <span className="text-muted-foreground">{label}</span>
          <span className="font-medium text-right max-w-[60%] break-words">{String(value)}</span>
        </div>
      );
    }
  });
  
  return items;
}

function normalizeForEdit(parsedData: any): any {
  if (!parsedData) return {};
  return {
    activityType: parsedData.activityType || "",
    employerName: typeof parsedData.employerName === "object" 
      ? parsedData.employerName?.value 
      : parsedData.employerName || "",
    startDate: parsedData.dates?.payPeriodStart?.value || parsedData.activityDate || "",
    endDate: parsedData.dates?.payPeriodEnd?.value || "",
    hoursWorked: typeof parsedData.hoursWorkedTotal === "object"
      ? parsedData.hoursWorkedTotal?.value
      : parsedData.hoursWorked || "",
    notes: parsedData.notes || "",
  };
}

function mergeEditIntoParsed(parsedData: any, editData: any): any {
  const merged = { ...parsedData };
  
  if (editData.activityType) {
    merged.activityType = editData.activityType;
  }
  
  if (editData.employerName !== undefined) {
    if (typeof parsedData?.employerName === "object" && parsedData?.employerName !== null) {
      merged.employerName = {
        ...parsedData.employerName,
        value: editData.employerName,
      };
    } else {
      merged.employerName = editData.employerName;
    }
  }
  
  if (editData.hoursWorked !== undefined) {
    merged.hoursWorked = editData.hoursWorked;
    if (typeof parsedData?.hoursWorkedTotal === "object" && parsedData?.hoursWorkedTotal !== null) {
      merged.hoursWorkedTotal = {
        ...parsedData.hoursWorkedTotal,
        value: editData.hoursWorked,
      };
    }
  }
  
  merged.activityDate = editData.startDate || parsedData?.activityDate;
  
  merged.dates = {
    ...parsedData?.dates,
    payPeriodStart: editData.startDate ? { 
      ...parsedData?.dates?.payPeriodStart,
      value: editData.startDate, 
    } : parsedData?.dates?.payPeriodStart,
    payPeriodEnd: editData.endDate ? { 
      ...parsedData?.dates?.payPeriodEnd,
      value: editData.endDate, 
    } : parsedData?.dates?.payPeriodEnd,
  };
  
  if (editData.notes !== undefined) {
    merged.notes = editData.notes;
  }
  
  return merged;
}

export default function CMDocumentIntake() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState("upload");
  const [selectedJob, setSelectedJob] = useState<DocumentIntakeJob | null>(null);
  const [enrolleeSearch, setEnrolleeSearch] = useState("");
  const [addressSearch, setAddressSearch] = useState("");
  const [phoneSearch, setPhoneSearch] = useState("");
  const [queueStatusFilter, setQueueStatusFilter] = useState<string>("all");
  const [activityCreatedStatusFilter, setActivityCreatedStatusFilter] = useState<string>("all");
  const [uploaderFilter, setUploaderFilter] = useState<string>("all");
  
  // Status categories for Queue and Activity Created tabs
  const QUEUE_STATUSES = ["pending", "processing", "action_required", "failed"];
  const ACTIVITY_CREATED_STATUSES = ["completed", "completed_auto", "approved"];
  const [isEditing, setIsEditing] = useState(false);
  const [displayData, setDisplayData] = useState<any>(null);
  const [editData, setEditData] = useState<any>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewEnrollee, setPreviewEnrollee] = useState<EnrolleePreview | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewEnrolleeLoading, setPreviewEnrolleeLoading] = useState(false);
  const [activityEditOpen, setActivityEditOpen] = useState(false);
  const [activityEditData, setActivityEditData] = useState<any>(null);
  const [activityEditLoading, setActivityEditLoading] = useState(false);

  const { data: uploadersData } = useQuery<{ 
    uploaders: Array<{ userId: string | null; displayName: string; uploaderType: string; uploadCount: number }>;
    currentUser: { userId: string; displayName: string };
  }>({
    queryKey: ["/api/case-manager/document-intake/uploaders"],
  });

  // Query for Queue tab (unresolved documents)
  const { data: queueJobsData, isLoading: queueJobsLoading, refetch: refetchQueueJobs } = useQuery<{ jobs: DocumentIntakeJob[] }>({
    queryKey: ["/api/case-manager/document-intake/jobs", "queue", queueStatusFilter, uploaderFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("includeArchived", "false");
      // Filter by specific queue status or all queue statuses (comma-separated)
      if (queueStatusFilter && queueStatusFilter !== "all") {
        params.set("status", queueStatusFilter);
      } else {
        params.set("status", QUEUE_STATUSES.join(","));
      }
      if (uploaderFilter && uploaderFilter !== "all") {
        if (uploaderFilter === "external_api") {
          params.set("uploaderType", "external_api");
        } else {
          params.set("uploaderUserId", uploaderFilter);
        }
      }
      const response = await fetch(`/api/case-manager/document-intake/jobs?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to fetch jobs");
      return response.json();
    },
  });

  // Query for Activity Created tab (resolved documents with activities)
  const { data: activityCreatedJobsData, isLoading: activityCreatedJobsLoading, refetch: refetchActivityCreatedJobs } = useQuery<{ jobs: DocumentIntakeJob[] }>({
    queryKey: ["/api/case-manager/document-intake/jobs", "activityCreated", activityCreatedStatusFilter, uploaderFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("includeArchived", "false");
      // Filter by specific activity created status or all (comma-separated)
      if (activityCreatedStatusFilter && activityCreatedStatusFilter !== "all") {
        params.set("status", activityCreatedStatusFilter);
      } else {
        params.set("status", ACTIVITY_CREATED_STATUSES.join(","));
      }
      if (uploaderFilter && uploaderFilter !== "all") {
        if (uploaderFilter === "external_api") {
          params.set("uploaderType", "external_api");
        } else {
          params.set("uploaderUserId", uploaderFilter);
        }
      }
      const response = await fetch(`/api/case-manager/document-intake/jobs?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to fetch jobs");
      return response.json();
    },
  });

  const queueJobs = queueJobsData?.jobs || [];
  const activityCreatedJobs = activityCreatedJobsData?.jobs || [];
  
  const refetchJobs = () => {
    refetchQueueJobs();
    refetchActivityCreatedJobs();
  };

  const hasValidSearch = (enrolleeSearch.length >= 2) || 
    (addressSearch.length >= 2) || 
    (phoneSearch.length >= 3);

  const { data: enrolleeResults, isLoading: searchLoading } = useQuery<{ enrollees: EnrolleeSearchResult[] }>({
    queryKey: ["/api/case-manager/document-intake/enrollee-search", enrolleeSearch, addressSearch, phoneSearch],
    queryFn: async () => {
      if (!hasValidSearch) return { enrollees: [] };
      const params = new URLSearchParams();
      if (enrolleeSearch.length >= 2) params.set("q", enrolleeSearch);
      if (addressSearch.length >= 2) params.set("address", addressSearch);
      if (phoneSearch.length >= 3) params.set("phone", phoneSearch);
      const response = await fetch(`/api/case-manager/document-intake/enrollee-search?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to search enrollees");
      return response.json();
    },
    enabled: hasValidSearch,
  });

  const fetchEnrolleePreview = async (enrolleeId: string) => {
    setPreviewEnrolleeLoading(true);
    try {
      const response = await fetch(`/api/case-manager/document-intake/enrollee/${enrolleeId}/preview`);
      if (!response.ok) throw new Error("Failed to fetch preview");
      const data = await response.json();
      setPreviewEnrollee(data);
      setPreviewModalOpen(true);
    } catch (error) {
      toast({ title: "Preview failed", description: "Could not load enrollee details", variant: "destructive" });
    } finally {
      setPreviewEnrolleeLoading(false);
    }
  };

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("files", file);
      const response = await fetch("/api/case-manager/document-intake/upload", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "Upload failed");
      }
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Document uploaded", description: "Document is being processed" });
      refetchJobs();
    },
    onError: (error: Error) => {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    },
  });

  const matchMutation = useMutation({
    mutationFn: async ({ jobId, enrolleeId }: { jobId: string; enrolleeId: string }) => {
      const response = await apiRequest("POST", `/api/case-manager/document-intake/jobs/${jobId}/match`, { enrolleeId });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Enrollee matched", description: "Document has been linked to the enrollee" });
      refetchJobs();
      setSelectedJob(null);
    },
    onError: (error: Error) => {
      toast({ title: "Match failed", description: error.message, variant: "destructive" });
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const response = await apiRequest("POST", `/api/case-manager/document-intake/jobs/${jobId}/approve`);
      const result = await response.json();
      return { ...result, _jobId: jobId };
    },
    onSuccess: (data: any) => {
      toast({ title: "Activity created", description: "Document has been approved and activity logged" });
      refetchJobs();
      setSelectedJob((prev) => {
        if (!prev || prev.id !== data._jobId) return prev;
        return {
          ...prev,
          status: "completed",
          activityId: data.activityIds?.[0] || null,
          matchResult: {
            ...(prev.matchResult ?? {}),
            activityIds: data.activityIds || [],
          },
        };
      });
    },
    onError: (error: Error) => {
      toast({ title: "Approval failed", description: error.message, variant: "destructive" });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const response = await apiRequest("POST", `/api/case-manager/document-intake/jobs/${jobId}/archive`);
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Job archived" });
      refetchJobs();
    },
    onError: (error: Error) => {
      toast({ title: "Archive failed", description: error.message, variant: "destructive" });
    },
  });

  const openActivityEdit = async (activityId: string) => {
    setActivityEditLoading(true);
    setActivityEditOpen(true);
    try {
      const response = await fetch(`/api/activities/${activityId}`, { credentials: 'include' });
      if (response.ok) {
        const activity = await response.json();
        setActivityEditData(activity);
      } else {
        toast({ title: "Could not load activity", description: "The activity may have been deleted.", variant: "destructive" });
        setActivityEditOpen(false);
      }
    } catch {
      toast({ title: "Could not load activity", variant: "destructive" });
      setActivityEditOpen(false);
    } finally {
      setActivityEditLoading(false);
    }
  };

  const updateMutation = useMutation({
    mutationFn: async ({ jobId, extractedData }: { jobId: string; extractedData: any }) => {
      const response = await apiRequest("PATCH", `/api/case-manager/document-intake/jobs/${jobId}`, { extractedData });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: "Changes saved", description: "Document data has been updated" });
      refetchJobs();
      setIsEditing(false);
    },
    onError: (error: Error) => {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });

  useEffect(() => {
    if (selectedJob) {
      const parsed = selectedJob.parsedData || {};
      setDisplayData(parsed);
      setEditData(normalizeForEdit(parsed));
      setIsEditing(false);
      setPreviewUrl(null);
      setPreviewLoading(true);
      
      fetch(`/api/case-manager/document-intake/jobs/${selectedJob.id}/preview`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data?.url) setPreviewUrl(data.url);
        })
        .catch(() => {})
        .finally(() => setPreviewLoading(false));
    } else {
      setPreviewUrl(null);
      setDisplayData(null);
      setEditData(null);
      setIsEditing(false);
    }
  }, [selectedJob]);

  const handleSaveChanges = () => {
    if (selectedJob && editData) {
      const mergedData = mergeEditIntoParsed(displayData, editData);
      updateMutation.mutate({ 
        jobId: selectedJob.id, 
        extractedData: mergedData 
      });
      setDisplayData(mergedData);
    }
  };

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      uploadMutation.mutate(acceptedFiles[0]);
    }
  }, [uploadMutation]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "application/pdf": [".pdf"],
      "image/*": [".png", ".jpg", ".jpeg", ".gif", ".webp"],
    },
    maxFiles: 1,
    maxSize: 25 * 1024 * 1024,
  });

  const getStatusBadge = (status: string) => {
    const config = statusConfig[status] || { label: status, variant: "secondary" as const, icon: AlertCircle };
    const Icon = config.icon;
    return (
      <Badge variant={config.variant} className="flex items-center gap-1">
        <Icon className="h-3 w-3" />
        {config.label}
      </Badge>
    );
  };

  return (
    <div className="container mx-auto py-6 px-4 max-w-7xl">
      <div className="mb-6">
        <Link href="/state-dashboard">
          <Button variant="ghost" size="sm" className="mb-2">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </Link>
        <h1 className="text-3xl font-bold">Document Intake</h1>
        <p className="text-muted-foreground">Upload and process enrollee documents</p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-3 max-w-2xl">
          <TabsTrigger value="upload" className="flex items-center gap-2">
            <Upload className="h-4 w-4" />
            Upload
          </TabsTrigger>
          <TabsTrigger value="queue" className="flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Queue
            {queueJobs.length > 0 && (
              <Badge variant="secondary" className="ml-1 h-5 min-w-[20px] px-1.5 text-xs">
                {queueJobs.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="activityCreated" className="flex items-center gap-2">
            <CheckCircle className="h-4 w-4" />
            Activity Created
            {activityCreatedJobs.length > 0 && (
              <Badge variant="default" className="ml-1 h-5 min-w-[20px] px-1.5 text-xs">
                {activityCreatedJobs.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upload" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Upload New Document</CardTitle>
              <CardDescription>
                Drag and drop a document to upload it for processing. Supported formats: PDF, PNG, JPG, GIF, WebP
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors ${
                  isDragActive 
                    ? "border-primary bg-primary/5" 
                    : "border-muted-foreground/25 hover:border-primary/50"
                }`}
              >
                <input {...getInputProps()} />
                {uploadMutation.isPending ? (
                  <div className="flex flex-col items-center gap-4">
                    <Loader2 className="h-12 w-12 animate-spin text-primary" />
                    <p className="text-lg font-medium">Uploading document...</p>
                  </div>
                ) : isDragActive ? (
                  <div className="flex flex-col items-center gap-4">
                    <Upload className="h-12 w-12 text-primary" />
                    <p className="text-lg font-medium">Drop the file here...</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-4">
                    <Upload className="h-12 w-12 text-muted-foreground" />
                    <div>
                      <p className="text-lg font-medium">Drag & drop a document here</p>
                      <p className="text-sm text-muted-foreground mt-1">or click to select a file</p>
                    </div>
                    <p className="text-xs text-muted-foreground">Maximum file size: 25 MB</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="queue" className="mt-6">
          <Card>
            <CardHeader>
              <div className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Document Queue</CardTitle>
                  <CardDescription>
                    Documents awaiting review or action
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => refetchQueueJobs()}
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Refresh
                </Button>
              </div>
              <div className="flex flex-wrap gap-3 mt-4">
                <div className="flex items-center gap-2">
                  <Label className="text-sm whitespace-nowrap">Status:</Label>
                  <Select value={queueStatusFilter} onValueChange={setQueueStatusFilter}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="processing">Processing</SelectItem>
                      <SelectItem value="action_required">Needs Match</SelectItem>
                      <SelectItem value="failed">Failed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-sm whitespace-nowrap">Uploaded By:</Label>
                  <Select value={uploaderFilter} onValueChange={setUploaderFilter}>
                    <SelectTrigger className="w-[200px]">
                      <SelectValue placeholder="All Uploaders" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Uploaders</SelectItem>
                      {uploadersData && (() => {
                        const currentUserId = uploadersData.currentUser?.userId;
                        const sortedUploaders = [...uploadersData.uploaders].sort((a, b) => {
                          if (a.userId === currentUserId) return -1;
                          if (b.userId === currentUserId) return 1;
                          return 0;
                        });
                        const internalUploaders = sortedUploaders.filter(u => u.uploaderType !== "external_api");
                        const hasExternalApi = sortedUploaders.some(u => u.uploaderType === "external_api");
                        
                        return (
                          <>
                            {internalUploaders.map((uploader) => (
                              <SelectItem 
                                key={uploader.userId || uploader.displayName} 
                                value={uploader.userId || uploader.displayName}
                              >
                                {uploader.displayName}
                                {uploader.userId === currentUserId && " (Me)"}
                              </SelectItem>
                            ))}
                            {hasExternalApi && (
                              <SelectItem value="external_api">External API</SelectItem>
                            )}
                          </>
                        );
                      })()}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {queueJobsLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : queueJobs.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <CheckCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No documents in queue</p>
                  <p className="text-sm mt-1">All documents have been processed</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Document</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Enrollee</TableHead>
                      <TableHead>Uploaded By</TableHead>
                      <TableHead>Uploaded</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {queueJobs.map((job) => (
                      <TableRow key={job.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium truncate max-w-[200px]">
                              {job.originalFilename}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>{getStatusBadge(job.status)}</TableCell>
                        <TableCell>
                          {job.matchedEnrolleeName ? (
                            <div className="flex items-center gap-2">
                              <User className="h-4 w-4 text-muted-foreground" />
                              <span>{job.matchedEnrolleeName}</span>
                            </div>
                          ) : job.enrolleeMatch?.status === "matched" ? (
                            <Badge variant="outline">Auto-matched</Badge>
                          ) : (
                            <span className="text-muted-foreground text-sm">Not matched</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="text-sm">
                              {job.uploaderDisplayName || "Unknown"}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {uploaderTypeLabels[job.uploaderType || ""] || job.uploaderType || ""}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Calendar className="h-4 w-4" />
                            {format(new Date(job.createdAt), "MMM d, yyyy h:mm a")}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedJob(job)}
                            >
                              <Eye className="h-4 w-4 mr-1" />
                              View
                            </Button>
                            {job.status !== "archived" && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => archiveMutation.mutate(job.id)}
                              >
                                <Archive className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activityCreated" className="mt-6">
          <Card>
            <CardHeader>
              <div className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Activity Created</CardTitle>
                  <CardDescription>
                    Documents that have been processed and activities created
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => refetchActivityCreatedJobs()}
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Refresh
                </Button>
              </div>
              <div className="flex flex-wrap gap-3 mt-4">
                <div className="flex items-center gap-2">
                  <Label className="text-sm whitespace-nowrap">Status:</Label>
                  <Select value={activityCreatedStatusFilter} onValueChange={setActivityCreatedStatusFilter}>
                    <SelectTrigger className="w-[150px]">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="completed">Ready</SelectItem>
                      <SelectItem value="completed_auto">Auto-Created</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-sm whitespace-nowrap">Uploaded By:</Label>
                  <Select value={uploaderFilter} onValueChange={setUploaderFilter}>
                    <SelectTrigger className="w-[200px]">
                      <SelectValue placeholder="All Uploaders" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Uploaders</SelectItem>
                      {uploadersData && (() => {
                        const currentUserId = uploadersData.currentUser?.userId;
                        const sortedUploaders = [...uploadersData.uploaders].sort((a, b) => {
                          if (a.userId === currentUserId) return -1;
                          if (b.userId === currentUserId) return 1;
                          return 0;
                        });
                        const internalUploaders = sortedUploaders.filter(u => u.uploaderType !== "external_api");
                        const hasExternalApi = sortedUploaders.some(u => u.uploaderType === "external_api");
                        
                        return (
                          <>
                            {internalUploaders.map((uploader) => (
                              <SelectItem 
                                key={uploader.userId || uploader.displayName} 
                                value={uploader.userId || uploader.displayName}
                              >
                                {uploader.displayName}
                                {uploader.userId === currentUserId && " (Me)"}
                              </SelectItem>
                            ))}
                            {hasExternalApi && (
                              <SelectItem value="external_api">External API</SelectItem>
                            )}
                          </>
                        );
                      })()}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {activityCreatedJobsLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : activityCreatedJobs.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No completed documents</p>
                  <p className="text-sm mt-1">Documents will appear here after activities are created</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Document</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Enrollee</TableHead>
                      <TableHead>Uploaded By</TableHead>
                      <TableHead>Processed</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activityCreatedJobs.map((job) => (
                      <TableRow key={job.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium truncate max-w-[200px]">
                              {job.originalFilename}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>{getStatusBadge(job.status)}</TableCell>
                        <TableCell>
                          {job.matchedEnrolleeName ? (
                            <div className="flex items-center gap-2">
                              <User className="h-4 w-4 text-muted-foreground" />
                              <span>{job.matchedEnrolleeName}</span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">Unknown</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="text-sm">
                              {job.uploaderDisplayName || "Unknown"}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {uploaderTypeLabels[job.uploaderType || ""] || job.uploaderType || ""}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Calendar className="h-4 w-4" />
                            {job.processedAt 
                              ? format(new Date(job.processedAt), "MMM d, yyyy h:mm a")
                              : format(new Date(job.createdAt), "MMM d, yyyy h:mm a")}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedJob(job)}
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!selectedJob} onOpenChange={() => setSelectedJob(null)}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-8">
              <span>Document Details</span>
              {selectedJob && selectedJob.status !== "approved" && selectedJob.status !== "completed" && selectedJob.status !== "completed_auto" && selectedJob.status !== "archived" && (
                <Button
                  variant={isEditing ? "default" : "outline"}
                  size="sm"
                  onClick={() => setIsEditing(!isEditing)}
                >
                  <Edit2 className="h-4 w-4 mr-2" />
                  {isEditing ? "Cancel Edit" : "Edit Fields"}
                </Button>
              )}
            </DialogTitle>
            <DialogDescription>
              {selectedJob?.originalFilename}
            </DialogDescription>
          </DialogHeader>

          {selectedJob && (
            <div className="space-y-6">
              <div className="flex items-center gap-4 flex-wrap">
                <div>{getStatusBadge(selectedJob.status)}</div>
                <span className="text-sm text-muted-foreground">
                  Uploaded {format(new Date(selectedJob.createdAt), "PPpp")}
                </span>
                {selectedJob.uploaderDisplayName && (
                  <span className="text-sm text-muted-foreground">
                    by {selectedJob.uploaderDisplayName}
                    {selectedJob.uploaderType && (
                      <span className="ml-1">({uploaderTypeLabels[selectedJob.uploaderType] || selectedJob.uploaderType})</span>
                    )}
                  </span>
                )}
              </div>

              {selectedJob.errorMessage && !selectedJob.matchedEnrolleeId && (
                <div className="p-4 bg-destructive/10 text-destructive rounded-lg flex items-start gap-2">
                  <AlertCircle className="h-5 w-5 mt-0.5" />
                  <div>
                    <p className="font-medium">Processing Error</p>
                    <p className="text-sm">{selectedJob.errorMessage}</p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <ImageIcon className="h-5 w-5" />
                      Document Preview
                    </CardTitle>
                    {previewUrl && (
                      <Button
                        variant="outline"
                        size="sm"
                        asChild
                      >
                        <a
                          href={previewUrl}
                          download={selectedJob?.originalFilename || "document"}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Download className="h-4 w-4 mr-2" />
                          Download
                        </a>
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent>
                    {previewLoading ? (
                      <div className="flex items-center justify-center h-64 bg-muted rounded-lg">
                        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                      </div>
                    ) : previewUrl ? (
                      <div className="border rounded-lg overflow-hidden bg-muted">
                        {selectedJob.contentType?.startsWith("image/") ? (
                          <img
                            src={previewUrl}
                            alt="Document preview"
                            className="w-full h-auto max-h-[500px] object-contain"
                          />
                        ) : selectedJob.contentType === "application/pdf" ? (
                          <iframe
                            src={previewUrl}
                            className="w-full h-[500px]"
                            title="PDF preview"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
                            <FileText className="h-12 w-12 mb-2" />
                            <p>Preview not available</p>
                            <a
                              href={previewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline mt-2"
                            >
                              Download file
                            </a>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center h-64 bg-muted rounded-lg text-muted-foreground">
                        <FileText className="h-12 w-12 mb-2" />
                        <p>No preview available</p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-lg">
                      {(() => {
                        const isCompleted = selectedJob.status === "approved" || selectedJob.status === "completed" || selectedJob.status === "completed_auto";
                        const hasActivityIds = !!(
                          selectedJob.matchResult?.activityIds?.length || 
                          selectedJob.enrolleeMatch?.activityIds?.length || 
                          selectedJob.activityId
                        );
                        if (isCompleted && hasActivityIds) return "Activity Record";
                        if (isEditing) return "Edit Extracted Data";
                        return "Extracted Information";
                      })()}
                    </CardTitle>
                    {isEditing && selectedJob.status !== "approved" && selectedJob.status !== "completed" && selectedJob.status !== "completed_auto" && (
                      <Button
                        size="sm"
                        onClick={handleSaveChanges}
                        disabled={updateMutation.isPending}
                      >
                        {updateMutation.isPending ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4 mr-2" />
                        )}
                        Save Changes
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {(() => {
                      const isCompleted = selectedJob.status === "approved" || selectedJob.status === "completed" || selectedJob.status === "completed_auto";
                      const activityIds = isCompleted ? (
                        (selectedJob.matchResult?.activityIds?.length ? selectedJob.matchResult.activityIds : null) || 
                        (selectedJob.enrolleeMatch?.activityIds?.length ? selectedJob.enrolleeMatch.activityIds : null) || 
                        (selectedJob.activityId ? [selectedJob.activityId] : [])
                      ) : [];
                      return isCompleted && activityIds.length > 0 ? (
                        <div className="space-y-3">
                          <p className="text-sm text-green-700">
                            {activityIds.length === 1 
                              ? "An activity was created from this document." 
                              : `${activityIds.length} activities were created from this document.`}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {activityIds.map((activityId: string, idx: number) => (
                              <Button 
                                key={activityId} 
                                variant="default" 
                                size="sm"
                                onClick={() => openActivityEdit(activityId)}
                              >
                                <Edit2 className="h-4 w-4 mr-2" />
                                {activityIds.length === 1 
                                  ? "Edit Activity" 
                                  : `Edit Activity ${idx + 1}`}
                              </Button>
                            ))}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Opens the full activity editor with all fields, attachments, and verification options.
                          </p>
                        </div>
                      ) : null;
                    })()}
                    {isEditing && editData && selectedJob.status !== "approved" && selectedJob.status !== "completed" && selectedJob.status !== "completed_auto" ? (
                      <>
                        <div className="space-y-2">
                          <Label htmlFor="activityType">Activity Type</Label>
                          <Select
                            value={editData.activityType || ""}
                            onValueChange={(value) => setEditData({ ...editData, activityType: value })}
                          >
                            <SelectTrigger id="activityType">
                              <SelectValue placeholder="Select activity type" />
                            </SelectTrigger>
                            <SelectContent>
                              {ACTIVITY_TYPES.map((type) => (
                                <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="employerName">Employer / Organization</Label>
                          <Input
                            id="employerName"
                            value={editData.employerName || ""}
                            onChange={(e) => setEditData({ ...editData, employerName: e.target.value })}
                            placeholder="Enter employer name"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor="startDate">Start Date</Label>
                            <Input
                              id="startDate"
                              type="date"
                              value={editData.startDate || ""}
                              onChange={(e) => setEditData({ ...editData, startDate: e.target.value })}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="endDate">End Date</Label>
                            <Input
                              id="endDate"
                              type="date"
                              value={editData.endDate || ""}
                              onChange={(e) => setEditData({ ...editData, endDate: e.target.value })}
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="hoursWorked">Hours Worked</Label>
                          <Input
                            id="hoursWorked"
                            type="number"
                            min="0"
                            step="0.5"
                            value={editData.hoursWorked || ""}
                            onChange={(e) => setEditData({ ...editData, hoursWorked: parseFloat(e.target.value) || 0 })}
                            placeholder="Enter hours"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="notes">Notes</Label>
                          <Textarea
                            id="notes"
                            value={editData.notes || ""}
                            onChange={(e) => setEditData({ ...editData, notes: e.target.value })}
                            placeholder="Additional notes..."
                            rows={3}
                          />
                        </div>
                      </>
                    ) : (
                      <div className="space-y-1 max-h-[400px] overflow-y-auto">
                        {displayData?.activityType && (
                          <ExtractedField 
                            label="Activity Type" 
                            value={getActivityTypeLabel(displayData.activityType)}
                            confidence={displayData.activityTypeConfidence}
                          />
                        )}
                        <ExtractedField 
                          label="Employer/Organization" 
                          value={displayData?.employerName?.value || displayData?.employerName}
                          confidence={displayData?.employerName?.confidence}
                          context={displayData?.employerName?.context}
                        />
                        <ExtractedField 
                          label="Employee Name" 
                          value={displayData?.employeeName?.value}
                          confidence={displayData?.employeeName?.confidence}
                          context={displayData?.employeeName?.context}
                        />
                        <ExtractedField 
                          label="Hours Worked" 
                          value={displayData?.hoursWorkedTotal?.value || displayData?.hoursWorked}
                          confidence={displayData?.hoursWorkedTotal?.confidence}
                          context={displayData?.hoursWorkedTotal?.context}
                        />
                        <ExtractedField 
                          label="Start Date" 
                          value={displayData?.dates?.payPeriodStart?.value || displayData?.activityDate || displayData?.startDate}
                          confidence={displayData?.dates?.payPeriodStart?.confidence}
                          context={displayData?.dates?.payPeriodStart?.context}
                        />
                        <ExtractedField 
                          label="End Date" 
                          value={displayData?.dates?.payPeriodEnd?.value || displayData?.endDate}
                          confidence={displayData?.dates?.payPeriodEnd?.confidence}
                          context={displayData?.dates?.payPeriodEnd?.context}
                        />
                        <ExtractedField 
                          label="Pay Date" 
                          value={displayData?.dates?.payDate?.value}
                          confidence={displayData?.dates?.payDate?.confidence}
                          context={displayData?.dates?.payDate?.context}
                        />
                        <ExtractedField 
                          label="Completion Date" 
                          value={displayData?.dates?.completionDate?.value}
                          confidence={displayData?.dates?.completionDate?.confidence}
                          context={displayData?.dates?.completionDate?.context}
                        />
                        {displayData?.dates?.otherDates?.map((date: any, i: number) => (
                          <ExtractedField 
                            key={`other-date-${i}`}
                            label={`Other Date ${i + 1}`}
                            value={date?.value}
                            confidence={date?.confidence}
                            context={date?.context}
                          />
                        ))}
                        <ExtractedField 
                          label="Pay Rate/Salary" 
                          value={displayData?.payRateOrSalaryAmount?.value ? 
                            `$${displayData.payRateOrSalaryAmount.value}${displayData.payRateOrSalaryAmount.period ? `/${displayData.payRateOrSalaryAmount.period}` : ''}` : null}
                          confidence={displayData?.payRateOrSalaryAmount?.confidence}
                          context={displayData?.payRateOrSalaryAmount?.context}
                        />
                        <ExtractedField 
                          label="Basis of Pay" 
                          value={displayData?.basisOfPay}
                        />
                        <ExtractedField 
                          label="Employer Address" 
                          value={displayData?.employerAddress?.value}
                          confidence={displayData?.employerAddress?.confidence}
                          context={displayData?.employerAddress?.context}
                        />
                        
                        {displayData?.enrolleeIdentifiers && (
                          <div className="mt-4 pt-2 border-t">
                            <p className="text-sm font-medium mb-2">Enrollee Information</p>
                            <ExtractedField 
                              label="Name" 
                              value={displayData.enrolleeIdentifiers.fullName?.value}
                              confidence={displayData.enrolleeIdentifiers.fullName?.confidence}
                              context={displayData.enrolleeIdentifiers.fullName?.context}
                            />
                            <ExtractedField 
                              label="Medicaid ID" 
                              value={displayData.enrolleeIdentifiers.medicaidId?.value}
                              confidence={displayData.enrolleeIdentifiers.medicaidId?.confidence}
                              context={displayData.enrolleeIdentifiers.medicaidId?.context}
                            />
                            <ExtractedField 
                              label="Date of Birth" 
                              value={displayData.enrolleeIdentifiers.dateOfBirth?.value}
                              confidence={displayData.enrolleeIdentifiers.dateOfBirth?.confidence}
                              context={displayData.enrolleeIdentifiers.dateOfBirth?.context}
                            />
                            <ExtractedField 
                              label="SSN" 
                              value={displayData.enrolleeIdentifiers.ssn?.value ? 
                                `***-**-${displayData.enrolleeIdentifiers.ssn.value.slice(-4)}` : null}
                              confidence={displayData.enrolleeIdentifiers.ssn?.confidence}
                              context={displayData.enrolleeIdentifiers.ssn?.context}
                            />
                            <ExtractedField 
                              label="Phone" 
                              value={displayData.enrolleeIdentifiers.phoneNumber?.value}
                              confidence={displayData.enrolleeIdentifiers.phoneNumber?.confidence}
                              context={displayData.enrolleeIdentifiers.phoneNumber?.context}
                            />
                            <ExtractedField 
                              label="Email" 
                              value={displayData.enrolleeIdentifiers.email?.value}
                              confidence={displayData.enrolleeIdentifiers.email?.confidence}
                              context={displayData.enrolleeIdentifiers.email?.context}
                            />
                            <ExtractedField 
                              label="Address" 
                              value={displayData.enrolleeIdentifiers.address?.value}
                              confidence={displayData.enrolleeIdentifiers.address?.confidence}
                              context={displayData.enrolleeIdentifiers.address?.context}
                            />
                          </div>
                        )}
                        
                        {displayData?.description && (
                          <div className="mt-4 pt-2 border-t">
                            <p className="text-sm text-muted-foreground mb-1">Description</p>
                            <p className="text-sm">{displayData.description}</p>
                          </div>
                        )}
                        
                        {displayData?.needsReview && displayData?.reviewReasons?.length > 0 && (
                          <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                            <p className="text-sm font-medium text-yellow-800">Needs Review</p>
                            <ul className="text-xs text-yellow-700 mt-1 list-disc list-inside">
                              {displayData.reviewReasons.map((reason: string, i: number) => (
                                <li key={i}>{reason}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        
                        {(!displayData || Object.keys(displayData).length === 0) && (
                          <p className="text-muted-foreground text-center py-4">
                            No data extracted yet. Document may still be processing.
                          </p>
                        )}
                        
                        {displayData && Object.keys(displayData).length > 0 && (
                          <div className="mt-4 pt-2 border-t">
                            <p className="text-sm font-medium mb-2">All Extracted Fields</p>
                            <div className="bg-muted/50 rounded-lg p-3 max-h-[300px] overflow-y-auto">
                              {renderAllFields(displayData)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {selectedJob.matchedEnrolleeId && selectedJob.matchedEnrolleeName && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <CheckCircle className="h-5 w-5 text-green-500" />
                      Enrollee Matched
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <User className="h-8 w-8 text-muted-foreground" />
                        <div>
                          <p className="font-medium">{selectedJob.matchedEnrolleeName}</p>
                          <p className="text-sm text-muted-foreground">
                            Matched by {selectedJob.matchResult?.method || selectedJob.enrolleeMatch?.method || "unknown"}
                          </p>
                        </div>
                      </div>
                      {selectedJob.status !== "approved" && 
                       selectedJob.status !== "archived" && 
                       selectedJob.status !== "completed" &&
                       selectedJob.status !== "completed_auto" && (
                        <Button
                          onClick={() => approveMutation.mutate(selectedJob.id)}
                          disabled={approveMutation.isPending}
                        >
                          {approveMutation.isPending ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          ) : (
                            <CheckCircle className="h-4 w-4 mr-2" />
                          )}
                          Approve & Create Activity
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {selectedJob.status === "completed_auto" && (selectedJob.matchResult?.activityIds?.length || selectedJob.enrolleeMatch?.activityIds?.length || selectedJob.activityId) && (
                <Card className="border-green-200 bg-green-50">
                  <CardContent className="pt-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-green-800">
                        <CheckCircle className="h-5 w-5 text-green-600" />
                        <span className="text-sm font-medium">Activity auto-created from this document</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          archiveMutation.mutate(selectedJob.id);
                          setSelectedJob(null);
                        }}
                        disabled={archiveMutation.isPending}
                        className="bg-white hover:bg-gray-50"
                      >
                        {archiveMutation.isPending ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Archive className="h-4 w-4 mr-2" />
                        )}
                        Clear Record
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {(selectedJob.matchResult?.autoCreateError || selectedJob.enrolleeMatch?.autoCreateError) && (
                <Card className="border-yellow-200 bg-yellow-50">
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2 text-yellow-800">
                      <AlertCircle className="h-5 w-5 text-yellow-600" />
                      Auto-Create Warning
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-yellow-700">
                      {selectedJob.matchResult?.autoCreateError || selectedJob.enrolleeMatch?.autoCreateError}
                    </p>
                    <p className="text-xs text-yellow-600 mt-2">
                      You can manually approve and create the activity using the button above.
                    </p>
                  </CardContent>
                </Card>
              )}

              {(selectedJob.status === "approved" || selectedJob.status === "completed") && (
                <Card className="border-green-200 bg-green-50">
                  <CardContent className="pt-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-green-800">
                        <CheckCircle className="h-5 w-5 text-green-600" />
                        <span className="text-sm font-medium">Activity created successfully</span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          archiveMutation.mutate(selectedJob.id);
                          setSelectedJob(null);
                        }}
                        disabled={archiveMutation.isPending}
                        className="bg-white hover:bg-gray-50"
                      >
                        {archiveMutation.isPending ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Archive className="h-4 w-4 mr-2" />
                        )}
                        Clear Record
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {selectedJob.status !== "approved" && 
               selectedJob.status !== "archived" && 
               !selectedJob.matchedEnrolleeId && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Manual Enrollee Match</CardTitle>
                    <CardDescription>
                      Search and select an enrollee to link this document
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="relative md:col-span-2">
                        <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Name, Medicaid ID, or email (2+ chars)..."
                          value={enrolleeSearch}
                          onChange={(e) => setEnrolleeSearch(e.target.value)}
                          className="pl-10"
                        />
                      </div>
                      <div className="relative">
                        <Input
                          placeholder="Street address (2+ chars)..."
                          value={addressSearch}
                          onChange={(e) => setAddressSearch(e.target.value)}
                        />
                      </div>
                      <div className="relative">
                        <Input
                          placeholder="Phone number (3+ digits)..."
                          value={phoneSearch}
                          onChange={(e) => setPhoneSearch(e.target.value)}
                        />
                      </div>
                    </div>
                    
                    {searchLoading && hasValidSearch && (
                      <div className="flex items-center justify-center py-4">
                        <Loader2 className="h-6 w-6 animate-spin" />
                      </div>
                    )}
                    
                    {enrolleeResults?.enrollees && enrolleeResults.enrollees.length > 0 && (
                      <div className="border rounded-lg divide-y max-h-60 overflow-y-auto">
                        {enrolleeResults.enrollees.map((enrollee) => (
                          <div
                            key={enrollee.id}
                            className="p-3 hover:bg-muted flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                              <User className="h-6 w-6 text-muted-foreground shrink-0" />
                              <div className="min-w-0">
                                <p className="font-medium truncate">
                                  {enrollee.firstName} {enrollee.lastName}
                                </p>
                                <p className="text-sm text-muted-foreground truncate">
                                  {enrollee.medicaidId && <span>ID: {enrollee.medicaidId}</span>}
                                  {enrollee.medicaidId && enrollee.email && <span> | </span>}
                                  {enrollee.email}
                                </p>
                                {(enrollee.address || enrollee.phone) && (
                                  <p className="text-xs text-muted-foreground truncate">
                                    {enrollee.address && <span>{enrollee.address}</span>}
                                    {enrollee.address && enrollee.city && <span>, {enrollee.city}</span>}
                                    {enrollee.phone && <span> | {enrollee.phone}</span>}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  fetchEnrolleePreview(enrollee.id);
                                }}
                                disabled={previewEnrolleeLoading}
                                title="Preview enrollee details"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button 
                                variant="outline" 
                                size="sm" 
                                disabled={matchMutation.isPending}
                                onClick={() => {
                                  matchMutation.mutate({
                                    jobId: selectedJob.id,
                                    enrolleeId: enrollee.id,
                                  });
                                }}
                              >
                                Select
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    
                    {hasValidSearch && 
                     !searchLoading && 
                     enrolleeResults?.enrollees?.length === 0 && (
                      <p className="text-center text-muted-foreground py-4">
                        No enrollees found matching your search criteria
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={previewModalOpen} onOpenChange={setPreviewModalOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              Enrollee Preview
            </DialogTitle>
            <DialogDescription>
              Review enrollee details before selecting for match
            </DialogDescription>
          </DialogHeader>
          
          {previewEnrollee && (
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Demographics</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-muted-foreground">Name:</span>
                    <span className="ml-2 font-medium">
                      {previewEnrollee.enrollee.firstName} {previewEnrollee.enrollee.lastName}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Medicaid ID:</span>
                    <span className="ml-2 font-medium">{previewEnrollee.enrollee.medicaidId || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Email:</span>
                    <span className="ml-2 font-medium">{previewEnrollee.enrollee.email || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Phone:</span>
                    <span className="ml-2 font-medium">{previewEnrollee.enrollee.phone || "N/A"}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">DOB:</span>
                    <span className="ml-2 font-medium">
                      {previewEnrollee.enrollee.birthdate 
                        ? format(new Date(previewEnrollee.enrollee.birthdate), "MM/dd/yyyy")
                        : "N/A"}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-muted-foreground">Address:</span>
                    <span className="ml-2 font-medium">
                      {[
                        previewEnrollee.enrollee.address,
                        previewEnrollee.enrollee.city,
                        previewEnrollee.enrollee.state,
                        previewEnrollee.enrollee.zipCode
                      ].filter(Boolean).join(", ") || "N/A"}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {previewEnrollee.compliance && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Current Month Compliance</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm">
                    <div className="flex items-center gap-4">
                      <Badge variant={previewEnrollee.compliance.status === "compliant" ? "default" : "destructive"}>
                        {previewEnrollee.compliance.status}
                      </Badge>
                      <span>
                        {previewEnrollee.compliance.reportedHours} / {previewEnrollee.compliance.requiredHours} hours
                      </span>
                    </div>
                  </CardContent>
                </Card>
              )}

              {previewEnrollee.recentActivities.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Recent Activities ({previewEnrollee.recentActivities.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {previewEnrollee.recentActivities.map((activity) => (
                      <div key={activity.id} className="flex justify-between text-sm border-b pb-2 last:border-0">
                        <div>
                          <span className="font-medium">{getActivityTypeLabel(activity.type)}</span>
                          {activity.organization && <span className="text-muted-foreground"> - {activity.organization}</span>}
                        </div>
                        <div className="text-right text-muted-foreground">
                          <span>{activity.hours}h</span>
                          <span className="ml-2">{format(new Date(activity.date), "MM/dd/yy")}</span>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {previewEnrollee.activeAlerts.length > 0 && (
                <Card className="border-yellow-200">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-yellow-600" />
                      Active Alerts ({previewEnrollee.activeAlerts.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {previewEnrollee.activeAlerts.map((alert) => (
                      <div key={alert.id} className="flex justify-between text-sm">
                        <Badge variant={alert.severity === "high" ? "destructive" : "secondary"}>
                          {alert.severity}
                        </Badge>
                        <span className="flex-1 ml-2">{alert.title}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {previewEnrollee.activeExemptions.length > 0 && (
                <Card className="border-blue-200">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Active Exemptions ({previewEnrollee.activeExemptions.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {previewEnrollee.activeExemptions.map((exemption) => (
                      <div key={exemption.id} className="flex justify-between text-sm">
                        <span className="font-medium">{exemption.type}</span>
                        <span className="text-muted-foreground">
                          {format(new Date(exemption.startDate), "MM/dd/yy")}
                          {exemption.endDate && ` - ${format(new Date(exemption.endDate), "MM/dd/yy")}`}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          <div className="flex justify-end mt-4">
            <Button variant="outline" onClick={() => setPreviewModalOpen(false)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={activityEditOpen} onOpenChange={(open) => {
        setActivityEditOpen(open);
        if (!open) setActivityEditData(null);
      }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {activityEditData ? (activityEditData.source === 'case_manager_intake' ? "Edit Activity" : "View Activity") : "Loading Activity..."}
            </DialogTitle>
            {activityEditData && (
              <DialogDescription>
                Source: {activityEditData.source || "unknown"}
              </DialogDescription>
            )}
          </DialogHeader>
          {activityEditLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : activityEditData ? (
            <ActivityForm
              key={activityEditData.id}
              activity={activityEditData}
              onCancel={() => {
                setActivityEditOpen(false);
                setActivityEditData(null);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
