import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { apiRequest } from "@/lib/queryClient";
import { Heart, Loader2, Check, ArrowRight, ArrowLeft } from "lucide-react";
import { z } from "zod";
import { APP_NAME } from "@/config/app-config";

const step1Schema = z.object({
  adminUsername: z.string().min(3, "Username must be at least 3 characters"),
  adminEmail: z.string().email("Please enter a valid email address"),
  adminPassword: z.string().min(8, "Password must be at least 8 characters"),
  confirmPassword: z.string().min(1, "Please confirm your password"),
}).refine((data) => data.adminPassword === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

const step2Schema = z.object({
  appName: z.string().optional(),
  appUrl: z.string().optional(),
  appFromEmail: z.string().email("Please enter a valid email").optional().or(z.literal("")),
});

type Step1Data = z.infer<typeof step1Schema>;
type Step2Data = z.infer<typeof step2Schema>;

export default function Setup() {
  const [, setLocation] = useLocation();
  const [currentStep, setCurrentStep] = useState(1);
  const [step1Data, setStep1Data] = useState<Step1Data | null>(null);
  const [step2Data, setStep2Data] = useState<Step2Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const step1Form = useForm<Step1Data>({
    resolver: zodResolver(step1Schema),
    defaultValues: {
      adminUsername: "",
      adminEmail: "",
      adminPassword: "",
      confirmPassword: "",
    },
  });

  const step2Form = useForm<Step2Data>({
    resolver: zodResolver(step2Schema),
    defaultValues: {
      appName: "",
      appUrl: window.location.origin,
      appFromEmail: "",
    },
  });

  const setupMutation = useMutation({
    mutationFn: async (data: {
      adminUsername: string;
      adminEmail: string;
      adminPassword: string;
      appName?: string;
      appUrl?: string;
      appFromEmail?: string;
    }) => {
      const response = await apiRequest("POST", "/api/setup/complete", data);
      return response.json();
    },
    onSuccess: () => {
      setSuccess(true);
      setError(null);
      setTimeout(() => {
        setLocation("/login");
      }, 2000);
    },
    onError: (err: any) => {
      setError(err.message || "Setup failed. Please try again.");
    },
  });

  const handleStep1Submit = (data: Step1Data) => {
    setStep1Data(data);
    setCurrentStep(2);
    setError(null);
  };

  const handleStep2Submit = (data: Step2Data) => {
    setStep2Data(data);
    setCurrentStep(3);
    setError(null);
  };

  const handleCompleteSetup = () => {
    if (!step1Data) return;
    setError(null);
    setupMutation.mutate({
      adminUsername: step1Data.adminUsername,
      adminEmail: step1Data.adminEmail,
      adminPassword: step1Data.adminPassword,
      appName: step2Data?.appName || undefined,
      appUrl: step2Data?.appUrl || undefined,
      appFromEmail: step2Data?.appFromEmail || undefined,
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <Heart className="w-12 h-12 text-blue-600 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-900">{APP_NAME} Setup</h1>
          <p className="text-slate-600 mt-1">Configure your application in a few simple steps</p>
        </div>

        <div className="flex items-center justify-center mb-6 gap-2">
          {[1, 2, 3].map((step) => (
            <div key={step} className="flex items-center">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                  step < currentStep
                    ? "bg-green-500 text-white"
                    : step === currentStep
                    ? "bg-blue-600 text-white"
                    : "bg-slate-200 text-slate-500"
                }`}
              >
                {step < currentStep ? <Check className="w-4 h-4" /> : step}
              </div>
              {step < 3 && (
                <div
                  className={`w-12 h-0.5 mx-1 ${
                    step < currentStep ? "bg-green-500" : "bg-slate-200"
                  }`}
                />
              )}
            </div>
          ))}
        </div>
        <p className="text-center text-sm text-slate-500 mb-6">Step {currentStep} of 3</p>

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {success && (
          <Alert className="mb-4 border-green-200 bg-green-50">
            <Check className="h-4 w-4 text-green-600" />
            <AlertDescription className="text-green-800">
              Setup completed successfully! Redirecting to login...
            </AlertDescription>
          </Alert>
        )}

        {currentStep === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Admin Account</CardTitle>
              <CardDescription>Create the first administrator account</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={step1Form.handleSubmit(handleStep1Submit)} className="space-y-4">
                <div>
                  <Label htmlFor="adminUsername">Username</Label>
                  <Input
                    id="adminUsername"
                    placeholder="admin"
                    {...step1Form.register("adminUsername")}
                    className="mt-1"
                  />
                  {step1Form.formState.errors.adminUsername && (
                    <p className="text-sm text-destructive mt-1">
                      {step1Form.formState.errors.adminUsername.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="adminEmail">Email</Label>
                  <Input
                    id="adminEmail"
                    type="email"
                    placeholder="admin@example.com"
                    {...step1Form.register("adminEmail")}
                    className="mt-1"
                  />
                  {step1Form.formState.errors.adminEmail && (
                    <p className="text-sm text-destructive mt-1">
                      {step1Form.formState.errors.adminEmail.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="adminPassword">Password</Label>
                  <Input
                    id="adminPassword"
                    type="password"
                    placeholder="Minimum 8 characters"
                    {...step1Form.register("adminPassword")}
                    className="mt-1"
                  />
                  {step1Form.formState.errors.adminPassword && (
                    <p className="text-sm text-destructive mt-1">
                      {step1Form.formState.errors.adminPassword.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="confirmPassword">Confirm Password</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    placeholder="Re-enter your password"
                    {...step1Form.register("confirmPassword")}
                    className="mt-1"
                  />
                  {step1Form.formState.errors.confirmPassword && (
                    <p className="text-sm text-destructive mt-1">
                      {step1Form.formState.errors.confirmPassword.message}
                    </p>
                  )}
                </div>
                <Button type="submit" className="w-full">
                  Next <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {currentStep === 2 && (
          <Card>
            <CardHeader>
              <CardTitle>App Branding</CardTitle>
              <CardDescription>Customize your application (all fields optional)</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={step2Form.handleSubmit(handleStep2Submit)} className="space-y-4">
                <div>
                  <Label htmlFor="appName">Application Name</Label>
                  <Input
                    id="appName"
                    placeholder={APP_NAME}
                    {...step2Form.register("appName")}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="appUrl">Application URL</Label>
                  <Input
                    id="appUrl"
                    placeholder="https://your-app.example.com"
                    {...step2Form.register("appUrl")}
                    className="mt-1"
                  />
                  <p className="text-xs text-slate-500 mt-1">Auto-detected from your browser</p>
                </div>
                <div>
                  <Label htmlFor="appFromEmail">From Email Address</Label>
                  <Input
                    id="appFromEmail"
                    type="email"
                    placeholder="noreply@example.com"
                    {...step2Form.register("appFromEmail")}
                    className="mt-1"
                  />
                  {step2Form.formState.errors.appFromEmail && (
                    <p className="text-sm text-destructive mt-1">
                      {step2Form.formState.errors.appFromEmail.message}
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCurrentStep(1)}
                    className="flex-1"
                  >
                    <ArrowLeft className="w-4 h-4 mr-2" /> Back
                  </Button>
                  <Button type="submit" className="flex-1">
                    Next <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {currentStep === 3 && (
          <Card>
            <CardHeader>
              <CardTitle>Review & Complete</CardTitle>
              <CardDescription>Review your configuration before finishing setup</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border p-4 space-y-3">
                <h3 className="font-medium text-sm text-slate-500 uppercase tracking-wide">Admin Account</h3>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <span className="text-slate-500">Username:</span>
                  <span className="font-medium">{step1Data?.adminUsername}</span>
                  <span className="text-slate-500">Email:</span>
                  <span className="font-medium">{step1Data?.adminEmail}</span>
                  <span className="text-slate-500">Password:</span>
                  <span className="font-medium">••••••••</span>
                </div>
              </div>

              <div className="rounded-lg border p-4 space-y-3">
                <h3 className="font-medium text-sm text-slate-500 uppercase tracking-wide">App Branding</h3>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <span className="text-slate-500">App Name:</span>
                  <span className="font-medium">{step2Data?.appName || `${APP_NAME} (default)`}</span>
                  <span className="text-slate-500">App URL:</span>
                  <span className="font-medium truncate">{step2Data?.appUrl || "Auto-detected"}</span>
                  <span className="text-slate-500">From Email:</span>
                  <span className="font-medium">{step2Data?.appFromEmail || "Not set"}</span>
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCurrentStep(2)}
                  className="flex-1"
                  disabled={setupMutation.isPending}
                >
                  <ArrowLeft className="w-4 h-4 mr-2" /> Back
                </Button>
                <Button
                  onClick={handleCompleteSetup}
                  className="flex-1 bg-green-600 hover:bg-green-700"
                  disabled={setupMutation.isPending || success}
                >
                  {setupMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Setting up...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 mr-2" />
                      Complete Setup
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}