import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft, TrendingUp } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { ExemptionsAnalyticsCard } from "@/components/analytics/ExemptionsAnalyticsCard";
import { RedeterminationAnalyticsCard } from "@/components/analytics/RedeterminationAnalyticsCard";

export default function CMAnalytics() {
  const { user } = useAuth();
  const userState = user?.assignedState || user?.medicaidState || "Unknown";

  if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'case_worker' && !user.isAdmin)) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6">
            <p className="text-center text-gray-600 dark:text-gray-400">
              Access denied. This page is only available to case managers and state administrators.
            </p>
            <div className="mt-4 text-center">
              <Link href="/dashboard">
                <Button variant="outline">Return to Dashboard</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/state-dashboard">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Dashboard
              </Button>
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="h-6 w-6 text-blue-600" />
                Case Manager Analytics
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">{userState}</p>
            </div>
          </div>
        </div>

        <ExemptionsAnalyticsCard userState={userState} defaultOpen={true} />
        
        <RedeterminationAnalyticsCard userState={userState} defaultOpen={true} />
      </div>
    </div>
  );
}
