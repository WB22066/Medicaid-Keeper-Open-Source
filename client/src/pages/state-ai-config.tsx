import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { ArrowLeft, Brain, Key, RotateCcw, Save, Trash2, Plus, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

const configFormSchema = z.object({
  primaryEngine: z.string(),
  secondaryEngine: z.string(),
  fallbackThreshold: z.number().min(0).max(1),
  missingFieldsFallbackCount: z.number().min(1).max(5),
  highConfidenceThreshold: z.number().min(0).max(1),
  mediumConfidenceThreshold: z.number().min(0).max(1),
  lowConfidenceThreshold: z.number().min(0).max(1),
  useSystemCredentials: z.boolean(),
});

type ConfigFormValues = z.infer<typeof configFormSchema>;

interface AIConfig {
  primaryEngine: string;
  secondaryEngine: string;
  fallbackThreshold: number;
  missingFieldsFallbackCount: number;
  highConfidenceThreshold: number;
  mediumConfidenceThreshold: number;
  lowConfidenceThreshold: number;
  useSystemCredentials: boolean;
}

interface AIConfigResponse {
  config: AIConfig;
  defaultConfig: AIConfig;
  credentials: Array<{
    engine: string;
    fingerprint: string | null;
    isActive: boolean;
    lastUsedAt: string | null;
    usageCount: number;
    rotatedAt: string | null;
  }>;
  engines: string[];
  engineDisplayNames: Record<string, string>;
  systemCredentialsAvailable: Record<string, boolean>;
  stateCode: string;
}

export default function StateAIConfigPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [addCredentialDialogOpen, setAddCredentialDialogOpen] = useState(false);
  const [selectedEngine, setSelectedEngine] = useState<string>("");
  const [apiKeyInput, setApiKeyInput] = useState("");

  const { data, isLoading, error } = useQuery<AIConfigResponse>({
    queryKey: ["/api/state-config/ai"],
    enabled: !!user && (user.userRole === "state_portal" || user.userRole === "admin"),
  });

  const form = useForm<ConfigFormValues>({
    resolver: zodResolver(configFormSchema),
    defaultValues: {
      primaryEngine: "openai_gpt4o",
      secondaryEngine: "google_gemini_1_5_pro",
      fallbackThreshold: 0.75,
      missingFieldsFallbackCount: 2,
      highConfidenceThreshold: 0.85,
      mediumConfidenceThreshold: 0.70,
      lowConfidenceThreshold: 0.50,
      useSystemCredentials: true,
    },
  });

  const updateConfigMutation = useMutation({
    mutationFn: async (values: ConfigFormValues) => {
      return apiRequest("PUT", "/api/state-config/ai", values);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/state-config/ai"] });
      toast({ title: "Configuration saved", description: "AI parsing settings have been updated." });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message || "Failed to save configuration", variant: "destructive" });
    },
  });

  const resetConfigMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", "/api/state-config/ai/reset");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/state-config/ai"] });
      toast({ title: "Configuration reset", description: "AI parsing settings restored to defaults." });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message || "Failed to reset configuration", variant: "destructive" });
    },
  });

  const addCredentialMutation = useMutation({
    mutationFn: async ({ engine, apiKey }: { engine: string; apiKey: string }) => {
      return apiRequest("POST", "/api/state-config/ai/credentials", { engine, apiKey });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/state-config/ai"] });
      setAddCredentialDialogOpen(false);
      setApiKeyInput("");
      setSelectedEngine("");
      toast({ title: "API Key added", description: "Your API key has been securely stored." });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message || "Failed to add API key", variant: "destructive" });
    },
  });

  const deleteCredentialMutation = useMutation({
    mutationFn: async (engine: string) => {
      return apiRequest("DELETE", `/api/state-config/ai/credentials/${engine}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/state-config/ai"] });
      toast({ title: "API Key removed", description: "Your API key has been deleted." });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message || "Failed to remove API key", variant: "destructive" });
    },
  });

  useEffect(() => {
    if (data?.config) {
      form.reset({
        primaryEngine: data.config.primaryEngine,
        secondaryEngine: data.config.secondaryEngine,
        fallbackThreshold: data.config.fallbackThreshold,
        missingFieldsFallbackCount: data.config.missingFieldsFallbackCount,
        highConfidenceThreshold: data.config.highConfidenceThreshold,
        mediumConfidenceThreshold: data.config.mediumConfidenceThreshold,
        lowConfidenceThreshold: data.config.lowConfidenceThreshold,
        useSystemCredentials: data.config.useSystemCredentials,
      });
    }
  }, [data?.config, form]);

  if (authLoading || isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (!user || (user.userRole !== "state_portal" && user.userRole !== "admin")) {
    return (
      <div className="container mx-auto py-8 px-4">
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-gray-600">You don't have permission to access this page.</p>
            <Link href="/dashboard">
              <Button variant="link">Return to Dashboard</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto py-8 px-4">
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-red-600">Failed to load AI configuration.</p>
            <Button onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/state-config/ai"] })} className="mt-4">
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const engineDisplayNames = data?.engineDisplayNames || {};
  const engines = data?.engines || [];
  const credentials = data?.credentials || [];
  const systemCredentialsAvailable = data?.systemCredentialsAvailable || {};

  const onSubmit = (values: ConfigFormValues) => {
    updateConfigMutation.mutate(values);
  };

  const hasStateCredential = (engine: string) => {
    return credentials.some(c => c.engine === engine && c.isActive);
  };

  return (
    <div className="container mx-auto py-8 px-4 max-w-4xl">
      <div className="mb-6">
        <Link href="/state-dashboard">
          <Button variant="ghost" className="gap-2">
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </Button>
        </Link>
      </div>

      <div className="flex items-center gap-3 mb-6">
        <Brain className="w-8 h-8 text-primary" />
        <div>
          <h1 className="text-2xl font-bold">AI Document Parsing Configuration</h1>
          <p className="text-gray-600">Configure AI engines and confidence thresholds for document parsing</p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Engine Selection</CardTitle>
            <CardDescription>
              Choose which AI engines to use for parsing documents. The secondary engine is used as a fallback when the primary engine's confidence is below the threshold.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <FormField
                    control={form.control}
                    name="primaryEngine"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Primary AI Engine</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select primary engine" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {engines.map((engine) => (
                              <SelectItem key={engine} value={engine}>
                                {engineDisplayNames[engine] || engine}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription>The AI model used first for document parsing</FormDescription>
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="secondaryEngine"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Secondary AI Engine (Fallback)</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select secondary engine" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {engines.map((engine) => (
                              <SelectItem key={engine} value={engine}>
                                {engineDisplayNames[engine] || engine}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription>Used when primary engine confidence is low</FormDescription>
                      </FormItem>
                    )}
                  />
                </div>

                <Separator />

                <div>
                  <h3 className="text-lg font-medium mb-4">Confidence Thresholds</h3>
                  <div className="space-y-6">
                    <FormField
                      control={form.control}
                      name="fallbackThreshold"
                      render={({ field }) => (
                        <FormItem>
                          <div className="flex justify-between">
                            <FormLabel>Fallback Trigger Threshold</FormLabel>
                            <span className="text-sm font-medium">{Math.round(field.value * 100)}%</span>
                          </div>
                          <FormControl>
                            <Slider
                              min={0}
                              max={100}
                              step={5}
                              value={[field.value * 100]}
                              onValueChange={([v]) => field.onChange(v / 100)}
                            />
                          </FormControl>
                          <FormDescription>
                            If primary engine confidence falls below this, the secondary engine is used
                          </FormDescription>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="missingFieldsFallbackCount"
                      render={({ field }) => (
                        <FormItem>
                          <div className="flex justify-between">
                            <FormLabel>Missing Fields Fallback Trigger</FormLabel>
                            <span className="text-sm font-medium">{field.value} fields</span>
                          </div>
                          <FormControl>
                            <Slider
                              min={1}
                              max={5}
                              step={1}
                              value={[field.value]}
                              onValueChange={([v]) => field.onChange(v)}
                            />
                          </FormControl>
                          <FormDescription>
                            Trigger fallback if this many critical fields are missing
                          </FormDescription>
                        </FormItem>
                      )}
                    />

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
                      <FormField
                        control={form.control}
                        name="highConfidenceThreshold"
                        render={({ field }) => (
                          <FormItem>
                            <div className="flex justify-between">
                              <FormLabel className="text-green-600">High Confidence</FormLabel>
                              <span className="text-sm font-medium text-green-600">{Math.round(field.value * 100)}%+</span>
                            </div>
                            <FormControl>
                              <Slider
                                min={50}
                                max={100}
                                step={5}
                                value={[field.value * 100]}
                                onValueChange={([v]) => field.onChange(v / 100)}
                                className="[&_[role=slider]]:bg-green-500"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="mediumConfidenceThreshold"
                        render={({ field }) => (
                          <FormItem>
                            <div className="flex justify-between">
                              <FormLabel className="text-yellow-600">Medium Confidence</FormLabel>
                              <span className="text-sm font-medium text-yellow-600">{Math.round(field.value * 100)}%+</span>
                            </div>
                            <FormControl>
                              <Slider
                                min={30}
                                max={80}
                                step={5}
                                value={[field.value * 100]}
                                onValueChange={([v]) => field.onChange(v / 100)}
                                className="[&_[role=slider]]:bg-yellow-500"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="lowConfidenceThreshold"
                        render={({ field }) => (
                          <FormItem>
                            <div className="flex justify-between">
                              <FormLabel className="text-red-600">Low Confidence</FormLabel>
                              <span className="text-sm font-medium text-red-600">{Math.round(field.value * 100)}%+</span>
                            </div>
                            <FormControl>
                              <Slider
                                min={10}
                                max={60}
                                step={5}
                                value={[field.value * 100]}
                                onValueChange={([v]) => field.onChange(v / 100)}
                                className="[&_[role=slider]]:bg-red-500"
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>
                </div>

                <Separator />

                <div className="flex justify-between items-center">
                  <div className="flex gap-2">
                    <Button type="submit" disabled={updateConfigMutation.isPending}>
                      {updateConfigMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                      Save Configuration
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button type="button" variant="outline">
                          <RotateCcw className="w-4 h-4 mr-2" />
                          Reset to Defaults
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Reset Configuration?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will restore all settings to system defaults. Your custom API keys will not be affected.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => resetConfigMutation.mutate()}>
                            Reset
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Key className="w-5 h-5" />
                  API Credentials
                </CardTitle>
                <CardDescription>
                  Provide your own API keys to use your license instead of system defaults
                </CardDescription>
              </div>
              <Dialog open={addCredentialDialogOpen} onOpenChange={setAddCredentialDialogOpen}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="w-4 h-4 mr-2" />
                    Add API Key
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Add API Key</DialogTitle>
                    <DialogDescription>
                      Enter your API key for the selected AI engine. The key will be encrypted and stored securely.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label>AI Engine</Label>
                      <Select value={selectedEngine} onValueChange={setSelectedEngine}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select engine" />
                        </SelectTrigger>
                        <SelectContent>
                          {engines.map((engine) => (
                            <SelectItem key={engine} value={engine}>
                              {engineDisplayNames[engine] || engine}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>API Key</Label>
                      <Input
                        type="password"
                        placeholder="Enter your API key"
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setAddCredentialDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button
                      onClick={() => addCredentialMutation.mutate({ engine: selectedEngine, apiKey: apiKeyInput })}
                      disabled={!selectedEngine || !apiKeyInput || addCredentialMutation.isPending}
                    >
                      {addCredentialMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                      Save Key
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </CardHeader>
          <CardContent>
            <FormField
              control={form.control}
              name="useSystemCredentials"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4 mb-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Use System Credentials</FormLabel>
                    <FormDescription>
                      When enabled, the system's default API keys are used. Disable to use your own keys.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )}
            />

            <div className="space-y-3">
              {engines.map((engine) => {
                const credential = credentials.find(c => c.engine === engine && c.isActive);
                const hasSystemKey = systemCredentialsAvailable[engine];

                return (
                  <div key={engine} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-3">
                      <div>
                        <p className="font-medium">{engineDisplayNames[engine] || engine}</p>
                        <div className="flex items-center gap-2 text-sm text-gray-500">
                          {credential ? (
                            <>
                              <Badge variant="secondary" className="bg-green-100 text-green-700">
                                Your Key: {credential.fingerprint}
                              </Badge>
                              {credential.usageCount > 0 && (
                                <span>Used {credential.usageCount} times</span>
                              )}
                            </>
                          ) : hasSystemKey ? (
                            <Badge variant="outline">System Key Available</Badge>
                          ) : (
                            <Badge variant="outline" className="border-red-300 text-red-600">
                              No Key Available
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasSystemKey ? (
                        <CheckCircle className="w-5 h-5 text-green-500" />
                      ) : credential ? (
                        <CheckCircle className="w-5 h-5 text-green-500" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-500" />
                      )}
                      {credential && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700">
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Remove API Key?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will remove your custom API key for {engineDisplayNames[engine]}. The system will fall back to default credentials if available.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteCredentialMutation.mutate(engine)}
                                className="bg-red-500 hover:bg-red-600"
                              >
                                Remove
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
        </form>
      </Form>
    </div>
  );
}
