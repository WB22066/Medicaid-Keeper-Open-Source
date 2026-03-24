import { useQuery } from "@tanstack/react-query";

interface ReportingHoursData {
  hours: number;
  reason: string;
}

/**
 * React hook to fetch and calculate the user's required reporting hours
 * 
 * This hook provides:
 * - Current required hours based on user status and exemptions
 * - Explanation of why they have this requirement
 * - Loading and error states
 * 
 * Rules applied:
 * - Minor (under 19): 0 hours
 * - Active exemption: 0 hours  
 * - Student: 40 hours
 * - Adult (default): 80 hours
 */
export function useReportingHours() {
  const { data, isLoading, error, refetch } = useQuery<ReportingHoursData>({
    queryKey: ["/api/user/reporting-hours"],
    retry: false,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  return {
    hours: data?.hours,
    reason: data?.reason,
    isLoading,
    error,
    refetch,
    // Helper for displaying user-friendly messages
    getDisplayMessage: () => {
      if (isLoading) return "Calculating your reporting requirements...";
      if (error) return "Unable to calculate reporting hours at this time.";
      if (!data) return "Loading reporting requirements...";
      
      if (data.hours === 0) {
        return `You are not required to report activity hours. ${data.reason}.`;
      }
      
      return `You need to report ${data.hours} hours of qualifying activities per month. ${data.reason}.`;
    }
  };
}