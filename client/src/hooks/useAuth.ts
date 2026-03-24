import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { UserWithEnrolleeData } from "@shared/schema";
import { clearAppState } from "@/lib/clearAppState";
import { useState, useCallback } from "react";

export function useAuth() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const { data: user, isLoading, error } = useQuery<UserWithEnrolleeData>({
    queryKey: ["/api/user"],
    queryFn: async () => {
      const res = await fetch("/api/user", {
        credentials: "include",
      });
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(`${res.status}: ${res.statusText}`);
      }
      return await res.json();
    },
    retry: false,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  const logout = useCallback(() => {
    // Set logging out state immediately to show loading overlay
    setIsLoggingOut(true);
    
    // Clear app state first
    clearAppState();
    
    // Navigate to logout endpoint - this triggers full page navigation
    // The backend handles the redirect to login page after destroying the session.
    window.location.href = "/api/logout";
  }, []);

  return {
    user,
    isLoading,
    isAuthenticated: !!user && !error,
    logout,
    isLoggingOut,
  };
}