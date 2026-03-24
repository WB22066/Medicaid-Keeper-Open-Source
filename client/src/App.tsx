import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import FocusHandler from "@/components/FocusHandler";
import { SkipLink } from "@/components/ui/skip-link";
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { initGA } from "@/lib/analytics";
import { useAnalytics } from "@/hooks/use-analytics";
import Dashboard from "@/pages/dashboard";
import Profile from "@/pages/profile";
import AdminDashboard from "@/pages/admin";
import AdminMedicaidExemptions from "@/pages/admin-medicaid-exemptions";
import AdminAlertRules from "@/pages/admin-alert-rules";
import NotificationTemplates from "@/pages/notification-templates";
import StateDashboard from "@/pages/state-dashboard";
import ComplianceExport from "@/pages/compliance-export";
import BatchImport from "@/pages/batch-import";
import BatchUpdates from "@/pages/batch-updates";
import BatchJobStatus from "@/pages/batch-job-status";
import Login from "@/pages/login";
import Register from "@/pages/register";
import ForgotPassword from "@/pages/forgot-password";
import ResetPassword from "@/pages/reset-password";
import VerifyEmail from "@/pages/verify-email";
import AuthMagic from "@/pages/auth-magic";
import AcceptInvitation from "@/pages/accept-invitation";
import NotFound from "@/pages/not-found";
import TestReviewDetailPage from "@/pages/test-review-detail";
import TestFileUpload from "@/pages/test-file-upload";
import AuditLogs from "@/pages/audit-logs";
import StateAIConfigPage from "@/pages/state-ai-config";
import CMDocumentIntake from "@/pages/cm-document-intake";
import CMAnalytics from "@/pages/cm-analytics";
import Setup from "@/pages/setup";
import AdminSettings from "@/pages/admin-settings";

// Component to show appropriate dashboard based on user role - defined OUTSIDE to prevent recreation
const DefaultDashboard = () => {
  const { user } = useAuth();
  const searchParams = new URLSearchParams(window.location.search);
  const viewAsUserId = searchParams.get('viewAsUserId');
  
  // If viewAsUserId is present, always show the Dashboard component
  if (viewAsUserId) {
    return <Dashboard />;
  }
  
  // PRIORITY 1: Check if user is a system admin first
  if (user?.isAdmin || user?.userRole === 'admin') {
    return <AdminDashboard />;
  }
  
  // PRIORITY 2: Check staff roles (state_portal, case_worker) 
  if (user?.userRole === 'state_portal' || user?.userRole === 'case_worker') {
    return <StateDashboard />;
  }
  
  // PRIORITY 3: Default to enrollee dashboard for everyone else (enrollees)
  return <Dashboard />;
};

function Router() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  
  // Track page views when routes change
  useAnalytics();

  const { data: setupStatus, isLoading: setupLoading } = useQuery<{ setupComplete: boolean }>({
    queryKey: ["/api/setup/status"],
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  useEffect(() => {
    if (!setupLoading && setupStatus && !setupStatus.setupComplete) {
      const currentPath = window.location.pathname;
      if (currentPath !== "/setup") {
        setLocation("/setup");
      }
    }
  }, [setupStatus, setupLoading, setLocation]);

  if (isLoading || setupLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <SkipLink href="#main-content">
        Skip to main content
      </SkipLink>
      <FocusHandler />
      <Switch>
        {/* Always allow access to verification routes regardless of auth status */}
        <Route path="/verify-email" component={VerifyEmail} />
        <Route path="/reset-password" component={ResetPassword} />
        <Route path="/accept-invitation/:token" component={AcceptInvitation} />
        
        {/* Setup wizard - only accessible when setup not complete */}
        <Route path="/setup" component={Setup} />
        
        {/* Public routes - always accessible */}
        <Route path="/" component={Login} />
        <Route path="/login" component={Login} />
        <Route path="/register" component={Register} />
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/auth/magic" component={AuthMagic} />
        
        {/* Protected routes - only for authenticated users */}
        {isAuthenticated ? (
          <>
            <Route path="/test-review-detail" component={TestReviewDetailPage} />
            <Route path="/test-file-upload" component={TestFileUpload} />
            <Route path="/dashboard" component={DefaultDashboard} />
            <Route path="/enrollee-dashboard/:userId" component={Dashboard} />
            <Route path="/profile" component={Profile} />
            <Route path="/admin" component={AdminDashboard} />
            <Route path="/admin/settings" component={AdminSettings} />
            <Route path="/admin/medicaid-exemptions" component={AdminMedicaidExemptions} />
            <Route path="/admin/alert-rules" component={AdminAlertRules} />
            <Route path="/admin/templates" component={NotificationTemplates} />
            <Route path="/state-dashboard" component={StateDashboard} />
            <Route path="/state-dashboard/document-intake" component={CMDocumentIntake} />
            <Route path="/state-dashboard/analytics" component={CMAnalytics} />
            <Route path="/state-admin/ai-config" component={StateAIConfigPage} />
            <Route path="/compliance-export" component={ComplianceExport} />
            <Route path="/audit-logs" component={AuditLogs} />
            <Route path="/batch-updates" component={BatchUpdates} />
            <Route path="/batch-updates/jobs/:jobId" component={BatchJobStatus} />
            <Route path="/batch-updates/activities" component={BatchImport} />
            <Route path="/batch-updates/enrollees" component={BatchImport} />
            <Route path="/batch-updates/exemptions" component={BatchImport} />
            <Route path="/batch-import" component={BatchImport} />
          </>
        ) : null}
        <Route component={NotFound} />
      </Switch>
    </>
  );
}

function App() {
  // Initialize Google Analytics when app loads
  useEffect(() => {
    // Verify required environment variable is present
    if (!import.meta.env.VITE_GA_MEASUREMENT_ID) {
      console.warn('Missing required Google Analytics key: VITE_GA_MEASUREMENT_ID');
    } else {
      initGA();
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AppWithUser />
    </QueryClientProvider>
  );
}

function AppWithUser() {
  const { user } = useAuth();
  
  return (
    <LanguageProvider userPreferredLanguage={user?.preferredLanguage}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </LanguageProvider>
  );
}

export default App;
