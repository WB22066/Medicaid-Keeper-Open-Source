import { useEffect, useState } from "react";
import { Bell, Mail, MessageSquare } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface NotificationPreferencesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface NotificationPreference {
  id: string;
  name: string;
  description: string;
  email: boolean;
  sms: boolean;
}

// Notification type metadata
const notificationTypeMetadata: Record<string, { name: string; description: string }> = {
  compliance_reminders: {
    name: "Compliance Reminders",
    description: "Monthly hour requirements, deadlines, and progress updates",
  },
  activity_alerts: {
    name: "Activity Alerts",
    description: "Submission confirmations and detected issues",
  },
  exemption_updates: {
    name: "Exemption Updates",
    description: "Status changes, approvals, denials, and expiration warnings",
  },
  redetermination_notices: {
    name: "Redetermination Notices",
    description: "6-month review schedules, status changes, and required actions",
  },
  system_announcements: {
    name: "System Announcements",
    description: "Important updates and maintenance notifications",
  },
};

export function NotificationPreferencesDialog({ open, onOpenChange }: NotificationPreferencesDialogProps) {
  const { toast } = useToast();
  const [preferences, setPreferences] = useState<NotificationPreference[]>([]);

  // Fetch notification preferences
  const { data: backendPreferences, isLoading } = useQuery({
    queryKey: ["/api/notification-preferences"],
    enabled: open, // Only fetch when dialog is open
  });

  // Update preferences mutation
  const updatePreferencesMutation = useMutation({
    mutationFn: async (prefs: NotificationPreference[]) => {
      console.log('[NotificationPreferences] Mutation triggered with prefs:', prefs);
      
      const payload = prefs.map(pref => ({
        notificationType: pref.id,
        emailEnabled: pref.email,
        smsEnabled: pref.sms,
        thresholdValue: null,
        daysBefore: null,
      }));
      
      console.log('[NotificationPreferences] Sending payload to API:', payload);
      console.log('[NotificationPreferences] Payload count:', payload.length);
      
      const result = await apiRequest("PATCH", "/api/notification-preferences", payload);
      console.log('[NotificationPreferences] API response:', result);
      return result;
    },
    onSuccess: (data) => {
      console.log('[NotificationPreferences] Save successful:', data);
      queryClient.invalidateQueries({ queryKey: ["/api/notification-preferences"] });
      toast({
        title: "Preferences saved",
        description: "Your notification preferences have been updated successfully.",
      });
      onOpenChange(false);
    },
    onError: (error: any) => {
      console.error('[NotificationPreferences] Save failed with error:', error);
      console.error('[NotificationPreferences] Error details:', {
        message: error?.message,
        response: error?.response,
        data: error?.response?.data,
        status: error?.response?.status,
      });
      toast({
        title: "Error",
        description: error?.message || "Failed to save notification preferences. Please try again.",
        variant: "destructive",
      });
    },
  });

  // Sync backend data to local state when data loads
  useEffect(() => {
    if (backendPreferences && Array.isArray(backendPreferences)) {
      // Create a map of notification types from backend data
      const backendMap = new Map(
        backendPreferences.map((pref: any) => [pref.notificationType, pref])
      );
      
      // Merge canonical metadata with backend data, filling missing types with defaults
      const completePreferences = Object.keys(notificationTypeMetadata).map(type => {
        const backendPref = backendMap.get(type);
        return {
          id: type,
          name: notificationTypeMetadata[type].name,
          description: notificationTypeMetadata[type].description,
          email: backendPref?.emailEnabled ?? true,
          sms: backendPref?.smsEnabled ?? false,
        };
      });
      
      setPreferences(completePreferences);
    }
  }, [backendPreferences]);

  const handleToggle = (id: string, channel: "email" | "sms") => {
    setPreferences(prev =>
      prev.map(pref =>
        pref.id === id
          ? { ...pref, [channel]: !pref[channel] }
          : pref
      )
    );
  };

  const handleSave = () => {
    console.log('[NotificationPreferences] handleSave called');
    console.log('[NotificationPreferences] Current preferences state:', preferences);
    
    // Defensive check: Ensure all canonical notification types are present
    const canonicalTypes = Object.keys(notificationTypeMetadata);
    console.log('[NotificationPreferences] Canonical types:', canonicalTypes);
    
    const currentTypes = new Set(preferences.map(p => p.id));
    const missingTypes = canonicalTypes.filter(type => !currentTypes.has(type));
    
    if (missingTypes.length > 0) {
      console.warn('[NotificationPreferences] Missing types detected:', missingTypes);
    } else {
      console.log('[NotificationPreferences] All canonical types present');
    }
    
    // Backfill any missing types with defaults before saving
    let completePreferences = [...preferences];
    if (missingTypes.length > 0) {
      const defaultsForMissing = missingTypes.map(type => ({
        id: type,
        name: notificationTypeMetadata[type].name,
        description: notificationTypeMetadata[type].description,
        email: true,
        sms: false,
      }));
      completePreferences = [...completePreferences, ...defaultsForMissing];
      console.log('[NotificationPreferences] After backfill:', completePreferences);
    }
    
    console.log('[NotificationPreferences] Final preferences to save:', completePreferences);
    console.log('[NotificationPreferences] Calling mutation with', completePreferences.length, 'preferences');
    
    // Transform to API format and save
    updatePreferencesMutation.mutate(completePreferences);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
              <Bell className="h-5 w-5 text-primary" />
            </div>
            <div>
              <DialogTitle className="text-2xl">Notification Preferences</DialogTitle>
              <DialogDescription className="mt-1">
                Choose how you want to receive notifications about your Medicaid compliance
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-6">
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">
              Loading your notification preferences...
            </div>
          ) : preferences.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No preferences to display. Please try refreshing.
            </div>
          ) : (
            <div className="rounded-lg border">
              {/* Header Row */}
              <div className="grid grid-cols-[1fr,120px,120px] gap-4 p-4 bg-muted/50 border-b font-medium text-sm">
                <div>Notification Type</div>
                <div className="flex items-center justify-center gap-2">
                  <Mail className="h-4 w-4" />
                  Email
                </div>
                <div className="flex items-center justify-center gap-2">
                  <MessageSquare className="h-4 w-4" />
                  SMS
                </div>
              </div>

              {/* Preference Rows */}
              {preferences.map((pref, index) => (
              <div
                key={pref.id}
                className={`grid grid-cols-[1fr,120px,120px] gap-4 p-4 ${
                  index !== preferences.length - 1 ? "border-b" : ""
                }`}
              >
                <div className="space-y-1">
                  <Label className="text-base font-medium">{pref.name}</Label>
                  <p className="text-sm text-muted-foreground">
                    {pref.description}
                  </p>
                </div>
                
                {/* Email Toggle */}
                <div className="flex items-center justify-center">
                  <Switch
                    checked={pref.email}
                    onCheckedChange={() => handleToggle(pref.id, "email")}
                    data-testid={`switch-${pref.id}-email`}
                  />
                </div>

                {/* SMS Toggle */}
                <div className="flex items-center justify-center">
                  <Switch
                    checked={pref.sms}
                    onCheckedChange={() => handleToggle(pref.id, "sms")}
                    data-testid={`switch-${pref.id}-sms`}
                  />
                </div>
              </div>
            ))}
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-6 flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              data-testid="button-cancel-preferences"
              disabled={updatePreferencesMutation.isPending}
            >
              Close
            </Button>
            <Button
              onClick={handleSave}
              data-testid="button-save-preferences"
              disabled={isLoading || updatePreferencesMutation.isPending}
            >
              {updatePreferencesMutation.isPending ? "Saving..." : "Save Preferences"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
