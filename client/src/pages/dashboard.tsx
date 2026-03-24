import { useState, useEffect, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Heart, User, LogOut, Shield, MessageSquare, List, Mail, ChevronDown, ChevronRight, Plus, FileText, CheckCircle, Edit, Edit2, Save, X, Trash2, Upload, Download, Paperclip, Ban, Clock, RefreshCw, TriangleAlert, Info, AlertTriangle, Smartphone, Calendar, Search, ArrowUpDown, ArrowUp, ArrowDown, Eye, Loader2 } from "lucide-react";
import { format } from 'date-fns';
import { Link } from "wouter";
import { formatDateOnly as formatDateOnlyUtil } from "@/utils/dateUtils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useLocation } from "wouter";
import { ActivityList } from "@/components/activity-list";
import { DashboardStats } from "@/components/dashboard-stats";
import { ActivityManagementCard } from "@/components/dashboard/ActivityManagementCard";
import { MedicaidStatusCard } from "@/components/dashboard/MedicaidStatusCard";
import { ComplianceReviewsCard } from "@/components/dashboard/ComplianceReviewsCard";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useToast } from "@/hooks/use-toast";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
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
import { ActivityForm } from "@/components/activity-form";
import { AttachmentViewer } from "@/components/AttachmentViewer";
import { AttachmentUploadForm, type AttachmentUploadFormHandle } from "@/components/AttachmentUploadForm";
import { EnrolleeActivitiesTab, EnrolleeAlertsTab } from "@/components/enrollee-compliance-tabs";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { Activity, UserExemptionHistory, MedicaidExemption, UserExemptionAttachment, InsertUserExemptionHistory, ExemptionNote, InsertExemptionNote, User as UserType } from "@shared/schema";
import { EditButton, DeleteButton, ResubmitButton } from "@/components/ui/action-buttons";
import { SkipLink } from "@/components/ui/skip-link";
import { APP_NAME } from "@/config/app-config";

// Props interface for Dashboard - accepts route params from wouter
interface DashboardProps {
  directActivityId?: string;
  params?: any;
  [key: string]: any;
}

const US_STATES = [
  { value: "AL", label: "Alabama" },
  { value: "AK", label: "Alaska" },
  { value: "AZ", label: "Arizona" },
  { value: "AR", label: "Arkansas" },
  { value: "CA", label: "California" },
  { value: "CO", label: "Colorado" },
  { value: "CT", label: "Connecticut" },
  { value: "DC", label: "District of Columbia" },
  { value: "DE", label: "Delaware" },
  { value: "FL", label: "Florida" },
  { value: "GA", label: "Georgia" },
  { value: "HI", label: "Hawaii" },
  { value: "ID", label: "Idaho" },
  { value: "IL", label: "Illinois" },
  { value: "IN", label: "Indiana" },
  { value: "IA", label: "Iowa" },
  { value: "KS", label: "Kansas" },
  { value: "KY", label: "Kentucky" },
  { value: "LA", label: "Louisiana" },
  { value: "ME", label: "Maine" },
  { value: "MD", label: "Maryland" },
  { value: "MA", label: "Massachusetts" },
  { value: "MI", label: "Michigan" },
  { value: "MN", label: "Minnesota" },
  { value: "MS", label: "Mississippi" },
  { value: "MO", label: "Missouri" },
  { value: "MT", label: "Montana" },
  { value: "NE", label: "Nebraska" },
  { value: "NV", label: "Nevada" },
  { value: "NH", label: "New Hampshire" },
  { value: "NJ", label: "New Jersey" },
  { value: "NM", label: "New Mexico" },
  { value: "NY", label: "New York" },
  { value: "NC", label: "North Carolina" },
  { value: "ND", label: "North Dakota" },
  { value: "OH", label: "Ohio" },
  { value: "OK", label: "Oklahoma" },
  { value: "OR", label: "Oregon" },
  { value: "PA", label: "Pennsylvania" },
  { value: "RI", label: "Rhode Island" },
  { value: "SC", label: "South Carolina" },
  { value: "SD", label: "South Dakota" },
  { value: "TN", label: "Tennessee" },
  { value: "TX", label: "Texas" },
  { value: "UT", label: "Utah" },
  { value: "VT", label: "Vermont" },
  { value: "VA", label: "Virginia" },
  { value: "WA", label: "Washington" },
  { value: "WV", label: "West Virginia" },
  { value: "WI", label: "Wisconsin" },
  { value: "WY", label: "Wyoming" }
];

interface DashboardStatsType {
  currentHours: number;
  requiredHours: number;
  progressPercentage: number;
  isCompliant: boolean;
  daysUntilDeadline: number;
  totalActivities: number;
  complianceStatus: string;
  nextRedeterminationDue: string | null;
  progressBarSvg?: string;
}

// Utility function to format date string without timezone conversion
const formatDateWithoutTimezone = (date: string | Date | null | undefined, t: (key: string) => string): string => {
  if (!date) return t("notSpecified");
  
  let dateString: string;
  if (date instanceof Date) {
    // Convert Date object to YYYY-MM-DD format
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    dateString = `${year}-${month}-${day}`;
  } else {
    dateString = date;
  }
  
  // Parse the date string directly without timezone conversion
  // Expected format: YYYY-MM-DD or ISO string
  const datePart = dateString.split('T')[0]; // Get just the date part
  const [year, month, day] = datePart.split('-');
  return `${month}/${day}/${year}`;
};

export default function Dashboard({ directActivityId }: DashboardProps = {}) {
  const { user, logout, isLoggingOut } = useAuth();
  const { currentLanguage, changeLanguage, t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [location, setLocation] = useLocation();

  const { data: appInfo } = useQuery<{ name: string; contactEmail: string; activityEmail: string; phoneNumber: string }>({
    queryKey: ["/api/app-info"],
    staleTime: 10 * 60 * 1000,
  });
  const feedbackEmail = appInfo?.contactEmail || '';
  const activityEmail = appInfo?.activityEmail || '';
  const phoneNumber = appInfo?.phoneNumber || '';
  
  // Extract viewAsUserId from route parameter or query parameter for state portal viewing
  const viewAsUserId = useMemo(() => {
    // Check if we're on the /enrollee-dashboard/:userId route
    const routeMatch = location.match(/^\/enrollee-dashboard\/([^/?]+)/);
    if (routeMatch) {
      return routeMatch[1];
    }
    // Otherwise check query parameters
    const params = new URLSearchParams(location.split('?')[1]);
    return params.get('viewAsUserId') || params.get('viewAsUser');
  }, [location]);
  
  // Redirect non-enrollee users to their appropriate dashboard if they're not viewing another user
  useEffect(() => {
    if (!user || viewAsUserId) return; // Allow if viewing another user's dashboard
    
    const userRole = user.userRole || 'enrollee';
    
    if (user.isAdmin || userRole === 'admin') {
      toast({
        title: "Redirecting",
        description: "Admin users should use the Admin Dashboard.",
      });
      setLocation("/admin");
    } else if (userRole === 'case_worker' || userRole === 'state_portal') {
      toast({
        title: "Redirecting", 
        description: "Staff users should use the State Dashboard.",
      });
      setLocation("/state-dashboard");
    }
  }, [user, viewAsUserId, setLocation, toast]);
  
  usePageTitle("Dashboard");
  
  // State for collapsible sections
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [activityEverOpened, setActivityEverOpened] = useState(() => {
    return localStorage.getItem('activityEverOpened') === 'true';
  });
  const [medicaidStatusExpanded, setMedicaidStatusExpanded] = useState(false);
  const [medicaidStatusActiveTab, setMedicaidStatusActiveTab] = useState('activities');
  const [overviewExpanded, setOverviewExpanded] = useState(true);
  const [redeterminationReviewsExpanded, setRedeterminationReviewsExpanded] = useState(false);
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null);
  const [exemptionManagementExpanded, setExemptionManagementExpanded] = useState(false);
  const [exemptionManagementEverOpened, setExemptionManagementEverOpened] = useState(() => {
    return localStorage.getItem('exemptionManagementEverOpened') === 'true';
  });
  const [exemptionManagementLocked, setExemptionManagementLocked] = useState(false);
  
  // Attachment viewer state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerFile, setViewerFile] = useState<{ url: string; name: string; type: string } | null>(null);
  
  const setExemptionExpandedWithLogic = (value: boolean) => {
    setExemptionManagementExpanded(value);
  };

  // Exemption form state with persistence to survive component remounting
  const [showExemptionForm, setShowExemptionFormRaw] = useState(() => {
    // Restore form state from localStorage if component remounts
    const saved = localStorage.getItem('exemption-form-open');
    return saved === 'true';
  });
  
  // Wrapper to persist exemption form state to localStorage and survive component remounting
  const setShowExemptionForm = (newValue: boolean) => {
    // Persist form state to survive component remounting
    localStorage.setItem('exemption-form-open', newValue.toString());
    if (!newValue) {
      // Clear persisted data when form closes
      localStorage.removeItem('exemption-form-open');
    }
    
    setShowExemptionFormRaw(newValue);
  };
  
  const [editingExemption, setEditingExemption] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [newExemptionFileDescription, setNewExemptionFileDescription] = useState("");
  const exemptionUploadFormRefs = useRef<{ [exemptionId: string]: AttachmentUploadFormHandle | null }>({});
  // Track file uploads per exemption
  const [uploadingFiles, setUploadingFiles] = useState<{ [exemptionId: string]: string }>({});
  // Store refs to file upload buttons for focus management
  const fileUploadButtonRefs = useRef<{ [exemptionId: string]: HTMLButtonElement | null }>({});
  // Track pending files with descriptions per exemption (for upload with description)
  const [pendingFiles, setPendingFiles] = useState<{ [exemptionId: string]: { file: File; description: string } }>({});
  // State for tracking which single exemption is expanded when multiple exist (accordion behavior)
  // Using localStorage-backed state to prevent cache invalidation from closing exemptions during note/attachment operations
  const [expandedExemption, setExpandedExemptionRaw] = useState<string | null>(() => {
    const saved = localStorage.getItem('expandedExemption');
    return saved || null;
  });

  const setExpandedExemption = (newValue: string | null) => {
    if (newValue) {
      localStorage.setItem('expandedExemption', newValue);
    } else {
      localStorage.removeItem('expandedExemption');
    }
    setExpandedExemptionRaw(newValue);
  };
  // Sorting state for exemptions
  const [exemptionSortField, setExemptionSortField] = useState<string>('requestDate');
  const [exemptionSortDirection, setExemptionSortDirection] = useState<'asc' | 'desc'>('desc');

  // State for showing activity management when user has active exemptions
  const [showActivityManagement, setShowActivityManagementRaw] = useState(() => {
    const saved = localStorage.getItem('show-activity-management');
    return saved === 'true';
  });

  const setShowActivityManagement = (newValue: boolean) => {
    localStorage.setItem('show-activity-management', newValue.toString());
    setShowActivityManagementRaw(newValue);
  };

  // Function to handle sorting exemptions
  const handleExemptionSort = (field: string) => {
    if (exemptionSortField === field) {
      // Toggle direction if same field
      setExemptionSortDirection(exemptionSortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      // Set new field and default to ascending
      setExemptionSortField(field);
      setExemptionSortDirection('asc');
    }
  };

  const getExemptionSortIcon = (field: string) => {
    if (exemptionSortField !== field) {
      return <ArrowUpDown className="w-4 h-4" />;
    }
    return exemptionSortDirection === 'asc' ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />;
  };

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");
  const [editFormNoteToDelete, setEditFormNoteToDelete] = useState<{noteId: string, exemptionId: string} | null>(null);
  const [newNoteText, setNewNoteText] = useState("");
  const [textLoggingExpanded, setTextLoggingExpanded] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  // Use localStorage-backed state for exemption deletion dialog to prevent unexpected closure during cache invalidation
  const [exemptionToDelete, setExemptionToDeleteRaw] = useState<UserExemptionHistory | null>(() => {
    const saved = localStorage.getItem('exemption-to-delete');
    return saved ? JSON.parse(saved) : null;
  });

  const setExemptionToDelete = (exemption: UserExemptionHistory | null) => {
    if (exemption) {
      localStorage.setItem('exemption-to-delete', JSON.stringify(exemption));
    } else {
      localStorage.removeItem('exemption-to-delete');
    }
    setExemptionToDeleteRaw(exemption);
  };

  const [editingMedicaidAccount, setEditingMedicaidAccount] = useState(false);
  const [medicaidAccountExpanded, setMedicaidAccountExpanded] = useState(false);
  const [medicaidState, setMedicaidState] = useState("");
  const [medicaidId, setMedicaidId] = useState("");
  const [medicaidStartDate, setMedicaidStartDate] = useState("");
  const [medicaidEnrolledThroughDate, setMedicaidEnrolledThroughDate] = useState("");

  // Ref for exemption type select field to auto-focus when form opens
  const exemptionTypeSelectRef = useRef<HTMLSelectElement>(null);

  // Auto-focus exemption type field when form opens
  useEffect(() => {
    if (showExemptionForm && exemptionTypeSelectRef.current) {
      // Small delay to ensure form is rendered
      const timer = setTimeout(() => {
        exemptionTypeSelectRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [showExemptionForm]);

  // Activity view mode state - persist across component re-mounts
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('dashboard-activity-view-mode') as 'list' | 'calendar') || 'list';
    }
    return 'list';
  });
  
  // Date filter state - persist across component re-mounts
  const [dateFilter, setDateFilter] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('dashboard-date-filter') || 'this-month';
    }
    return 'this-month';
  });
  
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  
  // Format month labels as MMM-YY (e.g., "OCT-25")
  const formatMonthLabel = (date: Date) => {
    const month = date.toLocaleString('en-US', { month: 'short' }).toUpperCase();
    const year = date.getFullYear().toString().slice(-2);
    return `${month}-${year}`;
  };
  
  const now = new Date();
  const thisMonthLabel = formatMonthLabel(now);
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthLabel = formatMonthLabel(lastMonth);
  // Calendar month state with localStorage persistence
  const [currentMonth, setCurrentMonth] = useState(() => { 
    const stored = localStorage.getItem('dashboard-activity-current-month'); 
    return stored ? new Date(stored) : new Date(); 
  });

  // Persist currentMonth changes to localStorage
  useEffect(() => {
    localStorage.setItem('dashboard-activity-current-month', currentMonth.toISOString());
  }, [currentMonth]);

  // Persist dateFilter changes to localStorage
  useEffect(() => {
    localStorage.setItem('dashboard-date-filter', dateFilter);
  }, [dateFilter]);

  // Activity modal state with persistence to survive component remounting
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(() => {
    return localStorage.getItem('activity-modal-id') || null;
  });
  const [selectedActivitySnapshot, setSelectedActivitySnapshot] = useState<Activity | null>(() => {
    const saved = localStorage.getItem('activity-modal-snapshot');
    return saved ? JSON.parse(saved) : null;
  });
  const [isActivityModalOpen, setIsActivityModalOpenRaw] = useState(() => {
    // Restore modal state from localStorage if component remounts
    const saved = localStorage.getItem('activity-modal-open');
    return saved === 'true';
  });
  
  
  // Wrapper to persist modal state to localStorage and survive component remounting
  const setIsActivityModalOpen = (newValue: boolean) => {
    // Persist modal state to survive component remounting
    localStorage.setItem('activity-modal-open', newValue.toString());
    if (newValue) {
      // Also persist activity details and modal mode
      if (selectedActivityId) localStorage.setItem('activity-modal-id', selectedActivityId);
      if (selectedActivitySnapshot) localStorage.setItem('activity-modal-snapshot', JSON.stringify(selectedActivitySnapshot));
      localStorage.setItem('activity-modal-mode', modalMode);
    } else {
      // Clear persisted data when modal closes
      localStorage.removeItem('activity-modal-open');
      localStorage.removeItem('activity-modal-id');
      localStorage.removeItem('activity-modal-snapshot');
      localStorage.removeItem('activity-modal-mode');
    }
    
    setIsActivityModalOpenRaw(newValue);
  };
  
  const [modalMode, setModalMode] = useState<'add' | 'edit'>(() => {
    // Restore modal mode from localStorage
    const saved = localStorage.getItem('activity-modal-mode');
    return (saved as 'add' | 'edit') || 'edit';
  });
  // Store navigation state to restore after modal closes
  const [navigationState, setNavigationState] = useState<{
    viewMode: 'list' | 'calendar';
    calendarMonth: Date;
  } | null>(null);

  // State for "Add Document" feature
  const [isUploadingDocument, setIsUploadingDocument] = useState(false);
  const [pendingUploads, setPendingUploads] = useState<Array<{ tempId: string; fileName: string }>>([]);
  const documentFileInputRef = useRef<HTMLInputElement>(null);

  // Keep sections open once opened, until manually closed
  useEffect(() => {
    if (exemptionManagementEverOpened && !exemptionManagementExpanded) {
      setExemptionManagementExpanded(true);
    }
  }, [exemptionManagementEverOpened, exemptionManagementExpanded]);

  useEffect(() => {
    if (activityEverOpened && !activityExpanded) {
      setActivityExpanded(true);
    }
  }, [activityEverOpened, activityExpanded]);

  // Initialize medicaid fields when user data loads
  useEffect(() => {
    if (user) {
      setMedicaidState(user.medicaidState || user.state || "");
      setMedicaidId(user.medicaidId || "");
      setMedicaidStartDate(user.medicaidStartDate ? new Date(user.medicaidStartDate).toISOString().split('T')[0] : "");
      setMedicaidEnrolledThroughDate(user.medicaidEnrolledThroughDate ? new Date(user.medicaidEnrolledThroughDate).toISOString().split('T')[0] : "");
    }
  }, [user]);
  
  const { data: activities = [], isLoading: activitiesLoading } = useQuery<Activity[]>({
    queryKey: viewAsUserId ? ["/api/activities", { viewAsUserId }] : ["/api/activities"],
    queryFn: () => {
      const url = viewAsUserId ? `/api/activities?viewAsUserId=${viewAsUserId}` : '/api/activities';
      return fetch(url).then(res => res.json());
    },
    refetchInterval: 30000, // Refresh every 30 seconds to catch SMS activities
    refetchIntervalInBackground: false, // Only when tab is active
    refetchOnWindowFocus: false, // Prevent immediate refetch when modal opens
    staleTime: 15000, // Consider data fresh for 15 seconds
  });

  // Get user's timezone from browser
  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  
  const { data: dashboardStats, isLoading: statsLoading } = useQuery<DashboardStatsType>({
    queryKey: viewAsUserId ? ["/api/dashboard/stats", userTimezone, viewAsUserId] : ["/api/dashboard/stats", userTimezone],
    queryFn: () => {
      const params = new URLSearchParams({ timezone: userTimezone });
      if (viewAsUserId) params.append('viewAsUserId', viewAsUserId);
      return fetch(`/api/dashboard/stats?${params.toString()}`).then(res => res.json());
    },
  });

  // Fetch active exemptions for compliance status (API now includes exemptionName from join)
  type UserExemptionWithName = UserExemptionHistory & { exemptionName?: string };
  const { data: userExemptions = [], isLoading: exemptionsLoading } = useQuery<UserExemptionWithName[]>({
    queryKey: viewAsUserId ? ["/api/user-exemptions", viewAsUserId] : ["/api/user-exemptions"],
    queryFn: () => {
      const url = viewAsUserId ? `/api/user-exemptions?viewAsUserId=${viewAsUserId}` : '/api/user-exemptions';
      return fetch(url).then(res => res.json());
    },
  });


  // Get current user for ownership checks
  const { data: currentUser } = useQuery<UserType>({
    queryKey: ["/api/user"],
  });

  // Fetch viewed user's data if viewAsUserId is present
  const { data: viewedUser } = useQuery<UserType>({
    queryKey: viewAsUserId ? ["/api/admin/user", viewAsUserId] : [],
    enabled: !!viewAsUserId,
  });

  // Fetch compliance timeline data for Compliance Review Card
  const { data: complianceTimeline, isLoading: complianceTimelineLoading } = useQuery<any>({
    queryKey: viewAsUserId 
      ? [`/api/dashboard/compliance-timeline?viewAsUserId=${viewAsUserId}`]
      : ["/api/dashboard/compliance-timeline"],
    // No custom queryFn - use default fetcher with credentials
  });

  // Fetch redetermination reviews for the user
  const { data: redeterminationReviews = [], isLoading: reviewsLoading } = useQuery<any[]>({
    queryKey: viewAsUserId 
      ? [`/api/user/redetermination-reviews?viewAsUserId=${viewAsUserId}`]
      : ["/api/user/redetermination-reviews"],
  });

  // State for compliance review export
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportType, setExportType] = useState<'activities' | 'alerts' | 'alerts-with-activities'>('activities');
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');

  // Export compliance review data
  const handleExportCompliance = async () => {
    try {
      console.log('Starting export with type:', exportType, 'format:', exportFormat);
      
      const params = new URLSearchParams();
      params.append('exportType', exportType);
      
      const url = `/api/user/export?${params.toString()}`;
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
      
      const { data, exportType: returnedExportType } = responseData;
      
      // Generate filename based on export type
      const timestamp = new Date().toISOString().split('T')[0];
      let filename = '';
      if (returnedExportType === 'activities') {
        filename = `my-activities-${timestamp}`;
      } else if (returnedExportType === 'alerts') {
        filename = `my-alerts-${timestamp}`;
      } else if (returnedExportType === 'alerts-with-activities') {
        filename = `my-alerts-with-activities-${timestamp}`;
      }
      
      // Helper function to escape CSV values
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
      if (exportFormat === 'csv') {
        let csvContent = '';
        
        if (returnedExportType === 'activities') {
          const headers = [
            'Activity ID', 'User ID', 'First Name', 'Last Name', 'Medicaid ID', 'Medicaid State',
            'Activity Type', 'Activity Date', 'Hours Worked', 'Description',
            'Organization Name', 'Organization Type', 'Organization Address', 'Organization Phone',
            'Supervisor Name', 'Supervisor Email', 'Supervisor Phone',
            'Position Title', 'Pay Rate', 'Verification Status', 'Verification Date', 'Verification By',
            'Enrollee Comments', 'Review Comments', 'File Name', 'File Type', 'Created At'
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
            escapeCsvValue(row.supervisorEmail),
            escapeCsvValue(row.supervisorPhone),
            escapeCsvValue(row.positionTitle),
            escapeCsvValue(row.payRate),
            escapeCsvValue(row.verificationStatus),
            formatDateSafe(row.verificationDate),
            escapeCsvValue(row.verificationBy),
            escapeCsvValue(row.enrolleeComments),
            escapeCsvValue(row.reviewComments),
            escapeCsvValue(row.fileName),
            escapeCsvValue(row.fileType),
            formatDateSafe(row.createdAt)
          ]);
          
          csvContent = [
            headers.join(','),
            ...rows.map((row: string[]) => row.join(','))
          ].join('\n');
          
        } else if (returnedExportType === 'alerts') {
          const headers = [
            'Alert ID', 'User ID', 'First Name', 'Last Name', 'Medicaid ID', 'Medicaid State',
            'Severity', 'Alert Type', 'Message', 'Detected At', 'Year', 'Month',
            'Reviewed', 'Reviewed At', 'Reviewed By', 'Review Notes', 'Enrollee Response'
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
            escapeCsvValue(row.enrolleeResponse)
          ]);
          
          csvContent = [
            headers.join(','),
            ...rows.map((row: string[]) => row.join(','))
          ].join('\n');
          
        } else if (returnedExportType === 'alerts-with-activities') {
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
        const urlBlob = URL.createObjectURL(blob);
        link.setAttribute('href', urlBlob);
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
        const urlBlob = URL.createObjectURL(blob);
        link.setAttribute('href', urlBlob);
        link.setAttribute('download', `${filename}.json`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      
      setShowExportDialog(false);
      
      toast({
        title: "Export Complete",
        description: `Your ${exportType.replace('-', ' ')} data has been downloaded as ${exportFormat.toUpperCase()}.`,
      });
      
    } catch (error: any) {
      console.error('Error exporting data:', error);
      console.error('Error message:', error?.message);
      console.error('Error stack:', error?.stack);
      toast({
        title: "Export Failed",
        description: error?.message || "Failed to export data. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Export filtered activities as CSV
  const handleExportActivities = async () => {
    // Filter activities based on current dashboard filters
    const filteredActivities = activities.filter((activity) => {
      // Date filtering
      let matchesDateFilter = true;
      if (dateFilter === 'this-month') {
        const now = new Date();
        const activityDate = new Date(activity.activityStartDate);
        matchesDateFilter = activityDate.getMonth() === now.getMonth() && 
                           activityDate.getFullYear() === now.getFullYear();
      } else if (dateFilter === 'last-month') {
        const now = new Date();
        const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1);
        const activityDate = new Date(activity.activityStartDate);
        matchesDateFilter = activityDate.getMonth() === lastMonth.getMonth() && 
                           activityDate.getFullYear() === lastMonth.getFullYear();
      }
      
      // Search filtering
      const matchesSearch = searchTerm === '' || 
        activity.description.toLowerCase().includes(searchTerm.toLowerCase());
      
      // Type filtering
      const matchesType = typeFilter === 'all' || activity.type === typeFilter;
      
      return matchesDateFilter && matchesSearch && matchesType;
    });

    if (filteredActivities.length === 0) {
      toast({
        title: "No Activities to Export",
        description: "There are no activities matching your current filters.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Fetch attachments for all filtered activities
      const activitiesWithAttachments = await Promise.all(
        filteredActivities.map(async (activity) => {
          try {
            const response = await fetch(`/api/activities/${activity.id}/attachments`, {
              credentials: 'include',
            });
            if (response.ok) {
              const attachments = await response.json();
              const attachmentNames = attachments.map((att: any) => att.originalName).join('; ');
              return { ...activity, attachmentNames };
            } else {
              return { ...activity, attachmentNames: '' };
            }
          } catch (error) {
            console.error('Error fetching attachments for activity:', activity.id, error);
            return { ...activity, attachmentNames: '' };
          }
        })
      );

      // Create CSV content with attachments and source columns
      const headers = ['Username', 'Email', 'Activity Start', 'Activity End', 'Type', 'Source', 'Description', 'Attachments'];
      const csvContent = [
        headers.join(','),
        ...activitiesWithAttachments.map(activity => {
          const username = currentUser?.username || '';
          const email = currentUser?.email || '';
          const startDate = format(new Date(activity.activityStartDate), 'yyyy-MM-dd');
          const endDate = activity.activityEndDate ? format(new Date(activity.activityEndDate), 'yyyy-MM-dd') : '';
          const type = activity.type.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
          const source = activity.source || 'web'; // Default to web if not set
          const description = `"${activity.description.replace(/"/g, '""')}"`;
          const attachments = activity.attachmentNames ? `"${activity.attachmentNames.replace(/"/g, '""')}"` : '';
          
          return [username, email, startDate, endDate, type, source, description, attachments].join(',');
        })
      ].join('\n');

      // Create and download file
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      
      // Generate filename based on current filters
      let filename = 'activities-export';
      if (dateFilter === 'this-month') {
        filename += `-${format(new Date(), 'yyyy-MM')}`;
      } else if (dateFilter === 'last-month') {
        const lastMonth = new Date();
        lastMonth.setMonth(lastMonth.getMonth() - 1);
        filename += `-${format(lastMonth, 'yyyy-MM')}`;
      }
      if (typeFilter !== 'all') {
        filename += `-${typeFilter}`;
      }
      if (searchTerm) {
        filename += `-filtered`;
      }
      filename += '.csv';
      
      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast({
        title: "Export Complete",
        description: `Successfully exported ${activitiesWithAttachments.length} activities to ${filename}`,
      });
    } catch (error) {
      console.error('Error exporting activities:', error);
      toast({
        title: "Export Failed",
        description: "Failed to export activities. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Activity modal handlers
  const openActivityModal = (activity: Activity, event?: React.MouseEvent) => {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    
    // Save current navigation state to restore after editing
    setNavigationState({
      viewMode: viewMode,
      calendarMonth: currentMonth
    });
    setSelectedActivityId(activity.id);
    setSelectedActivitySnapshot(activity); // Freeze snapshot at open time
    setModalMode('edit');
    
    // Persist data immediately for survival across component remounts
    localStorage.setItem('activity-modal-id', activity.id);
    localStorage.setItem('activity-modal-snapshot', JSON.stringify(activity));
    localStorage.setItem('activity-modal-mode', 'edit');
    
    setIsActivityModalOpen(true);
  };

  const openAddModal = () => {
    setSelectedActivityId(null);
    setSelectedActivitySnapshot(null);
    
    // Force localStorage to add mode BEFORE setting state
    localStorage.removeItem('activity-modal-id');
    localStorage.removeItem('activity-modal-snapshot');
    localStorage.setItem('activity-modal-mode', 'add');
    localStorage.setItem('activity-modal-open', 'true');
    
    // Set state AFTER localStorage is updated
    setModalMode('add');
    setIsActivityModalOpenRaw(true); // Use raw setter to avoid the wrapper that might read old modalMode
  };

  // Handle "Add Document" button click - trigger file picker
  const handleAddDocument = () => {
    documentFileInputRef.current?.click();
  };

  // Handle document file selection and parsing
  const handleDocumentFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Generate a unique tempId for this upload to track it independently
    const uploadTempId = `upload-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    try {
      setIsUploadingDocument(true);
      setPendingUploads(prev => [...prev, { tempId: uploadTempId, fileName: file.name }]);
      
      toast({
        title: "Document uploaded",
        description: `Analyzing ${file.name}...`,
      });

      // 🔍 FRONTEND DEBUG: Log file and environment details
      console.log('🔍 FRONTEND DEBUG - Document Upload Starting');
      console.log('📁 File Details:', {
        name: file.name,
        size: file.size,
        type: file.type,
        lastModified: new Date(file.lastModified).toISOString()
      });
      console.log('👤 User Context:', {
        userId: user?.id || 'unknown',
        email: user?.email || 'unknown'
      });
      console.log('🌍 Environment Detection:', {
        hostname: window.location.hostname,
        href: window.location.href,
        protocol: window.location.protocol,
        isLocalhost: window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1',
        isProduction: !window.location.hostname.includes('localhost') && !window.location.hostname.includes('127.0.0.1')
      });

      // Create form data and upload to parse endpoint
      const formData = new FormData();
      formData.append('file', file);

      console.log('📤 Sending POST to /api/parse-document');
      const response = await fetch('/api/parse-document', {
        method: 'POST',
        body: formData,
      });
      console.log('📥 Response Status:', response.status, response.statusText);

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to parse document');
      }

      const result = await response.json();
      
      console.log('📄 Parsed document result:', result);
      console.log('📄 Extracted data:', result.extractedData);
      
      // Check if parsing failed
      if (result.extractionStatus === 'failed' || !result.extractedData) {
        throw new Error(result.extractionError || 'Failed to extract data from document');
      }
      
      // Automatically create activity from extracted data
      const extractedData = result.extractedData;
      const fileInfo = result.fileInfo;
      
      // Determine activity date - prioritize pay period start date
      let activityDate = new Date();
      let activityEndDate: Date | null = null;
      
      if (extractedData && extractedData.dates && extractedData.dates.length > 0) {
        // Prefer start_date from pay period, then pay_date, otherwise use first date
        const startDateObj = extractedData.dates.find((d: any) => d.type === 'start_date');
        const endDateObj = extractedData.dates.find((d: any) => d.type === 'end_date');
        const payDate = extractedData.dates.find((d: any) => d.type === 'pay_date');
        const dateToUse = startDateObj || payDate || extractedData.dates[0];
        const extractedDate = new Date(dateToUse.value);
        
        // Validate date is not in the future (allow historical dates up to 3 years back)
        const threeYearsAgo = new Date();
        threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);
        const today = new Date();
        
        if (extractedDate >= threeYearsAgo && extractedDate <= today) {
          activityDate = extractedDate;
        }
        
        // Extract end date if available (for pay period ranges)
        if (endDateObj) {
          const extractedEndDate = new Date(endDateObj.value);
          if (extractedEndDate >= threeYearsAgo && extractedEndDate <= today) {
            activityEndDate = extractedEndDate;
          }
        }
        // If date is invalid, use today's date
      }
      
      // Use backend's pre-built description (ONE PARSER FOR ALL CHANNELS!)
      const description = extractedData?.description || "Activity from document";
      const detectedType = extractedData?.activityType || 'employment';
      
      // Get hours from backend parser
      let hours = 0;
      if (extractedData?.hours && extractedData.hours.length > 0) {
        hours = extractedData.hours[0].value;
      } else {
        // Default hours if parser couldn't extract
        if (detectedType === 'training' || detectedType === 'volunteer' || detectedType === 'job_search') {
          hours = 2;
        } else {
          hours = 1;
        }
      }
      
      // Validate we extracted meaningful data
      if (!hours && description === "Activity from document") {
        toast({
          title: "Could Not Extract Data",
          description: "No information could be extracted from this document. Please add your activity manually.",
          variant: "destructive",
        });
        return; // Exit early - don't create activity
      }
      
      // Map parser activity types to database enum values
      const typeMapping: Record<string, string> = {
        'training': 'educational-programs',
        'job_search': 'employment',
        'volunteer': 'community-service',
        'employment': 'employment'
      };
      
      const dbType = typeMapping[detectedType] || detectedType;
      
      // Create the activity
      const activityData: any = {
        type: dbType,
        description,
        hours,
        activityStartDate: activityDate.toISOString().split('T')[0],
      };
      
      // Add end date if we have one from pay period
      if (activityEndDate) {
        activityData.activityEndDate = activityEndDate.toISOString().split('T')[0];
      }
      
      // Add parsed organization details if available
      if (extractedData?.organizationName) {
        activityData.organizationName = extractedData.organizationName;
      }
      if (extractedData?.recipientName) {
        activityData.recipientName = extractedData.recipientName;
      }
      if (extractedData?.payRate) {
        activityData.payRate = extractedData.payRate;
      }
      if (extractedData?.organizationAddress) {
        activityData.organizationAddress = extractedData.organizationAddress;
      }
      
      const createResponse = await fetch('/api/activities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(activityData),
      });
      
      if (!createResponse.ok) {
        const errorData = await createResponse.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to create activity from document');
      }
      
      const responseData = await createResponse.json();
      
      // Handle both single activity and multi-activity (split) responses
      const createdActivities = responseData.activities || [responseData];
      const isSplit = responseData.splitCount > 1;
      
      // Link the attachment to ALL created activities
      for (const activity of createdActivities) {
        await fetch(`/api/activities/${activity.id}/link-attachment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            s3Key: fileInfo.s3Key,
            s3Bucket: fileInfo.s3Bucket,
            originalName: fileInfo.originalName,
            fileName: fileInfo.fileName,
            fileSize: fileInfo.fileSize,
            fileType: fileInfo.fileType,
            tempId: fileInfo.tempId,
            extractedData: result.extractedData,
            extractionStatus: result.extractionStatus,
          }),
        });
        // Invalidate the attachment query for this specific activity to ensure fresh data
        queryClient.invalidateQueries({ queryKey: [`/api/activities/${activity.id}/attachments`] });
      }
      
      // Refresh activities list
      queryClient.invalidateQueries({ queryKey: ['/api/activities'] });
      
      // Show success message
      const successMessage = isSplit 
        ? `Created ${createdActivities.length} activities from multi-month document. Click to review.`
        : `Created "${description}" activity. Click to review or edit.`;
      
      toast({
        title: "Activity Created from Document",
        description: successMessage,
        duration: 5000,
      });

    } catch (error) {
      console.error('Error parsing document:', error);
      toast({
        title: "Document Parsing Failed",
        description: error instanceof Error ? error.message : 'Failed to parse document',
        variant: "destructive",
      });
    } finally {
      setIsUploadingDocument(false);
      // Remove only this specific upload from the pending list
      setPendingUploads(prev => prev.filter(u => u.tempId !== uploadTempId));
      // Refresh activities list to show any created activity (success or failure)
      queryClient.invalidateQueries({ queryKey: ['/api/activities'] });
      // Reset file input
      if (event.target) {
        event.target.value = '';
      }
    }
  };

  const closeActivityModal = () => {
    setIsActivityModalOpen(false);
    // Cleanup in next tick to avoid state race conditions
    setTimeout(() => {
      setSelectedActivityId(null);
      setSelectedActivitySnapshot(null);
      
      // Restore navigation state
      if (navigationState) {
        setViewMode(navigationState.viewMode);
        localStorage.setItem('dashboard-activity-view-mode', navigationState.viewMode);
        if (navigationState.viewMode === 'calendar') {
          setCurrentMonth(navigationState.calendarMonth);
        }
        setNavigationState(null);
      }
    }, 0);
  };
  
  // Optional: Update snapshot when activities change (without closing modal)
  useEffect(() => {
    if (!selectedActivityId || !isActivityModalOpen) return;
    const found = activities?.find(a => a.id === selectedActivityId);
    if (found) {
      setSelectedActivitySnapshot(found);
    }
    // DO NOT close modal if not found - data may be temporarily inconsistent
  }, [activities, selectedActivityId, isActivityModalOpen]);

  // Fetch exemption types for display names
  const { data: availableExemptions = [] } = useQuery<MedicaidExemption[]>({
    queryKey: ["/api/medicaid-exemptions"],
  });

  // Component to display attachments for a specific review
  const RedeterminationReviewAttachments = ({ reviewId, showHeader = true }: { reviewId: string; showHeader?: boolean }) => {
    const [attachmentToDelete, setAttachmentToDelete] = useState<string | null>(null);
    const uploadFormRef = useRef<AttachmentUploadFormHandle>(null);

    // Fetch attachments
    const { data: attachments = [] } = useQuery<any[]>({
      queryKey: [`/api/redetermination-reviews/${reviewId}/attachments`],
    });

    // Upload mutation using native fetch with FormData
    const uploadMutation = useMutation({
      mutationFn: async ({ file, description }: { file: File; description?: string }) => {
        const formData = new FormData();
        formData.append('file', file);
        if (description) formData.append('description', description);

        const response = await fetch(`/api/redetermination-reviews/${reviewId}/attachments`, {
          method: 'POST',
          body: formData,
          credentials: 'include',
        });

        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.message || 'Upload failed');
        }

        // Handle 204 No Content responses
        if (response.status === 204) {
          return { success: true };
        }
        return response.json();
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: [`/api/redetermination-reviews/${reviewId}/attachments`] });
        uploadFormRef.current?.reset();
        toast({
          title: "Success",
          description: "Attachment uploaded successfully",
        });
      },
      onError: (error: Error) => {
        toast({
          title: "Upload failed",
          description: error.message,
          variant: "destructive",
        });
      },
    });

    // Delete mutation
    const deleteMutation = useMutation({
      mutationFn: async (attachmentId: string) => {
        const response = await fetch(`/api/attachments/${attachmentId}`, {
          method: 'DELETE',
          credentials: 'include',
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.message || 'Delete failed');
        }

        // 204 No Content has no response body, don't try to parse it
        if (response.status === 204) {
          return { success: true };
        }
        
        return response.json();
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: [`/api/redetermination-reviews/${reviewId}/attachments`] });
        setAttachmentToDelete(null);
        toast({
          title: "Success",
          description: "Attachment deleted successfully",
        });
      },
      onError: (error: Error) => {
        toast({
          title: "Delete failed",
          description: error.message,
          variant: "destructive",
        });
      },
    });

    const handleDownload = async (attachmentId: string) => {
      try {
        const response = await fetch(`/api/attachments/${attachmentId}/download`, {
          credentials: 'include',
        });

        if (!response.ok) {
          throw new Error('Download failed');
        }

        const data = await response.json();
        window.open(data.downloadUrl, '_blank');
      } catch (error) {
        toast({
          title: "Download failed",
          description: error instanceof Error ? error.message : "Failed to download file",
          variant: "destructive",
        });
      }
    };

    return (
      <div className="space-y-2">
        {/* Attachments List */}
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {attachments.length > 0 ? (
            attachments.map((attachment: any) => {
              const canDelete = attachment.uploadedBy === user?.id || user?.isAdmin || user?.userRole === 'admin' || user?.userRole === 'state_portal' || user?.userRole === 'case_worker';
              const uploadedByCurrentUser = attachment.uploadedBy === user?.id;
              const fileSize = attachment.fileSize ? (attachment.fileSize / 1024).toFixed(1) : null;
              
              return (
                <div key={attachment.id} className="bg-gray-50 rounded p-2 text-sm">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <Paperclip className="w-3 h-3 text-gray-600 flex-shrink-0" />
                      <button
                        onClick={() => handleDownload(attachment.id)}
                        className="text-gray-900 hover:text-blue-700 font-medium underline"
                        data-testid={`button-download-${attachment.id}`}
                      >
                        {attachment.originalName || attachment.fileName || 'Unnamed file'}
                      </button>
                      {fileSize && <span className="text-gray-500">({fileSize} KB)</span>}
                      {canDelete && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setAttachmentToDelete(attachment.id)}
                          className="text-red-600 hover:text-red-800 h-5 w-5 p-0"
                          data-testid={`button-delete-${attachment.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-gray-500 ml-5">
                      <span>{format(new Date(attachment.uploadedAt || attachment.createdAt), 'MMM d, yyyy h:mm a')}</span>
                      <span>•</span>
                      <span>by {uploadedByCurrentUser ? 'you' : (attachment.uploaderUsername || 'Staff')}</span>
                      {attachment.description && (
                        <>
                          <span>•</span>
                          <span className="text-gray-600">{attachment.description}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-6 text-muted-foreground text-xs">
              No attachments yet
            </div>
          )}
        </div>

        {/* Upload Section */}
        <Card>
          <CardHeader className="py-2 px-3">
            <CardTitle className="text-sm">Upload Attachment</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pb-3 pt-0">
            <AttachmentUploadForm
              ref={uploadFormRef}
              onUpload={(file, description) => {
                uploadMutation.mutate({ file, description });
              }}
              isUploading={uploadMutation.isPending}
              showTitle={false}
              testIdPrefix="review-attachment"
            />
          </CardContent>
        </Card>

        {/* Delete Confirmation Dialog */}
        <Dialog open={!!attachmentToDelete} onOpenChange={(open) => !open && setAttachmentToDelete(null)}>
          <DialogContent className="z-[100]" overlayClassName="z-[99]">
            <DialogHeader>
              <DialogTitle>{t("deleteAttachment")}</DialogTitle>
              <DialogDescription>
                Are you sure you want to delete this attachment? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAttachmentToDelete(null)}
                data-testid="button-cancel-delete"
              >
                {t("cancel")}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => attachmentToDelete && deleteMutation.mutate(attachmentToDelete)}
                disabled={deleteMutation.isPending}
                data-testid="button-confirm-delete"
              >
                {deleteMutation.isPending ? t("deleting") : t("delete")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  };

  // Component to display notes for a specific review
  const RedeterminationReviewNotes = ({ reviewId, userId, showHeader = true }: { reviewId: string; userId: string | undefined; showHeader?: boolean }) => {
    const [localNoteText, setLocalNoteText] = useState("");
    const [isAddingNote, setIsAddingNote] = useState(false);
    const [noteToDelete, setNoteToDelete] = useState<string | null>(null);
    const processedNoteIds = useRef<Set<string>>(new Set());

    const { data: notes = [] } = useQuery<any[]>({
      queryKey: ["/api/redetermination-review-notes", reviewId],
    });

    // Delete note mutation
    const deleteNoteMutation = useMutation({
      mutationFn: async (noteId: string) => {
        const response = await fetch(`/api/redetermination-review-notes/${noteId}`, {
          method: "DELETE",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reviewId }),
        });
        if (!response.ok) throw new Error("Failed to delete note");
        if (response.status === 204) return { success: true };
        return response.json();
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["/api/redetermination-review-notes", reviewId] });
        setNoteToDelete(null);
        toast({
          title: "Note deleted",
          description: "The note has been removed successfully.",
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

    // Reset processed note IDs when review changes
    useEffect(() => {
      processedNoteIds.current.clear();
    }, [reviewId]);

    // Sort notes by date/time (newest first)
    const recentNotes = [...notes].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Mark unread notes as read when they're displayed
    const markAsReadMutation = useMutation({
      mutationFn: async (noteId: string) => {
        const response = await fetch(`/api/redetermination-review-notes/${noteId}/mark-read`, {
          method: "PATCH",
          credentials: "include",
        });
        if (!response.ok) throw new Error("Failed to mark note as read");
        return response.json();
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["/api/redetermination-review-notes", reviewId] });
      },
      onError: (error, noteId) => {
        processedNoteIds.current.delete(noteId);
        console.error("Failed to mark note as read:", error);
      },
    });

    // Mark unread notes from other users as read when they're displayed
    useEffect(() => {
      if (!userId || notes.length === 0) return;

      const unreadNotes = notes.filter(note =>
        !note.readAt &&
        note.authorUserId !== userId &&
        !processedNoteIds.current.has(note.id)
      );

      unreadNotes.forEach(note => {
        processedNoteIds.current.add(note.id);
        markAsReadMutation.mutate(note.id);
      });
    }, [notes, userId]);

    const addNoteMutation = useMutation({
      mutationFn: async ({ reviewId, noteText }: { reviewId: string; noteText: string }) => {
        const response = await fetch("/api/redetermination-review-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ reviewId, noteText, isInternal: false }),
        });
        if (!response.ok) throw new Error("Failed to add note");
        return response.json();
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["/api/redetermination-review-notes", reviewId] });
        setLocalNoteText("");
        setIsAddingNote(false);
      },
    });

    const handleAddNote = () => {
      if (localNoteText.trim()) {
        addNoteMutation.mutate({ reviewId, noteText: localNoteText.trim() });
      }
    };

    return (
      <div className="space-y-3">
        {/* Existing Notes */}
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {recentNotes.map((note) => {
            const isUnread = !note.readAt && note.authorUserId !== userId;
            return (
              <div key={note.id} className="bg-gray-50 rounded p-2 text-sm">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <span className="text-gray-500 text-xs">{format(new Date(note.createdAt), 'MMM d, yyyy h:mm a')}</span>
                    <span className="text-slate-600"> - </span>
                    <span className={`text-blue-600 ${isUnread ? 'font-bold' : 'font-medium'}`}>
                      {note.authorUserId === userId ? 'You' : (note.authorUsername || `User: ${note.authorUserId.slice(0, 8)}...`)}
                    </span>
                    <span className="text-slate-600"> - </span>
                    <span className={`text-gray-700 ${isUnread ? 'font-bold' : ''}`}>{note.noteText}</span>
                  </div>
                  {note.authorUserId === userId && (
                    <DeleteButton
                      onClick={() => setNoteToDelete(note.id)}
                      disabled={deleteNoteMutation.isPending}
                      className="h-5 w-5 flex-shrink-0"
                    />
                  )}
                </div>
              </div>
            );
          })}

          {notes.length === 0 && (
            <div className="text-xs text-gray-500 italic">No notes yet</div>
          )}
        </div>

        {/* Add Note Button/Form - After notes list */}
        {isAddingNote ? (
          <div className="border border-gray-300 rounded p-3 space-y-2">
            <Textarea
              value={localNoteText}
              onChange={(e) => setLocalNoteText(e.target.value)}
              placeholder="Type your note here..."
              className="min-h-[80px]"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleAddNote}
                disabled={!localNoteText.trim() || addNoteMutation.isPending}
                className="text-xs h-6"
              >
                {addNoteMutation.isPending ? "Adding..." : "Add Note"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setIsAddingNote(false);
                  setLocalNoteText("");
                }}
                className="text-xs h-6"
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsAddingNote(true)}
            className="text-xs h-6"
          >
            <Plus className="w-3 h-3 mr-1" />
            Add Note
          </Button>
        )}

        {/* Delete Note Confirmation Dialog */}
        <Dialog open={!!noteToDelete} onOpenChange={(open) => !open && setNoteToDelete(null)}>
          <DialogContent className="z-[100]" overlayClassName="z-[99]">
            <DialogHeader>
              <DialogTitle>{t("deleteNoteTitle")}</DialogTitle>
              <DialogDescription>
                Are you sure you want to delete this note? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setNoteToDelete(null)}
                data-testid="button-cancel-review-note-delete"
              >
                {t("cancel")}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => noteToDelete && deleteNoteMutation.mutate(noteToDelete)}
                disabled={deleteNoteMutation.isPending}
                data-testid="button-confirm-review-note-delete"
              >
                {deleteNoteMutation.isPending ? t("deleting") : t("delete")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  };

  // Helper to safely format date strings without timezone conversion issues (uses shared utility)
  const formatDateOnly = (dateValue: string): string => {
    return formatDateOnlyUtil(dateValue);
  };

  // Component to display redetermination review details with tabs
  const RedeterminationReviewCard = ({ 
    review, 
    userId,
    expanded,
    onExpandedChange
  }: { 
    review: any; 
    userId: string | undefined;
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
  }) => {
    // Fetch review history
    const { data: reviewHistory = [] } = useQuery<any[]>({
      queryKey: ["/api/redetermination-reviews", review.id, "history"],
      queryFn: () => fetch(`/api/redetermination-reviews/${review.id}/history`).then(res => res.json()),
      enabled: expanded, // Only fetch when card is expanded
    });

    // Fetch notes to count unread
    const { data: reviewNotes = [] } = useQuery<any[]>({
      queryKey: ["/api/redetermination-review-notes", review.id],
    });

    // Fetch attachments to count
    const { data: reviewAttachments = [] } = useQuery<any[]>({
      queryKey: [`/api/redetermination-reviews/${review.id}/attachments`],
      enabled: expanded, // Only fetch when card is expanded
    });

    // Count unread notes from other users
    const unreadNotesCount = reviewNotes.filter(note => 
      !note.readAt && note.authorUserId !== userId
    ).length;

    return (
      <Card className="border border-gray-200">
        <Collapsible open={expanded} onOpenChange={onExpandedChange}>
          <CollapsibleTrigger asChild>
            <div className="w-full cursor-pointer">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="text-base flex items-center gap-2">
                      {expanded ? (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      )}
                      Review Period: {formatDateOnly(review.reviewPeriodStart)} - {formatDateOnly(review.reviewPeriodEnd)}
                      {unreadNotesCount > 0 && (
                        <Badge variant="default" className="bg-blue-600 text-white text-xs px-2 py-0.5">
                          {unreadNotesCount} unread
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="mt-1 ml-6 flex items-center gap-3">
                      <span>Status: {review.state_label || 'Pending'}</span>
                      <div className="flex items-center gap-2">
                        <div className="flex gap-0.5">
                          {Array.from({ length: review.eligibleMonths || 6 }).map((_, index) => {
                            const monthData = review.complianceSummary?.monthlyData?.[index];
                            const status = monthData?.status || '';
                            
                            let bgColor = 'bg-gray-200'; // No data
                            let tooltipText = 'No data';
                            
                            if (status === 'Exempt') {
                              bgColor = 'bg-blue-500';
                              tooltipText = 'Exempt';
                            } else if (status === 'Compliant') {
                              bgColor = 'bg-green-500';
                              tooltipText = 'Compliant';
                            } else if (status === 'Non-Compliant') {
                              bgColor = 'bg-chinese-red';
                              tooltipText = 'Not enough hours';
                            }
                            
                            return (
                              <Tooltip key={index}>
                                <TooltipTrigger asChild>
                                  <div 
                                    className={`w-3 h-3 rounded-sm ${bgColor} cursor-help`}
                                    aria-label={tooltipText}
                                  />
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p className="text-xs">{tooltipText}</p>
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </div>
                        <span className="font-medium">{review.compliancePercentage || 0}%</span>
                      </div>
                    </CardDescription>
                  </div>
                  {review.nextReviewDue && (
                    <div className="text-sm text-muted-foreground">
                      Next Due: {formatDateOnlyUtil(review.nextReviewDue)}
                    </div>
                  )}
                </div>
              </CardHeader>
            </div>
          </CollapsibleTrigger>
          
          <CollapsibleContent>
            <CardContent className="pt-0 space-y-4">
              {/* History Card */}
              <Card className="border shadow-sm">
                <CardContent className="p-3">
                  <div className="text-sm font-semibold text-gray-700 mb-2">History ({reviewHistory.length})</div>
                  {reviewHistory.length > 0 ? (
                    <ul className="space-y-2 list-disc list-inside max-h-48 overflow-y-auto">
                      {reviewHistory.map((historyItem: any, index: number) => (
                        <li key={historyItem.id || index} className="text-sm text-gray-700">
                          <span className="font-medium">{format(new Date(historyItem.changedAt), 'MMM d, yyyy h:mm a')}</span>
                          {' - '}
                          <span>{historyItem.changedByName || 'System'}</span>
                          {' - '}
                          <span>Status changed to <span className="font-semibold">{historyItem.newStatus}</span></span>
                          {historyItem.changeNotes && (
                            <>
                              {' - '}
                              <span className="italic">{historyItem.changeNotes}</span>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="text-sm text-muted-foreground">No history changes yet</div>
                  )}
                </CardContent>
              </Card>

              {/* Notes and Attachments Side by Side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Notes Card */}
                <Card className="border shadow-sm">
                  <CardContent className="p-3">
                    <div className="text-sm font-semibold text-gray-700 mb-2">
                      Notes ({reviewNotes.length})
                      {unreadNotesCount > 0 && <span className="text-blue-600 ml-1">({unreadNotesCount} unread)</span>}
                    </div>
                    <RedeterminationReviewNotes reviewId={review.id} userId={userId} showHeader={false} />
                  </CardContent>
                </Card>

                {/* Attachments Card */}
                <Card className="border shadow-sm">
                  <CardContent className="p-3">
                    <div className="text-sm font-semibold text-gray-700 mb-2">Attachments ({reviewAttachments.length})</div>
                    <RedeterminationReviewAttachments reviewId={review.id} showHeader={false} />
                  </CardContent>
                </Card>
              </div>
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>
    );
  };

  // Component to display and manage notes for a specific exemption
  const ExemptionNotes = ({ exemptionId, userId }: { exemptionId: string; userId: string | undefined }) => {
    const [localNoteText, setLocalNoteText] = useState("");
    const [isAddingNote, setIsAddingNote] = useState(false);
    const [noteToDelete, setNoteToDelete] = useState<{id: string, exemptionId: string} | null>(null);
    const processedNoteIds = useRef<Set<string>>(new Set());
    
    const { data: notes = [] } = useQuery<ExemptionNote[]>({
      queryKey: ["/api/exemption-notes", exemptionId],
    });

    // Reset processed note IDs when exemption changes
    useEffect(() => {
      processedNoteIds.current.clear();
    }, [exemptionId]);

    // Sort notes by date/time (newest first) and show all for proper scrolling
    const recentNotes = [...notes].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Mark unread notes as read when they're displayed
    const markAsReadMutation = useMutation({
      mutationFn: async (noteId: string) => {
        const response = await fetch(`/api/exemption-notes/${noteId}/mark-read`, {
          method: "PATCH",
          credentials: "include",
        });
        if (!response.ok) throw new Error("Failed to mark note as read");
        return response.json();
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", exemptionId] });
      },
      onError: (error, noteId) => {
        // Remove from processed set so it can be retried
        processedNoteIds.current.delete(noteId);
        console.error("Failed to mark note as read:", error);
      },
    });

    // Mark unread notes from other users as read when they're displayed
    useEffect(() => {
      if (!userId || notes.length === 0) return;
      
      const unreadNotes = notes.filter(note => 
        !note.readAt && 
        note.authorUserId !== userId &&
        !processedNoteIds.current.has(note.id)
      );
      
      unreadNotes.forEach(note => {
        processedNoteIds.current.add(note.id);
        markAsReadMutation.mutate(note.id);
      });
    }, [notes, userId]);

    const localAddNoteMutation = useMutation({
      mutationFn: async ({ exemptionId, noteText }: { exemptionId: string; noteText: string }) => {
        const response = await fetch("/api/exemption-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            exemptionId, 
            noteText, 
            authorUserId: userId, // Include the user ID
            authorType: "enrollee", // Regular users are enrollees
            isInternal: false // User notes are not internal
          }),
        });
        if (!response.ok) throw new Error(t("failedToAddNote"));
        return response.json();
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", exemptionId] });
        setLocalNoteText(""); // Clear the local state
        setIsAddingNote(false); // Close the note editor
      },
    });

    return (
      <div className="space-y-2">
        {/* Notes Header with Count */}
        <div className="text-sm font-semibold text-gray-700">
          Notes ({notes.length})
        </div>

        {/* Existing Notes - Scrollable */}
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {recentNotes.map((note) => {
            const isUnread = !note.readAt && note.authorUserId !== userId;
            return (
              <div key={note.id} className="bg-gray-50 rounded p-2 text-sm">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <span className="text-gray-500 text-xs">{formatDate(note.createdAt)}</span>
                    <span className="text-slate-600"> - </span>
                    <span className={`text-blue-600 ${isUnread ? 'font-bold' : 'font-medium'}`}>
                      {note.authorUserId === user?.id ? t('you') : (note as any).authorUsername || `User: ${note.authorUserId.slice(0, 8)}...`}
                    </span>
                    <span className="text-slate-600"> - </span>
                    <span className={`text-gray-700 ${isUnread ? 'font-bold' : ''}`}>{note.noteText}</span>
                  </div>
                  {note.authorUserId === userId && !isExemptionLocked(exemptionId) && !viewAsUserId && (
                    <DeleteButton
                      onClick={() => setNoteToDelete({ id: note.id, exemptionId })}
                      disabled={deleteNoteMutation.isPending}
                      title={t("deleteNote")}
                      className="h-5 w-5 flex-shrink-0"
                    />
                  )}
                </div>
              </div>
            );
          })}
          
          {notes.length === 0 && (
            <div className="text-xs text-gray-500 italic">{t("noNotesYet")}</div>
          )}
        </div>

        {/* Add New Note - After notes list */}
        {!isExemptionLocked(exemptionId) && !viewAsUserId && (
          <div className="space-y-2 pt-2">
            {isAddingNote ? (
              <div className="space-y-2">
                <Textarea
                  placeholder="Add a new note..."
                  className="text-xs min-h-[50px] resize-none"
                  value={localNoteText}
                  onChange={(e) => setLocalNoteText(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => localAddNoteMutation.mutate({ exemptionId, noteText: localNoteText })}
                    disabled={!localNoteText.trim() || localAddNoteMutation.isPending}
                    className="text-xs h-6"
                  >
                    {localAddNoteMutation.isPending ? t("adding") : t("addNote")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsAddingNote(false);
                      setLocalNoteText("");
                    }}
                    className="text-xs h-6"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsAddingNote(true)}
                className="text-xs h-6"
              >
                <Plus className="w-3 h-3 mr-1" />
                Add Note
              </Button>
            )}
          </div>
        )}

        {/* Delete Note Confirmation Dialog */}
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
                    deleteNoteMutation.mutate({ noteId: noteToDelete.id, exemptionId: noteToDelete.exemptionId });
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
  };

  // Helper function to check if exemption is locked
  const isExemptionLocked = (exemptionId: string) => {
    if (user?.isAdmin) return false; // Admins can always make changes
    const exemption = userExemptions.find(e => e.id === exemptionId);
    return exemption?.status === 'approved' || exemption?.status === 'denied';
  };

  // Component to display attachments for a specific exemption
  const ExemptionAttachments = ({ exemptionId }: { exemptionId: string }) => {
    const { data: attachments = [] } = useQuery<UserExemptionAttachment[]>({
      queryKey: ["/api/exemptions", exemptionId, "attachments"],
      queryFn: async () => {
        const response = await fetch(`/api/exemptions/${exemptionId}/attachments`);
        return response.json();
      },
    });

    const handleDownload = async (attachmentId: string, fileName: string) => {
      try {
        const response = await fetch(`/api/exemptions/attachments/${attachmentId}/download`);
        const data = await response.json();
        
        if (data.downloadUrl) {
          const isImage = data.fileType?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(fileName);
          const isPDF = data.fileType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
          
          if (isImage || isPDF) {
            // Open viewer for images and PDFs
            setViewerFile({
              url: data.downloadUrl,
              name: fileName,
              type: data.fileType || ''
            });
            setViewerOpen(true);
          } else {
            // Direct download for other file types
            const link = document.createElement('a');
            link.href = data.downloadUrl;
            link.download = fileName;
            link.target = '_blank';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        }
      } catch (error) {
        console.error('Error downloading file:', error);
      }
    };

    return (
      <div className="px-4 pb-3 pt-1">
        <div className="space-y-2 max-h-48 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-medium text-gray-700">Attachments:</div>
          </div>
          {attachments.length > 0 ? (
            attachments.map((attachment: any) => (
            <div key={attachment.id} className="bg-gray-50 rounded p-2 text-sm">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Paperclip className="w-3 h-3 text-gray-600 flex-shrink-0" />
                  <span className="font-medium text-gray-900 truncate">{attachment.originalName}</span>
                  <span className="text-gray-500">({(attachment.fileSize / 1024).toFixed(1)} KB)</span>
                  <div className="flex-1"></div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDownload(attachment.id, attachment.originalName)}
                    className="h-6 w-6 p-0 text-blue-600 hover:text-blue-700"
                    title={t("downloadAttachment")}
                  >
                    <Download className="h-3 w-3" />
                  </Button>
                </div>
                <div className="text-xs text-gray-500 ml-5">
                  {attachment.uploadedAt && format(new Date(attachment.uploadedAt), 'MMM d, yyyy h:mm a')}
                  {attachment.uploaderUsername && <> • by {attachment.uploaderUsername}</>}
                </div>
              </div>
            </div>
            ))
          ) : (
            <div className="text-sm text-gray-500 italic">{t("noAttachments")}</div>
          )}
        </div>
      </div>
    );
  };

  // Component to display and manage attachments in edit mode
  const ExemptionAttachmentsEdit = ({ exemptionId, isLocked, showHeader = false }: { exemptionId: string; isLocked?: boolean; showHeader?: boolean }) => {
    const [attachmentToDelete, setAttachmentToDelete] = useState<{id: string, name: string} | null>(null);
    
    const { data: attachmentsData = [], refetch } = useQuery<UserExemptionAttachment[]>({
      queryKey: ["/api/exemptions", exemptionId, "attachments"],
      queryFn: async () => {
        const response = await fetch(`/api/exemptions/${exemptionId}/attachments`);
        return response.json();
      },
    });

    // Sort attachments by date/time (newest first)
    const attachments = [...attachmentsData].sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());

    const deleteAttachmentMutation = useMutation({
      mutationFn: async (attachmentId: string) => {
        const response = await apiRequest("DELETE", `/api/exemptions/attachments/${attachmentId}`, {});
        return response.json();
      },
      onSuccess: () => {
        toast({
          title: t("attachmentDeleted"),
          description: "The attachment has been removed successfully.",
        });
        setAttachmentToDelete(null);
        refetch();
      },
      onError: (error: Error) => {
        toast({
          title: t("error"),
          description: error.message,
          variant: "destructive",
        });
        setAttachmentToDelete(null);
      },
    });


    const handleDownload = async (attachmentId: string, fileName: string) => {
      try {
        const response = await fetch(`/api/exemptions/attachments/${attachmentId}/download`);
        const data = await response.json();
        
        if (data.downloadUrl) {
          const isImage = data.fileType?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(fileName);
          const isPDF = data.fileType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
          
          if (isImage || isPDF) {
            // Open viewer for images and PDFs
            setViewerFile({
              url: data.downloadUrl,
              name: fileName,
              type: data.fileType || ''
            });
            setViewerOpen(true);
          } else {
            // Direct download for other file types
            const link = document.createElement('a');
            link.href = data.downloadUrl;
            link.download = fileName;
            link.target = '_blank';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        }
      } catch (error) {
        console.error('Error downloading file:', error);
      }
    };

    if (!attachments.length) return (
      <div className="space-y-2">
        {showHeader && (
          <div className="text-sm font-semibold text-gray-700">Attachments (0)</div>
        )}
        <div className="text-sm text-gray-500 py-2">{t("noAttachmentsYet")}</div>
      </div>
    );

    return (
      <>
        {showHeader && (
          <div className="text-sm font-semibold text-gray-700 mb-2">Attachments ({attachments.length})</div>
        )}
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {attachments.map((attachment: any) => (
            <div key={attachment.id} className="bg-gray-50 rounded p-2 text-sm">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Paperclip className="w-3 h-3 text-gray-600 flex-shrink-0" />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDownload(attachment.id, attachment.originalName)}
                    className="p-0 h-auto text-gray-900 hover:text-blue-700 font-medium underline"
                    title={t("downloadAttachment")}
                  >
                    {attachment.originalName}
                  </Button>
                  <span className="text-gray-500">({(attachment.fileSize / 1024).toFixed(1)} KB)</span>
                  {attachment.uploadedBy === user?.id && !isLocked && !viewAsUserId && (
                    <DeleteButton
                      onClick={() => setAttachmentToDelete({ id: attachment.id, name: attachment.originalName })}
                      disabled={deleteAttachmentMutation.isPending}
                      title={t("deleteAttachment")}
                    />
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-500 ml-5">
                  <span>{format(new Date(attachment.uploadedAt), 'MMM d, yyyy h:mm a')}</span>
                  {attachment.uploaderUsername && (
                    <>
                      <span>•</span>
                      <span>by {attachment.uploaderUsername}</span>
                    </>
                  )}
                  {attachment.description && (
                    <>
                      <span>•</span>
                      <span className="text-gray-600">{attachment.description}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Delete Confirmation Dialog */}
        <Dialog open={!!attachmentToDelete} onOpenChange={(open) => !open && setAttachmentToDelete(null)}>
          <DialogContent className="z-[100]" overlayClassName="z-[99]">
            <DialogHeader>
              <DialogTitle>Delete Attachment</DialogTitle>
              <DialogDescription>
                Are you sure you want to delete "{attachmentToDelete?.name}"? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAttachmentToDelete(null)}
                data-testid="button-cancel-exemption-attachment-delete"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => attachmentToDelete && deleteAttachmentMutation.mutate(attachmentToDelete.id)}
                disabled={deleteAttachmentMutation.isPending}
                data-testid="button-confirm-exemption-attachment-delete"
              >
                {deleteAttachmentMutation.isPending ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  };

  // Fetch exemption notes when editing an exemption
  const { data: exemptionNotes = [], isLoading: notesLoading } = useQuery<ExemptionNote[]>({
    queryKey: ["/api/exemption-notes", editingExemption],
    enabled: !!editingExemption,
  });

  // Show all activities with scrolling (already sorted by date DESC from backend)
  const recentActivities = activities;
  
  // Exemption form schema - no dates for new requests
  const exemptionFormSchema = z.object({
    medicaidExemptionId: z.string().min(1, "Please select an exemption type"),
    applicationNotes: z.string().optional(),
    durationRequestedMonths: z.number().min(1).optional(),
    requestPermanent: z.boolean().default(false),
  });

  const exemptionForm = useForm<z.infer<typeof exemptionFormSchema>>({
    resolver: zodResolver(exemptionFormSchema),
    defaultValues: {
      medicaidExemptionId: "",
      applicationNotes: "",
      durationRequestedMonths: undefined,
      requestPermanent: false,
    },
  });

  // Watch selected exemption type to update form defaults
  const selectedExemptionId = exemptionForm.watch("medicaidExemptionId");
  const requestPermanent = exemptionForm.watch("requestPermanent");
  const selectedExemption = availableExemptions?.find(e => e.id === selectedExemptionId);

  // Update duration default when exemption type changes
  useEffect(() => {
    if (selectedExemption && !editingExemption) {
      exemptionForm.setValue("durationRequestedMonths", selectedExemption.defaultDurationMonths || undefined);
      exemptionForm.setValue("requestPermanent", false);
    }
  }, [selectedExemption, editingExemption, exemptionForm]);


  // Helper function to check if exemption is currently active
  const isExemptionActive = (exemption: UserExemptionHistory) => {
    // First check: exemption must be approved
    if (exemption.status !== 'approved') {
      return false;
    }
    
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    if (!exemption.effectiveDate) return false;
    
    const effectiveDate = new Date(exemption.effectiveDate);
    const effectiveStart = new Date(effectiveDate.getFullYear(), effectiveDate.getMonth(), effectiveDate.getDate());
    
    if (today < effectiveStart) return false;
    
    if (!exemption.expirationDate) return true;
    
    const expirationDate = new Date(exemption.expirationDate);
    const expirationEnd = new Date(expirationDate.getFullYear(), expirationDate.getMonth(), expirationDate.getDate());
    
    return today <= expirationEnd;
  };

  // Helper function to get display status (showing "expired" instead of "approved" for expired exemptions)
  const getExemptionDisplayStatus = (exemption: UserExemptionHistory) => {
    if (exemption.status === 'approved') {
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
    return exemption.status || 'requested';
  };

  // Helper function to check if exemption can be renewed
  const canRequestRenewal = (exemption: UserExemptionHistory, exemptionType: MedicaidExemption | undefined) => {
    if (!exemptionType) return false;
    if (!exemptionType.isRenewable) return false;
    if (exemption.status !== 'approved') return false;
    if (!isExemptionActive(exemption)) return false;
    // Don't allow renewal requests if there's already a pending renewal for this exemption type
    const hasPendingRenewal = userExemptions.some(e => 
      e.medicaidExemptionId === exemption.medicaidExemptionId && 
      e.isRenewal && 
      ['requested', 'under_review'].includes(e.status)
    );
    return !hasPendingRenewal;
  };

  // Helper function to check if exemption can be deleted
  const canDeleteExemption = (exemption: UserExemptionHistory) => {
    // Cannot delete if approved or denied
    return exemption.status !== 'approved' && exemption.status !== 'denied';
  };

  // Function to handle exemption deletion with confirmation
  const handleDeleteExemption = (exemption: UserExemptionHistory) => {
    setExemptionToDelete(exemption);
  };

  const confirmDeleteExemption = () => {
    if (exemptionToDelete) {
      deleteExemptionMutation.mutate(exemptionToDelete.id);
      setExemptionToDelete(null);
    }
  };

  // Filter active exemptions and get their display names
  const activeExemptions = userExemptions
    .filter(isExemptionActive)
    .map(exemption => {
      const exemptionType = availableExemptions.find(e => e.id === exemption.medicaidExemptionId || e.exemptionName === exemption.exemptionName);
      return {
        ...exemption,
        displayName: exemption.exemptionName || exemptionType?.exemptionName || t("unknownExemption")
      };
    });

  // Exemption mutations
  const createExemptionMutation = useMutation({
    mutationFn: async (data: InsertUserExemptionHistory) => {
      const formData = new FormData();
      
      Object.entries(data).forEach(([key, value]) => {
        if (value !== null && value !== undefined) {
          if (value instanceof Date) {
            formData.append(key, value.toISOString());
          } else {
            formData.append(key, value.toString());
          }
        }
      });
      
      if (selectedFile) {
        formData.append('file', selectedFile);
        if (newExemptionFileDescription) {
          formData.append('fileDescription', newExemptionFileDescription);
        }
      }
      
      const response = await fetch("/api/user-exemptions", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`${response.status}: ${errorText}`);
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Exemption Added",
        description: "Your exemption has been saved to your records.",
      });
      exemptionForm.reset();
      setShowExemptionForm(false);
      setSelectedFile(null);
      setNewExemptionFileDescription("");
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      queryClient.invalidateQueries({ queryKey: ["/api/user-exemptions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const updateExemptionMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<InsertUserExemptionHistory> }) => {
      const response = await apiRequest("PUT", `/api/user-exemptions/${id}`, data);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Exemption Updated",
        description: "Your exemption has been updated successfully.",
      });
      setEditingExemption(null);
      setSelectedFile(null);
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      queryClient.invalidateQueries({ queryKey: ["/api/user-exemptions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/exemptions", editingExemption, "attachments"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const uploadExemptionAttachmentMutation = useMutation({
    mutationFn: async ({ exemptionId, file, description }: { exemptionId: string; file: File; description?: string }) => {
      const formData = new FormData();
      formData.append('file', file);
      if (description) {
        formData.append('description', description);
      }
      
      const response = await fetch(`/api/exemptions/${exemptionId}/attachments/upload`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`${response.status}: ${errorText}`);
      }
      
      return { result: await response.json(), exemptionId };
    },
    onSuccess: (_, { exemptionId }) => {
      toast({
        title: "Attachment Uploaded",
        description: "Your file has been attached to the exemption.",
      });
      setSelectedFile(null);
      // Clear pending file for this exemption
      setPendingFiles(prev => {
        const updated = { ...prev };
        delete updated[exemptionId];
        return updated;
      });
      // Clear upload progress for this exemption
      setUploadingFiles(prev => {
        const updated = { ...prev };
        delete updated[exemptionId];
        return updated;
      });
      
      // Restore focus to the upload button to prevent screen jumping
      setTimeout(() => {
        const button = fileUploadButtonRefs.current[exemptionId];
        if (button) {
          console.log('Focusing button for exemption:', exemptionId);
          button.focus();
          button.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } else {
          console.log('No button ref found for exemption:', exemptionId);
        }
      }, 200);
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      // Reset the upload form for this specific exemption
      exemptionUploadFormRefs.current[exemptionId]?.reset();
      
      queryClient.invalidateQueries({ queryKey: ["/api/exemptions", exemptionId, "attachments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-exemptions"] });
    },
    onError: (error: Error, { exemptionId }) => {
      toast({
        title: "Upload Failed",
        description: error.message,
        variant: "destructive",
      });
      // Clear pending file for this exemption
      setPendingFiles(prev => {
        const updated = { ...prev };
        delete updated[exemptionId];
        return updated;
      });
      // Clear upload progress for this exemption
      setUploadingFiles(prev => {
        const updated = { ...prev };
        delete updated[exemptionId];
        return updated;
      });
    },
    onSettled: () => {
      // Reset file inputs so the same file can be selected again
      const inputs = document.querySelectorAll('input[type="file"]');
      inputs.forEach((input: any) => {
        input.value = '';
      });
    },
  });


  const deleteExemptionMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/user-exemptions/${id}`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Exemption Deleted",
        description: "Your exemption has been removed from your records.",
      });
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      queryClient.invalidateQueries({ queryKey: ["/api/user-exemptions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const requestRenewalMutation = useMutation({
    mutationFn: async (exemption: UserExemptionHistory) => {
      const exemptionType = availableExemptions.find(e => e.id === exemption.medicaidExemptionId);
      if (!exemptionType) throw new Error("Exemption type not found");

      const renewalData = {
        medicaidExemptionId: exemption.medicaidExemptionId,
        applicationNotes: `Renewal request for ${exemptionType.exemptionName}`,
        durationRequestedMonths: exemptionType.defaultDurationMonths || 3,
        isRenewal: true,
        requestPermanent: false
      };

      const response = await apiRequest("POST", "/api/user-exemptions", renewalData);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Renewal Requested",
        description: "Your renewal request has been submitted successfully.",
      });
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      queryClient.invalidateQueries({ queryKey: ["/api/user-exemptions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: async ({ exemptionId, noteText }: { exemptionId: string; noteText: string }) => {
      const noteData: InsertExemptionNote = {
        exemptionId,
        authorType: "enrollee",
        noteText,
        isInternal: false,
      };
      const response = await apiRequest("POST", "/api/exemption-notes", noteData);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Note Added",
        description: "Your note has been added successfully.",
      });
      setNewNoteText("");
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      // Invalidate queries but keep exemption open
      queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", editingExemption] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-exemptions"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const updateNoteMutation = useMutation({
    mutationFn: async ({ noteId, noteText }: { noteId: string; noteText: string }) => {
      const response = await apiRequest("PATCH", `/api/exemption-notes/${noteId}`, { noteText });
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Note Updated",
        description: "Your note has been updated successfully.",
      });
      setEditingNoteId(null);
      setEditingNoteText("");
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", editingExemption] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const resubmitExemptionMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("PATCH", `/api/user-exemptions/${id}/resubmit`, {});
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Exemption Resubmitted",
        description: "Your exemption has been resubmitted for review.",
      });
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      queryClient.invalidateQueries({ queryKey: ["/api/user-exemptions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async ({ noteId, exemptionId }: { noteId: string; exemptionId: string }) => {
      const response = await apiRequest("DELETE", `/api/exemption-notes/${noteId}`, {});
      return { response: await response.json(), exemptionId };
    },
    onSuccess: ({ exemptionId }) => {
      toast({
        title: "Note Deleted",
        description: "Your note has been deleted successfully.",
      });
      
      // Lock the exemption management card to prevent auto-closing
      setExemptionManagementLocked(true);
      setTimeout(() => setExemptionManagementLocked(false), 1000);
      
      queryClient.invalidateQueries({ queryKey: ["/api/exemption-notes", exemptionId] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Update medicaid account mutation
  const updateMedicaidAccountMutation = useMutation({
    mutationFn: async (data: { medicaidState: string; medicaidId: string; medicaidStartDate: string; medicaidEnrolledThroughDate: string }) => {
      const response = await apiRequest("PATCH", "/api/user/medicaid-account", data);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("medicaidAccount") + " Updated",
        description: "Your medicaid account information has been updated successfully.",
      });
      setEditingMedicaidAccount(false);
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Helper functions
  const formatDate = (dateString: string | Date) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>, exemptionId?: string) => {
    const file = event.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: "File too large",
          description: "Please select a file smaller than 5MB",
          variant: "destructive",
        });
        return;
      }
      
      // If exemptionId is provided (existing exemption), set pending file instead of uploading immediately
      if (exemptionId) {
        // Set pending file with empty description - user can add description before uploading
        setPendingFiles(prev => ({ ...prev, [exemptionId]: { file, description: '' } }));
      } else {
        // For new exemptions, store the file to upload when saving
        setSelectedFile(file);
      }
    }
  };

  const removeFile = () => {
    setSelectedFile(null);
  };

  const onExemptionSubmit = async (formData: z.infer<typeof exemptionFormSchema>) => {
    if (editingExemption) {
      const updateData: Partial<InsertUserExemptionHistory> = {
        medicaidExemptionId: formData.medicaidExemptionId,
        applicationNotes: formData.applicationNotes || "",
        durationRequestedMonths: formData.requestPermanent ? null : formData.durationRequestedMonths,
        requestPermanent: formData.requestPermanent,
      };
      
      // Update exemption first
      await updateExemptionMutation.mutateAsync({ id: editingExemption, data: updateData });
      
      // Upload file if one is selected
      if (selectedFile) {
        uploadExemptionAttachmentMutation.mutate({ exemptionId: editingExemption, file: selectedFile });
      }
    } else {
      // New exemption request - only set basic info, no dates
      const createData: InsertUserExemptionHistory = {
        userId: user!.id,
        medicaidExemptionId: formData.medicaidExemptionId,
        status: "requested" as const, // Always start as "requested" - waiting for review
        createdBy: user!.id,
        applicationNotes: formData.applicationNotes || "",
        durationRequestedMonths: formData.requestPermanent ? null : formData.durationRequestedMonths,
        requestPermanent: formData.requestPermanent,
        // No effective/expiration dates - these are set by state admin during approval
      };
      createExemptionMutation.mutate(createData);
    }
  };

  const startEdit = (exemption: UserExemptionHistory) => {
    setEditingExemption(exemption.id);
    exemptionForm.reset({
      medicaidExemptionId: exemption.medicaidExemptionId,
      applicationNotes: exemption.applicationNotes || "",
      durationRequestedMonths: exemption.durationRequestedMonths || undefined,
      requestPermanent: exemption.requestPermanent || false,
    });
  };

  const cancelEdit = () => {
    setEditingExemption(null);
    setNewNoteText("");
    setEditingNoteId(null);
    setEditingNoteText("");
    exemptionForm.reset();
    setShowExemptionForm(false);
    setSelectedFile(null);
    setNewExemptionFileDescription("");
  };

  const handleMedicaidAccountSave = () => {
    // Validate dates
    if (medicaidStartDate && medicaidEnrolledThroughDate) {
      const startDate = new Date(medicaidStartDate);
      const endDate = new Date(medicaidEnrolledThroughDate);
      
      if (endDate <= startDate) {
        toast({
          title: "Invalid Date Range",
          description: "Enrolled through date must be after the start date.",
          variant: "destructive",
        });
        return;
      }
    }

    updateMedicaidAccountMutation.mutate({ 
      medicaidState, 
      medicaidId, 
      medicaidStartDate, 
      medicaidEnrolledThroughDate 
    });
  };

  const handleMedicaidAccountCancel = () => {
    setMedicaidState(user?.medicaidState || user?.state || "");
    setMedicaidId(user?.medicaidId || "");
    setMedicaidStartDate(user?.medicaidStartDate ? new Date(user.medicaidStartDate).toISOString().split('T')[0] : "");
    setMedicaidEnrolledThroughDate(user?.medicaidEnrolledThroughDate ? new Date(user.medicaidEnrolledThroughDate).toISOString().split('T')[0] : "");
    setEditingMedicaidAccount(false);
  };




  useEffect(() => {
    // Add page-loaded class after component mounts to re-enable borders
    const timer = setTimeout(() => {
      document.body.classList.add('page-loaded');
    }, 100);
    
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      {/* Hidden file input for "Add Document" feature */}
      <input
        type="file"
        ref={documentFileInputRef}
        onChange={handleDocumentFileChange}
        accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.xls,.xlsx,.zip"
        style={{ display: 'none' }}
        aria-label="Upload document for parsing"
      />
      
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200" role="banner">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <Heart className="text-primary text-2xl mr-3" aria-hidden="true" />
              <span className="text-xl font-semibold text-gray-900">{t("appName")}</span>
            </div>
            <nav role="navigation" aria-label="Main navigation" className="flex items-center space-x-4">
              {/* Language Switcher */}
              <LanguageSwitcher />
              {user && (
                <div className="flex items-center space-x-3">
                  {/* User Name (tabindex 1) */}
                  <Link href={viewAsUserId ? `/profile?userId=${viewAsUserId}` : "/profile"} tabIndex={1}>
                    <div className="hidden sm:block text-right cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2">
                      <p className="text-sm font-medium text-gray-900 hover:text-primary">
                        {viewedUser ? `${viewedUser.firstName} ${viewedUser.lastName}` : `${user.firstName} ${user.lastName}`}
                      </p>
                      <p className="text-xs text-gray-500">{viewedUser ? viewedUser.username : user.username}</p>
                    </div>
                  </Link>
                  
                  {/* Feedback button (tabindex 2) */}
                  <a
                    href={`mailto:${feedbackEmail}?subject=${APP_NAME} Feedback`}
                    tabIndex={2}
                    className="text-gray-600 hover:text-gray-900 p-2 relative inline-flex items-center justify-center rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
                    title="Send Feedback"
                    aria-label="Send Feedback"
                    data-testid="button-feedback"
                  >
                    <Mail size={16} className="flex-shrink-0" aria-hidden="true" />
                  </a>
                  
                  {/* Profile button (tabindex 3) */}
                  <Link href={viewAsUserId ? `/profile?userId=${viewAsUserId}` : "/profile"}>
                    <Button
                      variant="ghost"
                      size="sm"
                      tabIndex={3}
                      className="text-gray-600 hover:text-gray-900 p-2"
                      title={t("profile")}
                      aria-label={t("profile")}
                      data-testid="button-profile"
                    >
                      <User size={16} className="flex-shrink-0" aria-hidden="true" />
                    </Button>
                  </Link>
                  
                  {/* Logout button (tabindex 4) */}
                  <Button
                    variant="ghost"
                    size="sm"
                    tabIndex={4}
                    onClick={() => logout()}
                    disabled={isLoggingOut}
                    className="text-gray-600 hover:text-gray-900 flex items-center gap-1 min-w-fit p-2"
                    title={t("logout")}
                    aria-label={t("logout")}
                    data-testid="button-logout"
                  >
                    <LogOut size={16} className="flex-shrink-0" aria-hidden="true" />
                    <span className="text-sm font-medium hidden sm:inline">
                      {isLoggingOut ? "..." : t("logout")}
                    </span>
                  </Button>
                </div>
              )}
            </nav>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Viewing As Banner */}
        {viewAsUserId && viewedUser && (
          <div className="mb-6 p-4 bg-blue-50 border-l-4 border-blue-500 rounded" role="alert">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-blue-600" />
                <div className="text-sm font-medium text-blue-900">
                  {t("viewingDashboardAs")}:{" "}
                  <span className="font-bold">
                    {viewedUser.firstName && viewedUser.lastName
                      ? `${viewedUser.firstName} ${viewedUser.lastName}`
                      : viewedUser.username}
                  </span>
                  {viewedUser.medicaidId && (
                    <span className="ml-2 text-blue-700">
                      ({t("medicaidIdField")}: {viewedUser.medicaidId})
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 px-3 py-1 bg-blue-100 rounded text-xs font-semibold text-blue-800">
                <Eye className="h-3 w-3" />
                READ-ONLY MODE
              </div>
            </div>
          </div>
        )}
        
        {/* Page Title */}
        <h1 className="text-3xl font-bold text-gray-900 mb-6">{t("dashboard")}</h1>
        
        {/* Dashboard Overview */}
        <DashboardStats 
          stats={dashboardStats} 
          isLoading={statsLoading} 
          activeExemptions={activeExemptions}
          isExemptionsLoading={exemptionsLoading}
          showActivityManagement={showActivityManagement}
          setShowActivityManagement={setShowActivityManagement}
          onOpenExemptionCard={() => {
            setExemptionManagementExpanded(true);
            setTimeout(() => {
              const element = document.getElementById('exemption-management-card');
              if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }, 100);
          }}
          onOpenComplianceReviewCard={() => {
            setRedeterminationReviewsExpanded(true);
            setTimeout(() => {
              const element = document.getElementById('compliance-review-card');
              if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }, 100);
          }}
          onOpenMedicaidStatusAlerts={() => {
            setMedicaidStatusExpanded(true);
            setMedicaidStatusActiveTab('alerts');
            requestAnimationFrame(() => {
              setTimeout(() => {
                const element = document.getElementById('medicaid-status-card');
                if (element) {
                  element.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }, 100);
            });
          }}
        />

        <SkipLink href="#main-content">Skip to main content</SkipLink>
        <div className="space-y-6" style={{ border: 'none', outline: 'none' }}>
          {/* Main Content */}
          <main id="main-content" tabIndex={-1} className="space-y-6" style={{ border: 'none' }}>
            {/* Medicaid Status Card */}
            <Card id="medicaid-status-card">
              <Collapsible open={medicaidStatusExpanded} onOpenChange={setMedicaidStatusExpanded}>
                <CollapsibleTrigger asChild>
                  <div className="w-full cursor-pointer">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        {dashboardStats?.complianceStatus === 'Exempt' ? (
                          <Shield className="w-5 h-5 text-gray-900" aria-hidden="true" />
                        ) : dashboardStats?.isCompliant ? (
                          <CheckCircle className="w-5 h-5 text-gray-900" aria-hidden="true" />
                        ) : (
                          <FileText className="w-5 h-5 text-gray-900" aria-hidden="true" />
                        )}
                        {t("medicaidStatus")}
                        {dashboardStats?.progressBarSvg && (
                          <img 
                            src={dashboardStats.progressBarSvg} 
                            alt="12-month compliance progress" 
                            className="h-4 ml-2"
                            title="12-month compliance history"
                          />
                        )}
                        {medicaidStatusExpanded ? (
                          <ChevronDown className="w-4 h-4 ml-2" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-4 h-4 ml-2" aria-hidden="true" />
                        )}
                      </CardTitle>
                      <CardDescription>
                        {t("viewComplianceStatus")}
                      </CardDescription>
                    </CardHeader>
                  </div>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <CardContent className="space-y-6">
                    {/* 2-Column Layout: Compliance Timeline (left) + Notifications (right) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Left Column: Compliance Timeline with Tabs */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-semibold text-gray-700">12-Month Compliance Timeline</h3>
                        {complianceTimelineLoading ? (
                          <div className="flex items-center justify-center p-8">
                            <Loader2 className="h-6 w-6 animate-spin text-primary" />
                          </div>
                        ) : complianceTimeline?.monthlyStatus ? (
                          <Card className="border border-gray-200">
                            <Tabs value={medicaidStatusActiveTab} onValueChange={setMedicaidStatusActiveTab} className="w-full">
                              <TabsList className="w-full justify-start bg-gray-50 dark:bg-gray-900 h-auto p-1 gap-1">
                                <TabsTrigger 
                                  value="activities" 
                                  className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs"
                                >
                                  Activities
                                </TabsTrigger>
                                <TabsTrigger 
                                  value="alerts" 
                                  className="rounded-md data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs"
                                >
                                  Alerts
                                </TabsTrigger>
                              </TabsList>

                              <TabsContent value="activities" className="mt-4 px-4 pb-4">
                                <EnrolleeActivitiesTab 
                                  enrollee={{ 
                                    id: 'self', 
                                    monthlyStatus: complianceTimeline.monthlyStatus 
                                  }} 
                                  onActivityClick={(activity) => {
                                    openActivityModal(activity);
                                  }} 
                                />
                              </TabsContent>

                              <TabsContent value="alerts" className="mt-4 px-4 pb-4">
                                <EnrolleeAlertsTab 
                                  enrollee={{ 
                                    id: 'self', 
                                    monthlyStatus: complianceTimeline.monthlyStatus 
                                  }} 
                                  onActivityClick={(activity) => {
                                    openActivityModal(activity);
                                  }} 
                                />
                              </TabsContent>
                            </Tabs>
                          </Card>
                        ) : (
                          <div className="text-center p-8 text-muted-foreground text-sm">
                            No compliance data available
                          </div>
                        )}
                      </div>

                      {/* Right Column: Notifications */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-semibold text-gray-700">{t("notifications")}</h3>
                        <div className="space-y-3">
                      {/* Compliance notifications */}
                      {dashboardStats?.complianceStatus !== 'Exempt' && !dashboardStats?.isCompliant && (
                        <div className="p-3 border border-gray-300 rounded-lg">
                          <div className="flex items-start gap-2">
                            <FileText className="w-4 h-4 text-gray-900 mt-0.5 flex-shrink-0" />
                            <div>
                              <div className="text-sm font-medium text-gray-900">{t("actionRequired")}</div>
                              <div className="text-sm text-gray-700 mt-1">
                                You need to log more activities to meet your monthly requirements.
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Exemption status notifications */}
                      {userExemptions.some(e => e.status === 'under_review') && (
                        <div className="p-3 border border-gray-300 rounded-lg">
                          <div className="flex items-start gap-2">
                            <Clock className="w-4 h-4 text-gray-900 mt-0.5 flex-shrink-0" />
                            <div>
                              <div className="text-sm font-medium text-gray-900">{t("pendingReview")}</div>
                              <div className="text-sm text-gray-700 mt-1">
                                Your exemption request is under review by state administrators.
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Success notification for approved exemptions */}
                      {userExemptions.some(e => e.status === 'approved') && dashboardStats?.complianceStatus === 'Exempt' && (
                        <div className="p-3 border border-gray-300 rounded-lg">
                          <div className="flex items-start gap-2">
                            <CheckCircle className="w-4 h-4 text-gray-900 mt-0.5 flex-shrink-0" />
                            <div>
                              <div className="text-sm font-medium text-gray-900">{t("exemptionActive")}</div>
                              <div className="text-sm text-gray-700 mt-1">
                                Your exemption has been approved and is currently active.
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Default message when no specific notifications */}
                      {dashboardStats?.complianceStatus === 'Exempt' && !userExemptions.some(e => e.status === 'under_review') && (
                        <div className="p-3 border border-gray-300 rounded-lg">
                          <div className="flex items-start gap-2">
                            <Shield className="w-4 h-4 text-gray-900 mt-0.5 flex-shrink-0" />
                            <div>
                              <div className="text-sm font-medium text-gray-900">{t("allGood")}</div>
                              <div className="text-sm text-gray-700 mt-1">
                                You're currently exempt from activity requirements.
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Compliant but not exempt */}
                      {dashboardStats?.isCompliant && dashboardStats?.complianceStatus !== 'Exempt' && (
                        <div className="p-3 border border-gray-300 rounded-lg">
                          <div className="flex items-start gap-2">
                            <CheckCircle className="w-4 h-4 text-gray-900 mt-0.5 flex-shrink-0" />
                            <div>
                              <div className="text-sm font-medium text-gray-900">{t("requirementsMet")}</div>
                              <div className="text-sm text-gray-700 mt-1">
                                You're meeting your monthly activity requirements. Keep up the good work!
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Advanced Notifications Section */}
                    <div className="space-y-3">
                      <div className="text-sm font-semibold text-gray-700">{t("additionalNotifications")}</div>
                      
                      {/* Monthly Deadline Reminder */}
                      {dashboardStats && dashboardStats.daysUntilDeadline <= 7 && (
                        <div className="flex items-start p-3 border border-gray-300 rounded-lg">
                          <TriangleAlert className="text-gray-900 mt-0.5 mr-3" size={16} />
                          <div>
                            <p className="text-sm font-medium text-gray-900">{t("monthlyDeadlineApproaching")}</p>
                            <p className="text-xs text-gray-600">
                              Report due in {dashboardStats.daysUntilDeadline} day{dashboardStats.daysUntilDeadline !== 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Goal Progress Notification */}
                      {dashboardStats && dashboardStats.requiredHours > 0 && (
                        <div className="flex items-start p-3 border border-gray-300 rounded-lg">
                          <CheckCircle className="mt-0.5 mr-3 text-gray-900" size={16} />
                          <div>
                            <p className="text-sm font-medium text-gray-900">
                              Monthly Goal Progress
                            </p>
                            <p className="text-xs text-gray-600">
                              {dashboardStats.currentHours} of {dashboardStats.requiredHours} hours completed ({dashboardStats.progressPercentage}%)
                            </p>
                            {!dashboardStats.isCompliant && (
                              <p className="text-xs text-gray-500 mt-1">
                                {dashboardStats.requiredHours - dashboardStats.currentHours} hours remaining
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Minor Turning 19 Warning */}
                      {(() => {
                        if (!user?.birthdate) return null;
                        
                        const today = new Date();
                        const birthDate = new Date(user.birthdate);
                        
                        // Calculate current age
                        let currentAge = today.getFullYear() - birthDate.getFullYear();
                        const monthDiff = today.getMonth() - birthDate.getMonth();
                        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
                          currentAge--;
                        }
                        
                        // Only show warning for current minors (under 19)
                        if (currentAge >= 19) return null;
                        
                        // Calculate next birthday
                        const nextBirthday = new Date(today.getFullYear(), birthDate.getMonth(), birthDate.getDate());
                        if (nextBirthday < today) {
                          nextBirthday.setFullYear(today.getFullYear() + 1);
                        }
                        
                        // Check if next birthday is the 19th birthday and within 90 days
                        const ageOnNextBirthday = nextBirthday.getFullYear() - birthDate.getFullYear();
                        const daysUntilBirthday = Math.ceil((nextBirthday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                        
                        if (ageOnNextBirthday === 19 && daysUntilBirthday <= 90) {
                          return (
                            <div key="minor-turning-19" className="flex items-start p-3 border border-gray-300 rounded-lg">
                              <Clock className="text-gray-900 mt-0.5 mr-3" size={16} />
                              <div>
                                <p className="text-sm font-medium text-gray-900">{t("adultStatusApproaching")}</p>
                                <p className="text-xs text-gray-600">
                                  You will turn 19 in {daysUntilBirthday} day{daysUntilBirthday !== 1 ? 's' : ''}
                                </p>
                                <p className="text-xs text-gray-500 mt-1">
                                  Birthday: {nextBirthday.toLocaleDateString()}
                                </p>
                                <p className="text-xs text-gray-500 mt-1">
                                  After your birthday, you may need to report activity hours monthly
                                </p>
                              </div>
                            </div>
                          );
                        }
                        
                        return null;
                      })()}

                      {/* Exemption Expiration Warnings */}
                      {(() => {
                        const now = new Date();
                        const in90Days = new Date();
                        in90Days.setDate(now.getDate() + 90);
                        
                        const expiringExemptions = userExemptions
                          .filter(exemption => {
                            if (!exemption.expirationDate || !isExemptionActive(exemption)) return false;
                            
                            const expirationDate = new Date(exemption.expirationDate);
                            return expirationDate >= now && expirationDate <= in90Days;
                          })
                          .map(exemption => {
                            const exemptionType = availableExemptions.find(e => e.id === exemption.medicaidExemptionId || e.exemptionName === exemption.exemptionName);
                            const daysUntilExpiration = Math.ceil((new Date(exemption.expirationDate!).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
                            
                            return {
                              ...exemption,
                              displayName: exemption.exemptionName || exemptionType?.exemptionName || t("unknownExemption"),
                              daysUntilExpiration
                            };
                          })
                          .sort((a, b) => a.daysUntilExpiration - b.daysUntilExpiration);

                        return expiringExemptions.map((exemption) => (
                          <div key={exemption.id} className="flex items-start p-3 bg-red-50 border border-red-200 rounded-lg">
                            <AlertTriangle className="text-red-600 mt-0.5 mr-3" size={16} />
                            <div>
                              <p className="text-sm font-medium text-gray-900">{t("exemptionExpiringSoon")}</p>
                              <p className="text-xs text-gray-600">
                                {exemption.displayName} expires in {exemption.daysUntilExpiration} day{exemption.daysUntilExpiration !== 1 ? 's' : ''}
                              </p>
                              <p className="text-xs text-gray-500 mt-1">
                                Expires: {new Date(exemption.expirationDate!).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                        ));
                      })()}

                      {/* No additional notifications state */}
                      {(!dashboardStats || (
                        dashboardStats.daysUntilDeadline > 7 && 
                        dashboardStats.requiredHours > 0 && 
                        dashboardStats.isCompliant &&
                        !userExemptions.some(e => {
                          if (!e.expirationDate || !isExemptionActive(e)) return false;
                          const now = new Date();
                          const in90Days = new Date();
                          in90Days.setDate(now.getDate() + 90);
                          const expirationDate = new Date(e.expirationDate);
                          return expirationDate >= now && expirationDate <= in90Days;
                        }) &&
                        (!user?.birthdate || (() => {
                          const today = new Date();
                          const birthDate = new Date(user.birthdate);
                          let currentAge = today.getFullYear() - birthDate.getFullYear();
                          const monthDiff = today.getMonth() - birthDate.getMonth();
                          if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
                            currentAge--;
                          }
                          if (currentAge >= 19) return true;
                          const nextBirthday = new Date(today.getFullYear(), birthDate.getMonth(), birthDate.getDate());
                          if (nextBirthday < today) {
                            nextBirthday.setFullYear(today.getFullYear() + 1);
                          }
                          const ageOnNextBirthday = nextBirthday.getFullYear() - birthDate.getFullYear();
                          const daysUntilBirthday = Math.ceil((nextBirthday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                          return !(ageOnNextBirthday === 19 && daysUntilBirthday <= 90);
                        })())
                      )) && (
                        <div className="flex items-start p-3 bg-gray-50 border border-gray-200 rounded-lg">
                          <Info className="text-gray-500 mt-0.5 mr-3" size={16} />
                          <div>
                            <p className="text-sm font-medium text-gray-700">{t("allGood")}!</p>
                            <p className="text-xs text-gray-600">{t("noAdditionalNotifications")}</p>
                          </div>
                        </div>
                      )}
                        </div>
                      </div>
                    </div>

                    {/* Your Medicaid Account Card */}
                    <MedicaidStatusCard
                      user={user ?? null}
                      expanded={medicaidAccountExpanded}
                      onExpandedChange={setMedicaidAccountExpanded}
                      isEditing={editingMedicaidAccount}
                      onEditingChange={setEditingMedicaidAccount}
                      medicaidState={medicaidState}
                      onMedicaidStateChange={setMedicaidState}
                      medicaidId={medicaidId}
                      onMedicaidIdChange={setMedicaidId}
                      medicaidStartDate={medicaidStartDate}
                      onMedicaidStartDateChange={setMedicaidStartDate}
                      medicaidEnrolledThroughDate={medicaidEnrolledThroughDate}
                      onMedicaidEnrolledThroughDateChange={setMedicaidEnrolledThroughDate}
                      formatDateWithoutTimezone={formatDateWithoutTimezone}
                      US_STATES={US_STATES}
                    />
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>

            {/* Redetermination Reviews Card */}
            <ComplianceReviewsCard
              expanded={redeterminationReviewsExpanded}
              onExpandedChange={setRedeterminationReviewsExpanded}
              isLoading={complianceTimelineLoading}
              complianceTimeline={complianceTimeline}
              redeterminationReviews={redeterminationReviews}
              expandedReviewId={expandedReviewId}
              onExpandedReviewChange={setExpandedReviewId}
              RedeterminationReviewCard={RedeterminationReviewCard}
              userId={user?.id}
            />

            {/* Activity Reporting Card - Hide when user has active exemptions and checkbox is unchecked */}
            {(activeExemptions.length === 0 || showActivityManagement) && (
              <ActivityManagementCard
                activities={activities}
                recentActivities={recentActivities}
                isLoading={activitiesLoading}
                expanded={activityExpanded}
                onExpandedChange={setActivityExpanded}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                dateFilter={dateFilter}
                onDateFilterChange={setDateFilter}
                searchTerm={searchTerm}
                onSearchTermChange={setSearchTerm}
                typeFilter={typeFilter}
                onTypeFilterChange={setTypeFilter}
                thisMonthLabel={thisMonthLabel}
                lastMonthLabel={lastMonthLabel}
                currentMonth={currentMonth}
                onCurrentMonthChange={setCurrentMonth}
                onAddActivity={openAddModal}
                onAddDocument={handleAddDocument}
                onActivityDescriptionClick={(activity, event) => {
                  openActivityModal(activity, event);
                }}
                onExport={handleExportActivities}
                viewAsUserId={viewAsUserId ?? undefined}
                activityEverOpened={activityEverOpened}
                onActivityEverOpenedChange={setActivityEverOpened}
                pendingUploads={pendingUploads}
                activityEmail={activityEmail}
                phoneNumber={phoneNumber}
              />
            )}

            {/* Exemption Management Card */}
            <Card id="exemption-management-card">
              <Collapsible open={exemptionManagementExpanded} onOpenChange={(open) => {
                // Don't allow closing if locked (during/after mutations)
                if (!open && exemptionManagementLocked) {
                  return;
                }
                setExemptionExpandedWithLogic(open);
                if (open) {
                  setExemptionManagementEverOpened(true);
                  localStorage.setItem('exemptionManagementEverOpened', 'true');
                } else {
                  // User manually closed it - respect their choice
                  setExemptionManagementEverOpened(false);
                  localStorage.removeItem('exemptionManagementEverOpened');
                  // Scroll to top of page for better UX when closing
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}>
                <CollapsibleTrigger asChild>
                  <div className="w-full cursor-pointer">
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="flex items-center gap-2">
                            <Shield className="w-5 h-5" aria-hidden="true" />
                            {t("exemptionManagement")}
                            {exemptionManagementExpanded ? (
                              <ChevronDown className="w-4 h-4 ml-2" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-4 h-4 ml-2" aria-hidden="true" />
                            )}
                          </CardTitle>
                          <CardDescription>
                            {t("addManageExemptions")}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                  </div>
                </CollapsibleTrigger>
                {exemptionManagementExpanded && !showExemptionForm && !viewAsUserId && (
                  <div className="px-6 pb-2">
                    <Button 
                      onClick={() => {
                        exemptionForm.reset({
                          medicaidExemptionId: "",
                          applicationNotes: "",
                          durationRequestedMonths: undefined,
                          requestPermanent: false,
                        });
                        setShowExemptionForm(true);
                      }}
                      size="sm"
                    >
                      <Plus className="w-4 h-4 mr-2" aria-hidden="true" />
                      {t("addExemption")}
                    </Button>
                  </div>
                )}
                <CollapsibleContent>
                  <CardContent className="space-y-6">

                    {/* Add New Exemption Form */}
                      {showExemptionForm && (
                        <div className="border rounded-lg p-4 bg-gray-50 mb-4">
                          <h3 className="font-medium mb-4">{editingExemption ? t("editExemption") : t("addNewExemption")}</h3>
                          <Form {...exemptionForm}>
                            <form onSubmit={exemptionForm.handleSubmit(onExemptionSubmit)} className="space-y-4">
                              <FormField
                                control={exemptionForm.control}
                                name="medicaidExemptionId"
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Exemption Type</FormLabel>
                                    <FormControl>
                                      {exemptionsLoading ? (
                                        <div className="p-2 text-sm text-gray-500 border rounded">{t("loadingExemptions")}</div>
                                      ) : editingExemption ? (
                                        <div className="flex h-10 w-full rounded-md border border-input bg-gray-50 px-3 py-2 text-sm text-gray-700">
                                          {userExemptions.find(e => e.id === editingExemption)?.exemptionName || availableExemptions.find(e => e.id === field.value)?.exemptionName || t("unknownExemption")}
                                          <span className="ml-2 text-xs text-gray-500">({t("typeCannotBeChanged")})</span>
                                        </div>
                                      ) : (
                                        <select
                                          ref={exemptionTypeSelectRef}
                                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                          value={field.value || ""}
                                          onChange={(e) => field.onChange(e.target.value)}
                                          required
                                          aria-required="true"
                                        >
                                          <option value="">Select exemption type</option>
                                          {Array.from(new Map(availableExemptions.map(e => [e.id, e])).values()).map((exemption) => (
                                            <option key={exemption.id} value={exemption.id}>
                                              {exemption.exemptionName}
                                            </option>
                                          ))}
                                        </select>
                                      )}
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                              <FormField
                                control={exemptionForm.control}
                                name="applicationNotes"
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Notes</FormLabel>
                                    <FormControl>
                                      <Textarea 
                                        placeholder="Add notes about your exemption"
                                        className="min-h-[80px]"
                                        {...field}
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                              
                              {/* Duration and Request Permanent Fields */}
                              {selectedExemption && (
                                <div className="space-y-4">
                                  {/* Request Permanent Checkbox */}
                                  {selectedExemption.allowsPermanent && (
                                    <FormField
                                      control={exemptionForm.control}
                                      name="requestPermanent"
                                      render={({ field }) => (
                                        <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                                          <FormControl>
                                            <Checkbox
                                              checked={field.value}
                                              onCheckedChange={field.onChange}
                                            />
                                          </FormControl>
                                          <div className="space-y-1 leading-none">
                                            <FormLabel>
                                              Request Permanent Exemption
                                            </FormLabel>
                                            <p className="text-xs text-slate-600">
                                              Check this if you qualify for permanent exemption status
                                            </p>
                                          </div>
                                        </FormItem>
                                      )}
                                    />
                                  )}
                                  
                                  {/* Duration Field - only show if not requesting permanent */}
                                  {!requestPermanent && (
                                    <FormField
                                      control={exemptionForm.control}
                                      name="durationRequestedMonths"
                                      render={({ field }) => {
                                        const minDuration = selectedExemption.minDurationMonths || 1;
                                        const maxDuration = selectedExemption.maxDurationMonths || 12;
                                        return (
                                          <FormItem>
                                            <FormLabel>Requested Duration (Months)</FormLabel>
                                            <FormControl>
                                              <select
                                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                                value={field.value || ""}
                                                onChange={(e) => field.onChange(e.target.value ? parseInt(e.target.value) : undefined)}
                                                required
                                                aria-required="true"
                                              >
                                                <option value="">Select duration</option>
                                                {Array.from(
                                                  { length: maxDuration - minDuration + 1 }, 
                                                  (_, i) => minDuration + i
                                                ).map((months) => (
                                                  <option key={months} value={months}>
                                                    {months} month{months !== 1 ? 's' : ''}
                                                  </option>
                                                ))}
                                              </select>
                                            </FormControl>
                                            <p className="text-xs text-slate-600">
                                              Available range: {minDuration} - {maxDuration} months
                                              {selectedExemption.defaultDurationMonths && 
                                                ` (Default: ${selectedExemption.defaultDurationMonths} months)`
                                              }
                                            </p>
                                            <FormMessage />
                                          </FormItem>
                                        );
                                      }}
                                    />
                                  )}
                                </div>
                              )}
                              
                              {/* File Upload Section */}
                              {!editingExemption && (
                                <div className="space-y-3">
                                  <h4 className="font-semibold text-sm">Attach Document (Optional)</h4>
                                  <div className="space-y-2">
                                    <div>
                                      <Label htmlFor="exemption-new-file-upload">Select File</Label>
                                      <Input
                                        id="exemption-new-file-upload"
                                        type="file"
                                        onChange={handleFileChange}
                                        accept=".jpg,.jpeg,.png,.gif,.pdf,.doc,.docx,.txt,.csv,.xls,.xlsx"
                                        data-testid="input-exemption-new-file"
                                      />
                                      {selectedFile && (
                                        <div className="flex items-center justify-between mt-2 p-2 bg-gray-50 border border-gray-200 rounded">
                                          <p className="text-sm text-muted-foreground">
                                            Selected: {selectedFile.name} ({(selectedFile.size / 1024 / 1024).toFixed(2)} MB)
                                          </p>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={removeFile}
                                            className="h-6 w-6 p-0 text-slate-600 hover:text-red-500"
                                            aria-label={t("removeFile")}
                                          >
                                            <X size={14} aria-hidden="true" />
                                          </Button>
                                        </div>
                                      )}
                                    </div>
                                    
                                    <div>
                                      <Label htmlFor="exemption-new-description">Description (Optional)</Label>
                                      <Textarea
                                        id="exemption-new-description"
                                        placeholder="Add a note about this document..."
                                        value={newExemptionFileDescription}
                                        onChange={(e) => setNewExemptionFileDescription(e.target.value)}
                                        rows={2}
                                        data-testid="input-exemption-new-description"
                                      />
                                    </div>
                                    <p className="text-xs text-gray-500">
                                      File will be uploaded when you save the exemption. Max 5MB.
                                    </p>
                                  </div>
                                </div>
                              )}

                              <div className="flex justify-end space-x-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={cancelEdit}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  type="submit"
                                  disabled={createExemptionMutation.isPending || updateExemptionMutation.isPending || uploadExemptionAttachmentMutation.isPending}
                                >
                                  {createExemptionMutation.isPending || updateExemptionMutation.isPending || uploadExemptionAttachmentMutation.isPending ? 
                                    (uploadExemptionAttachmentMutation.isPending ? "Uploading..." : t("saving")) : "Save Exemption"}
                                </Button>
                              </div>
                            </form>
                          </Form>
                        </div>
                      )}

                      {/* Exemptions List */}
                      <div>
                        {userExemptions.length === 0 ? (
                          <div className="text-center py-8 text-gray-500">
                            <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                            <p>No exemption information found.</p>
                            <p className="text-sm">Click "Add Exemption" to get started.</p>
                          </div>
                        ) : (
                          <div className="border rounded-lg overflow-hidden">
                            {/* Header - hidden on mobile */}
                            <div className="hidden md:grid bg-gray-50 px-4 py-2 border-b text-base font-medium text-gray-700 grid-cols-12 gap-2">
                              <div className="col-span-3">
                                <button
                                  onClick={() => handleExemptionSort('exemptionType')}
                                  className="flex items-center gap-1 hover:text-gray-900 transition-colors"
                                >
                                  Exemption Type
                                  {getExemptionSortIcon('exemptionType')}
                                </button>
                              </div>
                              <div className="col-span-2">
                                <button
                                  onClick={() => handleExemptionSort('status')}
                                  className="flex items-center gap-1 hover:text-gray-900 transition-colors"
                                >
                                  Status
                                  {getExemptionSortIcon('status')}
                                </button>
                              </div>
                              <div className="col-span-2">
                                <button
                                  onClick={() => handleExemptionSort('duration')}
                                  className="flex items-center gap-1 hover:text-gray-900 transition-colors"
                                >
                                  Duration Requested
                                  {getExemptionSortIcon('duration')}
                                </button>
                              </div>
                              <div className="col-span-2">
                                <button
                                  onClick={() => handleExemptionSort('effectiveDate')}
                                  className="flex items-center gap-1 hover:text-gray-900 transition-colors"
                                >
                                  Effective
                                  {getExemptionSortIcon('effectiveDate')}
                                </button>
                              </div>
                              <div className="col-span-2">
                                <button
                                  onClick={() => handleExemptionSort('expirationDate')}
                                  className="flex items-center gap-1 hover:text-gray-900 transition-colors"
                                >
                                  Expires
                                  {getExemptionSortIcon('expirationDate')}
                                </button>
                              </div>
                              <div className="col-span-1 text-center">Actions</div>
                            </div>
                            
                            {/* Rows */}
                            {[...userExemptions].sort((a, b) => {
                              let aValue: any;
                              let bValue: any;
                              
                              switch (exemptionSortField) {
                                case 'exemptionType':
                                  const aType = availableExemptions.find(e => e.id === a.medicaidExemptionId)?.exemptionName || '';
                                  const bType = availableExemptions.find(e => e.id === b.medicaidExemptionId)?.exemptionName || '';
                                  aValue = aType.toLowerCase();
                                  bValue = bType.toLowerCase();
                                  break;
                                case 'status':
                                  aValue = a.status || 'requested';
                                  bValue = b.status || 'requested';
                                  break;
                                case 'duration':
                                  aValue = a.requestPermanent ? 999999 : (a.durationRequestedMonths || 0);
                                  bValue = b.requestPermanent ? 999999 : (b.durationRequestedMonths || 0);
                                  break;
                                case 'effectiveDate':
                                  aValue = a.effectiveDate ? new Date(a.effectiveDate).getTime() : 0;
                                  bValue = b.effectiveDate ? new Date(b.effectiveDate).getTime() : 0;
                                  break;
                                case 'expirationDate':
                                  aValue = a.expirationDate ? new Date(a.expirationDate).getTime() : 0;
                                  bValue = b.expirationDate ? new Date(b.expirationDate).getTime() : 0;
                                  break;
                                case 'requestDate':
                                default:
                                  aValue = new Date(a.requestDate).getTime();
                                  bValue = new Date(b.requestDate).getTime();
                                  break;
                              }

                              if (exemptionSortDirection === 'asc') {
                                return aValue > bValue ? 1 : aValue < bValue ? -1 : 0;
                              } else {
                                return aValue < bValue ? 1 : aValue > bValue ? -1 : 0;
                              }
                            }).map((exemption) => {
                              const exemptionType = availableExemptions.find(
                                (e) => e.id === exemption.medicaidExemptionId || e.exemptionName === exemption.exemptionName
                              );
                              
                              if (editingExemption === exemption.id) {
                                return (
                                  <div key={exemption.id} className="px-4 py-4 border border-blue-200 bg-blue-50 mx-2 my-2 rounded-lg">
                                    <Form {...exemptionForm}>
                                      <form onSubmit={exemptionForm.handleSubmit(onExemptionSubmit)} className="space-y-4">
                                        {/* Main Row */}
                                        <div className="grid grid-cols-12 gap-3 items-center">
                                          <div className="col-span-2">
                                            <div className="space-y-1">
                                              <FormLabel className="text-xs">Exemption Type</FormLabel>
                                              <div className="flex h-8 w-full rounded-md border border-input bg-gray-50 px-3 py-2 text-xs text-gray-700 items-center">
                                                {exemption.exemptionName || exemptionType?.exemptionName || t("unknownExemption")}
                                              </div>
                                              <p className="text-xs text-gray-500">Type cannot be changed when editing</p>
                                            </div>
                                          </div>

                                          <div className="col-span-2">
                                            <div className="space-y-1">
                                              <FormLabel className="text-xs">Status</FormLabel>
                                              <div className="flex h-8 w-full items-center">
                                                <Badge 
                                                  variant={getExemptionDisplayStatus(exemption) === 'approved' ? 'default' : 
                                                          getExemptionDisplayStatus(exemption) === 'denied' ? 'destructive' : 
                                                          getExemptionDisplayStatus(exemption) === 'expired' ? 'destructive' :
                                                          getExemptionDisplayStatus(exemption) === 'under_review' ? 'secondary' :
                                                          getExemptionDisplayStatus(exemption) === 'waiting_on_enrollee' ? 'outline' : 'outline'} 
                                                  className={`text-xs capitalize ${getExemptionDisplayStatus(exemption) === 'waiting_on_enrollee' ? 'bg-yellow-100 text-yellow-800' : ''}`}
                                                >
                                                  {getExemptionDisplayStatus(exemption).replace('_', ' ')}
                                                </Badge>
                                              </div>
                                            </div>
                                          </div>

                                          <div className="col-span-2">
                                            <div className="space-y-1">
                                              <FormLabel className="text-xs">Duration Requested</FormLabel>
                                              <div className="space-y-2">
                                                {/* Request Permanent Checkbox */}
                                                {exemptionType?.allowsPermanent && (
                                                  <FormField
                                                    control={exemptionForm.control}
                                                    name="requestPermanent"
                                                    render={({ field }) => (
                                                      <FormItem className="flex flex-row items-start space-x-2 space-y-0">
                                                        <FormControl>
                                                          <Checkbox
                                                            checked={field.value}
                                                            onCheckedChange={field.onChange}
                                                            className="h-3 w-3 mt-0.5"
                                                          />
                                                        </FormControl>
                                                        <FormLabel className="text-xs leading-none">
                                                          Request Permanent
                                                        </FormLabel>
                                                      </FormItem>
                                                    )}
                                                  />
                                                )}
                                                
                                                {/* Duration Field - only show if not requesting permanent */}
                                                {!requestPermanent && exemptionType && (
                                                  <FormField
                                                    control={exemptionForm.control}
                                                    name="durationRequestedMonths"
                                                    render={({ field }) => {
                                                      const minDuration = exemptionType.minDurationMonths || 1;
                                                      const maxDuration = exemptionType.maxDurationMonths || 12;
                                                      return (
                                                        <FormItem>
                                                          <FormControl>
                                                            <select
                                                              className="flex h-6 w-full rounded-md border border-input bg-background px-2 py-1 text-xs"
                                                              value={field.value || ""}
                                                              onChange={(e) => field.onChange(e.target.value ? parseInt(e.target.value) : undefined)}
                                                            >
                                                              <option value="">Select duration</option>
                                                              {Array.from(
                                                                { length: maxDuration - minDuration + 1 }, 
                                                                (_, i) => minDuration + i
                                                              ).map((months) => (
                                                                <option key={months} value={months}>
                                                                  {months} month{months !== 1 ? 's' : ''}
                                                                </option>
                                                              ))}
                                                            </select>
                                                          </FormControl>
                                                        </FormItem>
                                                      );
                                                    }}
                                                  />
                                                )}
                                                
                                                {/* Show current values as fallback */}
                                                {!exemptionType && (
                                                  <div className="flex h-6 items-center text-xs text-gray-600">
                                                    {exemption.requestPermanent ? (
                                                      <span className="font-medium text-purple-600">Permanent</span>
                                                    ) : exemption.durationRequestedMonths ? (
                                                      <span>{exemption.durationRequestedMonths} month{exemption.durationRequestedMonths !== 1 ? 's' : ''}</span>
                                                    ) : (
                                                      "—"
                                                    )}
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          </div>

                                          <div className="col-span-2 text-xs text-gray-600">
                                            <div className="space-y-1">
                                              <FormLabel className="text-xs">Effective</FormLabel>
                                              <div className="flex h-8 items-center">
                                                {exemption.effectiveDate ? formatDate(exemption.effectiveDate) : "—"}
                                              </div>
                                            </div>
                                          </div>

                                          <div className="col-span-2 text-xs text-gray-600">
                                            <div className="space-y-1">
                                              <FormLabel className="text-xs">Expires</FormLabel>
                                              <div className="flex h-8 items-center">
                                                {exemption.expirationDate ? formatDate(exemption.expirationDate) : "—"}
                                              </div>
                                            </div>
                                          </div>

                                          <div className="col-span-2 flex items-center justify-center space-x-1">
                                            <Button
                                              type="submit"
                                              size="sm"
                                              className="h-7 w-7 p-0 bg-green-600 hover:bg-green-700"
                                              disabled={updateExemptionMutation.isPending || uploadExemptionAttachmentMutation.isPending}
                                            >
                                              <Save className="h-3 w-3" />
                                            </Button>
                                            <Button
                                              type="button"
                                              size="sm"
                                              variant="ghost"
                                              onClick={cancelEdit}
                                              className="h-7 w-7 p-0"
                                            >
                                              <X className="h-3 w-3" />
                                            </Button>
                                          </div>
                                        </div>

                                        {/* Notes Section */}
                                        <div className="mt-3 space-y-3">
                                          <div>
                                            <FormLabel className="text-xs font-medium">Notes</FormLabel>
                                            
                                            {/* Existing Notes */}
                                            {notesLoading ? (
                                              <div className="text-xs text-gray-500 py-2">Loading notes...</div>
                                            ) : exemptionNotes.length > 0 ? (
                                              <div className="space-y-2 mt-2 max-h-48 overflow-y-auto">
                                                {exemptionNotes.map((note) => (
                                                  <div key={note.id} className="bg-gray-50 rounded p-2 text-sm">
                                                    <div className="flex justify-between items-start gap-2 mb-1">
                                                      <div className="flex items-center gap-1">
                                                        {note.authorUserId === user?.id && !viewAsUserId && (
                                                          <>
                                                            <Button
                                                              size="sm"
                                                              variant="ghost"
                                                              onClick={() => {
                                                                setEditingNoteId(note.id);
                                                                setEditingNoteText(note.noteText);
                                                              }}
                                                              className="h-5 w-5 p-0"
                                                            >
                                                              <Edit2 className="h-3 w-3" />
                                                            </Button>
                                                            {!isExemptionLocked(editingExemption!) && (
                                                              <DeleteButton
                                                                onClick={() => setEditFormNoteToDelete({ noteId: note.id, exemptionId: editingExemption! })}
                                                                disabled={deleteNoteMutation.isPending}
                                                                className="h-5 w-5"
                                                              />
                                                            )}
                                                          </>
                                                        )}
                                                      </div>
                                                      <span className="text-gray-500 text-xs">
                                                        {formatDate(note.createdAt)}
                                                      </span>
                                                    </div>
                                                    {editingNoteId === note.id ? (
                                                      <div className="space-y-2">
                                                        <Textarea
                                                          value={editingNoteText}
                                                          onChange={(e) => setEditingNoteText(e.target.value)}
                                                          className="text-xs min-h-[60px] resize-none"
                                                        />
                                                        <div className="flex gap-1">
                                                          <Button
                                                            size="sm"
                                                            onClick={() => updateNoteMutation.mutate({ noteId: note.id, noteText: editingNoteText })}
                                                            disabled={!editingNoteText.trim() || updateNoteMutation.isPending}
                                                            className="text-xs h-6"
                                                          >
                                                            {updateNoteMutation.isPending ? t("saving") : t("save")}
                                                          </Button>
                                                          <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            onClick={() => {
                                                              setEditingNoteId(null);
                                                              setEditingNoteText("");
                                                            }}
                                                            className="text-xs h-6"
                                                          >
                                                            Cancel
                                                          </Button>
                                                        </div>
                                                      </div>
                                                    ) : (
                                                      <div className="text-gray-700 text-sm">
                                                        <span className="font-medium text-blue-600">
                                                          {note.authorUserId === user?.id ? t('you') : (note as any).authorUsername || `User: ${note.authorUserId.slice(0, 8)}...`}
                                                        </span>
                                                        {' - '}{note.noteText}
                                                      </div>
                                                    )}
                                                  </div>
                                                ))}
                                              </div>
                                            ) : (
                                              <div className="text-xs text-gray-500 py-2">No notes yet</div>
                                            )}
                                            
                                            {/* Add New Note */}
                                            {!isExemptionLocked(editingExemption!) && !viewAsUserId && (
                                              <div className="mt-3 space-y-2">
                                                <Textarea
                                                  placeholder="Add a new note..."
                                                  className="text-xs min-h-[60px] resize-none"
                                                  value={newNoteText}
                                                  onChange={(e) => setNewNoteText(e.target.value)}
                                                />
                                                <Button
                                                  type="button"
                                                  size="sm"
                                                  onClick={() => addNoteMutation.mutate({ exemptionId: editingExemption!, noteText: newNoteText })}
                                                  disabled={!newNoteText.trim() || addNoteMutation.isPending}
                                                  className="text-xs h-7"
                                                >
                                                  {addNoteMutation.isPending ? "Adding..." : "Add Note"}
                                                </Button>
                                              </div>
                                            )}
                                          </div>

                                          {/* Attachments Section */}
                                          <div>
                                            <FormLabel className="text-xs font-medium">Attachments</FormLabel>
                                            
                                            {/* Existing Attachments */}
                                            <ExemptionAttachmentsEdit exemptionId={editingExemption!} isLocked={isExemptionLocked(editingExemption!)} />

                                            {/* Add New Attachment */}
                                            {!isExemptionLocked(editingExemption!) && !viewAsUserId && (
                                              <Card className="mt-3">
                                                <CardHeader className="py-2 px-3">
                                                  <CardTitle className="text-sm">Upload Attachment</CardTitle>
                                                </CardHeader>
                                                <CardContent className="px-3 pb-3 pt-0">
                                                  <AttachmentUploadForm
                                                    ref={(el) => { if (editingExemption) exemptionUploadFormRefs.current[editingExemption] = el; }}
                                                    onUpload={(file, description) => {
                                                      uploadExemptionAttachmentMutation.mutate({
                                                        exemptionId: editingExemption!,
                                                        file,
                                                        description
                                                      });
                                                    }}
                                                    isUploading={uploadExemptionAttachmentMutation.isPending}
                                                    showTitle={false}
                                                    testIdPrefix="exemption-edit-attachment"
                                                  />
                                                </CardContent>
                                              </Card>
                                            )}
                                          </div>
                                        </div>
                                      </form>
                                    </Form>
                                  </div>
                                );
                              }
                              
                              const hasMultipleExemptions = userExemptions.length > 1;
                              const isExpanded = expandedExemption === exemption.id;
                              
                              const toggleExpanded = () => {
                                // Accordion behavior: close if already open, otherwise open this one and close others
                                setExpandedExemption(isExpanded ? null : exemption.id);
                              };
                              
                              return (
                                <div key={exemption.id} className="border border-gray-200 mx-2 my-2 rounded-lg">
                                  <Collapsible open={!hasMultipleExemptions || isExpanded}>
                                    {/* Mobile Card Layout */}
                                    <div className="md:hidden w-full px-4 py-3">
                                      <div className="flex items-start justify-between gap-2">
                                        <CollapsibleTrigger 
                                          className={`flex-1 text-left ${hasMultipleExemptions ? 'cursor-pointer' : ''}`}
                                          onClick={hasMultipleExemptions ? toggleExpanded : undefined}
                                          disabled={!hasMultipleExemptions}
                                          asChild
                                        >
                                          <div>
                                            <div className="font-medium text-gray-900 flex items-center gap-2">
                                              {exemption.exemptionName || exemptionType?.exemptionName || t("unknownExemption")}
                                              {hasMultipleExemptions && (
                                                isExpanded ? (
                                                  <ChevronDown className="w-4 h-4 text-gray-500" />
                                                ) : (
                                                  <ChevronRight className="w-4 h-4 text-gray-500" />
                                                )
                                              )}
                                            </div>
                                            <div className="mt-2 space-y-1 text-sm">
                                              <div className="flex items-center gap-2">
                                                <span className="text-gray-500">Status:</span>
                                                <span className="text-gray-700 capitalize">
                                                  {getExemptionDisplayStatus(exemption).replace('_', ' ')}
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-2">
                                                <span className="text-gray-500">Duration:</span>
                                                <span className="text-gray-700">
                                                  {exemption.requestPermanent ? (
                                                    <span className="font-medium">Permanent</span>
                                                  ) : exemption.durationRequestedMonths ? (
                                                    <span>{exemption.durationRequestedMonths} month{exemption.durationRequestedMonths !== 1 ? 's' : ''}</span>
                                                  ) : (
                                                    <span className="text-gray-500">{t("notSpecified")}</span>
                                                  )}
                                                </span>
                                              </div>
                                              {exemption.effectiveDate && (
                                                <div className="flex items-center gap-2">
                                                  <span className="text-gray-500">Effective:</span>
                                                  <span className="text-gray-700">{formatDate(exemption.effectiveDate)}</span>
                                                </div>
                                              )}
                                              {exemption.expirationDate && (
                                                <div className="flex items-center gap-2">
                                                  <span className="text-gray-500">Expires:</span>
                                                  <span className="text-gray-700">{formatDate(exemption.expirationDate)}</span>
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        </CollapsibleTrigger>
                                        <div className="flex items-center gap-1">
                                          {exemption.status === 'waiting_on_enrollee' && !viewAsUserId && (
                                            <ResubmitButton
                                              onClick={() => resubmitExemptionMutation.mutate(exemption.id)}
                                              disabled={resubmitExemptionMutation.isPending}
                                              title="Resubmit"
                                            />
                                          )}
                                          {canDeleteExemption(exemption) && !viewAsUserId && (
                                            <DeleteButton
                                              onClick={() => handleDeleteExemption(exemption)}
                                              disabled={deleteExemptionMutation.isPending}
                                              title="Delete Exemption"
                                              className="h-7 w-7"
                                            />
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                    
                                    {/* Desktop Grid Layout - hidden on mobile */}
                                    <div className="hidden md:grid w-full px-4 py-3 grid-cols-12 gap-2 items-center text-base">
                                      <CollapsibleTrigger 
                                        className={`col-span-11 grid grid-cols-11 gap-2 items-center text-left ${hasMultipleExemptions ? 'hover:bg-gray-50 cursor-pointer' : ''}`}
                                        onClick={hasMultipleExemptions ? toggleExpanded : undefined}
                                        disabled={!hasMultipleExemptions}
                                        asChild
                                      >
                                        <div>
                                          <div className="col-span-3">
                                            {/* Exemption name on its own line, larger */}
                                            <div className="font-medium text-gray-900 mb-1 leading-tight flex items-center gap-2">
                                              {exemption.exemptionName || exemptionType?.exemptionName || t("unknownExemption")}
                                              {hasMultipleExemptions && (
                                                isExpanded ? (
                                                  <ChevronDown className="w-4 h-4 text-gray-500" />
                                                ) : (
                                                  <ChevronRight className="w-4 h-4 text-gray-500" />
                                                )
                                              )}
                                            </div>
                                          </div>
                                          <div className="col-span-2">
                                            <span className="text-sm text-gray-700 capitalize">
                                              {getExemptionDisplayStatus(exemption).replace('_', ' ')}
                                            </span>
                                          </div>
                                          <div className="col-span-2 text-slate-700">
                                            {exemption.requestPermanent ? (
                                              <span className="text-sm font-medium text-gray-700">Permanent</span>
                                            ) : exemption.durationRequestedMonths ? (
                                              <span className="text-sm">{exemption.durationRequestedMonths} month{exemption.durationRequestedMonths !== 1 ? 's' : ''}</span>
                                            ) : (
                                              <span className="text-sm text-gray-500">{t("notSpecified")}</span>
                                            )}
                                          </div>
                                          <div className="col-span-2 text-slate-700">
                                            {exemption.effectiveDate ? formatDate(exemption.effectiveDate) : "—"}
                                          </div>
                                          <div className="col-span-2 text-slate-700">
                                            {exemption.expirationDate ? formatDate(exemption.expirationDate) : "—"}
                                          </div>
                                        </div>
                                      </CollapsibleTrigger>
                                      <div className="col-span-1 flex items-center justify-center gap-1">
                                        {exemption.status === 'waiting_on_enrollee' && !viewAsUserId && (
                                          <ResubmitButton
                                            onClick={() => resubmitExemptionMutation.mutate(exemption.id)}
                                            disabled={resubmitExemptionMutation.isPending}
                                            title="Resubmit"
                                          />
                                        )}
                                        {/* Temporarily hidden - Request Renewal button */}
                                        {false && canRequestRenewal(exemption, exemptionType) && (
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => requestRenewalMutation.mutate(exemption)}
                                            className="h-7 w-7 p-0 text-blue-600 hover:text-blue-700"
                                            disabled={requestRenewalMutation.isPending}
                                            title="Request Renewal"
                                          >
                                            <RefreshCw className="h-3 w-3" />
                                          </Button>
                                        )}
                                        {canDeleteExemption(exemption) && !viewAsUserId && (
                                          <DeleteButton
                                            onClick={() => handleDeleteExemption(exemption)}
                                            disabled={deleteExemptionMutation.isPending}
                                            title="Delete Exemption"
                                            className="h-7 w-7"
                                          />
                                        )}
                                      </div>
                                    </div>
                                    
                                    <CollapsibleContent>
                                      {/* Application Notes Row */}
                                      {exemption.applicationNotes && (
                                        <div className="px-4 pb-1 pt-1">
                                          <div className="text-sm text-gray-600 bg-gray-50 rounded p-2">
                                            <span className="font-semibold">Application Notes:</span> {exemption.applicationNotes}
                                          </div>
                                        </div>
                                      )}

                                      {/* Notes and Attachments as Separate Cards */}
                                      <div className="px-4 pb-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {/* Notes Card */}
                                        <Card className="border shadow-sm">
                                          <CardContent className="p-3">
                                            <ExemptionNotes exemptionId={exemption.id} userId={user?.id} />
                                          </CardContent>
                                        </Card>

                                        {/* Attachments Card */}
                                        <Card className="border shadow-sm">
                                          <CardContent className="p-3">
                                            <ExemptionAttachmentsEdit exemptionId={exemption.id} isLocked={isExemptionLocked(exemption.id)} showHeader={true} />
                                            
                                            {/* Add New Attachment - only show for unlocked exemptions */}
                                            {!isExemptionLocked(exemption.id) && !viewAsUserId && (
                                              <Card className="mt-3">
                                                <CardHeader className="py-2 px-3">
                                                  <CardTitle className="text-sm">Upload Attachment</CardTitle>
                                                </CardHeader>
                                                <CardContent className="px-3 pb-3 pt-0">
                                                  <AttachmentUploadForm
                                                    ref={(el) => { exemptionUploadFormRefs.current[exemption.id] = el; }}
                                                    onUpload={(file, description) => {
                                                      uploadExemptionAttachmentMutation.mutate({
                                                        exemptionId: exemption.id,
                                                        file,
                                                        description
                                                      });
                                                    }}
                                                    isUploading={uploadExemptionAttachmentMutation.isPending}
                                                    showTitle={false}
                                                    testIdPrefix={`exemption-view-attachment-${exemption.id}`}
                                                  />
                                                </CardContent>
                                              </Card>
                                            )}
                                          </CardContent>
                                        </Card>
                                      </div>
                                    </CollapsibleContent>
                                  </Collapsible>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>
          </main>
        </div>
      </div>

      {/* Exemption Deletion Confirmation Dialog */}
      <AlertDialog open={!!exemptionToDelete} onOpenChange={() => setExemptionToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteExemptionRequest")}</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete your exemption request for "
              {exemptionToDelete && availableExemptions.find(e => e.id === exemptionToDelete.medicaidExemptionId)?.exemptionName}"? 
              This action cannot be undone.
              {exemptionToDelete?.applicationNotes && (
                <>
                  <br /><br />
                  <strong>Your notes:</strong> {exemptionToDelete.applicationNotes}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmDeleteExemption}
              className="bg-red-600 hover:bg-red-700"
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Form Note Delete Confirmation Dialog */}
      <Dialog open={!!editFormNoteToDelete} onOpenChange={(open) => !open && setEditFormNoteToDelete(null)}>
        <DialogContent className="z-[100]" overlayClassName="z-[99]">
          <DialogHeader>
            <DialogTitle>{t("deleteNoteTitle")}</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this note? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditFormNoteToDelete(null)}
              data-testid="button-cancel-edit-note-delete"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (editFormNoteToDelete) {
                  deleteNoteMutation.mutate({ noteId: editFormNoteToDelete.noteId, exemptionId: editFormNoteToDelete.exemptionId });
                  setEditFormNoteToDelete(null);
                }
              }}
              disabled={deleteNoteMutation.isPending}
              data-testid="button-confirm-edit-note-delete"
            >
              {deleteNoteMutation.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Activity Format Info Modal */}
      <AlertDialog open={showInfoModal} onOpenChange={setShowInfoModal}>
        <AlertDialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Info className="w-5 h-5" />
              Activity Logging Format Guide
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-6 text-left">
                {/* SMS Format */}
                <div>
                  <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
                    <Smartphone className="w-4 h-4" />
                    Text Message Format
                  </h3>
                  <div className="bg-gray-50 p-4 rounded-lg mb-3">
                    <code className="font-mono text-sm">[TYPE] [HOURS] [DESCRIPTION]</code>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <h4 className="font-medium mb-2">Activity Types:</h4>
                      <ul className="text-sm space-y-1">
                        <li>• <strong>JOB</strong> or <strong>EMP</strong> → Employment</li>
                        <li>• <strong>WORK</strong> → Work Programs</li>
                        <li>• <strong>TRAINING</strong> or <strong>EDU</strong> → Education</li>
                        <li>• <strong>VOLUNTEER</strong> or <strong>COMM</strong> → Community Service</li>
                      </ul>
                    </div>
                    
                    <div>
                      <h4 className="font-medium mb-2">Examples:</h4>
                      <ul className="text-sm space-y-1 font-mono">
                        <li>JOB 2.5 Applied to ABC Company</li>
                        <li>WORK 8 Full day at restaurant</li>
                        <li>TRAINING 3 Online course</li>
                        <li>VOLUNTEER 4 Food bank work</li>
                      </ul>
                    </div>
                  </div>
                  
                  <div className="bg-blue-50 p-3 rounded-lg">
                    <h4 className="font-medium mb-2 flex items-center gap-2">
                      <Paperclip className="w-4 h-4" />
                      MMS Attachments
                    </h4>
                    <p className="text-sm">Include supporting documents by sending MMS (picture messages) with your text. Supported: Images (JPEG, PNG, GIF), Documents (PDF), Audio (MP3, WAV), Video (MP4).</p>
                  </div>
                </div>

                {/* Email Format */}
                <div>
                  <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
                    <Mail className="w-4 h-4" />
                    Email Format
                  </h3>
                  <p className="mb-3">Send emails to: <code className="bg-gray-100 px-2 py-1 rounded">{appInfo?.activityEmail || 'your-activity-email'}</code></p>
                  
                  <div className="space-y-3">
                    <div>
                      <h4 className="font-medium">Smart Activity Detection:</h4>
                      <p className="text-sm mb-2">The system automatically detects activity type from your email content:</p>
                      <ul className="text-sm space-y-1">
                        <li>• <strong>Employment:</strong> job, work, shift, hours, salary, company, applied</li>
                        <li>• <strong>Education:</strong> training, course, class, learn, study, workshop</li>
                        <li>• <strong>Community Service:</strong> volunteer, community, charity, service</li>
                        <li>• <strong>Work Programs:</strong> program, placement, assignment, project</li>
                      </ul>
                    </div>
                    
                    <div>
                      <h4 className="font-medium">Hour Detection:</h4>
                      <p className="text-sm mb-2">Include hours in any of these formats:</p>
                      <ul className="text-sm space-y-1 font-mono">
                        <li>• "2.5 hours" → 2.5 hours</li>
                        <li>• "worked 8" → 8 hours</li>
                        <li>• "4h" or "4hr" → 4 hours</li>
                        <li>• "for 3 hours" → 3 hours</li>
                        <li>• Defaults to 1 hour if not specified</li>
                      </ul>
                    </div>
                    
                    <div>
                      <h4 className="font-medium">Date Recognition:</h4>
                      <p className="text-sm mb-2">Specify when the activity occurred:</p>
                      <ul className="text-sm space-y-1 font-mono">
                        <li>• "today" → Current date</li>
                        <li>• "yesterday" → Previous date</li>
                        <li>• "2025-01-29" → Specific date</li>
                        <li>• "Jan 29" → Parsed date</li>
                        <li>• "Worked Monday 8 hours" → Example with date</li>
                      </ul>
                    </div>
                  </div>
                  
                  <div className="bg-blue-50 p-3 rounded-lg">
                    <h4 className="font-medium mb-2 flex items-center gap-2">
                      <Paperclip className="w-4 h-4" />
                      Email Attachments
                    </h4>
                    <p className="text-sm">Attach supporting documents to your emails. Supported file types: Images (JPEG, PNG, GIF), Documents (PDF, DOC, DOCX), Spreadsheets (XLS, XLSX), and more. Files are automatically saved and linked to your activity.</p>
                  </div>
                </div>

                {/* Validation Rules */}
                <div>
                  <h3 className="font-semibold text-lg mb-3">Description Requirements</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <h4 className="font-medium text-green-600 mb-2">✅ Valid:</h4>
                      <ul className="text-sm space-y-1">
                        <li>• At least 3 characters</li>
                        <li>• Contains letters or numbers</li>
                        <li>• Meaningful descriptions</li>
                        <li>• "Worked 8 hours at restaurant"</li>
                        <li>• "Completed training course"</li>
                      </ul>
                    </div>
                    
                    <div>
                      <h4 className="font-medium text-red-600 mb-2">❌ Invalid:</h4>
                      <ul className="text-sm space-y-1">
                        <li>• Just special characters (???, !!!)</li>
                        <li>• Too short (less than 3 chars)</li>
                        <li>• Just "test"</li>
                        <li>• Repeated letters (aaa, xxx)</li>
                        <li>• Numbers only (123)</li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setShowInfoModal(false)}>
              Got it!
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Simple Reliable Modal - No Radix Issues */}
      {isActivityModalOpen && (
        <>
          {/* Overlay */}
          <div 
            className="fixed inset-0 z-50" 
            style={{ 
              backgroundColor: 'rgba(0, 0, 0, 0.6)',
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 9999
            }}
          />
          
          {/* Modal Content */}
          <div 
            className="fixed inset-0 flex items-center justify-center z-50 p-4"
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px'
            }}
          >
            <div 
              className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto"
              role="dialog"
              aria-modal="true"
              data-testid={`dialog-${modalMode}-activity`}
              style={{
                backgroundColor: 'white',
                borderRadius: '8px',
                maxWidth: '1000px',
                width: '100%',
                maxHeight: '90vh',
                overflowY: 'auto',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              }}
            >
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {modalMode === 'add' 
                        ? t("addNewActivity") 
                        : (selectedActivitySnapshot && !['web', 'sms', 'email'].includes(selectedActivitySnapshot.source))
                          ? t("viewActivity")
                          : t("editActivity")
                      }
                    </h2>
                    {modalMode !== 'add' && selectedActivitySnapshot && (
                      <p className="text-sm text-gray-500 mt-1">
                        ({selectedActivitySnapshot.source})
                      </p>
                    )}
                  </div>
                  <button
                    onClick={closeActivityModal}
                    className="text-gray-400 hover:text-gray-600"
                    data-testid="button-close-modal"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-sm text-gray-600 mb-6">
                  {modalMode === 'add' 
                    ? t("createActivityDescription")
                    : t("editActivityDescription")
                  }
                </p>
                
                {modalMode === 'add' ? (
                  <ActivityForm 
                    key="new"
                    onCancel={closeActivityModal}
                  />
                ) : (
                  selectedActivitySnapshot && (
                    <ActivityForm 
                      key={selectedActivityId ?? 'edit'}
                      activity={selectedActivitySnapshot}
                      onCancel={closeActivityModal} 
                    />
                  )
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Attachment Viewer */}
      {viewerFile && (
        <AttachmentViewer
          isOpen={viewerOpen}
          onClose={() => {
            setViewerOpen(false);
            setViewerFile(null);
          }}
          fileUrl={viewerFile.url}
          fileName={viewerFile.name}
          fileType={viewerFile.type}
        />
      )}

      {/* Export Dialog */}
      <Dialog open={showExportDialog} onOpenChange={setShowExportDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("exportData")}</DialogTitle>
            <DialogDescription>
              Choose export options for your compliance data.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-6 py-4">
            {/* Export Type */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Export Type</Label>
              <div className="space-y-3">
                <div className="flex items-start space-x-2">
                  <input
                    type="radio"
                    id="export-activities"
                    name="export-type"
                    value="activities"
                    checked={exportType === 'activities'}
                    onChange={() => setExportType('activities')}
                    className="w-4 h-4 text-primary mt-1"
                    data-testid="radio-export-activities"
                  />
                  <div className="flex-1">
                    <Label htmlFor="export-activities" className="font-normal cursor-pointer">
                      Activities
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Export all your activities with attachments
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-2">
                  <input
                    type="radio"
                    id="export-alerts"
                    name="export-type"
                    value="alerts"
                    checked={exportType === 'alerts'}
                    onChange={() => setExportType('alerts')}
                    className="w-4 h-4 text-primary mt-1"
                    data-testid="radio-export-alerts"
                  />
                  <div className="flex-1">
                    <Label htmlFor="export-alerts" className="font-normal cursor-pointer">
                      Alerts
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Export all alerts with review status
                    </p>
                  </div>
                </div>
                <div className="flex items-start space-x-2">
                  <input
                    type="radio"
                    id="export-alerts-with-activities"
                    name="export-type"
                    value="alerts-with-activities"
                    checked={exportType === 'alerts-with-activities'}
                    onChange={() => setExportType('alerts-with-activities')}
                    className="w-4 h-4 text-primary mt-1"
                    data-testid="radio-export-alerts-with-activities"
                  />
                  <div className="flex-1">
                    <Label htmlFor="export-alerts-with-activities" className="font-normal cursor-pointer">
                      Alerts with Activities
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Denormalized export: one row per activity with all associated alert data repeated (includes Activity ID and Alert ID)
                    </p>
                  </div>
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
                    onChange={() => setExportFormat('csv')}
                    className="w-4 h-4 text-primary"
                    data-testid="radio-format-csv"
                  />
                  <Label htmlFor="format-csv" className="font-normal cursor-pointer">
                    CSV (Excel compatible)
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="radio"
                    id="format-json"
                    name="format"
                    value="json"
                    checked={exportFormat === 'json'}
                    onChange={() => setExportFormat('json')}
                    className="w-4 h-4 text-primary"
                    data-testid="radio-format-json"
                  />
                  <Label htmlFor="format-json" className="font-normal cursor-pointer">
                    JSON (structured data)
                  </Label>
                </div>
              </div>
            </div>


            {/* Action Buttons */}
            <div className="flex justify-end gap-3 pt-4">
              <Button
                variant="outline"
                onClick={() => setShowExportDialog(false)}
                data-testid="button-cancel-export"
              >
                Cancel
              </Button>
              <Button
                onClick={handleExportCompliance}
                data-testid="button-confirm-export"
              >
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
