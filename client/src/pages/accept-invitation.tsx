import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Link, useLocation, useRoute } from "wouter";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiRequest } from "@/lib/queryClient";
import { z } from "zod";
import { Heart, Eye, EyeOff, CheckCircle, Loader2 } from "lucide-react";
import { APP_NAME } from "@/config/app-config";

const acceptInvitationSchema = z.object({
  token: z.string(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

type AcceptInvitationForm = z.infer<typeof acceptInvitationSchema>;

export default function AcceptInvitation() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/accept-invitation/:token");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptComplete, setAcceptComplete] = useState(false);
  const [invitationInfo, setInvitationInfo] = useState<any>(null);
  const [validating, setValidating] = useState(true);
  
  usePageTitle("Accept Invitation");

  const token = params?.token || "";

  // Validate token on mount
  useEffect(() => {
    if (!token) {
      toast({
        title: "Invalid Invitation Link",
        description: "The invitation link is invalid or has expired.",
        variant: "destructive",
      });
      setTimeout(() => setLocation("/login"), 3000);
      return;
    }

    // Validate the token
    fetch(`/api/case-workers/validate-token/${token}`, {
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Invalid or expired invitation token');
        }
        return res.json();
      })
      .then((data) => {
        setInvitationInfo(data);
        setValidating(false);
      })
      .catch((error) => {
        toast({
          title: "Invalid Invitation",
          description: error.message || "The invitation link is invalid or has expired.",
          variant: "destructive",
        });
        setTimeout(() => setLocation("/login"), 3000);
      });
  }, [token, setLocation, toast]);

  const form = useForm<AcceptInvitationForm>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: {
      token: token,
      password: "",
      confirmPassword: "",
    },
  });

  const acceptInvitationMutation = useMutation({
    mutationFn: async (data: AcceptInvitationForm) => {
      const response = await apiRequest("POST", "/api/case-workers/accept-invitation", data);
      return response.json();
    },
    onSuccess: () => {
      setAcceptComplete(true);
      toast({
        title: "Account Setup Complete",
        description: "Your password has been set successfully. You can now log in.",
      });
      setTimeout(() => setLocation("/login"), 3000);
    },
    onError: (error: any) => {
      toast({
        title: "Setup Failed",
        description: error.message || "Failed to complete account setup. The link may have expired.",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: AcceptInvitationForm) => {
    acceptInvitationMutation.mutate(data);
  };

  if (validating) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary/5 to-secondary/5 flex items-center justify-center p-4">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
          <p className="text-gray-600">Validating invitation...</p>
        </div>
      </div>
    );
  }

  if (acceptComplete) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary/5 to-secondary/5 flex items-center justify-center p-4">
        <main id="main-content" tabIndex={-1} className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="flex items-center justify-center mb-4">
              <Heart className="text-primary text-3xl mr-2" />
              <span className="text-2xl font-bold text-gray-900">{APP_NAME}</span>
            </div>
          </div>

          <Card>
            <CardHeader className="text-center pb-4">
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
                  <CheckCircle className="w-8 h-8 text-green-600" />
                </div>
              </div>
              <h1 className="text-xl font-semibold">Account Setup Complete</h1>
            </CardHeader>
            <CardContent className="text-center">
              <p className="text-gray-600 mb-6">
                Your password has been set successfully. You can now sign in to your {APP_NAME} account.
              </p>
              
              <p className="text-sm text-gray-500 mb-4">
                You will be redirected to the login page automatically...
              </p>

              <Link href="/login">
                <Button className="w-full">
                  Continue to Login
                </Button>
              </Link>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 to-secondary/5 flex items-center justify-center p-4">
      <main id="main-content" tabIndex={-1} className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="flex items-center justify-center mb-4">
            <Heart className="text-primary text-3xl mr-2" />
            <span className="text-2xl font-bold text-gray-900">{APP_NAME}</span>
          </div>
        </div>

        <Card>
          <CardHeader className="text-center pb-4">
            <h1 className="text-xl font-semibold">Complete Your Account Setup</h1>
            {invitationInfo && (
              <p className="text-sm text-gray-600 mt-2">
                Welcome, {invitationInfo.firstName} {invitationInfo.lastName}!
              </p>
            )}
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="password">Create Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    {...form.register("password")}
                    placeholder="Enter your password"
                    className="pr-10"
                    data-testid="input-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {form.formState.errors.password && (
                  <p className="text-sm text-red-600">{form.formState.errors.password.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm Password</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    {...form.register("confirmPassword")}
                    placeholder="Confirm your password"
                    className="pr-10"
                    data-testid="input-confirm-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {form.formState.errors.confirmPassword && (
                  <p className="text-sm text-red-600">{form.formState.errors.confirmPassword.message}</p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={acceptInvitationMutation.isPending}
                data-testid="button-accept-invitation"
              >
                {acceptInvitationMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Setting up account...
                  </>
                ) : (
                  "Complete Setup"
                )}
              </Button>
            </form>

            <div className="mt-6 text-center text-sm text-gray-600">
              <p>
                Already have an account?{" "}
                <Link href="/login" className="text-primary hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
