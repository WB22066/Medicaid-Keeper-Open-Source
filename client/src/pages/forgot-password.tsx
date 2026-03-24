import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import { apiRequest } from "@/lib/queryClient";
import { forgotPasswordSchema, type ForgotPassword } from "@shared/schema";
import { Heart, ArrowLeft, Mail, Phone, Loader2 } from "lucide-react";
import { APP_NAME } from "@/config/app-config";

export default function ForgotPassword() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [resetSent, setResetSent] = useState(false);
  const [resetMethod, setResetMethod] = useState<'email' | 'sms'>('email');
  const [smsCode, setSmsCode] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  
  usePageTitle("Forgot Password");

  const form = useForm<ForgotPassword>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  });

  const forgotPasswordMutation = useMutation({
    mutationFn: async (data: ForgotPassword) => {
      const response = await apiRequest("POST", "/api/forgot-password", data);
      return response.json();
    },
    onSuccess: (data) => {
      const method = data.method || 'email';
      setResetMethod(method);
      setResetSent(true);
      toast({
        title: method === 'sms' ? "Reset Code Sent" : "Reset Email Sent",
        description: method === 'sms' 
          ? "Check your text messages for the reset code."
          : "Check your email for password reset instructions.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to send reset request. Please try again.",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: ForgotPassword) => {
    forgotPasswordMutation.mutate(data);
  };

  const handleSmsCodeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (smsCode.length !== 6) return;

    if (newPassword.length < 6) {
      toast({
        title: "Password too short",
        description: "Password must be at least 6 characters.",
        variant: "destructive",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: "Passwords don't match",
        description: "Please make sure both passwords match.",
        variant: "destructive",
      });
      return;
    }

    setIsVerifying(true);
    try {
      const response = await apiRequest("POST", "/api/reset-password", {
        token: smsCode,
        newPassword,
        confirmPassword,
      });
      const data = await response.json();
      
      toast({
        title: "Password Reset",
        description: "Your password has been reset successfully. You can now log in.",
      });
      setLocation("/login");
    } catch (error: any) {
      setIsVerifying(false);
      toast({
        title: "Invalid code",
        description: error.message || "The code is invalid or expired. Please try again.",
        variant: "destructive",
      });
    }
  };

  if (resetSent && resetMethod === 'sms') {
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
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center">
                  <Phone className="w-8 h-8 text-blue-600" />
                </div>
              </div>
              <h1 className="text-xl font-semibold">Check Your Phone</h1>
              <p className="text-sm text-gray-600 mt-2">
                Enter the 6-digit code from your text message and set a new password.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSmsCodeVerify} className="space-y-4">
                <div>
                  <Label htmlFor="sms-code">Reset Code</Label>
                  <Input
                    id="sms-code"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="Enter 6-digit code"
                    value={smsCode}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setSmsCode(val);
                      if (val.length === 6) setShowNewPassword(true);
                    }}
                    className="mt-1 text-center text-2xl tracking-widest font-mono"
                    autoFocus
                    autoComplete="one-time-code"
                  />
                </div>

                {(showNewPassword || smsCode.length === 6) && (
                  <>
                    <div>
                      <Label htmlFor="new-password">New Password</Label>
                      <Input
                        id="new-password"
                        type="password"
                        placeholder="Enter new password (min. 6 characters)"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="mt-1"
                        autoComplete="new-password"
                      />
                    </div>
                    <div>
                      <Label htmlFor="confirm-password">Confirm Password</Label>
                      <Input
                        id="confirm-password"
                        type="password"
                        placeholder="Confirm new password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="mt-1"
                        autoComplete="new-password"
                      />
                    </div>
                  </>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={isVerifying || smsCode.length !== 6 || newPassword.length < 6}
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Resetting...
                    </>
                  ) : (
                    "Reset Password"
                  )}
                </Button>
              </form>

              <div className="mt-4 space-y-3">
                <Button
                  onClick={() => { setResetSent(false); setSmsCode(""); setNewPassword(""); setConfirmPassword(""); setShowNewPassword(false); }}
                  variant="outline"
                  className="w-full"
                >
                  Send Another Code
                </Button>
                
                <Link href="/login">
                  <Button variant="ghost" className="w-full">
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Back to Login
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  if (resetSent) {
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
                  <Mail className="w-8 h-8 text-green-600" />
                </div>
              </div>
              <h1 className="text-xl font-semibold">Check Your Email</h1>
            </CardHeader>
            <CardContent className="text-center">
              <p className="text-gray-600 mb-6">
                We've sent password reset instructions to your email address. 
                Please check your inbox and follow the link to reset your password.
              </p>
              
              <div className="space-y-3">
                <Button
                  onClick={() => setResetSent(false)}
                  variant="outline"
                  className="w-full"
                >
                  Send Another Email
                </Button>
                
                <Link href="/login">
                  <Button variant="ghost" className="w-full">
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Back to Login
                  </Button>
                </Link>
              </div>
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
          <p className="text-gray-600">Reset your password</p>
        </div>

        <Card>
          <CardHeader className="text-center pb-4">
            <h1 className="text-xl font-semibold">Forgot Password</h1>
            <p className="text-sm text-gray-600 mt-2">
              Enter your email address or phone number and we'll help you reset your password.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="email">Email or Phone Number</Label>
                <Input
                  id="email"
                  type="text"
                  placeholder="Enter email or phone number"
                  {...form.register("email")}
                  className="mt-1"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Email will receive a reset link. Phone will receive a 6-digit code via text.
                </p>
                {form.formState.errors.email && (
                  <p className="text-sm text-destructive mt-1">
                    {form.formState.errors.email.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={forgotPasswordMutation.isPending}
              >
                {forgotPasswordMutation.isPending ? "Sending..." : "Send Reset Instructions"}
              </Button>
            </form>

            <div className="mt-6 text-center">
              <Link href="/login" className="text-sm text-gray-600 hover:text-primary">
                <ArrowLeft className="w-4 h-4 inline mr-1" />
                Back to Login
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}