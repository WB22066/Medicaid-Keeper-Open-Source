import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Heart, Loader2, CheckCircle, XCircle } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useQueryClient } from "@tanstack/react-query";
import { clearAppState } from "@/lib/clearAppState";
import { APP_NAME } from "@/config/app-config";

export default function AuthMagic() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const verifyToken = async () => {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token');

      if (!token) {
        setStatus('error');
        setErrorMessage('No magic link token found.');
        return;
      }

      try {
        const response = await apiRequest('POST', '/api/magic-link/verify', { token });
        const data = await response.json();

        if (data.success) {
          setStatus('success');
          
          queryClient.clear();
          queryClient.invalidateQueries({ queryKey: ["/api/user"] });
          clearAppState();
          
          localStorage.setItem('dashboard-activity-view-mode', 'list');
          localStorage.setItem('dashboard-activity-current-month', new Date().toISOString());

          setTimeout(() => {
            if (data.user?.isAdmin) {
              window.location.href = "/admin";
            } else {
              window.location.href = "/dashboard";
            }
          }, 1500);
        } else {
          setStatus('error');
          setErrorMessage(data.message || 'Failed to verify magic link.');
        }
      } catch (error: any) {
        setStatus('error');
        setErrorMessage(error.message || 'Failed to verify magic link.');
      }
    };

    verifyToken();
  }, [queryClient]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex flex-col">
      <div className="bg-white shadow-lg py-3 px-4 flex-shrink-0">
        <div className="max-w-4xl mx-auto">
          <div className="text-center">
            <div className="flex items-center justify-center">
              <Heart className="w-8 h-8 text-blue-600 mr-3" />
              <span className="text-2xl font-bold text-slate-900">{APP_NAME}</span>
            </div>
            <p className="text-slate-600 text-xs mt-1">Protecting Your Healthcare Coverage</p>
          </div>
        </div>
      </div>

      <main className="flex-1 flex items-center justify-center p-8">
        <Card className="w-full max-w-md bg-white shadow-lg border border-slate-200">
          <CardHeader className="text-center pb-4 border-b border-slate-200">
            <div className="flex items-center justify-center mb-4">
              <Heart className="w-6 h-6 text-blue-600 mr-2" />
              <h1 className="text-xl font-semibold">Magic Link Login</h1>
            </div>
          </CardHeader>
          <CardContent className="p-6">
            {status === 'verifying' && (
              <div className="text-center py-8">
                <Loader2 className="w-12 h-12 text-purple-600 animate-spin mx-auto mb-4" />
                <p className="text-lg font-medium text-slate-900">Verifying your magic link...</p>
                <p className="text-sm text-slate-600 mt-2">Please wait while we log you in.</p>
              </div>
            )}

            {status === 'success' && (
              <div className="text-center py-8">
                <CheckCircle className="w-12 h-12 text-green-600 mx-auto mb-4" />
                <p className="text-lg font-medium text-slate-900">Login Successful!</p>
                <p className="text-sm text-slate-600 mt-2">Redirecting you to your dashboard...</p>
              </div>
            )}

            {status === 'error' && (
              <div className="text-center py-8">
                <XCircle className="w-12 h-12 text-red-600 mx-auto mb-4" />
                <p className="text-lg font-medium text-slate-900">Magic Link Failed</p>
                <p className="text-sm text-slate-600 mt-2">{errorMessage}</p>
                <Button 
                  onClick={() => setLocation('/login')}
                  className="mt-6"
                >
                  Back to Login
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
