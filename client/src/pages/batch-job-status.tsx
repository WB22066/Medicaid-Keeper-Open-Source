import { useParams, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, CheckCircle2, Clock, AlertCircle, Download, Loader2 } from "lucide-react";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";

export default function BatchJobStatus() {
  const params = useParams<{ jobId: string }>();
  const [, navigate] = useLocation();
  const jobId = params?.jobId;
  const { toast } = useToast();

  // Poll job status every 3 seconds while processing
  const { data: job, isLoading } = useQuery<any>({
    queryKey: ['/api/batch-import/jobs', jobId],
    enabled: !!jobId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      // Stop polling when completed or failed
      if (status === 'completed' || status === 'failed') {
        return false;
      }
      // Poll every 3 seconds while queued or processing
      return 3000;
    },
  });

  if (isLoading || !job) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading job status...</p>
        </div>
      </div>
    );
  }

  const getStatusIcon = () => {
    switch (job.status) {
      case 'queued':
        return <Clock className="w-12 h-12 text-blue-500" />;
      case 'processing':
        return <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />;
      case 'completed':
        return <CheckCircle2 className="w-12 h-12 text-green-500" />;
      case 'failed':
        return <AlertCircle className="w-12 h-12 text-red-500" />;
      default:
        return <Clock className="w-12 h-12 text-gray-400" />;
    }
  };

  const getStatusMessage = () => {
    switch (job.status) {
      case 'queued':
        return {
          title: 'Waiting in Queue',
          description: 'Your import job is queued and will be processed shortly. You can click "Process Now" below to start processing immediately, or wait for the automatic scheduler.',
        };
      case 'processing':
        return {
          title: 'Processing Import',
          description: `Processing ${job.fileName}... This may take a few minutes depending on the file size.`,
        };
      case 'completed':
        return {
          title: 'Import Completed Successfully',
          description: `Your import of ${job.fileName} has been completed. Check the results below.`,
        };
      case 'failed':
        return {
          title: 'Import Failed',
          description: `Unfortunately, the import of ${job.fileName} has failed. Please check the error details below.`,
        };
      default:
        return { title: 'Unknown Status', description: '' };
    }
  };

  const handleDownload = async (s3Key: string, filename: string) => {
    try {
      const response = await fetch(`/api/attachments/${encodeURIComponent(s3Key)}/download`, {
        credentials: 'include',
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Download failed');
      }
      
      const data = await response.json();
      window.open(data.downloadUrl, '_blank');
    } catch (error) {
      console.error('Download error:', error);
      toast({
        title: "Download Failed",
        description: error instanceof Error ? error.message : "Failed to download file",
        variant: "destructive",
      });
    }
  };

  const statusInfo = getStatusMessage();

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <Link href="/batch-updates">
          <Button
            variant="ghost"
            size="sm"
            className="mb-4 -ml-2"
            data-testid="button-back-to-batch-updates"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Batch Updates
          </Button>
        </Link>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-4">
              {getStatusIcon()}
              <div>
                <CardTitle>{statusInfo.title}</CardTitle>
                <CardDescription>{statusInfo.description}</CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Job Details */}
            <div>
              <h3 className="text-sm font-semibold mb-2">Job Details</h3>
              <div className="bg-muted p-4 rounded-lg space-y-2">
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Import Type:</span>
                  <span className="text-sm font-medium capitalize">{job.importType}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">File Name:</span>
                  <span className="text-sm font-medium">{job.fileName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Created:</span>
                  <span className="text-sm font-medium">
                    {new Date(job.createdAt).toLocaleString()}
                  </span>
                </div>
                {job.completedAt && (
                  <div className="flex justify-between">
                    <span className="text-sm text-muted-foreground">Completed:</span>
                    <span className="text-sm font-medium">
                      {new Date(job.completedAt).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Results (if completed) */}
            {job.status === 'completed' && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Import Results</h3>
                <div className="bg-green-50 p-4 rounded-lg space-y-2">
                  <div className="flex justify-between">
                    <span className="text-sm text-green-900">Total Rows:</span>
                    <span className="text-sm font-medium text-green-900">{job.totalRows}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-green-900">Successful:</span>
                    <span className="text-sm font-medium text-green-900">{job.successCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-green-900">Errors:</span>
                    <span className="text-sm font-medium text-green-900">{job.errorCount}</span>
                  </div>
                </div>

                {/* Download Links */}
                <div className="mt-4 space-y-2">
                  {job.reportS3Key && (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => handleDownload(job.reportS3Key, `import-report-${job.fileName}`)}
                      data-testid="button-download-import-report"
                    >
                      <Download className="w-4 h-4 mr-2" />
                      Download Import Report
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Error Message (if failed) */}
            {job.status === 'failed' && job.errorMessage && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Error Details</h3>
                <div className="bg-red-50 p-4 rounded-lg">
                  <p className="text-sm text-red-900">{job.errorMessage}</p>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex gap-4">
              <Button
                variant="outline"
                onClick={() => navigate('/batch-updates')}
                data-testid="button-view-history"
                className="flex-1"
              >
                View Import History
              </Button>
              {job.status === 'completed' || job.status === 'failed' ? (
                <Button
                  onClick={() => navigate('/batch-updates')}
                  data-testid="button-new-import"
                  className="flex-1"
                >
                  Back to Batch Updates
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
