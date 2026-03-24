import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { usePageTitle } from "@/hooks/usePageTitle";
import { CheckCircle, XCircle, Mail, Loader2 } from "lucide-react";

export default function VerifyEmail() {
  const [location, setLocation] = useLocation();
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");
  
  usePageTitle("Email Verification");

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get("token");

    if (!token) {
      setStatus("error");
      setMessage("No verification token provided. Please check your email for the correct verification link.");
      return;
    }

    const verifyEmail = async () => {
      try {
        const response = await fetch(`/api/verify-email?token=${encodeURIComponent(token)}`);
        const data = await response.json();

        if (response.ok && data.verified) {
          setStatus("success");
          setMessage(data.message);
          // Redirect to login after 3 seconds
          setTimeout(() => {
            setLocation("/login");
          }, 3000);
        } else {
          setStatus("error");
          setMessage(data.message || "Email verification failed");
        }
      } catch (error) {
        setStatus("error");
        setMessage("An error occurred during email verification. Please try again.");
      }
    };

    verifyEmail();
  }, [setLocation]);

  const handleGoToLogin = () => {
    setLocation("/login");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <main id="main-content" tabIndex={-1}>
        <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4">
            {status === "loading" && (
              <Loader2 className="h-12 w-12 text-blue-600 animate-spin" />
            )}
            {status === "success" && (
              <CheckCircle className="h-12 w-12 text-green-600" />
            )}
            {status === "error" && (
              <XCircle className="h-12 w-12 text-red-600" />
            )}
          </div>
          <CardTitle>
            <h1 className="text-2xl font-bold">
              {status === "loading" && "Verifying Email"}
              {status === "success" && "Email Verified!"}
              {status === "error" && "Verification Failed"}
            </h1>
          </CardTitle>
          <CardDescription>
            {status === "loading" && "Please wait while we verify your email address..."}
            {status === "success" && "Your email has been successfully verified"}
            {status === "error" && "There was a problem verifying your email"}
          </CardDescription>
        </CardHeader>
        
        <CardContent className="space-y-4">
          <Alert className={status === "success" ? "border-green-200 bg-green-50" : status === "error" ? "border-red-200 bg-red-50" : "border-blue-200 bg-blue-50"}>
            <AlertDescription className="text-sm">
              {message}
            </AlertDescription>
          </Alert>

          {status === "success" && (
            <div className="text-center space-y-3">
              <p className="text-sm text-gray-600">
                You can now log in to your account and start tracking your Medicaid compliance activities.
              </p>
              <p className="text-xs text-gray-500">
                Redirecting to login page in 3 seconds...
              </p>
            </div>
          )}

          {status === "error" && (
            <div className="text-center space-y-3">
              <p className="text-sm text-gray-600">
                Need help? Try requesting a new verification email from the login page.
              </p>
            </div>
          )}

          <div className="flex gap-2">
            <Button 
              onClick={handleGoToLogin}
              className="flex-1"
              variant={status === "success" ? "default" : "outline"}
            >
              <Mail className="h-4 w-4 mr-2" />
              Go to Login
            </Button>
          </div>
        </CardContent>
        </Card>
      </main>
    </div>
  );
}