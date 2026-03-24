import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Loader2, Database, AlertTriangle, Shield, ChevronDown, ChevronUp } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface AlertsManagementCardProps {
  user: any;
}

export function AlertsManagementCard({ user }: AlertsManagementCardProps) {
  const { toast } = useToast();
  
  // Collapsible state
  const [isCollapsed, setIsCollapsed] = useState(true);
  
  // Alert recalculation state
  const [alertRecalcProgress, setAlertRecalcProgress] = useState<string>("");
  const [monthsBack, setMonthsBack] = useState<number>(3);

  // Recalculate all alerts mutation
  const recalculateAlertsMutation = useMutation({
    mutationFn: async (monthsBackValue: number) => {
      setAlertRecalcProgress(`Recalculating alerts for the last ${monthsBackValue} month${monthsBackValue > 1 ? 's' : ''}...`);
      const response = await apiRequest("POST", "/api/admin/recalculate-all-alerts", { monthsBack: monthsBackValue });
      return response.json();
    },
    onSuccess: (data) => {
      setAlertRecalcProgress("");
      toast({
        title: "Success",
        description: `Alert recalculation complete. ${data.totalAlerts || 0} alerts processed.`,
      });
    },
    onError: (error: any) => {
      setAlertRecalcProgress("");
      toast({
        title: "Error",
        description: error.message || "Failed to recalculate alerts",
        variant: "destructive",
      });
    },
  });

  return (
    <Card className="h-fit">
      <CardHeader 
        className="cursor-pointer hover:bg-muted/50 transition-colors border-b select-none"
        onClick={() => setIsCollapsed(!isCollapsed)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5" />
              <CardTitle className="text-lg">Alert Management</CardTitle>
            </div>
            <div className="flex items-center gap-1 text-muted-foreground">
              <span className="text-xs">Click to {isCollapsed ? 'expand' : 'collapse'}</span>
              {isCollapsed ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </div>
          </div>
          <div className="text-right">
            <CardDescription className="text-sm">
              Configure alert rules and recalculate fraud detection alerts
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      {!isCollapsed && (
      <CardContent className="pt-6">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Configure Alert Rules Button */}
          <Link href="/admin/alert-rules" className="flex-1">
            <Button
              className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
              data-testid="button-alert-rules"
            >
              <Shield className="w-5 h-5 mr-2" />
              Configure Alert Rules
            </Button>
          </Link>

          {/* Recalculate All Alerts Button */}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white h-12"
                disabled={recalculateAlertsMutation.isPending || !!alertRecalcProgress}
                data-testid="button-recalculate-alerts"
              >
                {alertRecalcProgress ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {alertRecalcProgress}
                  </>
                ) : (
                  <>
                    <Database className="w-4 h-4 mr-2" />
                    Recalculate All Alerts
                  </>
                )}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-orange-500" />
                  Recalculate All Alerts?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  This will regenerate <strong>all alerts for all enrollees in your state</strong> using the current alert detection rules.
                  <br /><br />
                  <strong>Use this when:</strong>
                  <ul className="list-disc ml-4 mt-2 space-y-1">
                    <li>Alert detection rules have been updated</li>
                    <li>You need to apply new alert thresholds retroactively</li>
                    <li>Alert data needs to be refreshed after system changes</li>
                  </ul>
                </AlertDialogDescription>
              </AlertDialogHeader>
              
              <div className="py-4">
                <Label htmlFor="months-back" className="text-sm font-medium">
                  How many months back to recalculate?
                </Label>
                <Select 
                  value={monthsBack.toString()} 
                  onValueChange={(value) => setMonthsBack(parseInt(value))}
                >
                  <SelectTrigger id="months-back" className="w-full mt-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Current month only</SelectItem>
                    <SelectItem value="3">Last 3 months</SelectItem>
                    <SelectItem value="6">Last 6 months</SelectItem>
                    <SelectItem value={(() => {
                      const now = new Date();
                      return (now.getMonth() + 1).toString();
                    })()}>This Year (YTD)</SelectItem>
                    <SelectItem value="12">Last 12 months (1 year)</SelectItem>
                    <SelectItem value="24">Last 24 months (2 years)</SelectItem>
                    <SelectItem value="36">Last 36 months (3 years)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-2">
                  This process may take several minutes depending on the data volume.
                </p>
              </div>
              
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => recalculateAlertsMutation.mutate(monthsBack)}
                  className="bg-blue-600 text-white hover:bg-blue-700"
                >
                  Recalculate Alerts
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardContent>
      )}
    </Card>
  );
}
