import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Upload, Users, FileText, Clock, CheckCircle2, AlertCircle, Download, Loader2, Play, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/useAuth";

export default function BatchUpdates() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [enablePolling, setEnablePolling] = useState(true);
  
  // Stop polling after 15 seconds
  useEffect(() => {
    const timer = setTimeout(() => {
      setEnablePolling(false);
    }, 15000);
    
    return () => clearTimeout(timer);
  }, []);
  
  // Fetch recent batch jobs with auto-refresh
  const { data: batchJobs, isLoading: jobsLoading, refetch: refetchJobs } = useQuery<any[]>({
    queryKey: ['/api/batch-import/jobs'],
    queryFn: async () => {
      const response = await fetch('/api/batch-import/jobs', { credentials: 'include' });
      if (!response.ok) return [];
      return response.json();
    },
    refetchInterval: (data) => {
      // Poll every 2 seconds for the first 15 seconds, or if there are active jobs
      if (enablePolling) return 2000;
      
      const hasActiveJobs = Array.isArray(data) && data.some((job: any) => 
        job.status === 'queued' || job.status === 'processing'
      );
      
      return hasActiveJobs ? 2000 : false;
    },
  });
  
  // Process jobs now mutation
  const processNowMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/batch-import/process-now', {
        method: 'POST',
        credentials: 'include',
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to trigger processing');
      }
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Processing started",
        description: "Batch jobs are being processed. This page will refresh automatically.",
        duration: 3000,
      });
      // Refetch jobs after a short delay to show updated status
      setTimeout(() => {
        refetchJobs();
      }, 2000);
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to start processing",
        description: error.message,
        variant: "destructive",
      });
    },
  });
  
  // Delete job mutation
  const deleteJobMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const response = await fetch(`/api/batch-import/jobs/${jobId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to delete job');
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/batch-import/jobs'] });
      toast({
        title: "Job deleted",
        description: "The batch import job has been removed.",
        duration: 3000,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to delete job",
        description: error.message,
        variant: "destructive",
      });
    },
  });
  const importTypes = [
    {
      id: "activities",
      title: "Activity Import",
      icon: <Upload className="w-8 h-8 text-primary" />,
      href: "/batch-updates/activities",
      available: true,
    },
    {
      id: "enrollees",
      title: "Enrollee Import",
      icon: <Users className="w-8 h-8 text-primary" />,
      href: "/batch-updates/enrollees",
      available: true,
    },
    {
      id: "exemptions",
      title: "Exemption Import",
      icon: <FileText className="w-8 h-8 text-primary" />,
      href: "/batch-updates/exemptions",
      available: true,
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        {/* Header */}
        <div className="mb-8">
          <Link href={(user as any)?.userRole === 'admin' ? '/admin' : '/state-dashboard'}>
            <Button
              variant="ghost"
              size="sm"
              className="mb-4 -ml-2"
              data-testid="button-back-to-dashboard"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Dashboard
            </Button>
          </Link>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Batch Updates</h1>
              <p className="text-muted-foreground mt-2">
                Select a batch import type to get started. Import data for multiple enrollees at once.
              </p>
            </div>
            {batchJobs && batchJobs.some(job => job.status === 'queued') && (
              <Button
                onClick={() => processNowMutation.mutate()}
                disabled={processNowMutation.isPending}
                variant="default"
                className="flex items-center gap-2"
                data-testid="button-process-now"
              >
                {processNowMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    Process Import Jobs Now
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        {/* Import Type Cards */}
        <div className="space-y-3 max-w-2xl">
          {importTypes.map((type) => (
            <Card
              key={type.id}
              className={`relative transition-all ${
                type.available
                  ? "hover:shadow-md hover:border-primary"
                  : "opacity-60"
              }`}
            >
              {'comingSoon' in type && type.comingSoon ? (
                <div className="absolute top-3 right-3">
                  <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-700/10">
                    Coming Soon
                  </span>
                </div>
              ) : null}
              <CardContent className="py-4">
                <div className="flex items-center gap-4">
                  <div className="flex-shrink-0">
                    {type.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-lg font-semibold">{type.title}</h3>
                  </div>
                  {type.available ? (
                    <Link href={type.href}>
                      <Button
                        size="sm"
                        data-testid={`button-${type.id}-import`}
                      >
                        Start Import
                      </Button>
                    </Link>
                  ) : (
                    <Button size="sm" disabled data-testid={`button-${type.id}-import`}>
                      Coming Soon
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Recent Import Jobs */}
        <Card className="mt-8">
          <CardHeader>
            <CardTitle className="text-lg">Recent Import Jobs</CardTitle>
            <CardDescription>View status and results of your recent batch imports</CardDescription>
          </CardHeader>
          <CardContent>
            {jobsLoading ? (
              <div className="text-center py-8">
                <Loader2 className="w-8 h-8 mx-auto mb-2 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Loading job history...</p>
              </div>
            ) : !batchJobs || batchJobs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>No import jobs yet. Start your first import above.</p>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-2">
                <Table>
                  <caption className="sr-only">Recent batch import jobs with status and results</caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col" className="w-[100px]">Status</TableHead>
                      <TableHead scope="col" className="w-[90px]">Type</TableHead>
                      <TableHead scope="col" className="min-w-[140px]">File Name</TableHead>
                      <TableHead scope="col" className="w-[85px]">Created</TableHead>
                      <TableHead scope="col" className="w-[70px] text-center">Results</TableHead>
                      <TableHead scope="col" className="w-[130px]">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batchJobs.map((job: any) => (
                      <TableRow key={job.id}>
                        <TableCell className="py-2">
                          {job.status === 'queued' && (
                            <Badge variant="secondary" className="flex items-center gap-1 w-fit text-xs px-2 py-0.5">
                              <Clock className="w-3 h-3" />
                              Queued
                            </Badge>
                          )}
                          {job.status === 'processing' && (
                            <Badge variant="secondary" className="flex items-center gap-1 w-fit bg-blue-100 text-blue-800 text-xs px-2 py-0.5">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Processing
                            </Badge>
                          )}
                          {job.status === 'completed' && (
                            <Badge variant="secondary" className="flex items-center gap-1 w-fit bg-green-100 text-green-800 text-xs px-2 py-0.5">
                              <CheckCircle2 className="w-3 h-3" />
                              Done
                            </Badge>
                          )}
                          {job.status === 'failed' && (
                            <Badge variant="destructive" className="flex items-center gap-1 w-fit text-xs px-2 py-0.5">
                              <AlertCircle className="w-3 h-3" />
                              Failed
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="capitalize text-sm py-2">{job.importType}</TableCell>
                        <TableCell className="max-w-[180px] truncate text-sm py-2" title={job.fileName}>{job.fileName}</TableCell>
                        <TableCell className="text-xs text-muted-foreground py-2">
                          {new Date(job.createdAt).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })}
                        </TableCell>
                        <TableCell className="text-center py-2">
                          {job.status === 'completed' && (
                            <div className="text-xs">
                              <span className="font-medium text-green-700">{job.successCount}</span>
                              {job.errorCount > 0 && (
                                <>
                                  {' / '}
                                  <span className="text-red-600">{job.errorCount}</span>
                                </>
                              )}
                            </div>
                          )}
                          {job.status === 'failed' && (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                          {(job.status === 'queued' || job.status === 'processing') && (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="py-2">
                          <div className="flex gap-1.5">
                            <Link href={`/batch-updates/jobs/${job.id}`}>
                              <Button variant="outline" size="sm" className="h-8 px-2 text-xs" data-testid={`button-view-job-${job.id}`}>
                                Details
                              </Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (confirm(`Delete import job for "${job.fileName}"?`)) {
                                  deleteJobMutation.mutate(job.id);
                                }
                              }}
                              disabled={deleteJobMutation.isPending}
                              data-testid={`button-delete-job-${job.id}`}
                            >
                              <Trash2 className="w-4 h-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
