import React, { useState, useEffect, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Search, Users, FileText, Eye, Activity as ActivityIcon, AlertCircle, CheckCircle, Clock, Download, Paperclip, X, ChevronDown, ChevronUp, ClipboardList, Plus, ArrowLeft, Trash2, User as UserIcon, ArrowUpDown, ArrowUp, ArrowDown, Edit, Edit2, XCircle, AlertTriangle, LogOut, Upload as UploadIcon, Shield, Database, Loader2, LayoutDashboard, Save, RotateCcw, Mail, Brain } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiRequest } from "@/lib/queryClient";
import { EditButton, DeleteButton } from "@/components/ui/action-buttons";
import { ActivityList } from "@/components/activity-list";
import { AttachmentViewer } from "@/components/AttachmentViewer";
import { AttachmentUploadForm, type AttachmentUploadFormHandle } from "@/components/AttachmentUploadForm";
import { ActivityForm } from "@/components/activity-form";
import { ActivityDetailDialog } from "@/components/activity-detail-dialog";
import { EnrolleeActivitiesTab, EnrolleeAlertsTab } from "@/components/enrollee-compliance-tabs";
import { RedeterminationReviewList } from "@/components/redetermination-review-list";
import { RedeterminationReviewDetail } from "@/components/redetermination-review-detail";
import { MonthlyComplianceProgressBar } from "@/components/monthly-compliance-progress-bar";
import { RedeterminationSettingsCard } from "@/components/state-dashboard/RedeterminationSettingsCard";
import { AlertsManagementCard } from "@/components/state-dashboard/AlertsManagementCard";
import { CaseWorkerManagementCard, type CaseWorker } from "@/components/state-dashboard/CaseWorkerManagementCard";
import { EnrolleesCard } from "@/components/state-dashboard/EnrolleesCard";
import { ExemptionsCard } from "@/components/state-dashboard/ExemptionsCard";
import { format } from "date-fns";
import type { Activity, UserExemptionHistory, User } from "@shared/schema";

interface ActivityAttachment {
  id: string;
  originalName: string;
  fileSize: number;
  fileType: string;
  uploadedAt: string;
}

interface MonthlyRecord {
  year: number;
  month: number;
  complianceStatus: string;
  reportedHours: number | null;
  requiredHours: number | null;
  exemptionName?: string | null;
  exemptionEffectiveDate?: string | null;
  exemptionExpirationDate?: string | null;
  reason?: string | null;
  activityCount?: number | null;
  daysInMonth?: number | null;
  exemptDays?: number | null;
  eligibleDays?: number | null;
  baseRequiredHours?: number | null;
}

export interface Enrollee {
  id: string;
  username?: string;
  firstName: string;
  lastName: string;
  email: string;
  medicaidState: string;
  medicaidId?: string;
  // Single month view fields
  currentMonthHours?: number;
  complianceStatus?: string;
  reportedHours?: number | null;
  requiredHours?: number | null;
  exemptionName?: string | null;
  reason?: string | null;
  daysInMonth?: number | null;
  exemptDays?: number | null;
  eligibleDays?: number | null;
  baseRequiredHours?: number | null;
  // Multi-month view fields (lazy loaded)
  months?: MonthlyRecord[];
  totalMonths?: number;
  compliantMonths?: number;
  // Alert fields
  alertCount?: number;
  // Redetermination fields
  nextRedeterminationDue?: Date | string | null;
  lastRedeterminationDate?: Date | string | null;
}

// Extended type for state dashboard exemptions with joined user data
export type StateExemption = UserExemptionHistory & {
  username?: string;
  firstName?: string; 
  lastName?: string;
  userEmail?: string;
  userMedicaidId?: string;
  medicaidExemptionName?: string;
  userState?: string;
  abbreviation?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  duration?: string;
  approvedStartDate?: string;
  defaultDurationMonths?: number;
  minDurationMonths?: number;
  maxDurationMonths?: number;
  allowsPermanent?: boolean;
  userBirthdate?: string;
  lastModifiedByName?: string;
};

type SortField = 'requestDate' | 'status' | 'username' | 'medicaidExemptionName';
type SortDirection = 'asc' | 'desc';
type EnrolleeSortField = 'enrollee' | 'medicaidId' | 'state' | 'status' | 'hours' | 'exemptions' | 'alertCount';

function StateDashboard() {
  const { user, isLoading: authLoading, logout, isLoggingOut } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  
  // Early redirect guard: prevent access by admin users and enrollees
  useEffect(() => {
    if (!user) return;
    
    const userRole = user.userRole || 'enrollee';
    
    if (user.isAdmin || userRole === 'admin') {
      toast({
        title: "Access Denied",
        description: "Admin users cannot access the state portal. Redirecting to admin dashboard...",
        variant: "destructive",
      });
      setLocation("/admin");
    } else if (userRole === 'enrollee') {
      toast({
        title: "Access Denied",
        description: "Enrollees cannot access the state portal. Redirecting to your dashboard...",
        variant: "destructive",
      });
      setLocation("/dashboard");
    }
  }, [user, toast, setLocation]);
  
  // Shared cross-card state (selections, modals, alerts)
  const [selectedStateFilter, setSelectedStateFilter] = useState("all"); // Admin state filter
  const [monthYearFilter, setMonthYearFilter] = useState("current"); // Shared month filter for queries
  const [enrolleeSearch, setEnrolleeSearch] = useState(""); // Shared enrollee search
  const [enrolleeStatusFilter, setEnrolleeStatusFilter] = useState("all"); // Shared status filter  
  const [alertSeverityFilter, setAlertSeverityFilter] = useState("all"); // Alert severity filter
  const [alertReviewStatusFilter, setAlertReviewStatusFilter] = useState("all"); // Alert review status filter
  const [isEnrolleeReviewCollapsed, setIsEnrolleeReviewCollapsed] = useState(true);
  const [isExemptionReviewCollapsed, setIsExemptionReviewCollapsed] = useState(true);
  const [isRedeterminationReviewCollapsed, setIsRedeterminationReviewCollapsed] = useState(true);
  const [selectedEnrollee, setSelectedEnrollee] = useState<Enrollee | null>(null);
  const [selectedEnrolleeForDetails, setSelectedEnrolleeForDetails] = useState<Enrollee | null>(null);
  const [showActivitiesModal, setShowActivitiesModal] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [showActivityDetailsModal, setShowActivityDetailsModal] = useState(false);
  const [activityModalMode, setActivityModalMode] = useState<'view' | 'edit'>('view');
  const [showEnrolleesExportDialog, setShowEnrolleesExportDialog] = useState(false);
  const [enrolleesExportType, setEnrolleesExportType] = useState<'activities' | 'alerts' | 'alerts-with-activities'>('activities');
  const [enrolleesExportFormat, setEnrolleesExportFormat] = useState<'csv' | 'json'>('csv');

  // DEBUG: Track component mount
  useEffect(() => {
    console.log('🟣 StateDashboard MOUNTED');
    return () => {
      console.log('🟣 StateDashboard UNMOUNTING');
    };
  }, []);

  // Attachment viewer state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerFile, setViewerFile] = useState<{ url: string; downloadUrl?: string; name: string; type: string } | null>(null);
  
  // Attachment list dialog state
  const [showAttachmentListDialog, setShowAttachmentListDialog] = useState(false);
  const [selectedActivityForAttachments, setSelectedActivityForAttachments] = useState<string | null>(null);
  const [activityAttachmentsList, setActivityAttachmentsList] = useState<ActivityAttachment[]>([]);
  
  // Export dialog state
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportType, setExportType] = useState<'alerts' | 'compliance'>('compliance');
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [exportIncludeActivities, setExportIncludeActivities] = useState(false);

  // Exemption portal state with localStorage persistence (like activity modal)
  const [selectedExemptionId, setSelectedExemptionIdRaw] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('exemption-detail-id') || null;
    }
    return null;
  });
  const [viewMode, setViewModeRaw] = useState<"list" | "details">(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('exemption-detail-open');
      return saved === 'true' ? 'details' : 'list';
    }
    return 'list';
  });

  // Track if opened from external link (analytics new tab)
  const [openedFromExternalLink, setOpenedFromExternalLink] = useState(false);

  // Redetermination review portal state - store full review object (no localStorage restoration)
  const [selectedRedeterminationReview, setSelectedRedeterminationReviewRaw] = useState<any | null>(null);
  const [redeterminationViewMode, setRedeterminationViewModeRaw] = useState<"list" | "details">("list");

  // Wrapped setters to persist to localStorage (prevents closing on query invalidation)
  const setSelectedExemptionId = (id: string | null) => {
    if (id) {
      localStorage.setItem('exemption-detail-id', id);
      localStorage.setItem('exemption-detail-open', 'true');
    } else {
      localStorage.removeItem('exemption-detail-id');
      localStorage.removeItem('exemption-detail-open');
    }
    setSelectedExemptionIdRaw(id);
  };

  const setViewMode = (mode: "list" | "details") => {
    if (mode === 'details') {
      localStorage.setItem('exemption-detail-open', 'true');
    } else {
      localStorage.removeItem('exemption-detail-id');
      localStorage.removeItem('exemption-detail-open');
    }
    setViewModeRaw(mode);
  };

  const setSelectedRedeterminationReview = (review: any | null) => {
    if (review) {
      localStorage.setItem('redetermination-detail-id', review.id);
      localStorage.setItem('redetermination-detail-open', 'true');
    } else {
      localStorage.removeItem('redetermination-detail-id');
      localStorage.removeItem('redetermination-detail-open');
    }
    setSelectedRedeterminationReviewRaw(review);
  };

  const setRedeterminationViewMode = (mode: "list" | "details") => {
    if (mode === 'details') {
      localStorage.setItem('redetermination-detail-open', 'true');
    } else {
      localStorage.removeItem('redetermination-detail-id');
      localStorage.removeItem('redetermination-detail-open');
    }
    setRedeterminationViewModeRaw(mode);
  };
  const [actionType, setActionType] = useState<"approve" | "deny" | "review" | "edit" | "waiting_on_enrollee" | "reset_to_requested" | null>(null);
  const [showDialog, setShowDialog] = useState(false);
  
  // We'll add the useEffect after selectedExemption is defined
  const [enrolleeSortField, setEnrolleeSortField] = useState<EnrolleeSortField>('enrollee');
  const [enrolleeSortDirection, setEnrolleeSortDirection] = useState<SortDirection>('asc');
  const [denialReason, setDenialReason] = useState("");
  const [waitingMessage, setWaitingMessage] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [approvalComments, setApprovalComments] = useState("");
  const [durationApproved, setDurationApproved] = useState<number | undefined>();
  const [effectiveDate, setEffectiveDate] = useState("");
  const [expirationDate, setExpirationDate] = useState("");
  const [isPermanent, setIsPermanent] = useState(false);
  const [newNote, setNewNote] = useState("");
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [newUserNote, setNewUserNote] = useState("");
  const [noteToDelete, setNoteToDelete] = useState<string | null>(null);
  
  const [isAddingUserNote, setIsAddingUserNote] = useState(false);
  
  // Refs for focusing note textareas
  const internalNoteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const userNoteTextareaRef = useRef<HTMLTextAreaElement>(null);
  
  // Refs for focusing action dialog textareas
  const approvalCommentsRef = useRef<HTMLTextAreaElement>(null);
  const denialReasonRef = useRef<HTMLTextAreaElement>(null);
  const waitingMessageRef = useRef<HTMLTextAreaElement>(null);
  const resetMessageRef = useRef<HTMLTextAreaElement>(null);
  
  // Focus textarea when adding internal note
  useEffect(() => {
    if (isAddingNote && internalNoteTextareaRef.current) {
      internalNoteTextareaRef.current.focus();
    }
  }, [isAddingNote]);
  
  // Focus textarea when adding user note
  useEffect(() => {
    if (isAddingUserNote && userNoteTextareaRef.current) {
      userNoteTextareaRef.current.focus();
    }
  }, [isAddingUserNote]);
  
  // Focus appropriate textarea when action dialog opens
  useEffect(() => {
    if (actionType) {
      // Small delay to ensure the DOM has updated
      setTimeout(() => {
        switch (actionType) {
          case 'approve':
            if (approvalCommentsRef.current) {
              approvalCommentsRef.current.focus();
            }
            break;
          case 'deny':
            if (denialReasonRef.current) {
              denialReasonRef.current.focus();
            }
            break;
          case 'waiting_on_enrollee':
            if (waitingMessageRef.current) {
              waitingMessageRef.current.focus();
            }
            break;
          case 'reset_to_requested':
            if (resetMessageRef.current) {
              resetMessageRef.current.focus();
            }
            break;
        }
      }, 100);
    }
  }, [actionType]);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [editingDescriptionId, setEditingDescriptionId] = useState<string | null>(null);
  const [editingDescriptionText, setEditingDescriptionText] = useState("");
  const [showEnrolleeExemptionsDialog, setShowEnrolleeExemptionsDialog] = useState(false);
  const [selectedEnrolleeForExemptions, setSelectedEnrolleeForExemptions] = useState<Enrollee | null>(null);
  const [expandedEnrollees, setExpandedEnrollees] = useState<Set<string>>(new Set());
  const [enrolleeViewMode, setEnrolleeViewMode] = useState<Map<string, 'months' | 'alerts'>>(new Map()); // Track which mode each enrollee is in
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());
  const [expandedAlerts, setExpandedAlerts] = useState<Set<string>>(new Set()); // Track which alerts are expanded to show activities
  const [monthActivitiesCache, setMonthActivitiesCache] = useState<Map<string, (Activity & { attachmentCount?: number; firstAttachmentName?: string })[]>>(new Map());
  const [enrolleeAlertsCache, setEnrolleeAlertsCache] = useState<Map<string, any[]>>(new Map()); // Cache alert data per enrollee
  const [loadingMonthActivities, setLoadingMonthActivities] = useState<Set<string>>(new Set());
  const [loadingAlerts, setLoadingAlerts] = useState<Set<string>>(new Set()); // Track which enrollees are loading alerts
  
  // Exemption attachment upload state
  const [exemptionAttachmentToDelete, setExemptionAttachmentToDelete] = useState<{id: string, name: string} | null>(null);
  const exemptionUploadFormRef = useRef<AttachmentUploadFormHandle>(null);

  // Clear caches when filters change to prevent showing stale data
  useEffect(() => {
    setMonthActivitiesCache(new Map());
    setEnrolleeAlertsCache(new Map());
    setExpandedMonths(new Set());
    setExpandedAlerts(new Set());
    setExpandedEnrollees(new Set());
    setEnrolleeViewMode(new Map());
  }, [monthYearFilter, selectedStateFilter, enrolleeSearch]);

  // NOTE: Auto-calculate expiration useEffect moved to after medicaidExemptionTypes is defined

  // Note: Pre-populate useEffect moved to after selectedExemption is defined

  // User data query for currentUser
  const { data: currentUser } = useQuery<User>({
    queryKey: ["/api/user"]
  });

  // Handle adding internal notes
  const handleAddNote = () => {
    if (!selectedExemption || !newNote.trim()) return;
    addNoteMutation.mutate({
      exemptionId: selectedExemption.id,
      noteText: newNote.trim(),
      authorType: "state_admin",
      isInternal: true
    });
  };

  // Handle adding user notes (notes to requester)
  const handleAddUserNote = () => {
    if (!selectedExemption || !newUserNote.trim()) return;
    addUserNoteMutation.mutate({
      exemptionId: selectedExemption.id,
      noteText: newUserNote.trim(),
      authorType: "state_admin",
      isInternal: false
    });
  };

  // Handle enrollee exemptions button click
  const handleEnrolleeExemptionsClick = (enrollee: Enrollee) => {
    setSelectedEnrolleeForExemptions(enrollee);
    setShowEnrolleeExemptionsDialog(true);
  };

  // Handle exemption status badge click to edit exemption
  const handleExemptionStatusClick = (exemption: StateExemption) => {
    setSelectedExemptionId(exemption.id);
    setViewMode("details");
    setShowEnrolleeExemptionsDialog(false); // Close the exemptions dialog
  };

  // Get exemption count for enrollee
  const getEnrolleeExemptionCount = (enrolleeId: string) => {
    return exemptions.filter(exemption => exemption.userId === enrolleeId).length;
  };

  // Handle status updates
  const handleStatusUpdate = () => {
    if (!selectedExemption || !actionType) return;

    let updates: any = {};

    switch (actionType) {
      case "approve":
        updates = {
          status: "approved",
          durationApproved,
          effectiveDate: effectiveDate || undefined,
          expirationDate: expirationDate || undefined,
          isPermanent
        };
        break;
      case "deny":
        updates = {
          status: "denied",
          denialReason: denialReason.trim()
        };
        break;
      case "review":
        updates = {
          status: "under_review"
        };
        break;
      case "waiting_on_enrollee":
        updates = {
          status: "waiting_on_enrollee",
          waitingMessage: waitingMessage.trim()
        };
        break;
      case "reset_to_requested":
        updates = {
          status: "requested",
          resetMessage: resetMessage.trim()
        };
        break;
    }

    updateStatusMutation.mutate({
      exemptionId: selectedExemption.id,
      updates
    });
  };

  // Initialize approval form
  const initializeApprovalForm = () => {
    if (!selectedExemption) {
      return;
    }
    
    // Set default effective date to today if not set
    if (!effectiveDate) {
      setEffectiveDate(new Date().toISOString().split('T')[0]);
    }
    
    // Find the exemption type details to check for age-based auto-calculation
    const exemptionType = medicaidExemptionTypes.find(
      (type: any) => type.id === selectedExemption.medicaidExemptionId
    );
    
    // Auto-calculate expiration based on defaultAgeForExemption if available
    if (exemptionType?.defaultAgeForExemption && selectedExemption.userBirthdate) {
      const birthDate = selectedExemption.userBirthdate.split('T')[0]; // Get YYYY-MM-DD
      const targetAge = exemptionType.defaultAgeForExemption;
      
      // Parse birthdate components
      const [birthYear, birthMonth, birthDay] = birthDate.split('-').map(Number);
      
      // Calculate target year (birth year + age)
      const targetYear = birthYear + targetAge;
      
      // Format as YYYY-MM-DD (same month/day as birth)
      const autoExpiration = `${targetYear}-${birthMonth.toString().padStart(2, '0')}-${birthDay.toString().padStart(2, '0')}`;
      
      setExpirationDate(autoExpiration);
    }
    // Otherwise, calculate expiration date based on duration if set
    else if (durationApproved && effectiveDate) {
      const effective = new Date(effectiveDate);
      const expiration = new Date(effective);
      expiration.setMonth(expiration.getMonth() + durationApproved);
      setExpirationDate(expiration.toISOString().split('T')[0]);
    }
  };

  // Fetch enrollees with compliance data for selected month
  const { data: enrollees = [], isLoading: enrolleesLoading } = useQuery<Enrollee[]>({
    queryKey: ["/api/state/enrollees", {
      month: monthYearFilter,
      state: selectedStateFilter,
      search: enrolleeSearch,
      viewTab: enrolleeStatusFilter !== "all" ? enrolleeStatusFilter : undefined,
      alertSeverity: alertSeverityFilter !== "all" ? alertSeverityFilter : undefined,
      alertReviewStatus: alertReviewStatusFilter !== "all" ? alertReviewStatusFilter : undefined,
    }],
    queryFn: async () => {
      const params = new URLSearchParams();
      
      // Month filter - pass all values to backend
      if (monthYearFilter && monthYearFilter !== "current") {
        params.append("month", monthYearFilter);
      }
      
      // State filter (for admins)
      if (user?.isAdmin && selectedStateFilter !== "all") {
        params.append("state", selectedStateFilter);
      }
      
      // Search filter
      if (enrolleeSearch) {
        params.append("search", enrolleeSearch);
      }
      
      // View Tab filter (which tab is active)
      if (enrolleeStatusFilter !== "all") {
        params.append("viewTab", enrolleeStatusFilter);
      }
      
      // Alert severity filter
      if (alertSeverityFilter !== "all") {
        params.append("alertSeverity", alertSeverityFilter);
      }
      
      // Alert review status filter
      if (alertReviewStatusFilter !== "all") {
        params.append("alertReviewStatus", alertReviewStatusFilter);
      }
      
      const url = `/api/state/enrollees?${params.toString()}`;
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to fetch enrollees');
      const data = await response.json();
      
      // DEBUG: Check what we received from API
      if (data.length > 0) {
        const sample = data[0];
        console.log('🔍 Frontend received enrollee data, sample:', {
          id: sample.id,
          firstName: sample.firstName,
          nextRedeterminationDue: sample.nextRedeterminationDue,
          lastRedeterminationDate: sample.lastRedeterminationDate,
          hasNextDue: !!sample.nextRedeterminationDue,
          hasLastDate: !!sample.lastRedeterminationDate,
          allKeys: Object.keys(sample)
        });
      }
      
      return data;
    },
    enabled: !!user, // Wait for user data to be loaded
  });

  // Lazy load monthly data for expanded enrollees
  const [enrolleeMonthsCache, setEnrolleeMonthsCache] = useState<Map<string, MonthlyRecord[]>>(new Map());
  const [loadingMonths, setLoadingMonths] = useState<Set<string>>(new Set());

  // Clear cache when month filter changes
  useEffect(() => {
    setEnrolleeMonthsCache(new Map());
    setLoadingMonths(new Set());
    setMonthActivitiesCache(new Map());
    setLoadingMonthActivities(new Set());
    setExpandedMonths(new Set());
  }, [monthYearFilter]);

  const fetchEnrolleeMonths = async (enrolleeId: string) => {
    // Skip if already cached
    if (enrolleeMonthsCache.has(enrolleeId)) {
      return;
    }

    // Skip if already loading
    if (loadingMonths.has(enrolleeId)) {
      return;
    }

    // Mark as loading
    setLoadingMonths(prev => new Set(prev).add(enrolleeId));

    try {
      const params = new URLSearchParams();
      if (monthYearFilter && monthYearFilter !== "current") {
        params.append("month", monthYearFilter);
      }

      const response = await fetch(
        `/api/state/enrollees/${enrolleeId}/months?${params.toString()}`,
        { credentials: 'include' }
      );
      
      if (!response.ok) throw new Error('Failed to fetch enrollee months');
      
      const months: MonthlyRecord[] = await response.json();
      
      // Cache the months
      setEnrolleeMonthsCache(prev => new Map(prev).set(enrolleeId, months));
    } catch (error) {
      console.error('Error fetching enrollee months:', error);
      toast({
        title: "Error",
        description: "Failed to load monthly compliance data",
        variant: "destructive",
      });
    } finally {
      // Remove from loading set
      setLoadingMonths(prev => {
        const newSet = new Set(prev);
        newSet.delete(enrolleeId);
        return newSet;
      });
    }
  };

  // Fetch exemptions for detail modal (minimal query without pagination/filters)
  const { data: exemptionsData, isLoading: exemptionsLoading } = useQuery<{
    exemptions: StateExemption[];
    total: number;
  }>({
    queryKey: ["/api/state-dashboard/exemptions", {
      stateFilter: selectedStateFilter,
      isAdmin: user?.isAdmin,
      minimal: true  // Just for detail modal, not the main list
    }],
    queryFn: async () => {
      const params = new URLSearchParams();
      
      // Add admin state filter if selected
      if (user?.isAdmin && selectedStateFilter !== "all") {
        params.append("adminStateFilter", selectedStateFilter);
      }
      
      // Fetch all without pagination for detail modal
      params.append("page", "1");
      params.append("limit", "9999");
      
      const url = `/api/state-dashboard/exemptions${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to fetch exemptions');
      
      return response.json();
    },
    enabled: !!user,
  });

  const exemptions = exemptionsData?.exemptions || [];

  // Fetch medicaid exemption types for filter dropdown
  const { data: medicaidExemptionTypes = [] } = useQuery<any[]>({
    queryKey: ["/api/medicaid-exemptions"],
    enabled: !!user,
  });

  // Fetch unique alert types for filter dropdown
  const { data: alertTypes = [] } = useQuery<string[]>({
    queryKey: ["/api/state/alert-types"],
    enabled: !!user,
  });

  // Fetch case workers (state admin only)
  const { data: caseWorkers = [], isLoading: caseWorkersLoading } = useQuery<CaseWorker[]>({
    queryKey: ["/api/admin/case-workers"],
    enabled: !!user && user.userRole !== 'case_worker',
    staleTime: 30000, // Consider data fresh for 30 seconds
    refetchOnMount: false, // Don't refetch when component remounts
    refetchOnWindowFocus: false, // Don't refetch on window focus
  });

  // Fetch current user's case manager record (if they're a case worker)
  const { data: currentCaseManager } = useQuery<CaseWorker>({
    queryKey: ["/api/case-workers/me"],
    queryFn: async () => {
      const response = await fetch("/api/case-workers/me", { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch case manager details");
      return response.json();
    },
    enabled: !!user && user.userRole === 'case_worker',
  });

  // Filter exemption types based on case worker's authorized exemptions
  const allowedExemptionTypes = user?.userRole === 'case_worker' && currentCaseManager?.exemptionFilters
    ? medicaidExemptionTypes.filter(type => currentCaseManager.exemptionFilters.includes(type.id))
    : medicaidExemptionTypes;

  // Helper function to convert exemption IDs to names
  const getExemptionName = (exemptionId: string): string => {
    const exemption = medicaidExemptionTypes.find((type: any) => type.id === exemptionId);
    return exemption?.exemptionName || exemptionId;
  };

  // Get the selected exemption from the list using the ID - with loading protection
  const selectedExemption = selectedExemptionId ? exemptions.find(e => e.id === selectedExemptionId) || null : null;

  // Note: selectedRedeterminationReview is stored directly in state (set by click handler)
  // No need to fetch and find from a list - the review object is passed from the child component

  // Manage dialog visibility
  useEffect(() => {
    const shouldShow = !!(actionType && selectedExemption);
    setShowDialog(shouldShow);
  }, [actionType, selectedExemption]);
  
  // Initialize approval form when approve dialog opens
  useEffect(() => {
    if (actionType === "approve" && selectedExemption && medicaidExemptionTypes.length > 0) {
      // Set default effective date to today if not set
      if (!effectiveDate) {
        setEffectiveDate(new Date().toISOString().split('T')[0]);
      }
      
      // Find the exemption type details to check for age-based auto-calculation
      const exemptionType = medicaidExemptionTypes.find(
        (type: any) => type.id === selectedExemption.medicaidExemptionId
      );
      
      // Auto-calculate expiration based on defaultAgeForExemption if available
      if (exemptionType?.defaultAgeForExemption && selectedExemption.userBirthdate) {
        const birthDate = selectedExemption.userBirthdate.split('T')[0]; // Get YYYY-MM-DD
        const targetAge = exemptionType.defaultAgeForExemption;
        
        // Parse birthdate components
        const [birthYear, birthMonth, birthDay] = birthDate.split('-').map(Number);
        
        // Calculate target year (birth year + age)
        const targetYear = birthYear + targetAge;
        
        // Format as YYYY-MM-DD (same month/day as birth)
        const autoExpiration = `${targetYear}-${birthMonth.toString().padStart(2, '0')}-${birthDay.toString().padStart(2, '0')}`;
        
        setExpirationDate(autoExpiration);
      }
      // Otherwise, calculate expiration date based on duration if set
      else if (durationApproved && effectiveDate && !expirationDate) {
        const effective = new Date(effectiveDate);
        const expiration = new Date(effective);
        expiration.setMonth(expiration.getMonth() + durationApproved);
        const calculated = expiration.toISOString().split('T')[0];
        setExpirationDate(calculated);
      }
    }
  }, [actionType, selectedExemption, medicaidExemptionTypes]);

  // Restore exemption detail screen from localStorage or URL params when exemptions load
  useEffect(() => {
    if (exemptions.length > 0 && !exemptionsLoading) {
      // Check URL params first (for new tab opening from analytics)
      const urlParams = new URLSearchParams(window.location.search);
      const openExemptionId = urlParams.get('openExemption');
      
      if (openExemptionId) {
        const exemptionExists = exemptions.find(e => e.id === openExemptionId);
        if (exemptionExists) {
          setSelectedExemptionIdRaw(openExemptionId);
          setViewModeRaw('details');
          setOpenedFromExternalLink(true);
          // Clean up URL param after reading
          window.history.replaceState({}, '', '/state-dashboard');
        }
        return;
      }
      
      // Fall back to localStorage
      const savedId = localStorage.getItem('exemption-detail-id');
      const savedOpen = localStorage.getItem('exemption-detail-open');
      
      if (savedId && savedOpen === 'true') {
        // Check if the exemption still exists in the loaded data
        const exemptionExists = exemptions.find(e => e.id === savedId);
        if (exemptionExists) {
          // Restore the state if exemption exists
          setSelectedExemptionIdRaw(savedId);
          setViewModeRaw('details');
        } else {
          // Clean up localStorage if exemption no longer exists
          localStorage.removeItem('exemption-detail-id');
          localStorage.removeItem('exemption-detail-open');
        }
      }
    }
  }, [exemptions, exemptionsLoading]);

  // Handle URL param for opening redetermination review detail
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const openRedeterminationId = urlParams.get('openRedetermination');
    
    if (openRedeterminationId) {
      fetch(`/api/redetermination-reviews/${openRedeterminationId}`)
        .then(res => res.ok ? res.json() : null)
        .then(review => {
          if (review) {
            // Transform API response (camelCase with nested user) to match list format (snake_case)
            // Include all fields needed by RedeterminationReviewDetail component
            const transformedReview = {
              id: review.id,
              user_id: review.userId,
              first_name: review.user?.firstName || null,
              last_name: review.user?.lastName || null,
              medicaid_id: review.user?.medicaidId || null,
              email: review.user?.email || null,
              username: null,
              review_period_start: review.reviewPeriodStart,
              review_period_end: review.reviewPeriodEnd,
              review_date: review.reviewDate,
              next_review_due: review.nextReviewDue,
              updated_at: review.updatedAt,
              last_modified_by_username: null,
              state_id: review.stateId,
              state_code: null,
              state_label: null,
              state_description: null,
              state_color: null,
              state_icon: null,
              state_is_final: null,
              compliance_summary: review.complianceSummary,
              monthly_compliance: review.complianceSummary?.monthlyResults || [],
              compliant_months: review.compliantMonths,
              eligible_months: review.eligibleMonths,
              compliance_percentage: review.compliancePercentage,
              review_notes: review.reviewNotes,
              completed_at: review.completedAt,
              created_at: review.createdAt,
              reviewed_by_first_name: null,
              reviewed_by_last_name: null,
              review_frequency_months: 12,
              reviewHistory: review.reviewHistory,
              // Keep user object for fallback enrollee data in detail component
              user: review.user,
              // medicaid_state is needed for fallback enrollee construction
              medicaid_state: null,
            };
            setSelectedRedeterminationReview(transformedReview);
            setRedeterminationViewMode("details");
          }
          window.history.replaceState({}, '', '/state-dashboard');
        })
        .catch(() => {
          window.history.replaceState({}, '', '/state-dashboard');
        });
    }
  }, []);

  // Pre-populate form with default values when approval form opens
  useEffect(() => {
    if (actionType === "approve" && selectedExemption) {
      // Pre-populate duration with default from exemption type
      if (selectedExemption.defaultDurationMonths && !durationApproved) {
        setDurationApproved(selectedExemption.defaultDurationMonths);
      }
      
      // Set effective date to today if not set
      if (!effectiveDate) {
        const today = new Date().toISOString().split('T')[0];
        setEffectiveDate(today);
      }
    }
  }, [actionType, selectedExemption, durationApproved, effectiveDate]);
  
  // Auto-calculate expiration when duration or effective date changes (skip for age-based exemptions)
  useEffect(() => {
    // Skip if this is an age-based exemption (already set by initialization)
    const exemptionType = medicaidExemptionTypes.find(
      (type: any) => selectedExemption?.medicaidExemptionId === type.id
    );
    if (exemptionType?.defaultAgeForExemption && selectedExemption?.userBirthdate) {
      return;
    }
    
    if (!isPermanent && effectiveDate && durationApproved && durationApproved > 0) {
      const startDate = new Date(effectiveDate);
      startDate.setMonth(startDate.getMonth() + durationApproved);
      const calculatedExpiration = startDate.toISOString().split('T')[0];
      setExpirationDate(calculatedExpiration);
    } else if (isPermanent) {
      setExpirationDate("");
    }
  }, [effectiveDate, durationApproved, isPermanent, medicaidExemptionTypes, selectedExemption]);

  // Fetch activities for selected enrollee
  const { data: enrolleeActivities = [] } = useQuery<Activity[]>({
    queryKey: [`/api/state-dashboard/enrollee/${selectedEnrollee?.id}/activities`],
    enabled: !!selectedEnrollee?.id,
  });

  // Fetch attachments for selected activity
  const { data: activityAttachments = [] } = useQuery<ActivityAttachment[]>({
    queryKey: [`/api/activities/${selectedActivity?.id}/attachments`],
    enabled: !!selectedActivity?.id,
  });

  // Fetch exemptions for selected enrollee
  const { data: enrolleeExemptions = [] } = useQuery<StateExemption[]>({
    queryKey: [`/api/state-dashboard/enrollee/${selectedEnrolleeForExemptions?.id}/exemptions`],
    enabled: !!selectedEnrolleeForExemptions?.id,
  });

  // Fetch available months with activity data
  const { data: availableMonths = [] } = useQuery<string[]>({
    queryKey: ["/api/state-dashboard/available-months"],
  });

  // Fetch available states with users (admin only)
  const { data: availableStates = [] } = useQuery<string[]>({
    queryKey: ["/api/state-dashboard/available-states"],
    enabled: user?.isAdmin === true,
  });

  // Portal queries - use exemption data for detail modal
  const { data: exemptionNotes = [] } = useQuery({
    queryKey: ["/api/exemption-notes", selectedExemption?.id],
    enabled: !!selectedExemption?.id
  });

  const { data: exemptionAttachments = [] } = useQuery({
    queryKey: ["/api/exemptions", selectedExemption?.id, "attachments"],
    enabled: !!selectedExemption?.id
  });

  // Portal mutations
  const updateStatusMutation = useMutation({
    mutationFn: async ({ exemptionId, updates }: { exemptionId: string; updates: any }) => {
      const response = await fetch(`/api/admin/exemptions/${exemptionId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates)
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `HTTP ${response.status}`);
      }
      
      return response.json();
    },
    onSuccess: () => {
      // Invalidate all exemptions queries to refresh the table
      queryClient.invalidateQueries({ queryKey: ["/api/state-dashboard/exemptions"] });
      // Also invalidate individual enrollee queries that might have exemptions
      queryClient.invalidateQueries({ queryKey: ["/api/state-dashboard/enrollee"] });
      toast({
        title: t("exemptionUpdated"),
        description: "The exemption status has been updated successfully."
      });
      setActionType(null);
      resetForm();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || t("failedToUpdateExemption"),
        variant: "destructive"
      });
    }
  });

  const addNoteMutation = useMutation({
    mutationFn: (noteData: { exemptionId: string; noteText: string; authorType: string; isInternal: boolean }) =>
      fetch("/api/exemption-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(noteData)
      }).then(res => {
        if (!res.ok) {
          throw new Error(`Failed to add note: ${res.status}`);
        }
        return res.json();
      }),
    onSuccess: () => {
      // Only invalidate the notes query, not the exemption list
      queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", selectedExemption?.id] });
      setNewNote("");
      toast({
        title: t("noteAdded"),
        description: "The note has been added successfully."
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || t("failedToAddNote"),
        variant: "destructive"
      });
    }
  });

  const addUserNoteMutation = useMutation({
    mutationFn: (noteData: { exemptionId: string; noteText: string; authorType: string; isInternal: boolean }) =>
      fetch("/api/exemption-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(noteData)
      }).then(res => {
        if (!res.ok) {
          throw new Error(`Failed to add note: ${res.status}`);
        }
        return res.json();
      }),
    onSuccess: () => {
      // Only invalidate the notes query, not the exemption list
      queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", selectedExemption?.id] });
      setNewUserNote("");
      toast({
        title: t("messageSentToEnrollee"),
        description: "The message has been sent to the enrollee successfully."
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || t("failedToSendNote"),
        variant: "destructive"
      });
    }
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (noteId: string) =>
      fetch(`/api/exemption-notes/${noteId}`, {
        method: "DELETE"
      }).then(res => {
        if (!res.ok) {
          const error = res.json().catch(() => ({ message: `HTTP ${res.status}` }));
          throw error;
        }
        return res.json();
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", selectedExemption?.id] });
      toast({
        title: t("noteDeleted"),
        description: "The note has been deleted successfully."
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || t("failedToDeleteNote"),
        variant: "destructive"
      });
    }
  });

  const updateDescriptionMutation = useMutation({
    mutationFn: async ({ attachmentId, description }: { attachmentId: string; description: string }) => {
      const response = await apiRequest("PUT", `/api/exemptions/attachments/${attachmentId}/description`, { description });
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("descriptionUpdated"),
        description: "The attachment description has been updated successfully.",
      });
      setEditingDescriptionId(null);
      setEditingDescriptionText("");
      queryClient.invalidateQueries({ queryKey: ["/api/exemptions", selectedExemption?.id, "attachments"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Helper function to get display status (showing "expired" instead of "approved" for expired exemptions)
  const getExemptionDisplayStatus = (exemption: any) => {
    const status = (exemption.status || '').toLowerCase();
    if (status === 'approved') {
      // Check if the approved exemption has expired
      if (exemption.expirationDate) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const expirationDate = new Date(exemption.expirationDate);
        const expirationEnd = new Date(expirationDate.getFullYear(), expirationDate.getMonth(), expirationDate.getDate());
        
        if (today > expirationEnd) {
          return 'expired';
        }
      }
    }
    return status || 'requested';
  };

  // Helper functions from portal
  const getStatusBadge = (status: string) => {
    const variants = {
      requested: { icon: Clock, label: t("requested") },
      under_review: { icon: ClipboardList, label: t("underReview") },
      waiting_on_enrollee: { icon: Clock, label: t("waitingOnEnrollee") },
      approved: { icon: CheckCircle, label: t("approved") },
      denied: { icon: XCircle, label: t("denied") },
      expired: { icon: AlertTriangle, label: t("expired") },
      withdrawn: { icon: AlertTriangle, label: t("withdrawn") }
    };
    
    const config = variants[status as keyof typeof variants] || variants.requested;
    const Icon = config.icon;
    
    return (
      <span className="text-sm text-gray-700 flex items-center">
        <Icon className="w-3 h-3 mr-1" />
        {config.label}
      </span>
    );
  };

  const resetForm = () => {
    setDenialReason("");
    setWaitingMessage("");
    setResetMessage("");
    setApprovalComments("");
    setDurationApproved(undefined);
    setEffectiveDate("");
    setExpirationDate("");
    setIsPermanent(false);
    setNewNote("");
    setIsAddingNote(false);
    setNewUserNote("");
    setIsAddingUserNote(false);
  };

  const handleEnrolleeSort = (field: EnrolleeSortField) => {
    if (enrolleeSortField === field) {
      setEnrolleeSortDirection(enrolleeSortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setEnrolleeSortField(field);
      setEnrolleeSortDirection('asc');
    }
  };

  const getEnrolleeSortIcon = (field: EnrolleeSortField) => {
    if (enrolleeSortField !== field) {
      return <ArrowUpDown className="w-4 h-4" />;
    }
    return enrolleeSortDirection === 'asc' ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />;
  };

  const handleExport = async () => {
    try {
      const params = new URLSearchParams();
      
      // Apply current filters
      if (enrolleeSearch) {
        params.append('search', enrolleeSearch);
      }
      if (enrolleeStatusFilter !== 'all') {
        params.append('complianceStatus', enrolleeStatusFilter);
      }
      if (monthYearFilter !== 'current') {
        params.append('month', monthYearFilter);
      }
      if (currentUser?.isAdmin && selectedStateFilter !== 'all') {
        params.append('state', selectedStateFilter);
      }
      
      // Add export options
      params.append('format', exportFormat);
      params.append('includeActivities', exportIncludeActivities.toString());
      
      const endpoint = exportType === 'alerts' ? '/api/state/export/alerts' : '/api/state/export/compliance';
      const url = `${endpoint}?${params.toString()}`;
      
      // Trigger download
      const link = document.createElement('a');
      link.href = url;
      link.download = '';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      // Close dialog
      setShowExportDialog(false);
      
      toast({
        title: t("exportStarted"),
        description: `Your ${exportType} data is being downloaded as ${exportFormat.toUpperCase()}.`,
      });
    } catch (error) {
      console.error('Error exporting data:', error);
      toast({
        title: t("exportFailed"),
        description: "Failed to export data. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleEnrolleesExport = async () => {
    try {
      console.log('Starting export with type:', enrolleesExportType, 'format:', enrolleesExportFormat);
      
      // Build query parameters - note: filters are now managed by EnrolleesCard component
      // Exporting all data without filters for now
      const params = new URLSearchParams();
      
      // Add export type parameter
      params.append('exportType', enrolleesExportType);
      
      const url = `/api/admin/enrollees/export?${params.toString()}`;
      console.log('Fetching from:', url);
      
      // Fetch data from backend
      const response = await fetch(url, {
        credentials: 'include',
      });
      
      console.log('Response status:', response.status, response.statusText);
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('Server error response:', errorText);
        throw new Error(`Failed to fetch export data: ${response.status} ${response.statusText}`);
      }
      
      const responseData = await response.json();
      console.log('Received data:', responseData);
      
      const { data, exportType } = responseData;
      
      // Generate filename based on export type
      const timestamp = new Date().toISOString().split('T')[0];
      let filename = '';
      if (exportType === 'activities') {
        filename = `enrollee-activities-${timestamp}`;
      } else if (exportType === 'alerts') {
        filename = `enrollee-alerts-${timestamp}`;
      } else if (exportType === 'alerts-with-activities') {
        filename = `enrollee-alerts-with-activities-${timestamp}`;
      }
      
      // Helper function to escape CSV values (handles commas, quotes, newlines)
      const escapeCsvValue = (value: any): string => {
        if (value === null || value === undefined) return '';
        const stringValue = String(value);
        if (stringValue.includes('"') || stringValue.includes(',') || stringValue.includes('\n')) {
          return `"${stringValue.replace(/"/g, '""')}"`;
        }
        return stringValue;
      };
      
      // Helper function to format dates safely
      const formatDateSafe = (dateString: string | null | undefined): string => {
        if (!dateString) return '';
        try {
          return new Date(dateString).toLocaleDateString();
        } catch {
          return '';
        }
      };
      
      // Format and download based on selected format
      if (enrolleesExportFormat === 'csv') {
        let csvContent = '';
        
        if (exportType === 'activities') {
          // CSV headers for activities export
          const headers = [
            'Activity ID', 'User ID', 'First Name', 'Last Name', 'Medicaid ID', 'Medicaid State',
            'Activity Type', 'Activity Date', 'Hours Worked', 'Description',
            'Organization Name', 'Organization Type', 'Organization Address', 'Organization Phone',
            'Supervisor Name', 'Supervisor Title', 'Supervisor Email', 'Supervisor Phone',
            'Position Title', 'Pay Rate', 'Verification Status', 'Verification Date', 'Verification By',
            'Enrollee Comments', 'Review Comments', 'S3 Key', 'File Name', 'File Type', 'Created At'
          ];
          
          const rows = data.map((row: any) => [
            escapeCsvValue(row.activityId),
            escapeCsvValue(row.userId),
            escapeCsvValue(row.firstName),
            escapeCsvValue(row.lastName),
            escapeCsvValue(row.medicaidId),
            escapeCsvValue(row.medicaidState),
            escapeCsvValue(row.activityType),
            formatDateSafe(row.activityDate),
            escapeCsvValue(row.hoursWorked),
            escapeCsvValue(row.description),
            escapeCsvValue(row.organizationName),
            escapeCsvValue(row.organizationType),
            escapeCsvValue(row.organizationAddress),
            escapeCsvValue(row.organizationPhone),
            escapeCsvValue(row.supervisorName),
            escapeCsvValue(row.supervisorTitle),
            escapeCsvValue(row.supervisorEmail),
            escapeCsvValue(row.supervisorPhone),
            escapeCsvValue(row.positionTitle),
            escapeCsvValue(row.payRate),
            escapeCsvValue(row.verificationStatus),
            formatDateSafe(row.verificationDate),
            escapeCsvValue(row.verificationBy),
            escapeCsvValue(row.enrolleeComments),
            escapeCsvValue(row.reviewComments),
            escapeCsvValue(row.s3Key),
            escapeCsvValue(row.fileName),
            escapeCsvValue(row.fileType),
            formatDateSafe(row.createdAt)
          ]);
          
          csvContent = [
            headers.join(','),
            ...rows.map((row: string[]) => row.join(','))
          ].join('\n');
          
        } else if (exportType === 'alerts') {
          // CSV headers for alerts export
          const headers = [
            'Alert ID', 'User ID', 'First Name', 'Last Name', 'Medicaid ID', 'Medicaid State',
            'Severity', 'Alert Type', 'Message', 'Detected At', 'Year', 'Month',
            'Reviewed', 'Reviewed At', 'Reviewed By', 'Review Notes', 'Enrollee Response', 'Source'
          ];
          
          const rows = data.map((row: any) => [
            escapeCsvValue(row.alertId),
            escapeCsvValue(row.userId),
            escapeCsvValue(row.firstName),
            escapeCsvValue(row.lastName),
            escapeCsvValue(row.medicaidId),
            escapeCsvValue(row.medicaidState),
            escapeCsvValue(row.severity),
            escapeCsvValue(row.alertType),
            escapeCsvValue(row.message),
            formatDateSafe(row.detectedAt),
            escapeCsvValue(row.year),
            escapeCsvValue(row.month),
            row.reviewed ? 'Yes' : 'No',
            formatDateSafe(row.reviewedAt),
            escapeCsvValue(row.reviewedBy),
            escapeCsvValue(row.reviewNotes),
            escapeCsvValue(row.enrolleeResponse),
            escapeCsvValue(row.source)
          ]);
          
          csvContent = [
            headers.join(','),
            ...rows.map((row: string[]) => row.join(','))
          ].join('\n');
          
        } else if (exportType === 'alerts-with-activities') {
          // Denormalized CSV with Activity ID and Alert ID
          const headers = [
            'Activity ID', 'Alert ID', 'User ID', 'First Name', 'Last Name', 'Medicaid ID', 'Medicaid State',
            'Activity Type', 'Activity Date', 'Hours Worked', 'Description',
            'Organization Name', 'Organization Type', 'Verification Status', 'Verification Date', 'Verification By',
            'Enrollee Comments', 'Review Comments', 'Created At',
            'Alert Severity', 'Alert Type', 'Alert Message', 'Detected At', 'Alert Year', 'Alert Month',
            'Reviewed', 'Reviewed At', 'Reviewed By', 'Review Notes', 'Enrollee Response'
          ];
          
          const rows = data.map((row: any) => [
            escapeCsvValue(row.activityId),
            escapeCsvValue(row.alertId),
            escapeCsvValue(row.userId),
            escapeCsvValue(row.firstName),
            escapeCsvValue(row.lastName),
            escapeCsvValue(row.medicaidId),
            escapeCsvValue(row.medicaidState),
            escapeCsvValue(row.activityType),
            formatDateSafe(row.activityDate),
            escapeCsvValue(row.hoursWorked),
            escapeCsvValue(row.description),
            escapeCsvValue(row.organizationName),
            escapeCsvValue(row.organizationType),
            escapeCsvValue(row.verificationStatus),
            formatDateSafe(row.verificationDate),
            escapeCsvValue(row.verificationBy),
            escapeCsvValue(row.enrolleeComments),
            escapeCsvValue(row.reviewComments),
            formatDateSafe(row.createdAt),
            escapeCsvValue(row.severity),
            escapeCsvValue(row.alertType),
            escapeCsvValue(row.alertMessage),
            formatDateSafe(row.detectedAt),
            escapeCsvValue(row.alertYear),
            escapeCsvValue(row.alertMonth),
            row.reviewed ? 'Yes' : 'No',
            formatDateSafe(row.reviewedAt),
            escapeCsvValue(row.reviewedBy),
            escapeCsvValue(row.reviewNotes),
            escapeCsvValue(row.enrolleeResponse)
          ]);
          
          csvContent = [
            headers.join(','),
            ...rows.map((row: string[]) => row.join(','))
          ].join('\n');
        }
        
        // Download CSV
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', `${filename}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
      } else {
        // JSON export
        const jsonContent = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonContent], { type: 'application/json' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', `${filename}.json`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      
      // Close dialog and show success message
      setShowEnrolleesExportDialog(false);
      
      toast({
        title: "Export Complete",
        description: `Your ${enrolleesExportType.replace('-', ' ')} data has been downloaded as ${enrolleesExportFormat.toUpperCase()}.`,
      });
      
    } catch (error: any) {
      console.error('Error exporting enrollees data:', error);
      console.error('Error message:', error?.message);
      console.error('Error stack:', error?.stack);
      toast({
        title: "Export Failed",
        description: error?.message || "Failed to export data. Please try again.",
        variant: "destructive",
      });
    }
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return t("notSet");
    return new Date(dateString).toLocaleDateString();
  };

  // Mutation for exemption attachment upload
  const uploadExemptionAttachmentMutation = useMutation({
    mutationFn: async ({ file, description }: { file: File; description?: string }) => {
      if (!selectedExemption) throw new Error("No exemption selected");
      
      const formData = new FormData();
      formData.append('file', file);
      if (description) formData.append('description', description);
      
      const response = await fetch(`/api/exemptions/${selectedExemption.id}/attachments/upload`, {
        method: 'POST',
        body: formData,
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Upload failed: ${response.status} ${response.statusText}`);
      }
      
      // Handle 204 No Content responses
      if (response.status === 204) {
        return { success: true };
      }
      return response.json();
    },
    onSuccess: () => {
      exemptionUploadFormRef.current?.reset();
      queryClient.invalidateQueries({ queryKey: ["/api/exemptions", selectedExemption?.id, "attachments"] });
      toast({
        title: "File Uploaded",
        description: "Attachment has been added to the exemption."
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Upload Failed", 
        description: error.message,
        variant: "destructive"
      });
    },
  });

  // Handle exemption attachment deletion with confirmation
  const handleDeleteExemptionAttachment = async () => {
    if (!exemptionAttachmentToDelete || !selectedExemption) return;
    
    try {
      const response = await fetch(`/api/exemptions/attachments/${exemptionAttachmentToDelete.id}`, {
        method: 'DELETE'
      });
      
      if (response.ok) {
        queryClient.invalidateQueries({ queryKey: ["/api/exemptions", selectedExemption.id, "attachments"] });
        // Also refresh notes since deleting creates an audit note
        queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", selectedExemption.id] });
        toast({ 
          title: t("attachmentDeleted"), 
          description: `${exemptionAttachmentToDelete.name} has been removed.` 
        });
      } else {
        throw new Error('Delete failed');
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to delete attachment", variant: "destructive" });
    } finally {
      setExemptionAttachmentToDelete(null);
    }
  };

  // No local filtering needed - filtering is done on backend via query params
  // Just sort the enrollees
  const sortedEnrollees = [...enrollees].sort((a, b) => {
    let aValue: any, bValue: any;
    
    switch (enrolleeSortField) {
      case 'enrollee':
        aValue = `${a.firstName} ${a.lastName}`.toLowerCase();
        bValue = `${b.firstName} ${b.lastName}`.toLowerCase();
        break;
      case 'medicaidId':
        aValue = a.medicaidId?.toLowerCase() || '';
        bValue = b.medicaidId?.toLowerCase() || '';
        break;
      case 'state':
        aValue = a.medicaidState?.toLowerCase() || '';
        bValue = b.medicaidState?.toLowerCase() || '';
        break;
      case 'status':
        aValue = a.complianceStatus || '';
        bValue = b.complianceStatus || '';
        break;
      case 'hours':
        aValue = a.currentMonthHours ?? 0;
        bValue = b.currentMonthHours ?? 0;
        break;
      case 'exemptions':
        aValue = getEnrolleeExemptionCount(a.id);
        bValue = getEnrolleeExemptionCount(b.id);
        break;
      case 'alertCount':
        aValue = a.alertCount ?? 0;
        bValue = b.alertCount ?? 0;
        break;
      default:
        return 0;
    }
    
    if (aValue < bValue) return enrolleeSortDirection === 'asc' ? -1 : 1;
    if (aValue > bValue) return enrolleeSortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  // Use server-side filtered and paginated exemptions directly
  // All filtering (status, type) is now done server-side


  const getComplianceStatusBadge = (status?: string) => {
    switch (status) {
      case 'compliant':
        return <span className="text-sm text-gray-700 flex items-center"><CheckCircle className="w-3 h-3 mr-1" />Compliant</span>;
      case 'behind':
        return <span className="text-sm text-gray-700 flex items-center"><Clock className="w-3 h-3 mr-1" />Behind</span>;
      case 'at_risk':
        return <span className="text-sm text-gray-700 flex items-center"><AlertCircle className="w-3 h-3 mr-1" />At Risk</span>;
      default:
        return <span className="text-sm text-gray-700 flex items-center">Unknown</span>;
    }
  };
  
  const toggleEnrolleeExpansion = (enrolleeId: string) => {
    setExpandedEnrollees(prev => {
      const newSet = new Set(prev);
      if (newSet.has(enrolleeId)) {
        newSet.delete(enrolleeId);
        // Clear the view mode when collapsing
        setEnrolleeViewMode(prevMode => {
          const newMode = new Map(prevMode);
          newMode.delete(enrolleeId);
          return newMode;
        });
      } else {
        newSet.add(enrolleeId);
        // Set to months mode and fetch data
        setEnrolleeViewMode(prevMode => new Map(prevMode).set(enrolleeId, 'months'));
        fetchEnrolleeMonths(enrolleeId);
      }
      return newSet;
    });
  };
  
  const toggleEnrolleeAlertsView = (enrolleeId: string) => {
    const currentMode = enrolleeViewMode.get(enrolleeId);
    
    if (currentMode === 'alerts') {
      // Already showing alerts - collapse
      setExpandedEnrollees(prev => {
        const newSet = new Set(prev);
        newSet.delete(enrolleeId);
        return newSet;
      });
      setEnrolleeViewMode(prev => {
        const newMap = new Map(prev);
        newMap.delete(enrolleeId);
        return newMap;
      });
    } else {
      // Switch to alerts mode or open for first time
      setExpandedEnrollees(prev => new Set(prev).add(enrolleeId));
      setEnrolleeViewMode(prev => new Map(prev).set(enrolleeId, 'alerts'));
      // Fetch alerts data
      fetchEnrolleeAlerts(enrolleeId);
    }
  };
  
  const fetchEnrolleeAlerts = async (enrolleeId: string) => {
    // Skip if already cached
    if (enrolleeAlertsCache.has(enrolleeId)) {
      return;
    }
    
    // Skip if already loading
    if (loadingAlerts.has(enrolleeId)) {
      return;
    }
    
    // Mark as loading
    setLoadingAlerts(prev => new Set(prev).add(enrolleeId));
    
    try {
      const response = await fetch(`/api/state/enrollees/${enrolleeId}/alerts`, {
        credentials: 'include'
      });
      
      if (!response.ok) throw new Error('Failed to fetch alerts');
      
      const alerts = await response.json();
      
      // Cache the alerts
      setEnrolleeAlertsCache(prev => new Map(prev).set(enrolleeId, alerts));
    } catch (error) {
      console.error('Error fetching enrollee alerts:', error);
      toast({
        title: "Error",
        description: "Failed to load alert data",
        variant: "destructive",
      });
    } finally {
      // Remove from loading set
      setLoadingAlerts(prev => {
        const newSet = new Set(prev);
        newSet.delete(enrolleeId);
        return newSet;
      });
    }
  };
  
  const toggleAlertExpansion = (alertId: string) => {
    setExpandedAlerts(prev => {
      const newSet = new Set(prev);
      if (newSet.has(alertId)) {
        newSet.delete(alertId);
      } else {
        newSet.add(alertId);
      }
      return newSet;
    });
  };
  
  const fetchMonthActivities = async (userId: string, year: number, month: number) => {
    const cacheKey = `${userId}-${year}-${month}`;
    
    // Return if already in cache
    if (monthActivitiesCache.has(cacheKey)) {
      return;
    }
    
    // Set loading state
    setLoadingMonthActivities(prev => new Set(prev).add(cacheKey));
    
    try {
      const response = await fetch(`/api/state/enrollees/${userId}/months/${year}/${month}/activities`);
      if (response.ok) {
        const activities = await response.json();
        setMonthActivitiesCache(prev => new Map(prev).set(cacheKey, activities));
      }
    } catch (error) {
      console.error('Error fetching month activities:', error);
    } finally {
      setLoadingMonthActivities(prev => {
        const newSet = new Set(prev);
        newSet.delete(cacheKey);
        return newSet;
      });
    }
  };
  
  const toggleMonthExpansion = (userId: string, year: number, month: number) => {
    const monthKey = `${userId}-${year}-${month}`;
    setExpandedMonths(prev => {
      const newSet = new Set(prev);
      if (newSet.has(monthKey)) {
        newSet.delete(monthKey);
      } else {
        newSet.add(monthKey);
        // Fetch activities when expanding
        fetchMonthActivities(userId, year, month);
      }
      return newSet;
    });
  };
  
  const isMultiMonthView = monthYearFilter === 'last-3-months' || monthYearFilter === 'last-12-months' || monthYearFilter === 'all';
  
  const getMonthLabel = (year: number, month: number) => {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${monthNames[month - 1]} ${year}`;
  };
  
  const getDateRangeDisplay = () => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-indexed
    
    if (!monthYearFilter || monthYearFilter === 'current') {
      return format(new Date(currentYear, currentMonth, 1), 'MMMM yyyy');
    } else if (monthYearFilter === 'last-month') {
      const lastMonth = new Date(currentYear, currentMonth - 1, 1);
      return format(lastMonth, 'MMMM yyyy');
    } else if (monthYearFilter === 'last-3-months') {
      const startDate = new Date(currentYear, currentMonth - 2, 1);
      const endDate = new Date(currentYear, currentMonth, 1);
      return `${format(startDate, 'MMMM yyyy')} - ${format(endDate, 'MMMM yyyy')}`;
    } else if (monthYearFilter === 'last-12-months') {
      const startDate = new Date(currentYear, currentMonth - 11, 1);
      const endDate = new Date(currentYear, currentMonth, 1);
      return `${format(startDate, 'MMMM yyyy')} - ${format(endDate, 'MMMM yyyy')}`;
    } else if (monthYearFilter === 'all') {
      return t('allTime');
    } else if (monthYearFilter.match(/^\d{4}-\d{2}$/)) {
      // Specific month in YYYY-MM format
      const [year, month] = monthYearFilter.split('-').map(Number);
      return format(new Date(year, month - 1, 1), 'MMMM yyyy');
    }
    return '';
  };
  
  const renderComplianceWithHours = (
    status: string, 
    reportedHours?: number | null, 
    requiredHours?: number | null,
    reason?: string | null, 
    exemptionName?: string | null,
    activityCount?: number | null,
    onActivityClick?: () => void,
    daysInMonth?: number | null,
    exemptDays?: number | null,
    eligibleDays?: number | null,
    baseRequiredHours?: number | null
  ) => {
    // Check for partial exemption (has exemption name but hours are still required)
    const hasPartialExemption = exemptionName && 
      exemptDays && 
      daysInMonth && 
      exemptDays > 0 && 
      exemptDays < daysInMonth && 
      requiredHours && 
      requiredHours > 0;
    
    let displayText;
    let fullDetails = null; // For tooltip
    if (hasPartialExemption) {
      // Show short version with tooltip for details
      displayText = `${Math.round(reportedHours ?? 0)}/${Math.round(requiredHours ?? 0)} hours - Partial exemption`;
      fullDetails = `${exemptionName} (${exemptDays} days exempt, ${eligibleDays} days active)`;
    } else if (reason) {
      displayText = reason;
    } else if (exemptionName) {
      displayText = exemptionName;
    } else {
      displayText = `${Math.round(reportedHours ?? 0)}/${Math.round(requiredHours ?? 0)} hours`;
    }
    
    // Show activity link for: activities only, or partial exemption with activities
    // Hide for: full exemption (no hours required) or reason-based statuses
    const showActivityLink = activityCount !== undefined && activityCount !== null && activityCount > 0 && !reason && !(exemptionName && !hasPartialExemption);
    
    const textElement = fullDetails ? (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="text-sm cursor-help">{displayText}</span>
          </TooltipTrigger>
          <TooltipContent>
            <p>{fullDetails}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    ) : (
      <span className="text-sm">{displayText}</span>
    );
    
    return (
      <div className="flex items-center gap-2">
        {status === 'Compliant' ? (
          <>
            <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-400 flex-shrink-0" />
            {textElement}
            {showActivityLink && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onActivityClick?.();
                }}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                ({activityCount} {activityCount === 1 ? 'Activity' : 'Activities'})
              </button>
            )}
          </>
        ) : status === 'Non-Compliant' ? (
          <>
            <XCircle className="w-6 h-6 text-red-600 dark:text-red-400 flex-shrink-0" />
            {textElement}
            {showActivityLink && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onActivityClick?.();
                }}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                ({activityCount} {activityCount === 1 ? 'Activity' : 'Activities'})
              </button>
            )}
          </>
        ) : status === 'Exempt' ? (
          <>
            <Shield className="w-6 h-6 text-blue-600 dark:text-blue-400 flex-shrink-0" />
            {textElement}
          </>
        ) : status === 'Not Required' ? (
          <>
            <CheckCircle className="w-6 h-6 text-gray-600 dark:text-gray-400 flex-shrink-0" />
            {textElement}
          </>
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>
    );
  };

  const getExemptionStatusBadge = (status: string) => {
    return (
      <span className="text-sm text-gray-700">
        {status.replace('_', ' ').toUpperCase()}
      </span>
    );
  };

  const handleViewActivities = (enrollee: Enrollee) => {
    setSelectedEnrollee(enrollee);
    setShowActivitiesModal(true);
  };

  // Handle exporting activities to CSV
  const handleExportActivities = async () => {
    if (!selectedEnrollee || !enrolleeActivities) return;

    // Fetch all attachments for activities that have them
    const activitiesWithAttachments = await Promise.all(
      enrolleeActivities.map(async (activity) => {
        try {
          const response = await fetch(`/api/activities/${activity.id}/attachments`);
          if (response.ok) {
            const attachments = await response.json();
            const attachmentNames = attachments.map((a: any) => a.originalName).join('; ');
            return {
              ...activity,
              attachmentNames
            };
          }
          return { ...activity, attachmentNames: '' };
        } catch (error) {
          console.error(`Error fetching attachments for activity ${activity.id}:`, error);
          return { ...activity, attachmentNames: '' };
        }
      })
    );

    const csvHeaders = [
      'Username',
      'Email',
      'Activity Start',
      'Activity End',
      'Type',
      'Source',
      'Description',
      'Attachments'
    ];

    const csvData = activitiesWithAttachments.map(activity => [
      selectedEnrollee.username || '',
      selectedEnrollee.email || '',
      new Date(activity.activityStartDate).toLocaleDateString(),
      activity.activityEndDate ? new Date(activity.activityEndDate).toLocaleDateString() : '',
      activity.type,
      activity.source || 'web', // Default to web if not set
      `"${activity.description.replace(/"/g, '""')}"`, // Escape quotes
      activity.attachmentNames ? `"${activity.attachmentNames.replace(/"/g, '""')}"` : ''
    ]);

    const csvContent = [
      csvHeaders.join(','),
      ...csvData.map(row => row.join(','))
    ].join('\n');

    // Create and download the file
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    
    const filename = `activity-history-${selectedEnrollee.firstName}-${selectedEnrollee.lastName}-${new Date().toISOString().split('T')[0]}.csv`;
    
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleActivityClick = async (activity: Activity) => {
    try {
      // Fetch full activity details
      const response = await fetch(`/api/activities/${activity.id}`, {
        credentials: 'include',
      });
      
      if (!response.ok) {
        throw new Error('Failed to fetch activity details');
      }
      
      const fullActivity = await response.json();
      
      // State admins always get view-only mode
      // Regular users would check source for editability, but state admins are always read-only
      setActivityModalMode('view');
      setSelectedActivity(fullActivity);
      setShowActivityDetailsModal(true);
    } catch (error) {
      console.error('Error fetching activity:', error);
      toast({
        title: "Error",
        description: "Failed to load activity details",
        variant: "destructive"
      });
    }
  };

  const handleAttachmentDownload = async (attachment: ActivityAttachment): Promise<'viewed' | 'downloaded'> => {
    try {
      const response = await fetch(`/api/activity-attachments/${attachment.id}/download`, {
        method: 'GET',
        credentials: 'include',
        headers: { 'Accept': 'application/json' }
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Download failed: ${response.status} ${errorText}`);
      }

      const data = await response.json();
      
      if (data.viewUrl || data.downloadUrl) {
        const isImage = attachment.fileType?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(attachment.originalName);
        const isPDF = attachment.fileType === 'application/pdf' || attachment.originalName.toLowerCase().endsWith('.pdf');
        
        if (isImage || isPDF) {
          // Open viewer for images and PDFs - use viewUrl for inline display
          setViewerFile({
            url: data.viewUrl || data.downloadUrl, // viewUrl for viewing, fallback to downloadUrl
            downloadUrl: data.downloadUrl, // Separate URL for download button
            name: attachment.originalName,
            type: attachment.fileType
          });
          setViewerOpen(true);
          return 'viewed';
        } else {
          // Direct download for other file types
          const link = document.createElement('a');
          link.href = data.downloadUrl;
          link.download = data.fileName || attachment.originalName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          return 'downloaded';
        }
      } else {
        throw new Error('No download URL provided');
      }
    } catch (error) {
      console.error('Error downloading attachment:', error);
      alert(`Error downloading file: ${error instanceof Error ? error.message : 'Unknown error'}`);
      return 'downloaded'; // Assume download attempt even if failed
    }
  };

  const getActivityTypeLabel = (type: string) => {
    const labels: { [key: string]: string } = {
      'employment': 'Employment',
      'work-programs': 'Work Programs', 
      'educational-programs': 'Educational Programs',
      'community-service': 'Community Service'
    };
    return labels[type] || type;
  };

  // Unified activity row renderer for both alert and compliance views
  const renderActivityRow = (activity: any) => {
    const activityTypeLabel = getActivityTypeLabel(activity.type);
    return (
      <div className="py-2 border-t border-border">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleActivityClick(activity);
              }}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline text-left"
            >
              {activity.description}
            </button>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary" className="h-4 px-1 text-xs">
              {activityTypeLabel}
            </Badge>
            <span>•</span>
            <span className="font-medium">{activity.hours} hrs</span>
            <span>•</span>
            <span>
              {format(new Date(activity.activityStartDate.split('T')[0] + 'T12:00:00'), 'MMM d')} - {
                activity.activityEndDate 
                  ? format(new Date(activity.activityEndDate.split('T')[0] + 'T12:00:00'), 'MMM d, yyyy')
                  : format(new Date(activity.activityStartDate.split('T')[0] + 'T12:00:00'), 'MMM d, yyyy')
              }
            </span>
            {activity.attachmentCount !== undefined && activity.attachmentCount > 0 && (
              <>
                <span>•</span>
                <Badge 
                  variant="outline" 
                  className="h-4 px-1 text-xs cursor-pointer hover:bg-accent transition-colors max-w-[150px] truncate"
                  onClick={(e) => handleAttachmentBadgeClick(activity.id, e)}
                  data-testid={`badge-attachments-${activity.id}`}
                  title={activity.attachmentCount === 1 ? activity.firstAttachmentName : `${activity.attachmentCount} attachments`}
                >
                  <Paperclip className="h-2 w-2 mr-0.5 flex-shrink-0" />
                  <span className="truncate">
                    {activity.attachmentCount === 1 
                      ? activity.firstAttachmentName 
                      : `(${activity.attachmentCount} Attachments)`
                    }
                  </span>
                </Badge>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Handle clicking attachment badge - directly open if 1 attachment, show dialog if multiple
  const handleAttachmentBadgeClick = async (activityId: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent row expansion
    
    try {
      const response = await fetch(`/api/activities/${activityId}/attachments`);
      if (!response.ok) {
        throw new Error('Failed to fetch attachments');
      }
      
      const attachments = await response.json();
      
      if (attachments.length === 0) {
        toast({
          title: t("noAttachments"),
          description: "This activity has no attachments.",
        });
        return;
      }
      
      // If only 1 attachment, open it directly
      if (attachments.length === 1) {
        await handleAttachmentDownload(attachments[0]);
        return;
      }
      
      // Multiple attachments - show dialog with list
      setActivityAttachmentsList(attachments);
      setSelectedActivityForAttachments(activityId);
      setShowAttachmentListDialog(true);
    } catch (error) {
      console.error('Error fetching attachments:', error);
      toast({
        title: "Error",
        description: "Failed to load attachments.",
        variant: "destructive",
      });
    }
  };

  // Render detail views or dashboard
  // Full-page redetermination review details view (matching exemption pattern)
  if (redeterminationViewMode === "details" && selectedRedeterminationReview) {
    return (
      <div className="container mx-auto p-6">
        <RedeterminationReviewDetail
          review={selectedRedeterminationReview}
          onBack={() => {
            setRedeterminationViewMode("list");
            setSelectedRedeterminationReview(null);
          }}
        />
      </div>
    );
  }

  // Full-page exemption details view (reusing state portal design)
  if (viewMode === "details" && selectedExemption) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex items-center gap-4">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => {
              if (openedFromExternalLink) {
                window.close();
              } else {
                setViewMode("list");
                setSelectedExemptionId(null);
                setActionType(null);
                resetForm();
              }
            }}
            className="flex items-center gap-2" 
            data-testid="button-back-to-list"
          >
            {openedFromExternalLink ? (
              <>
                <X className="w-4 h-4" />
                Close
              </>
            ) : (
              <>
                <ArrowLeft className="w-4 h-4" />
                Return to List
              </>
            )}
          </Button>
          <div>
            <h2 className="text-2xl font-bold text-gray-900" data-testid="heading-exemption-details">
              Exemption Details - <span className="font-bold">{selectedExemption.firstName} {selectedExemption.lastName}</span> (<span className="font-bold">{selectedExemption.username}</span>)
            </h2>
            <p className="text-gray-600 mt-2">Manage exemption request and review details</p>
          </div>
        </div>

        {/* Full-page exemption details content */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Exemption Information</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="font-semibold">Status</Label>
                    <div className="mt-1">{getStatusBadge(selectedExemption.status)}</div>
                  </div>
                  <div>
                    <Label className="font-semibold">Request Date</Label>
                    <div className="mt-1">{formatDate(selectedExemption.requestDate as any)}</div>
                  </div>
                  <div>
                    <Label className="font-semibold">Exemption Type</Label>
                    <div className="mt-1">{selectedExemption.medicaidExemptionName}</div>
                  </div>
                  <div>
                    <Label className="font-semibold">Duration Requested</Label>
                    <div className="mt-1">
                      {selectedExemption.requestPermanent ? "Permanent" : 
                        selectedExemption.durationRequestedMonths 
                          ? `${selectedExemption.durationRequestedMonths} month${selectedExemption.durationRequestedMonths !== 1 ? 's' : ''}`
                          : selectedExemption.effectiveDate && selectedExemption.expirationDate
                            ? (() => {
                                const start = new Date(selectedExemption.effectiveDate);
                                const end = new Date(selectedExemption.expirationDate);
                                const days = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                                return `${days} day${days !== 1 ? 's' : ''}`;
                              })()
                            : '0 months'
                      }
                    </div>
                  </div>
                  <div>
                    <Label className="font-semibold">Email</Label>
                    <div className="mt-1">{selectedExemption.userEmail || 'No email'}</div>
                  </div>
                  <div>
                    <Label className="font-semibold">Username</Label>
                    <div className="mt-1">{selectedExemption.username || 'No username'}</div>
                  </div>
                  <div>
                    <Label className="font-semibold">Effective Date</Label>
                    <div className="mt-1">{selectedExemption.effectiveDate ? formatDate(selectedExemption.effectiveDate as any) : t("notSet")}</div>
                  </div>
                  <div>
                    <Label className="font-semibold">Expiration Date</Label>
                    <div className="mt-1">{selectedExemption.expirationDate ? formatDate(selectedExemption.expirationDate as any) : t("notSet")}</div>
                  </div>
                </div>
                
                {selectedExemption.applicationNotes && (
                  <div>
                    <Label className="font-semibold">Application Notes</Label>
                    <div className="mt-1 p-3 bg-gray-50 rounded border">
                      {selectedExemption.applicationNotes}
                    </div>
                  </div>
                )}

                {/* Status Change Section */}
                <div className="py-4 border-t space-y-3">
                  <div>
                    <Label className="font-semibold">Change Status</Label>
                    <div className="flex flex-wrap gap-2 mt-2">
                      <Button 
                        onClick={() => {
                          updateStatusMutation.mutate({
                            exemptionId: selectedExemption.id,
                            updates: { status: "under_review" }
                          });
                        }}
                        variant={selectedExemption.status === "under_review" ? "default" : "outline"}
                        size="sm"
                        disabled={selectedExemption.status === "under_review"}
                        data-testid={`button-review-${selectedExemption.id}`}
                        className={selectedExemption.status === "under_review" ? "bg-gray-200 border-gray-300 text-gray-500 cursor-not-allowed" : "bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-800"}
                      >
                        Under Review
                      </Button>
                      <Button 
                        onClick={() => {
                          setActionType("waiting_on_enrollee");
                        }}
                        variant={selectedExemption.status === "waiting_on_enrollee" ? "default" : "outline"}
                        size="sm"
                        disabled={selectedExemption.status === "waiting_on_enrollee"}
                        data-testid={`button-waiting-${selectedExemption.id}`}
                        className={selectedExemption.status === "waiting_on_enrollee" ? "bg-gray-200 border-gray-300 text-gray-500 cursor-not-allowed" : "bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-800"}
                      >
                        Waiting on Enrollee
                      </Button>
                      <Button 
                        onClick={() => {
                          setActionType("approve");
                        }}
                        variant={selectedExemption.status === "approved" ? "default" : "outline"}
                        size="sm" 
                        disabled={selectedExemption.status === "approved"}
                        data-testid={`button-approve-${selectedExemption.id}`}
                        className={selectedExemption.status === "approved" ? "bg-gray-200 border-gray-300 text-gray-500 cursor-not-allowed" : "bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-800"}
                      >
                        Approve
                      </Button>
                      <Button 
                        onClick={() => {
                          setActionType("deny");
                        }}
                        variant={selectedExemption.status === "denied" ? "default" : "outline"}
                        size="sm"
                        disabled={selectedExemption.status === "denied"}
                        data-testid={`button-deny-${selectedExemption.id}`}
                        className={selectedExemption.status === "denied" ? "bg-gray-200 border-gray-300 text-gray-500 cursor-not-allowed" : "bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-800"}
                      >
                        Deny
                      </Button>
                      <Button 
                        onClick={() => {
                          setActionType("reset_to_requested");
                        }}
                        variant={selectedExemption.status === "requested" ? "default" : "outline"}
                        size="sm"
                        disabled={selectedExemption.status === "requested"}
                        data-testid={`button-requested-${selectedExemption.id}`}
                        className={selectedExemption.status === "requested" ? "bg-gray-200 border-gray-300 text-gray-500 cursor-not-allowed" : "bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-800"}
                      >
                        Reset to Requested
                      </Button>
                    </div>
                  </div>
                  
                  {/* ACTION FORM - Appears right below the action buttons */}
                  {actionType && (
                    <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="font-semibold text-lg">
                          {actionType === "approve" && "Approve Exemption"}
                          {actionType === "deny" && "Deny Exemption"} 
                          {actionType === "review" && "Mark Under Review"}
                          {actionType === "waiting_on_enrollee" && "Request Information"}
                          {actionType === "reset_to_requested" && "Reset to Requested"}
                        </h3>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setActionType(null);
                            setDenialReason("");
                            setWaitingMessage("");
                            setResetMessage("");
                            setApprovalComments("");
                            setEffectiveDate("");
                            setExpirationDate("");
                            setDurationApproved(undefined);
                            setIsPermanent(false);
                          }}
                          data-testid="button-close-action-form"
                        >
                          ✕
                        </Button>
                      </div>

                      <div className="space-y-4">
                        {actionType === "approve" && (
                          <div className="space-y-4">
                            <div>
                              <Label htmlFor="approval-comments" className="text-sm font-medium">
                                Approval Comments (Optional)
                              </Label>
                              <Textarea
                                ref={approvalCommentsRef}
                                id="approval-comments"
                                placeholder="Add any comments about this approval..."
                                value={approvalComments}
                                onChange={(e) => setApprovalComments(e.target.value)}
                                className="mt-1"
                                data-testid="textarea-approval-comments"
                              />
                            </div>
                            
                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <Label htmlFor="effective-date" className="text-sm font-medium">
                                  Effective Date (Required)
                                </Label>
                                <Input
                                  id="effective-date"
                                  type="date"
                                  value={effectiveDate}
                                  onChange={(e) => setEffectiveDate(e.target.value)}
                                  className="mt-1"
                                  data-testid="input-effective-date"
                                />
                              </div>
                              
                              <div>
                                <Label htmlFor="duration-months" className="text-sm font-medium">
                                  Duration (Months)
                                  {selectedExemption?.minDurationMonths && selectedExemption?.maxDurationMonths && (
                                    <span className="text-xs text-muted-foreground ml-1">
                                      ({selectedExemption.minDurationMonths} - {selectedExemption.maxDurationMonths} months allowed)
                                    </span>
                                  )}
                                </Label>
                                <Input
                                  id="duration-months"
                                  type="number"
                                  min={selectedExemption?.minDurationMonths || 1}
                                  max={selectedExemption?.maxDurationMonths || 120}
                                  value={durationApproved || ''}
                                  onChange={(e) => setDurationApproved(parseInt(e.target.value) || undefined)}
                                  placeholder={selectedExemption?.defaultDurationMonths ? `Default: ${selectedExemption.defaultDurationMonths} months` : "Enter duration in months"}
                                  className="mt-1"
                                  disabled={isPermanent}
                                  data-testid="input-duration-months"
                                />
                              </div>
                            </div>
                            
                            {selectedExemption?.allowsPermanent && (
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  id="permanent-exemption"
                                  checked={isPermanent}
                                  onChange={(e) => {
                                    setIsPermanent(e.target.checked);
                                    if (e.target.checked) {
                                      setDurationApproved(undefined);
                                    }
                                  }}
                                  data-testid="checkbox-permanent-exemption"
                                />
                                <Label htmlFor="permanent-exemption" className="text-sm">
                                  Grant as permanent exemption
                                </Label>
                              </div>
                            )}
                            
                            {!isPermanent && (
                              <div>
                                <Label htmlFor="expiration-date" className="text-sm font-medium">
                                  Expiration Date (Auto-calculated)
                                </Label>
                                <Input
                                  key={`expiration-${selectedExemption?.id}-${actionType}`}
                                  id="expiration-date"
                                  type="date"
                                  value={expirationDate}
                                  onChange={(e) => setExpirationDate(e.target.value)}
                                  className="mt-1"
                                  data-testid="input-expiration-date"
                                />
                                <div className="text-xs text-gray-500 mt-1">
                                  State value: {expirationDate || "(empty)"}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {actionType === "deny" && (
                          <div>
                            <Label htmlFor="denial-reason" className="text-sm font-medium">
                              Denial Reason (Required)
                            </Label>
                            <Textarea
                              ref={denialReasonRef}
                              id="denial-reason"
                              placeholder="Please provide a reason for denying this exemption..."
                              value={denialReason}
                              onChange={(e) => setDenialReason(e.target.value)}
                              className="mt-1"
                              data-testid="textarea-denial-reason"
                            />
                          </div>
                        )}

                        {actionType === "review" && (
                          <div>
                            <p className="text-sm text-muted-foreground mb-2">
                              This will mark the exemption as under review.
                            </p>
                            <div className="mt-3">
                              <Label htmlFor="review-comments" className="text-sm font-medium">
                                Review Comments (Optional)
                              </Label>
                              <Textarea
                                id="review-comments"
                                placeholder="Add any comments about marking this as under review..."
                                value={approvalComments}
                                onChange={(e) => setApprovalComments(e.target.value)}
                                className="mt-1"
                                data-testid="textarea-review-comments"
                              />
                            </div>
                          </div>
                        )}

                        {actionType === "waiting_on_enrollee" && (
                          <div>
                            <Label htmlFor="waiting-message" className="text-sm font-medium">
                              Message for Enrollee (Required)
                            </Label>
                            <Textarea
                              ref={waitingMessageRef}
                              id="waiting-message"
                              placeholder="What information do you need from the enrollee?"
                              value={waitingMessage}
                              onChange={(e) => setWaitingMessage(e.target.value)}
                              className="mt-1"
                              data-testid="textarea-waiting-message"
                            />
                          </div>
                        )}

                        {actionType === "reset_to_requested" && (
                          <div>
                            <Label htmlFor="reset-message" className="text-sm font-medium">
                              Message for Enrollee (Optional)
                            </Label>
                            <Textarea
                              ref={resetMessageRef}
                              id="reset-message"
                              placeholder="Optional message to the enrollee about why the exemption is being reset..."
                              value={resetMessage}
                              onChange={(e) => setResetMessage(e.target.value)}
                              className="mt-1"
                              data-testid="textarea-reset-message"
                            />
                          </div>
                        )}

                        <div className="flex gap-2 pt-2">
                          <Button
                            onClick={() => {
                              if (actionType === "approve" && selectedExemption) {
                                // Validation for approval
                                if (!effectiveDate) {
                                  toast({
                                    title: "Error",
                                    description: "Please provide an effective date for the approval.",
                                    variant: "destructive"
                                  });
                                  return;
                                }
                                if (!isPermanent && !durationApproved) {
                                  toast({
                                    title: "Error", 
                                    description: "Please provide duration in months or select permanent exemption.",
                                    variant: "destructive"
                                  });
                                  return;
                                }
                                
                                // Validate duration is within allowed range for exemption type
                                if (!isPermanent && durationApproved) {
                                  if (selectedExemption.minDurationMonths && durationApproved < selectedExemption.minDurationMonths) {
                                    toast({
                                      title: "Error",
                                      description: `Duration must be at least ${selectedExemption.minDurationMonths} months for this exemption type.`,
                                      variant: "destructive"
                                    });
                                    return;
                                  }
                                  if (selectedExemption.maxDurationMonths && durationApproved > selectedExemption.maxDurationMonths) {
                                    toast({
                                      title: "Error", 
                                      description: `Duration cannot exceed ${selectedExemption.maxDurationMonths} months for this exemption type.`,
                                      variant: "destructive"
                                    });
                                    return;
                                  }
                                }
                                
                                // Calculate expiration date if not permanent and not already set (age-based exemptions set this automatically)
                                let calculatedExpirationDate = expirationDate; // Use pre-set value if available
                                if (!isPermanent && !expirationDate && durationApproved && effectiveDate) {
                                  // Only calculate if not already set by age-based logic
                                  const startDate = new Date(effectiveDate);
                                  startDate.setMonth(startDate.getMonth() + durationApproved);
                                  calculatedExpirationDate = startDate.toISOString().split('T')[0];
                                }
                                
                                updateStatusMutation.mutate({
                                  exemptionId: selectedExemption.id,
                                  updates: { 
                                    status: "approved",
                                    approvalComments: approvalComments.trim() || null,
                                    effectiveDate: effectiveDate ? new Date(effectiveDate) : null,
                                    durationApproved: isPermanent ? null : durationApproved,
                                    expirationDate: isPermanent ? null : (calculatedExpirationDate ? new Date(calculatedExpirationDate) : null),
                                    isPermanent: isPermanent
                                  }
                                });
                                
                                // Add approval comments as a note to enrollee if provided
                                if (approvalComments.trim()) {
                                  addUserNoteMutation.mutate({
                                    exemptionId: selectedExemption.id,
                                    noteText: `Approval Comments: ${approvalComments.trim()}`,
                                    authorType: "state_admin",
                                    isInternal: false
                                  });
                                }
                              } else if (actionType === "deny" && selectedExemption) {
                                if (!denialReason.trim()) {
                                  toast({
                                    title: "Error",
                                    description: "Please provide a reason for denial.",
                                    variant: "destructive"
                                  });
                                  return;
                                }
                                updateStatusMutation.mutate({
                                  exemptionId: selectedExemption.id,
                                  updates: {
                                    status: "denied",
                                    denialReason: denialReason.trim()
                                  }
                                });
                              } else if (actionType === "review" && selectedExemption) {
                                updateStatusMutation.mutate({
                                  exemptionId: selectedExemption.id,
                                  updates: { status: "under_review" }
                                });
                                
                                // Add review comments as a note to enrollee if provided
                                if (approvalComments.trim()) {
                                  addUserNoteMutation.mutate({
                                    exemptionId: selectedExemption.id,
                                    noteText: `Review Comments: ${approvalComments.trim()}`,
                                    authorType: "state_admin",
                                    isInternal: false
                                  });
                                }
                              } else if (actionType === "waiting_on_enrollee" && selectedExemption) {
                                if (!waitingMessage.trim()) {
                                  toast({
                                    title: "Error",
                                    description: "Please provide a message for the enrollee.",
                                    variant: "destructive"
                                  });
                                  return;
                                }
                                updateStatusMutation.mutate({
                                  exemptionId: selectedExemption.id,
                                  updates: {
                                    status: "waiting_on_enrollee",
                                    waitingMessage: waitingMessage.trim()
                                  }
                                });
                              } else if (actionType === "reset_to_requested" && selectedExemption) {
                                updateStatusMutation.mutate({
                                  exemptionId: selectedExemption.id,
                                  updates: {
                                    status: "requested",
                                    resetMessage: resetMessage.trim()
                                  }
                                });
                                
                                // Add reset message as a note to enrollee if provided
                                if (resetMessage.trim()) {
                                  addUserNoteMutation.mutate({
                                    exemptionId: selectedExemption.id,
                                    noteText: `Reset to Requested: ${resetMessage.trim()}`,
                                    authorType: "state_admin",
                                    isInternal: false
                                  });
                                }
                              }
                              // Clear state after action
                              setActionType(null);
                              setDenialReason("");
                              setWaitingMessage("");
                              setResetMessage("");
                              setApprovalComments("");
                              setEffectiveDate("");
                              setExpirationDate("");
                              setDurationApproved(undefined);
                              setIsPermanent(false);
                            }}
                            disabled={updateStatusMutation.isPending}
                            data-testid="button-confirm-action"
                          >
                            {updateStatusMutation.isPending ? "Processing..." : "Confirm"}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => {
                              setActionType(null);
                              setDenialReason("");
                              setWaitingMessage("");
                              setResetMessage("");
                              setApprovalComments("");
                              setEffectiveDate("");
                              setExpirationDate("");
                              setDurationApproved(undefined);
                              setIsPermanent(false);
                            }}
                            data-testid="button-cancel-action"
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                  
                </div>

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
                      {isAddingUserNote ? (
                        <div className="space-y-2">
                          <Textarea
                            ref={userNoteTextareaRef}
                            value={newUserNote}
                            onChange={(e) => setNewUserNote(e.target.value)}
                            placeholder="Enter message for the enrollee..."
                            data-testid="textarea-new-user-note"
                          />
                          <div className="flex gap-2">
                            <Button
                              onClick={handleAddUserNote}
                              disabled={!newUserNote.trim() || addUserNoteMutation.isPending}
                              size="sm"
                              data-testid="button-save-user-note"
                            >
                              Send Note to Enrollee
                            </Button>
                            <Button
                              onClick={() => {
                                setIsAddingUserNote(false);
                                setNewUserNote("");
                              }}
                              variant="outline"
                              size="sm"
                              data-testid="button-cancel-user-note"
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          onClick={() => setIsAddingUserNote(true)}
                          variant="outline"
                          size="sm"
                          data-testid="button-add-user-note"
                        >
                          <Plus className="w-4 h-4 mr-2" />
                          Send Note to Enrollee
                        </Button>
                      )}

                      {/* Enrollee Messages List */}
                      <div className="space-y-2">
                        {(exemptionNotes as any[])?.filter((note: any) => note.isInternal === false).sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((note: any) => (
                          <div key={note.id} className="p-3 bg-muted/50 rounded-lg border">
                            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                              <span>{formatDate(note.createdAt)}</span>
                              <span>•</span>
                              <span className="font-medium">
                                {note.authorUserId === currentUser?.id ? "You" : ((note as any).authorUsername || "User")}
                              </span>
                            </div>
                            <div className="flex items-start gap-2">
                              <p className="text-sm">{note.noteText}</p>
                              {note.authorUserId === currentUser?.id && (
                                <DeleteButton
                                  onClick={() => setNoteToDelete(note.id)}
                                  className="h-5 w-5 flex-shrink-0"
                                  data-testid={`button-delete-user-note-${note.id}`}
                                />
                              )}
                            </div>
                          </div>
                        )) || []}
                        {(exemptionNotes as any[])?.filter((note: any) => note.isInternal === false).length === 0 && (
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
                              Save Note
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

                      {/* Internal Notes List */}
                      <div className="space-y-2">
                        {(exemptionNotes as any[])?.filter((note: any) => note.isInternal === true).sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((note: any) => {
                          // Audit notes cannot be deleted
                          const isAuditNote = note.noteText?.includes(' deleted on ') || 
                                              note.noteText?.includes('Attachment "') ||
                                              note.noteText?.includes('Status changed from');
                          const canDelete = !isAuditNote && (note.authorUserId === currentUser?.id || ((currentUser?.isAdmin || currentUser?.userRole === 'state_portal' || currentUser?.userRole === 'case_worker') && note.isInternal));
                          
                          return (
                            <div key={note.id} className="p-3 bg-muted/50 rounded-lg border">
                              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                                <span>{formatDate(note.createdAt)}</span>
                                <span>•</span>
                                <span className="font-medium">
                                  {note.authorUserId === currentUser?.id ? "You" : ((note as any).authorUsername || "User")}
                                </span>
                                {isAuditNote && (
                                  <span className="text-xs bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded">Audit</span>
                                )}
                              </div>
                              <div className="flex items-start gap-2">
                                <p className="text-sm">{note.noteText}</p>
                                {canDelete && (
                                  <DeleteButton
                                    onClick={() => setNoteToDelete(note.id)}
                                    className="h-5 w-5 flex-shrink-0"
                                    data-testid={`button-delete-note-${note.id}`}
                                  />
                                )}
                              </div>
                            </div>
                          );
                        }) || []}
                        {(exemptionNotes as any[])?.filter((note: any) => note.isInternal === true).length === 0 && (
                          <p className="text-muted-foreground text-sm">No internal notes</p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Attachments Section */}
                <Card>
                  <CardHeader>
                    <CardTitle>Attachments ({(exemptionAttachments as any[])?.length || 0})</CardTitle>
                    <CardDescription>Supporting documents for this review</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {/* Attachments List */}
                      <div className="space-y-2">
                        {(exemptionAttachments as any[])?.length > 0 ? (
                          (exemptionAttachments as any[]).map((attachment: any) => {
                            // Users can only delete their own uploads (backend enforces this)
                            const canDelete = attachment.uploadedBy === currentUser?.id;
                            
                            return (
                              <div key={attachment.id} className="flex flex-wrap items-start gap-2 text-sm py-2 px-2 hover:bg-gray-50 rounded border">
                                <span className="text-gray-600 whitespace-nowrap">
                                  {attachment.uploadedAt && format(new Date(attachment.uploadedAt), 'MMM d, yyyy')}
                                </span>
                                <span className="text-gray-400">•</span>
                                <span className="text-gray-600 whitespace-nowrap">
                                  {attachment.uploaderUsername || 'Staff'}
                                </span>
                                <span className="text-gray-400">•</span>
                                <button
                                  onClick={async () => {
                                    try {
                                      const response = await fetch(`/api/exemptions/attachments/${attachment.id}/download`);
                                      if (response.ok) {
                                        const data = await response.json();
                                        if (data.downloadUrl) {
                                          window.open(data.downloadUrl, '_blank');
                                        } else {
                                          toast({ title: "Error", description: "Could not get download link", variant: "destructive" });
                                        }
                                      } else {
                                        toast({ title: "Error", description: "Failed to download file", variant: "destructive" });
                                      }
                                    } catch (error) {
                                      toast({ title: "Error", description: "Failed to download file", variant: "destructive" });
                                    }
                                  }}
                                  className="text-primary hover:underline cursor-pointer"
                                  data-testid={`button-download-${attachment.id}`}
                                >
                                  {attachment.originalName || attachment.fileName || t("unknownFile")}
                                </button>
                                {canDelete && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setExemptionAttachmentToDelete({
                                      id: attachment.id,
                                      name: attachment.originalName || attachment.fileName || 'file'
                                    })}
                                    className="h-6 w-6 p-0 text-destructive hover:text-destructive flex-shrink-0"
                                    data-testid={`button-delete-${attachment.id}`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                                {attachment.description && (
                                  <div className="w-full text-muted-foreground text-xs mt-1">{attachment.description}</div>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          <p className="text-muted-foreground text-sm">No attachments uploaded</p>
                        )}
                      </div>

                      {/* Upload Form */}
                      <div className="pt-4 border-t">
                        <AttachmentUploadForm
                          ref={exemptionUploadFormRef}
                          onUpload={(file, description) => {
                            uploadExemptionAttachmentMutation.mutate({ file, description });
                          }}
                          isUploading={uploadExemptionAttachmentMutation.isPending}
                          testIdPrefix="exemption-attachment"
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Exemption Attachment Delete Confirmation Dialog - inside details view */}
        <Dialog open={!!exemptionAttachmentToDelete} onOpenChange={(open) => !open && setExemptionAttachmentToDelete(null)}>
          <DialogContent className="z-[100]" overlayClassName="z-[99]">
            <DialogHeader>
              <DialogTitle>Delete Attachment</DialogTitle>
              <DialogDescription>
                Are you sure you want to delete "{exemptionAttachmentToDelete?.name}"? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setExemptionAttachmentToDelete(null)}
                data-testid="button-cancel-exemption-delete-details"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleDeleteExemptionAttachment}
                data-testid="button-confirm-exemption-delete-details"
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Note Delete Confirmation Dialog - inside details view */}
        <Dialog open={!!noteToDelete} onOpenChange={(open) => !open && setNoteToDelete(null)}>
          <DialogContent className="z-[100]" overlayClassName="z-[99]">
            <DialogHeader>
              <DialogTitle>Delete Note</DialogTitle>
              <DialogDescription>
                Are you sure you want to delete this note? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setNoteToDelete(null)}
                data-testid="button-cancel-note-delete-details"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  if (noteToDelete) {
                    deleteNoteMutation.mutate(noteToDelete);
                    setNoteToDelete(null);
                  }
                }}
                disabled={deleteNoteMutation.isPending}
                data-testid="button-confirm-note-delete-details"
              >
                {deleteNoteMutation.isPending ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }
  // Show full-screen loading overlay during logout to prevent content flash
  if (isLoggingOut) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-sm text-muted-foreground">Logging out...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container max-w-7xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">
              {user?.userRole === 'case_worker' 
                ? `${user?.assignedState || 'State'} Case Manager Dashboard`
                : 'State Dashboard'
              }
            </h1>
            <p className="text-muted-foreground mt-1">
              {user?.firstName && user?.lastName 
                ? `${user.firstName} ${user.lastName}` 
                : user?.username || 'User'
              }
              {user?.username && user?.firstName && user?.lastName && (
                <span className="ml-1">(@{user.username})</span>
              )}
            </p>
            {!user?.isAdmin && user?.userRole !== 'case_worker' && (
              <p className="text-muted-foreground text-sm">
                Viewing {user?.assignedState || 'assigned state'}
              </p>
            )}
          </div>
          
          <div className="flex items-center gap-4">
            {/* Admin State Filter */}
            {user?.isAdmin && (
              <div className="flex items-center gap-2">
                <label htmlFor="admin-state-filter" className="text-sm font-medium text-muted-foreground">
                  Show as:
                </label>
                <Select value={selectedStateFilter} onValueChange={setSelectedStateFilter}>
                  <SelectTrigger className="w-40" data-testid="select-admin-state-filter" id="admin-state-filter">
                    <SelectValue placeholder="All States" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All States</SelectItem>
                    {availableStates.map((state) => (
                      <SelectItem key={state} value={state}>
                        {state}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            
            {/* Profile Button */}
            <Link href="/profile">
              <Button
                variant="outline"
                size="sm"
                className="flex items-center gap-2"
              >
                <UserIcon className="w-4 h-4" />
                Profile
              </Button>
            </Link>

            {/* Logout Button */}
            <Button
              onClick={() => logout()}
              disabled={isLoggingOut}
              variant="outline"
              size="sm"
              className="flex items-center gap-2"
              data-testid="button-logout"
            >
              <LogOut className="w-4 h-4" />
              {isLoggingOut ? "Logging out..." : "Logout"}
            </Button>
          </div>
        </div>

        {/* Dashboard Cards */}
        <div className="grid grid-cols-1 gap-6">
          
          {/* Case Worker Quick Actions Card - Only for case workers */}
          {user?.userRole === 'case_worker' && (
          <Card className="h-fit">
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Link href="/state-dashboard/document-intake" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-document-intake-cm"
                  >
                    <UploadIcon className="w-5 h-5 mr-2" />
                    Document Intake
                  </Button>
                </Link>
                <Link href="/state-dashboard/analytics" className="flex-1">
                  <Button
                    className="w-full bg-green-600 hover:bg-green-700 text-white h-12"
                    data-testid="button-analytics-cm"
                  >
                    <ActivityIcon className="w-5 h-5 mr-2" />
                    Analytics
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
          )}

          {/* State Admin Controls Card - Hidden for case workers */}
          {user?.userRole !== 'case_worker' && (
          <Card className="h-fit">
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Link href="/batch-updates" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-batch-import"
                  >
                    <UploadIcon className="w-5 h-5 mr-2" />
                    Batch Import
                  </Button>
                </Link>
                
                <Link href="/compliance-export" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-compliance-export"
                  >
                    <Download className="w-5 h-5 mr-2" />
                    Compliance Export
                  </Button>
                </Link>
                
                <Link href="/admin/templates" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-manage-templates-state"
                  >
                    <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                    </svg>
                    Notification Templates
                  </Button>
                </Link>

                <Link href="/admin/medicaid-exemptions" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-medicaid-exemptions"
                  >
                    <Shield className="w-5 h-5 mr-2" />
                    Medicaid Exemptions
                  </Button>
                </Link>

                <Link href="/audit-logs" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-audit-logs"
                  >
                    <FileText className="w-5 h-5 mr-2" />
                    Audit Logs
                  </Button>
                </Link>

                <Link href="/state-admin/ai-config" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-ai-config"
                  >
                    <Brain className="w-5 h-5 mr-2" />
                    AI Configuration
                  </Button>
                </Link>

                <Link href="/state-dashboard/document-intake" className="flex-1">
                  <Button
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
                    data-testid="button-document-intake"
                  >
                    <UploadIcon className="w-5 h-5 mr-2" />
                    Document Intake
                  </Button>
                </Link>

                <Link href="/state-dashboard/analytics" className="flex-1">
                  <Button
                    className="w-full bg-green-600 hover:bg-green-700 text-white h-12"
                    data-testid="button-analytics"
                  >
                    <ActivityIcon className="w-5 h-5 mr-2" />
                    Analytics
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
          )}
          
          {/* Alerts Management Card - Hidden for case workers */}
          {user?.userRole !== 'case_worker' && (
            <AlertsManagementCard user={user} />
          )}
          
          {/* Redetermination Settings Card - Hidden for case workers */}
          {user?.userRole !== 'case_worker' && (
            <RedeterminationSettingsCard user={user} />
          )}
          
          {/* Case Worker Management Card - Hidden for case workers */}
          <CaseWorkerManagementCard
            user={user}
            caseWorkers={caseWorkers}
            caseWorkersLoading={caseWorkersLoading}
            medicaidExemptionTypes={medicaidExemptionTypes}
            getExemptionName={getExemptionName}
          />
          
          {/* Exemption Review Card */}
          <ExemptionsCard
            user={user}
            selectedStateFilter={selectedStateFilter}
            allowedExemptionTypes={allowedExemptionTypes}
            onExemptionClick={(exemptionId) => {
              setSelectedExemptionId(exemptionId);
              setViewMode("details");
            }}
            isCollapsed={isExemptionReviewCollapsed}
            onToggleCollapse={() => setIsExemptionReviewCollapsed(!isExemptionReviewCollapsed)}
          />
          
          {/* Enrollees Card */}
          <EnrolleesCard
            user={user}
            onActivityClick={(activity) => {
              setSelectedActivity(activity);
              setShowActivityDetailsModal(true);
            }}
            onExportClick={() => {
              setShowEnrolleesExportDialog(true);
            }}
          />
          
          {/* Redetermination Review List Card */}
          <Card className="h-fit">
            <CardHeader 
              className="cursor-pointer hover:bg-muted/50 transition-colors border-b select-none"
              onClick={() => setIsRedeterminationReviewCollapsed(!isRedeterminationReviewCollapsed)}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <FileText className="h-5 w-5" />
                    <CardTitle className="text-lg">
                      Redetermination Reviews
                    </CardTitle>
                  </div>
                  <div className="flex items-center gap-1 text-muted-foreground">
                    <span className="text-xs">Click to {isRedeterminationReviewCollapsed ? 'expand' : 'collapse'}</span>
                    {isRedeterminationReviewCollapsed ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronUp className="h-4 w-4" />
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <CardDescription className="text-sm">
                    Manage redetermination reviews for enrollees
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            {!isRedeterminationReviewCollapsed && (
              <CardContent className="p-6">
                <RedeterminationReviewList 
                  onReviewClick={(review) => {
                    setSelectedRedeterminationReview(review);
                    setRedeterminationViewMode("details");
                  }}
                />
              </CardContent>
            )}
          </Card>
          
        </div>

        {/* Activities Modal */}
        <Dialog open={showActivitiesModal} onOpenChange={setShowActivitiesModal}>
          <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle>
                    Activity History - {selectedEnrollee?.firstName} {selectedEnrollee?.lastName}
                  </DialogTitle>
                  <DialogDescription>
                    Read-only view of enrollee's activity reporting history. Click activity descriptions to view details and attachments.
                  </DialogDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportActivities}
                  data-testid="button-export-activities"
                  aria-label="Export activity history to CSV"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export CSV
                </Button>
              </div>
            </DialogHeader>
            <div className="mt-4">
              {selectedEnrollee && (
                <ActivityList
                  activities={enrolleeActivities}
                  isLoading={false}
                  viewMode="list"
                  dateFilter="all"
                  onDescriptionClick={handleActivityClick}
                />
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Activity Details Modal */}
        <ActivityDetailDialog
          activity={selectedActivity}
          enrolleeData={selectedEnrolleeForDetails}
          open={showActivityDetailsModal}
          onClose={() => setShowActivityDetailsModal(false)}
        />

        {/* Enrollee Exemptions Dialog */}
        <Dialog open={showEnrolleeExemptionsDialog} onOpenChange={setShowEnrolleeExemptionsDialog}>
          <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Exemption Records - {selectedEnrolleeForExemptions?.firstName} {selectedEnrolleeForExemptions?.lastName}
              </DialogTitle>
              <DialogDescription>
                View all exemption requests for this enrollee
              </DialogDescription>
            </DialogHeader>
            
            {enrolleeExemptions && enrolleeExemptions.length > 0 ? (
              <div className="mt-4">
                <div className="space-y-4">
                  {enrolleeExemptions.map((exemption) => (
                    <div key={exemption.id} className="border border-border rounded-lg p-4 bg-card">
                      <div className="flex justify-between items-start mb-3">
                        <div className="flex-1">
                          <h3 className="font-medium text-lg">{exemption.medicaidExemptionName}</h3>
                          <p className="text-sm text-muted-foreground">
                            Requested on {format(new Date(exemption.requestDate), 'MMM d, yyyy')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            {(() => {
                              const status = (exemption.status || '').toLowerCase();
                              switch (status) {
                                case 'approved':
                                  return <span className="text-sm text-gray-700 flex items-center cursor-pointer hover:text-gray-900 transition-colors" onClick={() => handleExemptionStatusClick(exemption)} data-testid={`badge-status-${exemption.id}`}><CheckCircle className="w-3 h-3 mr-1" />Approved</span>;
                                case 'denied':
                                  return <span className="text-sm text-gray-700 flex items-center cursor-pointer hover:text-gray-900 transition-colors" onClick={() => handleExemptionStatusClick(exemption)} data-testid={`badge-status-${exemption.id}`}><XCircle className="w-3 h-3 mr-1" />Denied</span>;
                                case 'under_review':
                                  return <span className="text-sm text-gray-700 flex items-center cursor-pointer hover:text-gray-900 transition-colors" onClick={() => handleExemptionStatusClick(exemption)} data-testid={`badge-status-${exemption.id}`}><Eye className="w-3 h-3 mr-1" />Under Review</span>;
                                case 'waiting_on_enrollee':
                                  return <span className="text-sm text-gray-700 flex items-center cursor-pointer hover:text-gray-900 transition-colors" onClick={() => handleExemptionStatusClick(exemption)} data-testid={`badge-status-${exemption.id}`}><Clock className="w-3 h-3 mr-1" />Waiting on Enrollee</span>;
                                default:
                                  return <span className="text-sm text-gray-700 flex items-center cursor-pointer hover:text-gray-900 transition-colors" onClick={() => handleExemptionStatusClick(exemption)} data-testid={`badge-status-${exemption.id}`}><AlertCircle className="w-3 h-3 mr-1" />Requested</span>;
                              }
                            })()}
                            <FileText className="w-4 h-4 text-muted-foreground cursor-pointer hover:text-foreground transition-colors" onClick={() => handleExemptionStatusClick(exemption)} data-testid={`icon-edit-${exemption.id}`} />
                          </div>
                        </div>
                      </div>
                      
                      {exemption.description && (
                        <div className="mb-3">
                          <p className="text-sm text-muted-foreground mb-1">Description:</p>
                          <p className="text-sm bg-muted p-2 rounded">{exemption.description}</p>
                        </div>
                      )}
                      
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        {exemption.approvalDate && (
                          <div>
                            <span className="font-medium text-muted-foreground">Approval Date:</span>
                            <p>{format(new Date(exemption.approvalDate), 'MMM d, yyyy')}</p>
                          </div>
                        )}
                        {exemption.startDate && (
                          <div>
                            <span className="font-medium text-muted-foreground">Effective Date:</span>
                            <p>{format(new Date(exemption.startDate), 'MMM d, yyyy')}</p>
                          </div>
                        )}
                        {exemption.endDate && (
                          <div>
                            <span className="font-medium text-muted-foreground">Expiration Date:</span>
                            <p>{format(new Date(exemption.endDate), 'MMM d, yyyy')}</p>
                          </div>
                        )}
                        {exemption.isPermanent === true && (
                          <div>
                            <span className="font-medium text-muted-foreground">Duration:</span>
                            <p className="text-blue-600 font-semibold">Permanent</p>
                          </div>
                        )}
                        {exemption.duration && (
                          <div>
                            <span className="font-medium text-muted-foreground">Duration:</span>
                            <p>{exemption.duration} days</p>
                          </div>
                        )}
                        {exemption.approvedStartDate && (
                          <div>
                            <span className="font-medium text-muted-foreground">Approved Start:</span>
                            <p>{format(new Date(exemption.approvedStartDate), 'MMM d, yyyy')}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-center py-8">
                <FileText className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-500">No exemption records found for this enrollee</p>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>


      {/* Attachment List Dialog */}
      <Dialog open={showAttachmentListDialog} onOpenChange={setShowAttachmentListDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Activity Attachments</DialogTitle>
            <DialogDescription>
              Select an attachment to view or download
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[400px] overflow-y-auto">
            {activityAttachmentsList.map((attachment) => {
              const isImage = attachment.fileType?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(attachment.originalName);
              const isPDF = attachment.fileType === 'application/pdf' || attachment.originalName.toLowerCase().endsWith('.pdf');
              const fileIcon = isImage ? '🖼️' : isPDF ? '📄' : '📎';
              
              return (
                <div 
                  key={attachment.id} 
                  className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                  onClick={() => handleAttachmentDownload(attachment)}
                  data-testid={`attachment-item-${attachment.id}`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="text-2xl flex-shrink-0">{fileIcon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                        {attachment.originalName}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {(attachment.fileSize / 1024).toFixed(1)} KB • {attachment.fileType}
                        {attachment.uploadedAt && (
                          <> • {format(new Date(attachment.uploadedAt), 'MMM d, yyyy h:mm a')}</>
                        )}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-shrink-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAttachmentDownload(attachment);
                    }}
                    data-testid={`button-view-${attachment.id}`}
                  >
                    {isImage || isPDF ? <Eye className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                  </Button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Attachment Viewer */}
      {viewerFile && (
        <AttachmentViewer
          isOpen={viewerOpen}
          onClose={() => {
            setViewerOpen(false);
            setViewerFile(null);
          }}
          fileUrl={viewerFile.url}
          downloadUrl={viewerFile.downloadUrl}
          fileName={viewerFile.name}
          fileType={viewerFile.type}
        />
      )}

      {/* Export Dialog */}
      <Dialog open={showExportDialog} onOpenChange={setShowExportDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Export Data</DialogTitle>
            <DialogDescription>
              Choose export options for your enrollee data.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-6 py-4">
            {/* Export Type */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Export Type</Label>
              <div className="space-y-2">
                <div className="flex items-center space-x-2">
                  <input
                    type="radio"
                    id="export-compliance"
                    name="export-type"
                    value="compliance"
                    checked={exportType === 'compliance'}
                    onChange={(e) => setExportType('compliance')}
                    className="w-4 h-4 text-primary"
                    data-testid="radio-export-compliance"
                  />
                  <Label htmlFor="export-compliance" className="font-normal cursor-pointer">
                    Compliance Export
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="radio"
                    id="export-alerts"
                    name="export-type"
                    value="alerts"
                    checked={exportType === 'alerts'}
                    onChange={(e) => setExportType('alerts')}
                    className="w-4 h-4 text-primary"
                    data-testid="radio-export-alerts"
                  />
                  <Label htmlFor="export-alerts" className="font-normal cursor-pointer">
                    Alert Export
                  </Label>
                </div>
              </div>
            </div>

            {/* Format */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Format</Label>
              <div className="space-y-2">
                <div className="flex items-center space-x-2">
                  <input
                    type="radio"
                    id="format-csv"
                    name="format"
                    value="csv"
                    checked={exportFormat === 'csv'}
                    onChange={(e) => setExportFormat('csv')}
                    className="w-4 h-4 text-primary"
                    data-testid="radio-format-csv"
                  />
                  <Label htmlFor="format-csv" className="font-normal cursor-pointer">
                    CSV
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="radio"
                    id="format-json"
                    name="format"
                    value="json"
                    checked={exportFormat === 'json'}
                    onChange={(e) => setExportFormat('json')}
                    className="w-4 h-4 text-primary"
                    data-testid="radio-format-json"
                  />
                  <Label htmlFor="format-json" className="font-normal cursor-pointer">
                    JSON
                  </Label>
                </div>
              </div>
            </div>

            {/* Include Activities */}
            <div className="space-y-3">
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="include-activities"
                  checked={exportIncludeActivities}
                  onChange={(e) => setExportIncludeActivities(e.target.checked)}
                  className="w-4 h-4 text-primary rounded"
                  data-testid="checkbox-include-activities"
                />
                <Label htmlFor="include-activities" className="font-normal cursor-pointer">
                  Include Activities
                </Label>
              </div>
              <p className="text-xs text-muted-foreground ml-6">
                When enabled, each record will repeat per activity with full activity details (date, type, description, hours, location).
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => setShowExportDialog(false)}
              data-testid="button-cancel-export"
            >
              Cancel
            </Button>
            <Button
              onClick={handleExport}
              data-testid="button-confirm-export"
            >
              <Download className="w-4 h-4 mr-2" />
              Export
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Enrollees Export Dialog */}
      <Dialog open={showEnrolleesExportDialog} onOpenChange={setShowEnrolleesExportDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Export Enrollees Data</DialogTitle>
            <DialogDescription>
              Select what data to export and the format. Export will include all enrollees matching your current search and filters.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {/* Export Type Selection */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">Export Type</Label>
              <RadioGroup value={enrolleesExportType} onValueChange={(value: any) => setEnrolleesExportType(value)}>
                <div className="flex items-start space-x-2">
                  <RadioGroupItem value="activities" id="export-activities" />
                  <div className="space-y-1">
                    <Label htmlFor="export-activities" className="font-normal cursor-pointer">
                      All Activities
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Export all activity records with full details (hours, dates, organizations, verification status)
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-2">
                  <RadioGroupItem value="alerts" id="export-alerts" />
                  <div className="space-y-1">
                    <Label htmlFor="export-alerts" className="font-normal cursor-pointer">
                      All Alerts
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Export all fraud alerts with severity, type, review status, and enrollee comments
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-2">
                  <RadioGroupItem value="alerts-with-activities" id="export-alerts-activities" />
                  <div className="space-y-1">
                    <Label htmlFor="export-alerts-activities" className="font-normal cursor-pointer">
                      Alerts with Activities
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Denormalized export: one row per activity with all associated alert data repeated (includes Activity ID and Alert ID)
                    </p>
                  </div>
                </div>
              </RadioGroup>
            </div>

            {/* Format Selection */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">Format</Label>
              <RadioGroup value={enrolleesExportFormat} onValueChange={(value: any) => setEnrolleesExportFormat(value)}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="csv" id="format-csv" />
                  <Label htmlFor="format-csv" className="font-normal cursor-pointer">
                    CSV (Comma-Separated Values)
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="json" id="format-json" />
                  <Label htmlFor="format-json" className="font-normal cursor-pointer">
                    JSON (JavaScript Object Notation)
                  </Label>
                </div>
              </RadioGroup>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => setShowEnrolleesExportDialog(false)}
              data-testid="button-cancel-enrollees-export"
            >
              Cancel
            </Button>
            <Button
              onClick={handleEnrolleesExport}
              data-testid="button-confirm-enrollees-export"
            >
              <Download className="w-4 h-4 mr-2" />
              Export
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Exemption Attachment Delete Confirmation Dialog */}
      <Dialog open={!!exemptionAttachmentToDelete} onOpenChange={(open) => !open && setExemptionAttachmentToDelete(null)}>
        <DialogContent className="z-[100]" overlayClassName="z-[99]">
          <DialogHeader>
            <DialogTitle>Delete Attachment</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete "{exemptionAttachmentToDelete?.name}"? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExemptionAttachmentToDelete(null)}
              data-testid="button-cancel-exemption-delete"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteExemptionAttachment}
              data-testid="button-confirm-exemption-delete"
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Note Delete Confirmation Dialog */}
      <Dialog open={!!noteToDelete} onOpenChange={(open) => !open && setNoteToDelete(null)}>
        <DialogContent className="z-[100]" overlayClassName="z-[99]">
          <DialogHeader>
            <DialogTitle>Delete Note</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this note? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setNoteToDelete(null)}
              data-testid="button-cancel-note-delete"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (noteToDelete) {
                  deleteNoteMutation.mutate(noteToDelete);
                  setNoteToDelete(null);
                }
              }}
              disabled={deleteNoteMutation.isPending}
              data-testid="button-confirm-note-delete"
            >
              {deleteNoteMutation.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}

export default React.memo(StateDashboard);