import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { SkipLink } from "@/components/ui/skip-link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { loginSchema, type LoginUser } from "@shared/schema";
import { Heart, Eye, EyeOff, Mail, Wand2, Loader2, Phone } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSEO, seoConfigs } from "@/hooks/useSEO";
import { clearAppState } from "@/lib/clearAppState";
import { APP_NAME } from "@/config/app-config";

export default function Login() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const { t } = useLanguage();
  const { data: appInfo } = useQuery<{ name: string; contactEmail: string; activityEmail: string }>({
    queryKey: ["/api/app-info"],
    staleTime: 10 * 60 * 1000,
  });
  
  usePageTitle("Login");
  useSEO(seoConfigs.login);
  const [verificationState, setVerificationState] = useState({
    showResendSection: false,
    email: "",
    isResending: false,
    resendMessage: ""
  });

  const [magicLinkState, setMagicLinkState] = useState({
    showForm: false,
    email: "",
    isSending: false,
    sent: false,
    message: "",
    method: "" as "" | "sms" | "email",
    code: "",
    isVerifying: false,
  });

  const form = useForm<LoginUser>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });

  const loginMutation = useMutation({
    mutationFn: async (data: LoginUser) => {
      const response = await apiRequest("POST", "/api/login", data);
      return response.json();
    },
    onSuccess: async (data) => {
      // Clear ALL cached queries to prevent stale data from previous sessions
      queryClient.clear();
      
      // Invalidate and refetch user data
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      
      // Clear all app state to prevent previous user's modals/state from showing
      clearAppState();
      
      // Set fresh defaults for new session
      localStorage.setItem('dashboard-activity-view-mode', 'list');
      localStorage.setItem('dashboard-activity-current-month', new Date().toISOString());
      
      toast({
        title: t("welcomeBack"),
        description: "You've been logged in successfully.",
      });
      
      // Check if user is admin and redirect accordingly
      try {
        const userResponse = await fetch("/api/user", { credentials: "include" });
        const userData = await userResponse.json();
        
        if (userData.isAdmin) {
          // Redirect admins to admin dashboard
          window.location.href = "/admin";
        } else {
          // Regular users go to enrollee dashboard
          window.location.href = "/dashboard";
        }
      } catch (error) {
        // Fallback to enrollee dashboard if there's an error
        window.location.href = "/dashboard";
      }
    },
    onError: (error: any) => {
      // Check if it's an email verification error
      if (error.message.includes("email address has not been verified") || error.emailNotVerified) {
        // Only show resend section if we have a valid email from the error response
        if (error.email) {
          setVerificationState({
            showResendSection: true,
            email: error.email,
            isResending: false,
            resendMessage: ""
          });
          // Don't show red error toast for verification errors
          return;
        }
      }
      
      toast({
        title: t("loginFailed"),
        description: error.message || t("invalidCredentials"),
        variant: "destructive",
      });
    },
  });

  const resendVerificationMutation = useMutation({
    mutationFn: async (email: string) => {
      const response = await apiRequest("POST", "/api/resend-verification", { email });
      return response.json();
    },
    onSuccess: (data) => {
      setVerificationState(prev => ({
        ...prev,
        isResending: false,
        resendMessage: data.message || "Verification email sent successfully!"
      }));
      toast({
        title: "Verification email sent",
        description: "Please check your inbox for the verification link.",
      });
    },
    onError: (error: any) => {
      setVerificationState(prev => ({
        ...prev,
        isResending: false,
        resendMessage: `Error: ${error.message}`
      }));
      toast({
        title: "Failed to send verification email",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleResendVerification = () => {
    if (!verificationState.email) {
      setVerificationState(prev => ({ 
        ...prev, 
        resendMessage: "Error: No email address available for verification" 
      }));
      return;
    }
    setVerificationState(prev => ({ ...prev, isResending: true, resendMessage: "" }));
    resendVerificationMutation.mutate(verificationState.email);
  };

  const handleMagicLinkRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!magicLinkState.email) {
      toast({
        title: "Email or phone required",
        description: "Please enter your email address or phone number.",
        variant: "destructive",
      });
      return;
    }
    
    setMagicLinkState(prev => ({ ...prev, isSending: true }));
    
    try {
      const response = await apiRequest("POST", "/api/magic-link/request", { 
        email: magicLinkState.email 
      });
      const data = await response.json();
      const method = data.method || 'email';
      
      setMagicLinkState(prev => ({ 
        ...prev, 
        isSending: false, 
        sent: true,
        method,
        message: method === 'sms' 
          ? "Enter the 6-digit code sent to your phone."
          : "Check your email for the login link!"
      }));
      
      toast({
        title: method === 'sms' ? "Login code sent!" : "Magic link sent!",
        description: method === 'sms' 
          ? "Check your text messages for the login code." 
          : "Check your email for the login link.",
      });
    } catch (error: any) {
      setMagicLinkState(prev => ({ 
        ...prev, 
        isSending: false, 
        message: error.message || "Failed to send login link"
      }));
      
      toast({
        title: "Failed to send login link",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleCodeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!magicLinkState.code || magicLinkState.code.length !== 6) {
      toast({
        title: "Invalid code",
        description: "Please enter the 6-digit code from your text message.",
        variant: "destructive",
      });
      return;
    }

    setMagicLinkState(prev => ({ ...prev, isVerifying: true }));

    try {
      const response = await apiRequest("POST", "/api/magic-link/verify", { 
        token: magicLinkState.code 
      });
      const data = await response.json();
      
      if (data.success) {
        queryClient.clear();
        queryClient.invalidateQueries({ queryKey: ["/api/user"] });
        clearAppState();
        localStorage.setItem('dashboard-activity-view-mode', 'list');
        localStorage.setItem('dashboard-activity-current-month', new Date().toISOString());
        
        toast({
          title: t("welcomeBack"),
          description: "You've been logged in successfully.",
        });

        try {
          const userResponse = await fetch("/api/user", { credentials: "include" });
          const userData = await userResponse.json();
          if (userData.isAdmin) {
            window.location.href = "/admin";
          } else {
            window.location.href = "/dashboard";
          }
        } catch {
          window.location.href = "/dashboard";
        }
      }
    } catch (error: any) {
      setMagicLinkState(prev => ({ ...prev, isVerifying: false }));
      toast({
        title: "Invalid code",
        description: error.message || "The code is invalid or expired. Please try again.",
        variant: "destructive",
      });
    }
  };

  const onSubmit = (data: LoginUser) => {
    setVerificationState({ showResendSection: false, email: "", isResending: false, resendMessage: "" });
    loginMutation.mutate(data);
  };

  return (
    <>
      <SkipLink href="#main-content">
        Skip to main content
      </SkipLink>
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex flex-col">
        {/* Brand Banner */}
        <div className="bg-white shadow-lg py-3 px-4 flex-shrink-0">
        <div className="max-w-4xl mx-auto relative">
          
          {/* Centered brand */}
          <div className="text-center">
            <div className="flex items-center justify-center">
              <Heart className="w-8 h-8 text-blue-600 mr-3" />
              <span className="text-2xl font-bold text-slate-900">{APP_NAME}</span>
            </div>
            <p className="text-slate-600 text-xs mt-1">Protecting Your Healthcare Coverage</p>
          </div>
        </div>
      </div>

        {/* Main Content Area - Login Form */}
        <div className="flex-1 flex">
        {/* Left Side - Hero Content */}
        <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-blue-600 to-blue-800 text-white p-12 items-center">
          <div className="max-w-md">
            <div className="mb-8">
              <div className="text-4xl font-bold mb-4">Don't Risk Losing Coverage</div>
              <p className="text-xl text-blue-100 leading-relaxed">
                Under new federal guidelines, as of December 31, 2026 states will require proof of work or qualifying activities to maintain Medicaid eligibility.
              </p>
            </div>
            
            <div className="bg-white/10 rounded-lg p-6 mb-8">
              <p className="text-lg font-semibold text-yellow-200 mb-4">
                Missing a deadline or a report could mean losing your coverage.
              </p>
              <p className="text-blue-100">
                We're here to make sure that doesn't happen.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex items-start space-x-3">
                <span className="flex-shrink-0 mt-1.5">
                  <span className="h-2 w-2 rounded-full bg-blue-300 block" aria-hidden="true" />
                </span>
                <div>
                  <div className="font-semibold">Log Your Activities</div>
                  <p className="text-blue-100 text-sm leading-relaxed">Use our simple tracker via Web or Texts to log job searches, employment, training, or volunteer hours.</p>
                </div>
              </div>
              
              <div className="flex items-start space-x-3">
                <span className="flex-shrink-0 mt-1.5">
                  <span className="h-2 w-2 rounded-full bg-blue-300 block" aria-hidden="true" />
                </span>
                <div>
                  <div className="font-semibold">Generate Reports</div>
                  <p className="text-blue-100 text-sm leading-relaxed">Instantly download or submit reports to your state agency when needed.</p>
                </div>
              </div>
              
              <div className="flex items-start space-x-3">
                <span className="flex-shrink-0 mt-1.5">
                  <span className="h-2 w-2 rounded-full bg-blue-300 block" aria-hidden="true" />
                </span>
                <div>
                  <div className="font-semibold">Stay Informed</div>
                  <p className="text-blue-100 text-sm leading-relaxed">We'll alert you if your state's rules change — and help you stay covered.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side - Login Form */}
        <main id="main-content" className="w-full lg:w-1/2 flex items-center justify-center p-8">
          <div className="w-full max-w-md">
            {/* Language Switcher */}
            <div className="flex justify-end mb-4">
              <LanguageSwitcher />
            </div>

            {/* Mobile Hero Text */}
            <div className="lg:hidden mb-8 text-center">
              <div className="text-2xl font-bold text-slate-900 mb-2">Protect Your Coverage</div>
              <p className="text-slate-600">Secure login for Medicaid recipients</p>
            </div>

            {/* Test Environment Warning */}
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 mb-6">
              <p className="text-sm font-medium text-yellow-800 text-center">
                ⚠️ This is a test version, not production
              </p>
            </div>

            <Card className="bg-white shadow-lg border border-slate-200">
              <CardHeader className="text-center pb-4 border-b border-slate-200">
                <div className="flex items-center justify-center mb-4">
                  <Heart className="w-6 h-6 text-blue-600 mr-2" aria-hidden="true" />
                  <h1 className="text-xl font-semibold">{t("signInToAccount")}</h1>
                </div>
              </CardHeader>
              <CardContent className="p-6">
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <div>
                    <Label htmlFor="username" className="block text-sm font-medium text-slate-700 mb-2">Username, Email, or Phone</Label>
                    <Input
                      id="username"
                      type="text"
                      placeholder="Enter username, email, or phone number"
                      {...form.register("username")}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      autoComplete="username"
                      required
                      aria-required="true"
                      aria-describedby={form.formState.errors.username ? "username-error" : undefined}
                      aria-invalid={form.formState.errors.username ? "true" : "false"}
                    />
                    {form.formState.errors.username && (
                      <p id="username-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.username.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-2">{t("password")}</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        placeholder={t("enterPassword")}
                        {...form.register("password")}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent pr-10"
                        autoComplete="current-password"
                        required
                        aria-required="true"
                        aria-describedby={form.formState.errors.password ? "password-error" : undefined}
                        aria-invalid={form.formState.errors.password ? "true" : "false"}
                      />
                      <button
                        type="button"
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        title={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      </button>
                    </div>
                    {form.formState.errors.password && (
                      <p id="password-error" className="text-sm text-destructive mt-1" role="alert">
                        {form.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    className="w-full bg-gradient-to-r from-blue-600 to-blue-800 text-white py-2 px-4 rounded-md font-semibold hover:opacity-90 transition-opacity"
                    disabled={loginMutation.isPending}
                  >
                    {loginMutation.isPending ? "..." : "Secure Login - Protect My Coverage"}
                  </Button>
                </form>

            {verificationState.showResendSection && (
              <Alert className="mt-4 border-orange-200 bg-orange-50">
                <Mail className="h-4 w-4" />
                <AlertDescription>
                  <div className="space-y-3">
                    <p className="font-medium text-orange-800">
                      Your email address needs to be verified before you can log in.
                    </p>
                    <p className="text-sm text-orange-700">
                      Didn't receive the verification email? Click below to resend it.
                    </p>
                    <div className="flex gap-2 items-center">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleResendVerification}
                        disabled={verificationState.isResending}
                        className="text-orange-600 border-orange-300 hover:bg-orange-100"
                      >
                        {verificationState.isResending ? "Sending..." : "Resend Verification Email"}
                      </Button>
                    </div>
                    {verificationState.resendMessage && (
                      <p className="text-sm text-orange-700 mt-2">
                        {verificationState.resendMessage}
                      </p>
                    )}
                  </div>
                </AlertDescription>
              </Alert>
            )}

                <div className="mt-4 text-center">
                  <Link href="/forgot-password" className="text-sm text-primary hover:underline">
                    Forgot your password?
                  </Link>
                </div>

                {/* Magic Link / Login Code Section */}
                <div className="mt-6 pt-6 border-t border-slate-200">
                  {!magicLinkState.showForm && !magicLinkState.sent ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full flex items-center justify-center gap-2 border-purple-200 text-purple-700 hover:bg-purple-50"
                      onClick={() => setMagicLinkState(prev => ({ ...prev, showForm: true }))}
                    >
                      <Wand2 className="w-4 h-4" />
                      Login without Password
                    </Button>
                  ) : magicLinkState.sent && magicLinkState.method === 'sms' ? (
                    <form onSubmit={handleCodeVerify} className="space-y-3">
                      <Alert className="border-blue-200 bg-blue-50">
                        <Phone className="h-4 w-4 text-blue-600" />
                        <AlertDescription>
                          <p className="font-medium text-blue-800">Login code and link sent!</p>
                          <p className="text-sm text-blue-700 mt-1">
                            Tap the link in your text message to log in instantly, or enter the 6-digit code below.
                          </p>
                        </AlertDescription>
                      </Alert>
                      <Input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        placeholder="Enter 6-digit code"
                        value={magicLinkState.code}
                        onChange={(e) => setMagicLinkState(prev => ({ ...prev, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                        className="w-full text-center text-2xl tracking-widest font-mono"
                        autoFocus
                        autoComplete="one-time-code"
                      />
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          disabled={magicLinkState.isVerifying || magicLinkState.code.length !== 6}
                          className="flex-1 bg-blue-600 hover:bg-blue-700"
                        >
                          {magicLinkState.isVerifying ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Verifying...
                            </>
                          ) : (
                            "Verify Code"
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setMagicLinkState({ showForm: false, email: "", isSending: false, sent: false, message: "", method: "", code: "", isVerifying: false })}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : magicLinkState.sent ? (
                    <Alert className="border-green-200 bg-green-50">
                      <Mail className="h-4 w-4 text-green-600" />
                      <AlertDescription>
                        <p className="font-medium text-green-800">Magic link sent!</p>
                        <p className="text-sm text-green-700 mt-1">
                          Check your email and click the link to log in. The link expires in 15 minutes.
                        </p>
                        <Button
                          type="button"
                          variant="link"
                          className="text-green-700 p-0 h-auto mt-2"
                          onClick={() => setMagicLinkState({ showForm: false, email: "", isSending: false, sent: false, message: "", method: "", code: "", isVerifying: false })}
                        >
                          Send another link
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <form onSubmit={handleMagicLinkRequest} className="space-y-3">
                      <div className="flex items-center gap-2 text-purple-700 mb-2">
                        <Wand2 className="w-4 h-4" />
                        <span className="text-sm font-medium">Login without Password</span>
                      </div>
                      <Input
                        type="text"
                        placeholder="Enter email or phone number"
                        value={magicLinkState.email}
                        onChange={(e) => setMagicLinkState(prev => ({ ...prev, email: e.target.value }))}
                        className="w-full"
                        autoComplete="email tel"
                      />
                      <p className="text-xs text-slate-500">
                        We'll send a login link to your email, or a login code to your phone.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          disabled={magicLinkState.isSending}
                          className="flex-1 bg-purple-600 hover:bg-purple-700"
                        >
                          {magicLinkState.isSending ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Sending...
                            </>
                          ) : (
                            "Send Login Link / Code"
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setMagicLinkState({ showForm: false, email: "", isSending: false, sent: false, message: "", method: "", code: "", isVerifying: false })}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </div>

                <div className="mt-6 text-center">
                  <p className="text-sm text-slate-600">
                    {t("dontHaveAccount")}{" "}
                    <Link href="/register" className="text-primary hover:underline font-medium">
                      {t("createAccount")}
                    </Link>
                  </p>
                </div>

                {/* Contact Info */}
                <div className="mt-6 text-center">
                  <p className="text-xs text-slate-500">
                    {appInfo?.contactEmail ? <>Questions? Email <a href={`mailto:${appInfo.contactEmail}`} className="text-blue-600">{appInfo.contactEmail}</a></> : null}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
        </div>
      </div>
    </>
  );
}