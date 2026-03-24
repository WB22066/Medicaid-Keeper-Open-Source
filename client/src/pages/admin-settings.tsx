import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiRequest } from "@/lib/queryClient";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ArrowLeft, Settings, Save, Loader2, Database, Cloud, CircleDot, AlertTriangle, Phone, Mail, Shield, Key, Server, Globe, Bot, Plug, ChevronDown, CheckCircle2, XCircle, FileText } from "lucide-react";

interface SettingEntry {
  value: string;
  source: "database" | "environment" | "default";
  description: string;
  category: string;
}

interface EnvOnlySecret {
  envVar: string;
  category: string;
  description: string;
  isSet: boolean;
}

interface SettingsApiResponse {
  settings: Record<string, SettingEntry>;
  envOnlySecrets: Record<string, EnvOnlySecret>;
}

const categoryOrder = [
  "branding",
  "email",
  "smtp",
  "twilio",
  "aws",
  "ai",
  "google",
  "security",
  "integrations",
  "smpp",
];

const categoryLabels: Record<string, string> = {
  branding: "Branding",
  email: "Email Addresses",
  smtp: "Email Delivery (SMTP)",
  twilio: "SMS & Voice (Twilio / VoIP.ms)",
  aws: "AWS S3 Storage",
  ai: "AI Services (OpenAI / Anthropic)",
  google: "Google APIs",
  security: "Security & Authentication",
  integrations: "Integrations",
  smpp: "SMPP Enterprise Messaging",
};

const categoryDescriptions: Record<string, string> = {
  branding: "Application name, URL, and visual identity",
  email: "Email addresses used for sending and receiving",
  smtp: "Configure email delivery via Gmail, SendGrid, Outlook, or custom SMTP",
  twilio: "SMS messaging and Talk-to-Comply voice service",
  aws: "File storage for attachments and documents",
  ai: "API keys for AI-powered features like document parsing and voice NLU",
  google: "Address validation, translation, and Gemini",
  security: "Session secrets, JWT tokens, and encryption keys",
  integrations: "Third-party service connections",
  smpp: "Enterprise SMS gateway using SMPP protocol for high-volume messaging",
};

const categoryIcons: Record<string, typeof Settings> = {
  branding: Settings,
  email: Mail,
  smtp: Server,
  twilio: Phone,
  aws: Cloud,
  ai: Bot,
  google: Globe,
  security: Shield,
  integrations: Plug,
  smpp: Server,
};

function SourceBadge({ source }: { source: string }) {
  switch (source) {
    case "database":
      return (
        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
          <Database className="w-3 h-3 mr-1" /> Database
        </Badge>
      );
    case "environment":
      return (
        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
          <Cloud className="w-3 h-3 mr-1" /> Environment
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="bg-slate-50 text-slate-500 border-slate-200">
          <CircleDot className="w-3 h-3 mr-1" /> Default
        </Badge>
      );
  }
}

export default function AdminSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  usePageTitle("Admin Settings");

  const [editedValues, setEditedValues] = useState<Record<string, string>>({});
  const [hasChanges, setHasChanges] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const { data, isLoading, error } = useQuery<SettingsApiResponse>({
    queryKey: ["/api/admin/settings"],
  });

  const settings = data?.settings;
  const envOnlySecrets = data?.envOnlySecrets;

  useEffect(() => {
    if (settings) {
      const initial: Record<string, string> = {};
      for (const [key, entry] of Object.entries(settings)) {
        initial[key] = entry.value || "";
      }
      setEditedValues(initial);
      setHasChanges(false);
    }
  }, [settings]);

  const handleValueChange = (key: string, value: string) => {
    setEditedValues((prev) => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: Record<string, string>) => {
      const response = await apiRequest("PUT", "/api/admin/settings", values);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Settings saved",
        description: "Your configuration changes have been saved successfully.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/settings"] });
      setHasChanges(false);
    },
    onError: (err: any) => {
      toast({
        title: "Failed to save settings",
        description: err.message || "An error occurred while saving settings.",
        variant: "destructive",
      });
    },
  });

  const handleCancelClick = () => {
    if (settings) {
      const initial: Record<string, string> = {};
      for (const [key, entry] of Object.entries(settings)) {
        initial[key] = entry.value || "";
      }
      setEditedValues(initial);
      setHasChanges(false);
    }
  };

  const handleSaveClick = () => {
    setConfirmText("");
    setShowConfirmDialog(true);
  };

  const handleConfirmedSave = () => {
    if (!settings || confirmText !== "SAVE") return;
    const changedValues: Record<string, string> = {};
    for (const [key, value] of Object.entries(editedValues)) {
      if (settings[key] && value !== settings[key].value) {
        changedValues[key] = value;
      }
    }
    saveMutation.mutate(changedValues);
    setShowConfirmDialog(false);
    setConfirmText("");
  };

  const allCategories = new Set<string>();
  if (settings) {
    for (const entry of Object.values(settings)) {
      allCategories.add(entry.category);
    }
  }
  if (envOnlySecrets) {
    for (const secret of Object.values(envOnlySecrets)) {
      allCategories.add(secret.category);
    }
  }

  const sortedCategories = categoryOrder.filter((cat) => allCategories.has(cat));
  const extraCategories = Array.from(allCategories).filter((cat) => !categoryOrder.includes(cat));
  const categories = [...sortedCategories, ...extraCategories];

  const getSettingsByCategory = (category: string) => {
    if (!settings) return [];
    return Object.entries(settings).filter(([, entry]) => entry.category === category);
  };

  const getSecretsByCategory = (category: string) => {
    if (!envOnlySecrets) return [];
    return Object.entries(envOnlySecrets).filter(([, secret]) => secret.category === category);
  };

  const formatSettingLabel = (key: string) => {
    return key
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  if (isLoading) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-3 mb-6">
          <Skeleton className="w-8 h-8 rounded" />
          <Skeleton className="w-48 h-8" />
        </div>
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="w-40 h-6" />
              <Skeleton className="w-64 h-4" />
            </CardHeader>
            <CardContent className="space-y-4">
              {[1, 2, 3].map((j) => (
                <div key={j} className="space-y-2">
                  <Skeleton className="w-32 h-4" />
                  <Skeleton className="w-full h-10" />
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <Alert variant="destructive">
          <AlertDescription>
            Failed to load settings: {(error as Error).message}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/admin">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Settings className="w-6 h-6" />
              Application Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Manage your application configuration
            </p>
          </div>
        </div>
        {hasChanges && (
          <div className="flex gap-2">
            <Button
              onClick={handleCancelClick}
              variant="outline"
              disabled={saveMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveClick}
              disabled={saveMutation.isPending}
              variant="destructive"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Save Changes
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {categories.map((category, index) => {
        const CategoryIcon = categoryIcons[category] || Settings;
        const categorySettings = getSettingsByCategory(category);
        const categorySecrets = getSecretsByCategory(category);

        return (
          <Collapsible key={category} defaultOpen={index === 0}>
            <Card>
              <CollapsibleTrigger className="w-full text-left">
                <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
                  <CardTitle className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <CategoryIcon className="w-5 h-5" />
                      {categoryLabels[category] || category}
                    </span>
                    <ChevronDown className="w-5 h-5 text-muted-foreground transition-transform duration-200 [[data-state=open]>&]:rotate-180" />
                  </CardTitle>
                  <CardDescription>
                    {categoryDescriptions[category] || `Settings for ${category}`}
                  </CardDescription>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="space-y-6">
                  {categorySettings.map(([key, entry]) => (
                    <div key={key} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label htmlFor={key} className="font-medium">
                            {formatSettingLabel(key)}
                          </Label>
                          <p className="text-xs text-muted-foreground">{entry.description}</p>
                        </div>
                        <SourceBadge source={entry.source} />
                      </div>
                      <Input
                        id={key}
                        type="text"
                        value={editedValues[key] || ""}
                        onChange={(e) => handleValueChange(key, e.target.value)}
                        placeholder={`Enter ${formatSettingLabel(key).toLowerCase()}`}
                      />
                    </div>
                  ))}

                  {categorySecrets.length > 0 && (
                    <div className="border-t pt-4 mt-4">
                      <div className="flex items-center gap-2 mb-3">
                        <Key className="w-4 h-4 text-amber-500" />
                        <span className="text-sm font-semibold text-muted-foreground">
                          Environment Variable Secrets
                        </span>
                      </div>
                      <Alert className="mb-4 bg-amber-50/50 border-amber-200">
                        <FileText className="w-4 h-4 text-amber-600" />
                        <AlertDescription className="text-amber-800 text-sm">
                          These values are configured via environment variables for security.
                          Set them in your <code className="bg-amber-100 px-1 rounded text-xs font-mono">.env</code> file
                          or your hosting platform's secrets manager.
                          See <code className="bg-amber-100 px-1 rounded text-xs font-mono">.env.example</code> for reference.
                        </AlertDescription>
                      </Alert>
                      <div className="space-y-2">
                        {categorySecrets.map(([key, secret]) => (
                          <div key={key} className="flex items-center justify-between py-2 px-3 rounded-md bg-muted/30">
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">{formatSettingLabel(key)}</span>
                                <code className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded font-mono">
                                  {secret.envVar}
                                </code>
                              </div>
                              <p className="text-xs text-muted-foreground">{secret.description}</p>
                            </div>
                            {secret.isSet ? (
                              <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs shrink-0">
                                <CheckCircle2 className="w-3 h-3 mr-1" />
                                Configured
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-slate-50 text-slate-400 border-slate-200 text-xs shrink-0">
                                <XCircle className="w-3 h-3 mr-1" />
                                Not set
                              </Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        );
      })}

      {hasChanges && (
        <>
          <Alert variant="destructive" className="border-2 border-red-500 bg-red-50">
            <AlertTriangle className="w-5 h-5" />
            <AlertDescription className="text-red-800 font-semibold text-base">
              WARNING: Changing these settings affects the entire application for all users. Incorrect values may break email delivery, branding, or other critical functions. Proceed with caution.
            </AlertDescription>
          </Alert>
          <div className="sticky bottom-4 flex justify-end gap-2">
            <Button
              onClick={handleCancelClick}
              variant="outline"
              disabled={saveMutation.isPending}
              className="shadow-lg text-base px-6 py-3"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveClick}
              disabled={saveMutation.isPending}
              variant="destructive"
              className="shadow-lg text-base px-6 py-3"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 mr-2" />
                  Save Changes
                </>
              )}
            </Button>
          </div>
        </>
      )}

      <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-600 text-xl">
              <AlertTriangle className="w-6 h-6" />
              Confirm Settings Change
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-4">
                <div className="bg-red-50 border-2 border-red-300 rounded-lg p-4">
                  <p className="text-red-800 font-bold text-base">
                    DANGER: You are about to modify application-wide settings.
                  </p>
                  <p className="text-red-700 text-sm mt-2">
                    These changes will take effect immediately and affect all users. Incorrect values can break email delivery, disrupt branding, or cause other critical issues.
                  </p>
                </div>
                <div>
                  <Label htmlFor="confirm-save" className="font-semibold text-foreground">
                    Type <span className="font-mono bg-muted px-2 py-1 rounded text-red-600 font-bold">SAVE</span> to confirm:
                  </Label>
                  <Input
                    id="confirm-save"
                    className="mt-2 font-mono text-center text-lg tracking-widest border-2"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="Type SAVE here"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && confirmText === "SAVE") {
                        handleConfirmedSave();
                      }
                    }}
                  />
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmText("")}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleConfirmedSave}
              disabled={confirmText !== "SAVE" || saveMutation.isPending}
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 mr-2" />
                  Confirm Save
                </>
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
