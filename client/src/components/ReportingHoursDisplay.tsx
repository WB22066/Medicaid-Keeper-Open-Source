import { useReportingHours } from "@/hooks/useReportingHours";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock, Info } from "lucide-react";

interface ReportingHoursDisplayProps {
  showCard?: boolean;
  className?: string;
}

/**
 * Component to display user's calculated reporting hours requirements
 * 
 * Shows:
 * - Required hours per month
 * - Explanation of why they have this requirement
 * - Loading and error states
 */
export function ReportingHoursDisplay({ showCard = true, className = "" }: ReportingHoursDisplayProps) {
  const { hours, reason, isLoading, error, getDisplayMessage } = useReportingHours();

  const content = (
    <div className={`flex items-center gap-2 ${className}`}>
      <Clock className="h-4 w-4 text-muted-foreground" />
      <div className="flex items-center gap-2">
        {isLoading ? (
          <div className="animate-pulse">
            <div className="h-6 w-16 bg-gray-200 rounded"></div>
          </div>
        ) : error ? (
          <Badge variant="destructive">Error</Badge>
        ) : (
          <>
            <Badge variant={hours === 0 ? "secondary" : "default"} className="font-semibold">
              {hours} hours
            </Badge>
            {reason && (
              <span className="text-sm text-muted-foreground">
                ({reason})
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );

  if (!showCard) {
    return content;
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Info className="h-4 w-4" />
          Monthly Reporting Requirement
        </CardTitle>
        <CardDescription>
          Your required hours are calculated automatically based on your status and exemptions
        </CardDescription>
      </CardHeader>
      <CardContent>
        {content}
        <p className="text-sm text-muted-foreground mt-2">
          {getDisplayMessage()}
        </p>
      </CardContent>
    </Card>
  );
}