import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Upload, FileSpreadsheet, CheckCircle2, XCircle, Download, Save, Trash2, ArrowLeft, AlertCircle, Clock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { FileUpload } from "@/components/FileUpload";

interface ParsedData {
  headers: string[];
  rows: Record<string, any>[];
  totalRows: number;
  parsedColumns: { columnName: string; sampleData: any[] }[];
  suggestedMapping: Record<string, string | null>;
  fileName: string;
  fileType: string;
}

const ACTIVITY_FIELDS = [
  { value: "username", label: "Username" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "medicaid_id", label: "Medicaid ID" },
  { value: "type", label: "Activity Type*" },
  { value: "activity_date", label: "Activity Start Date" },
  { value: "activity_end_date", label: "Activity End Date" },
  { value: "hours", label: "Hours*" },
  { value: "description", label: "Description*" },
  { value: "source", label: "Source" },
  { value: "organizationName", label: "Organization Name" },
  { value: "organizationType", label: "Organization Type" },
  { value: "organizationAddress", label: "Organization Address" },
  { value: "organizationPhone", label: "Organization Phone" },
  { value: "recipientName", label: "Recipient Name" },
  { value: "supervisorName", label: "Supervisor Name" },
  { value: "supervisorPhone", label: "Supervisor Phone" },
  { value: "supervisorEmail", label: "Supervisor Email" },
  { value: "positionTitle", label: "Position Title" },
  { value: "payRate", label: "Pay Rate" },
  { value: "delete_flag", label: "Delete Flag (yes to delete)" },
];

const ENROLLEE_FIELDS = [
  { value: "email", label: "Email*" },
  { value: "firstName", label: "First Name*" },
  { value: "lastName", label: "Last Name*" },
  { value: "medicaidId", label: "Medicaid ID*" },
  { value: "medicaidState", label: "Medicaid State*" },
  { value: "username", label: "Username" },
  { value: "birthdate", label: "Birthdate (mm/dd/yyyy)" },
  { value: "cellNumber", label: "Cell Number" },
  { value: "address", label: "Address" },
  { value: "city", label: "City" },
  { value: "state", label: "State" },
  { value: "zipCode", label: "ZIP Code" },
  { value: "medicaidStartDate", label: "Medicaid Start Date (mm/dd/yyyy)" },
  { value: "medicaidEnrolledThroughDate", label: "Medicaid Enrolled Through Date (mm/dd/yyyy)" },
  { value: "preferredLanguage", label: "Preferred Language (en/es)" },
  { value: "timezone", label: "Timezone" },
  { value: "deleteFlag", label: "Delete Flag (yes to delete)" },
];

const EXEMPTION_FIELDS = [
  { value: "username", label: "Username" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "medicaid_id", label: "Medicaid ID" },
  { value: "exemptionName", label: "Exemption Name*" },
  { value: "abbreviation", label: "Abbreviation" },
  { value: "status", label: "Status" },
  { value: "effectiveDate", label: "Effective Date (mm/dd/yyyy)" },
  { value: "expirationDate", label: "Expiration Date (mm/dd/yyyy)" },
  { value: "isPermanent", label: "Is Permanent (yes/no)" },
  { value: "applicationNotes", label: "Application Notes" },
  { value: "approvalDate", label: "Approval Date (mm/dd/yyyy)" },
  { value: "deleteFlag", label: "Delete Flag (yes to delete)" },
];

const formatSampleValue = (value: any): string => {
  if (value === null || value === undefined || value === '') return '';
  
  if (typeof value === 'number' && value > 25000 && value < 50000) {
    const excelEpoch = new Date(1899, 11, 30);
    const date = new Date(excelEpoch.getTime() + value * 24 * 60 * 60 * 1000);
    
    if (!isNaN(date.getTime())) {
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      return `${month}/${day}/${year}`;
    }
  }
  
  const strValue = String(value);
  return strValue.substring(0, 30) + (strValue.length > 30 ? '...' : '');
};

export default function BatchImport() {
  const [location] = useLocation();
  const importType = location.includes('/enrollees') ? 'enrollees' : location.includes('/exemptions') ? 'exemptions' : 'activities';
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [files, setFiles] = useState<File[]>([]);
  const file = files[0] || null;
  const [parsedData, setParsedData] = useState<ParsedData | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [isImporting, setIsImporting] = useState(false);
  const [showSaveMappingDialog, setShowSaveMappingDialog] = useState(false);
  const [showManageMappingsDialog, setShowManageMappingsDialog] = useState(false);
  const [mappingName, setMappingName] = useState("");
  const [importResult, setImportResult] = useState<any>(null);

  const { data: user } = useQuery({
    queryKey: ["/api/user"],
  });

  const { data: savedMappings } = useQuery({
    queryKey: ["/api/batch-import/mappings", importType],
    queryFn: async () => {
      const response = await fetch(`/api/batch-import/mappings?importType=${importType}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch mappings");
      return response.json();
    },
  });

  const { data: importLogs } = useQuery({
    queryKey: ["/api/batch-import/logs", importType],
    queryFn: async () => {
      const response = await fetch(`/api/batch-import/logs?importType=${importType}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch logs");
      return response.json();
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const response = await fetch("/api/batch-import/parse", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to parse file");
      }
      return response.json();
    },
    onSuccess: (data: ParsedData) => {
      setParsedData(data);
      setColumnMapping(
        Object.entries(data.suggestedMapping).reduce((acc, [col, field]) => {
          if (field) acc[col] = field;
          return acc;
        }, {} as Record<string, string>)
      );
      toast({ title: "File parsed successfully", description: `${data.totalRows} rows found` });
    },
    onError: (error: Error) => {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    },
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("No file selected");
      
      // Create FormData with file and job info
      const formData = new FormData();
      formData.append("file", file);
      formData.append("importType", importType);
      formData.append("columnMapping", JSON.stringify(columnMapping));
      formData.append("fileName", parsedData!.fileName);
      
      // Upload file and create job
      const response = await fetch("/api/batch-import/jobs", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to create batch job");
      }
      
      return response.json();
    },
    onSuccess: async (job) => {
      setIsImporting(false);
      // Invalidate jobs list so it shows up on batch-updates page
      queryClient.invalidateQueries({ queryKey: ['/api/batch-import/jobs'] });
      toast({
        title: "Import job queued",
        description: "Your import has been queued for processing.",
        duration: 3000,
      });
      
      // Automatically trigger batch processing
      try {
        await fetch('/api/batch-import/process-now', {
          method: 'POST',
          credentials: 'include',
        });
      } catch (error) {
        console.error('Failed to auto-trigger processing:', error);
      }
      
      // Redirect to batch updates page
      setLocation('/batch-updates');
    },
    onError: (error: Error) => {
      setIsImporting(false);
      toast({ title: "Failed to queue import", description: error.message, variant: "destructive" });
    },
  });

  const saveMappingMutation = useMutation({
    mutationFn: async (name: string) => {
      const response = await apiRequest("POST", "/api/batch-import/mappings", {
        name: name,
        importType: importType,
        columnMapping: columnMapping,
      });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/batch-import/mappings", importType] });
      setShowSaveMappingDialog(false);
      setMappingName("");
      toast({ title: "Mapping saved", duration: 2000 });
    },
    onError: (error: Error) => {
      toast({ title: "Save mapping failed", description: error.message, variant: "destructive" });
    },
  });

  const deleteMappingMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/batch-import/mappings/${id}`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/batch-import/mappings"] });
      toast({ title: "Mapping deleted" });
    },
  });

  const deleteLogMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/batch-import/logs/${id}`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/batch-import/logs", importType] });
      toast({ 
        title: "Import log deleted",
        duration: 3000
      });
    },
    onError: (error: Error) => {
      toast({ 
        title: "Delete failed", 
        description: error.message, 
        variant: "destructive",
        duration: 5000
      });
    },
  });

  const handleFilesSelected = (selectedFiles: File[]) => {
    setFiles(selectedFiles);
    setParsedData(null);
    setImportResult(null);
  };

  const handleUpload = () => {
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    uploadMutation.mutate(formData);
  };

  const handleImport = () => {
    setIsImporting(true);
    importMutation.mutate();
  };

  const handleLoadMapping = (mapping: any) => {
    setColumnMapping(mapping.columnMappings);
    toast({ 
      title: "Mapping loaded", 
      description: mapping.mappingName,
      duration: 2000
    });
  };

  const handleDownloadErrors = async () => {
    if (!importResult?.errorFileS3Key) return;
    window.open(`/api/attachments/download/${importResult.errorFileS3Key}`, "_blank");
  };

  const getMappedFieldsCount = () => {
    return Object.values(columnMapping).filter(Boolean).length;
  };

  const FIELDS = importType === 'enrollees' ? ENROLLEE_FIELDS : importType === 'exemptions' ? EXEMPTION_FIELDS : ACTIVITY_FIELDS;

  const hasRequiredFields = () => {
    const mappedFields = Object.values(columnMapping);
    if (importType === 'enrollees') {
      return mappedFields.includes("email") && 
             mappedFields.includes("firstName") && 
             mappedFields.includes("lastName") && 
             mappedFields.includes("medicaidId") && 
             mappedFields.includes("medicaidState");
    }
    if (importType === 'exemptions') {
      const hasEnrolleeIdentifier = mappedFields.includes("username") || 
                                     mappedFields.includes("email") || 
                                     mappedFields.includes("phone") || 
                                     mappedFields.includes("medicaid_id");
      return mappedFields.includes("exemptionName") && hasEnrolleeIdentifier;
    }
    return mappedFields.includes("type") && mappedFields.includes("hours") && mappedFields.includes("description");
  };

  const handleBackToDashboard = () => {
    // Always go back to the batch updates menu
    setLocation('/batch-updates');
  };

  const pageTitle = importType === 'enrollees' ? 'Batch Enrollee Import' : importType === 'exemptions' ? 'Batch Exemption Import' : 'Batch Activity Import';
  const pageDescription = importType === 'enrollees' 
    ? 'Upload Excel or CSV files to import enrollee information and profiles'
    : importType === 'exemptions'
    ? 'Upload Excel or CSV files to import approved exemptions for enrollees'
    : 'Upload Excel or CSV files to import activities for multiple enrollees';

  return (
    <div className="container mx-auto p-6 max-w-7xl" data-testid="page-batch-import">
      <div className="mb-6">
        <Button 
          variant="ghost" 
          onClick={handleBackToDashboard}
          data-testid="link-back-dashboard"
          className="mb-4"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Batch Updates
        </Button>
        <h1 className="text-3xl font-bold" data-testid="text-page-title">{pageTitle}</h1>
        <p className="text-muted-foreground">{pageDescription}</p>
      </div>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Step 1: Upload File</CardTitle>
            <CardDescription>Upload an Excel (.xlsx) or CSV file with activity data</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-4">
              <FileUpload
                selectedFiles={files}
                onFilesSelected={handleFilesSelected}
                accept=".xlsx,.xls,.csv"
                validateMimeType={true}
                label="Upload Spreadsheet"
                description="Select an Excel or CSV file to import"
                maxSize={20 * 1024 * 1024}
                onValidationError={(error) => toast({ title: "Upload error", description: error, variant: "destructive" })}
              />
              {file && (
                <Button onClick={handleUpload} disabled={uploadMutation.isPending} data-testid="button-parse-file" className="w-full">
                  <Upload className="w-4 h-4 mr-2" />
                  {uploadMutation.isPending ? "Parsing..." : "Parse File"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {parsedData && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Step 2: Map Columns</CardTitle>
                <CardDescription>
                  Match your spreadsheet columns to activity fields ({getMappedFieldsCount()} of {parsedData.headers.length} mapped)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2 mb-4">
                  {savedMappings && savedMappings.length > 0 && (
                    <Select onValueChange={(value) => {
                      const mapping = savedMappings.find((m: any) => m.id === value);
                      if (mapping) handleLoadMapping(mapping);
                    }}>
                      <SelectTrigger className="w-[250px]" data-testid="select-saved-mapping">
                        <SelectValue placeholder="Load saved mapping..." />
                      </SelectTrigger>
                      <SelectContent>
                        {savedMappings.map((mapping: any) => (
                          <SelectItem key={mapping.id} value={mapping.id}>
                            {mapping.mappingName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => setShowSaveMappingDialog(true)}
                    disabled={getMappedFieldsCount() === 0}
                    data-testid="button-save-mapping"
                  >
                    <Save className="w-4 h-4 mr-2" />
                    Save Mapping
                  </Button>
                  {savedMappings && savedMappings.length > 0 && (
                    <Button
                      variant="outline"
                      onClick={() => setShowManageMappingsDialog(true)}
                      data-testid="button-manage-mappings"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Remove Mappings
                    </Button>
                  )}
                </div>

                <div className="border rounded-lg overflow-hidden">
                  <Table>
                    <caption className="sr-only">Column mapping configuration for data import</caption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Your Column</TableHead>
                        <TableHead scope="col">Sample Data</TableHead>
                        <TableHead scope="col">Maps To</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {parsedData.parsedColumns.map((col) => (
                        <TableRow key={col.columnName}>
                          <TableCell className="font-medium">{col.columnName}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {col.sampleData.slice(0, 2).map((val, i) => (
                              <div key={i}>{formatSampleValue(val)}</div>
                            ))}
                          </TableCell>
                          <TableCell>
                            <Select
                              value={columnMapping[col.columnName] || "__skip__"}
                              onValueChange={(value) => {
                                if (value === "__skip__") {
                                  const newMapping = { ...columnMapping };
                                  delete newMapping[col.columnName];
                                  setColumnMapping(newMapping);
                                } else {
                                  setColumnMapping({ ...columnMapping, [col.columnName]: value });
                                }
                              }}
                            >
                              <SelectTrigger className="w-[200px]" data-testid={`select-mapping-${col.columnName}`}>
                                <SelectValue placeholder="Select field..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__skip__">-- Don't import --</SelectItem>
                                {FIELDS.map((field) => (
                                  <SelectItem key={field.value} value={field.value}>
                                    {field.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <Alert>
                  <AlertDescription>
                    {importType === 'enrollees' ? (
                      <>
                        <strong>Required fields:</strong> Email, First Name, Last Name, Medicaid ID, Medicaid State
                        <br />
                        <strong>Optional:</strong> Username (defaults to email), Cell Number, Address, Dates, Language, Timezone, Delete Flag
                      </>
                    ) : importType === 'exemptions' ? (
                      <>
                        <strong>Required fields:</strong> Exemption Name
                        <br />
                        <strong>Enrollee identifier:</strong> At least one of Username, Email, Phone, or Medicaid ID must be mapped
                        <br />
                        <strong>Optional:</strong> Abbreviation, Status, Effective Date, Expiration Date, Is Permanent, Application Notes, Approval Date, Delete Flag
                      </>
                    ) : (
                      <>
                        <strong>Required fields:</strong> Activity Type, Hours, Description
                        <br />
                        <strong>Enrollee identifier:</strong> At least one of Email, Phone, or Medicaid ID must be mapped
                      </>
                    )}
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Step 3: Review & Import</CardTitle>
                <CardDescription>Preview the data and start the import</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Ready to import {parsedData.totalRows} {importType}</p>
                    {!hasRequiredFields() && (
                      <p className="text-sm text-destructive">Missing required field mappings</p>
                    )}
                  </div>
                  <Button
                    onClick={handleImport}
                    disabled={isImporting || !hasRequiredFields()}
                    data-testid="button-import-activities"
                  >
                    {isImporting ? "Importing..." : `Import ${importType === 'enrollees' ? 'Enrollees' : importType === 'exemptions' ? 'Exemptions' : 'Activities'}`}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {importLogs && importLogs.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Import History</CardTitle>
              <CardDescription>Recent batch imports - Click any row to download report</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <caption className="sr-only">Import history showing past batch import results and status</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Date</TableHead>
                    <TableHead scope="col">File</TableHead>
                    <TableHead scope="col">Total</TableHead>
                    {(importType === 'enrollees' || importType === 'exemptions') && (
                      <>
                        <TableHead scope="col">Added</TableHead>
                        <TableHead scope="col">Updated</TableHead>
                        <TableHead scope="col">Deleted</TableHead>
                        <TableHead scope="col">Warnings</TableHead>
                      </>
                    )}
                    <TableHead scope="col">Errors</TableHead>
                    <TableHead scope="col">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {importLogs.slice(0, 10).map((log: any) => (
                    <TableRow 
                      key={log.id} 
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => {
                        if (log.errorFileS3Key) {
                          window.open(`/api/attachments/download/${log.errorFileS3Key}`, "_blank");
                        }
                      }}
                      data-testid={`row-import-log-${log.id}`}
                    >
                      <TableCell>{new Date(log.createdAt).toLocaleString()}</TableCell>
                      <TableCell>{log.fileName}</TableCell>
                      <TableCell>{log.totalRows}</TableCell>
                      {(importType === 'enrollees' || importType === 'exemptions') && log.errorDetails && (
                        <>
                          <TableCell>
                            {log.errorDetails.filter((r: any) => r.status === 'added').length}
                          </TableCell>
                          <TableCell>
                            {log.errorDetails.filter((r: any) => r.status === 'updated').length}
                          </TableCell>
                          <TableCell>
                            {log.errorDetails.filter((r: any) => r.status === 'deleted').length}
                          </TableCell>
                          <TableCell>
                            {log.errorDetails.filter((r: any) => r.status === 'warning').length}
                          </TableCell>
                        </>
                      )}
                      <TableCell>{log.errorCount}</TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          {log.errorFileS3Key ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                window.open(`/api/attachments/download/${log.errorFileS3Key}`, "_blank");
                              }}
                              data-testid={`button-download-report-${log.id}`}
                            >
                              <Download className="w-4 h-4 mr-2" />
                              Download
                            </Button>
                          ) : (
                            <span className="text-sm text-muted-foreground">No report</span>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Delete import log for "${log.fileName}"?`)) {
                                deleteLogMutation.mutate(log.id);
                              }
                            }}
                            disabled={deleteLogMutation.isPending}
                            data-testid={`button-delete-log-${log.id}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={showSaveMappingDialog} onOpenChange={setShowSaveMappingDialog}>
        <DialogContent data-testid="dialog-save-mapping">
          <DialogHeader>
            <DialogTitle>Save Column Mapping</DialogTitle>
            <DialogDescription>Save this mapping template for future imports</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label htmlFor="mapping-name">Mapping Name</Label>
            <Input
              id="mapping-name"
              value={mappingName}
              onChange={(e) => setMappingName(e.target.value)}
              placeholder="e.g., Monthly Activity Report"
              data-testid="input-mapping-name"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSaveMappingDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => saveMappingMutation.mutate(mappingName)}
              disabled={!mappingName.trim() || saveMappingMutation.isPending}
              data-testid="button-confirm-save-mapping"
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showManageMappingsDialog} onOpenChange={setShowManageMappingsDialog}>
        <DialogContent data-testid="dialog-manage-mappings">
          <DialogHeader>
            <DialogTitle>Manage Saved Mappings</DialogTitle>
            <DialogDescription>Delete column mapping templates you no longer need</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {savedMappings && savedMappings.length > 0 ? (
              <div className="space-y-2">
                {savedMappings.map((mapping: any) => (
                  <div
                    key={mapping.id}
                    className="flex items-center justify-between p-3 border rounded-lg"
                    data-testid={`mapping-item-${mapping.id}`}
                  >
                    <div className="flex-1">
                      <p className="font-medium">{mapping.mappingName}</p>
                      <p className="text-sm text-muted-foreground">
                        {Object.keys(mapping.columnMappings).length} column mappings
                      </p>
                    </div>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        if (confirm(`Delete mapping "${mapping.mappingName}"?`)) {
                          deleteMappingMutation.mutate(mapping.id);
                        }
                      }}
                      disabled={deleteMappingMutation.isPending}
                      data-testid={`button-delete-mapping-${mapping.id}`}
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Delete
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">
                No saved mappings
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowManageMappingsDialog(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
