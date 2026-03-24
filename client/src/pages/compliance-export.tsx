import { useState, useEffect, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Download, Save, RotateCcw, Trash2, FileText, FileJson, Loader2, FileSpreadsheet, ArrowLeft, Mail } from "lucide-react";
import * as XLSX from 'xlsx';

// Available fields from monthly_compliance_history VIEW
const AVAILABLE_FIELDS = [
  // Primary key (always included automatically)
  { id: 'id', label: 'Record ID', category: 'System', defaultSelected: true },
  
  // User identification
  { id: 'username', label: 'Username', category: 'User Info' },
  { id: 'firstName', label: 'First Name', category: 'User Info', defaultSelected: true },
  { id: 'lastName', label: 'Last Name', category: 'User Info', defaultSelected: true },
  { id: 'medicaidId', label: 'Medicaid ID', category: 'User Info', defaultSelected: true },
  { id: 'email', label: 'Email', category: 'User Info' },
  { id: 'medicaidState', label: 'State', category: 'User Info' },
  
  // Time period
  { id: 'year', label: 'Year', category: 'Time Period', defaultSelected: true },
  { id: 'month', label: 'Month', category: 'Time Period', defaultSelected: true },
  
  // Hours
  { id: 'total_hours', label: 'Reported Hours', category: 'Hours', defaultSelected: true },
  { id: 'required_hours', label: 'Required Hours', category: 'Hours', defaultSelected: true },
  { id: 'base_required_hours', label: 'Base Required Hours (Unprorated)', category: 'Hours' },
  
  // Compliance
  { id: 'compliance_status', label: 'Compliance Status', category: 'Compliance', defaultSelected: true },
  { id: 'reason', label: 'Reason', category: 'Compliance' },
  
  // Exemptions
  { id: 'exemption_name', label: 'Exemption Name', category: 'Exemptions' },
  { id: 'exemption_effective_date', label: 'Exemption Start Date', category: 'Exemptions' },
  { id: 'exemption_expiration_date', label: 'Exemption End Date', category: 'Exemptions' },
  
  // Alerts
  { id: 'alert_count', label: 'Alert Count', category: 'Alerts' },
  { id: 'total_alert_points', label: 'Total Alert Points', category: 'Alerts' },
  { id: 'high_severity_alerts', label: 'High Severity Alerts', category: 'Alerts' },
  { id: 'medium_severity_alerts', label: 'Medium Severity Alerts', category: 'Alerts' },
  { id: 'low_severity_alerts', label: 'Low Severity Alerts', category: 'Alerts' },
  
  // Proration details
  { id: 'days_in_month', label: 'Days in Month', category: 'Proration' },
  { id: 'eligible_days', label: 'Eligible Days', category: 'Proration' },
  { id: 'exempt_days', label: 'Exempt Days', category: 'Proration' },
  { id: 'non_enrolled_days', label: 'Non-Enrolled Days', category: 'Proration' },
  
  // Redetermination
  { id: 'last_redetermination_date', label: 'Last Redetermination Date', category: 'Redetermination' },
  { id: 'next_redetermination_due', label: 'Next Redetermination Due', category: 'Redetermination' },
  { id: 'redetermination_status', label: 'Redetermination Status', category: 'Redetermination' },
];

const COMPLIANCE_STATUSES = [
  { value: 'all', label: 'All Statuses' },
  { value: 'Compliant', label: 'Compliant' },
  { value: 'Non-Compliant', label: 'Non-Compliant' },
  { value: 'Exempt', label: 'Exempt' },
];

interface ExportTemplate {
  name: string;
  fields: string[];
  format: 'csv' | 'json' | 'xlsx' | 'sql';
}

const STORAGE_KEY = 'compliance_export_templates';

export default function ComplianceExport() {
  const { user } = useAuth();
  const { toast } = useToast();
  
  // Calculate default date range (last 12 months)
  const getDefaultDateRange = () => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1; // 1-indexed
    
    // Calculate 12 months ago
    let startMonth = currentMonth - 11;
    let startYear = currentYear;
    if (startMonth <= 0) {
      startMonth += 12;
      startYear -= 1;
    }
    
    return {
      startYear,
      startMonth,
      endYear: currentYear,
      endMonth: currentMonth
    };
  };
  
  const defaultRange = getDefaultDateRange();
  
  // Date range - default to last 12 months
  const [startYear, setStartYear] = useState(defaultRange.startYear);
  const [startMonth, setStartMonth] = useState(defaultRange.startMonth);
  const [endYear, setEndYear] = useState(defaultRange.endYear);
  const [endMonth, setEndMonth] = useState(defaultRange.endMonth);
  
  // Filters
  const [complianceStatus, setComplianceStatus] = useState('all');
  const [exportFormat, setExportFormat] = useState<'csv' | 'json' | 'xlsx' | 'sql'>('csv');
  
  // Distribution mode
  const [distributionMode, setDistributionMode] = useState<'download' | 'email'>('download');
  const [emailRecipients, setEmailRecipients] = useState('');
  const [emailSubject, setEmailSubject] = useState('Compliance Data Export');
  const [emailMessage, setEmailMessage] = useState('');
  
  // Field selection
  const [selectedFields, setSelectedFields] = useState<string[]>(
    AVAILABLE_FIELDS.filter(f => f.defaultSelected).map(f => f.id)
  );
  
  // Template management
  const [templates, setTemplates] = useState<ExportTemplate[]>([]);
  const [showSaveTemplateDialog, setShowSaveTemplateDialog] = useState(false);
  const [showLoadTemplateDialog, setShowLoadTemplateDialog] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  
  // Load templates from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        setTemplates(JSON.parse(stored));
      } catch (e) {
        console.error('Failed to parse templates:', e);
      }
    }
  }, []);
  
  // Group fields by category
  const fieldsByCategory = useMemo(() => {
    const grouped: Record<string, typeof AVAILABLE_FIELDS> = {};
    AVAILABLE_FIELDS.forEach(field => {
      if (!grouped[field.category]) {
        grouped[field.category] = [];
      }
      grouped[field.category].push(field);
    });
    return grouped;
  }, []);
  
  // Generate year options (current year +/- 2 years)
  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);
  }, []);
  
  const monthOptions = [
    { value: 1, label: 'January' },
    { value: 2, label: 'February' },
    { value: 3, label: 'March' },
    { value: 4, label: 'April' },
    { value: 5, label: 'May' },
    { value: 6, label: 'June' },
    { value: 7, label: 'July' },
    { value: 8, label: 'August' },
    { value: 9, label: 'September' },
    { value: 10, label: 'October' },
    { value: 11, label: 'November' },
    { value: 12, label: 'December' },
  ];
  
  const toggleField = (fieldId: string) => {
    // Prevent removing the 'id' field - it's required for data integrity
    if (fieldId === 'id') return;
    
    setSelectedFields(prev =>
      prev.includes(fieldId)
        ? prev.filter(id => id !== fieldId)
        : [...prev, fieldId]
    );
  };
  
  const toggleCategory = (category: string) => {
    const categoryFields = fieldsByCategory[category].map(f => f.id);
    const allSelected = categoryFields.every(id => selectedFields.includes(id));
    
    if (allSelected) {
      // Don't remove 'id' when deselecting a category
      setSelectedFields(prev => prev.filter(id => !categoryFields.includes(id) || id === 'id'));
    } else {
      setSelectedFields(prev => [...new Set([...prev, ...categoryFields])]);
    }
  };
  
  const selectAllFields = () => {
    setSelectedFields(AVAILABLE_FIELDS.map(f => f.id));
  };
  
  const deselectAllFields = () => {
    // Always keep 'id' field
    setSelectedFields(['id']);
  };
  
  const saveTemplate = () => {
    if (!templateName.trim()) {
      toast({ title: "Template name required", variant: "destructive" });
      return;
    }
    
    const newTemplate: ExportTemplate = {
      name: templateName.trim(),
      fields: selectedFields,
      format: exportFormat,
    };
    
    const updated = [...templates, newTemplate];
    setTemplates(updated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    
    setShowSaveTemplateDialog(false);
    setTemplateName('');
    toast({ title: "Template saved successfully" });
  };
  
  const loadTemplate = (template: ExportTemplate) => {
    // Ensure 'id' is always included
    const fieldsWithId = template.fields.includes('id') ? template.fields : ['id', ...template.fields];
    setSelectedFields(fieldsWithId);
    setExportFormat(template.format);
    setShowLoadTemplateDialog(false);
    toast({ title: `Loaded template "${template.name}"` });
  };
  
  const deleteTemplate = (index: number) => {
    const updated = templates.filter((_, i) => i !== index);
    setTemplates(updated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    toast({ title: "Template deleted" });
  };
  
  const handleExport = async () => {
    if (selectedFields.length === 0) {
      toast({ title: "No fields selected", description: "Please select at least one field to export", variant: "destructive" });
      return;
    }
    
    if (distributionMode === 'email' && !emailRecipients.trim()) {
      toast({ title: "No recipients", description: "Please enter at least one email address", variant: "destructive" });
      return;
    }
    
    setIsExporting(true);
    
    try {
      if (distributionMode === 'download') {
        // Download mode - existing logic
        const params = new URLSearchParams({
          startYear: startYear.toString(),
          startMonth: startMonth.toString(),
          endYear: endYear.toString(),
          endMonth: endMonth.toString(),
          complianceStatus,
          fields: selectedFields.join(','),
        });
        
        const response = await fetch(`/api/state/compliance-export?${params}`, {
          credentials: 'include',
        });
        
        if (!response.ok) {
          throw new Error('Export failed');
        }
        
        const result = await response.json();
        
        // Generate filename
        const timestamp = new Date().toISOString().split('T')[0];
        const filename = `compliance_export_${timestamp}.${exportFormat}`;
        
        // Convert and download
        let blob: Blob;
        if (exportFormat === 'csv') {
          const csv = convertToCSV(result.data);
          blob = new Blob([csv], { type: 'text/csv' });
        } else if (exportFormat === 'json') {
          blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' });
        } else if (exportFormat === 'sql') {
          const sql = convertToSQL(result.data);
          blob = new Blob([sql], { type: 'application/sql' });
        } else {
          // Excel format
          const excelBuffer = convertToExcel(result.data);
          blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        }
        
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        toast({ 
          title: "Export successful", 
          description: `Downloaded ${result.count} records as ${exportFormat.toUpperCase()}` 
        });
      } else {
        // Email mode - send via API
        const response = await fetch('/api/state/compliance-export/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            startYear,
            startMonth,
            endYear,
            endMonth,
            complianceStatus,
            fields: selectedFields,
            exportFormat,
            recipients: emailRecipients.split(',').map(e => e.trim()).filter(e => e),
            subject: emailSubject,
            message: emailMessage,
          }),
        });
        
        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.message || 'Email send failed');
        }
        
        const result = await response.json();
        
        toast({ 
          title: "Email sent successfully", 
          description: `Sent compliance export to ${result.recipientCount} recipient(s)` 
        });
      }
    } catch (error: any) {
      toast({ 
        title: distributionMode === 'download' ? "Export failed" : "Email failed", 
        description: error.message, 
        variant: "destructive" 
      });
    } finally {
      setIsExporting(false);
    }
  };
  
  const convertToCSV = (data: any[]) => {
    if (data.length === 0) return '';
    
    // Get headers from first row
    const headers = Object.keys(data[0]);
    
    // Create CSV rows
    const rows = data.map(row =>
      headers.map(header => {
        const value = row[header];
        // Escape quotes and wrap in quotes if contains comma or quote
        if (value === null || value === undefined) return '';
        const str = String(value);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      }).join(',')
    );
    
    return [headers.join(','), ...rows].join('\n');
  };
  
  const convertToExcel = (data: any[]) => {
    // Create worksheet from JSON data
    const worksheet = XLSX.utils.json_to_sheet(data);
    
    // Create workbook and add the worksheet
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Compliance Data');
    
    // Generate Excel file buffer
    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    
    return excelBuffer;
  };
  
  const convertToSQL = (data: any[]) => {
    if (data.length === 0) return '';
    
    // Get column names from first row
    const columns = Object.keys(data[0]);
    const tableName = 'compliance_export';
    
    // Helper to escape SQL string values
    const escapeSQLValue = (value: any): string => {
      if (value === null || value === undefined) {
        return 'NULL';
      }
      
      // Numbers and booleans don't need quotes
      if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
      }
      
      // Escape single quotes in strings
      const str = String(value).replace(/'/g, "''");
      return `'${str}'`;
    };
    
    // Generate INSERT statements
    const inserts = data.map(row => {
      const values = columns.map(col => escapeSQLValue(row[col])).join(', ');
      return `INSERT INTO ${tableName} (${columns.join(', ')}) VALUES (${values});`;
    });
    
    // Add table creation statement at the beginning
    // Mark 'id' as PRIMARY KEY if it exists in the columns
    const columnDefs = columns.map(col => {
      if (col === 'id') {
        return `${col} TEXT PRIMARY KEY`;
      }
      return `${col} TEXT`;
    }).join(', ');
    const createTable = `-- Compliance Export Data\n-- Generated: ${new Date().toISOString()}\n\nCREATE TABLE IF NOT EXISTS ${tableName} (\n  ${columnDefs}\n);\n\n`;
    
    return createTable + inserts.join('\n');
  };
  
  // Access control
  if (!user || (user.userRole !== 'state_portal' && user.userRole !== 'case_worker' && !user.isAdmin)) {
    return (
      <div className="p-8">
        <Card>
          <CardHeader>
            <CardTitle>Access Denied</CardTitle>
            <CardDescription>You don't have permission to access this page</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }
  
  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Button
            variant="ghost"
            asChild
            className="mb-4"
            data-testid="button-back-to-dashboard"
          >
            <Link href="/state-dashboard">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Dashboard
            </Link>
          </Button>
          <h1 className="text-3xl font-bold">Compliance Data Export</h1>
          <p className="text-muted-foreground mt-1">Export enrollee compliance data for reporting and analysis</p>
        </div>
      </div>
      
      <Card>
        <CardHeader>
          <CardTitle>Export Configuration</CardTitle>
          <CardDescription>Select date range, filters, and fields to export</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Date Range */}
          <div className="space-y-4">
            <h3 className="font-semibold">Date Range</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <Label>Start Month</Label>
                <Select value={startMonth.toString()} onValueChange={(v) => setStartMonth(parseInt(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map(m => (
                      <SelectItem key={m.value} value={m.value.toString()}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label>Start Year</Label>
                <Select value={startYear.toString()} onValueChange={(v) => setStartYear(parseInt(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {yearOptions.map(y => (
                      <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label>End Month</Label>
                <Select value={endMonth.toString()} onValueChange={(v) => setEndMonth(parseInt(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map(m => (
                      <SelectItem key={m.value} value={m.value.toString()}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label>End Year</Label>
                <Select value={endYear.toString()} onValueChange={(v) => setEndYear(parseInt(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {yearOptions.map(y => (
                      <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          
          {/* Filters */}
          <div className="space-y-4">
            <h3 className="font-semibold">Filters</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Compliance Status</Label>
                <Select value={complianceStatus} onValueChange={setComplianceStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPLIANCE_STATUSES.map(s => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label>Export Format</Label>
                <Select value={exportFormat} onValueChange={(v: 'csv' | 'json' | 'xlsx' | 'sql') => setExportFormat(v)}>
                  <SelectTrigger data-testid="select-export-format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="csv">CSV (Spreadsheet)</SelectItem>
                    <SelectItem value="json">JSON (Data File)</SelectItem>
                    <SelectItem value="xlsx">Excel (XLSX)</SelectItem>
                    <SelectItem value="sql">SQL (Database)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          
          {/* Distribution Mode */}
          <div className="space-y-4">
            <h3 className="font-semibold">Distribution</h3>
            <RadioGroup 
              value={distributionMode} 
              onValueChange={(value) => setDistributionMode(value as 'download' | 'email')}
              className="flex gap-4"
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="download" id="distribution-download" data-testid="radio-distribution-download" />
                <Label htmlFor="distribution-download" className="flex items-center cursor-pointer font-normal">
                  <Download className="w-4 h-4 mr-2" />
                  Download
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="email" id="distribution-email" data-testid="radio-distribution-email" />
                <Label htmlFor="distribution-email" className="flex items-center cursor-pointer font-normal">
                  <Mail className="w-4 h-4 mr-2" />
                  Email
                </Label>
              </div>
            </RadioGroup>
            
            {distributionMode === 'email' && (
              <div className="space-y-4 pt-2 border-t">
                <div>
                  <Label htmlFor="emailRecipients">Recipients (comma-separated)</Label>
                  <Input
                    id="emailRecipients"
                    type="text"
                    placeholder="admin@example.com, caseworker@example.com"
                    value={emailRecipients}
                    onChange={(e) => setEmailRecipients(e.target.value)}
                    data-testid="input-email-recipients"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Enter one or more email addresses separated by commas
                  </p>
                </div>
                
                <div>
                  <Label htmlFor="emailSubject">Subject</Label>
                  <Input
                    id="emailSubject"
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    data-testid="input-email-subject"
                  />
                </div>
                
                <div>
                  <Label htmlFor="emailMessage">Message (optional)</Label>
                  <Input
                    id="emailMessage"
                    type="text"
                    placeholder="Add a message to the email..."
                    value={emailMessage}
                    onChange={(e) => setEmailMessage(e.target.value)}
                    data-testid="input-email-message"
                  />
                </div>
              </div>
            )}
          </div>
          
          {/* Field Selection */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Select Fields to Export</h3>
              <div className="space-x-2">
                <Button variant="outline" size="sm" onClick={selectAllFields}>
                  Select All
                </Button>
                <Button variant="outline" size="sm" onClick={deselectAllFields}>
                  Deselect All
                </Button>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {Object.entries(fieldsByCategory).map(([category, fields]) => {
                const allSelected = fields.every(f => selectedFields.includes(f.id));
                const someSelected = fields.some(f => selectedFields.includes(f.id));
                
                return (
                  <div key={category} className="border rounded-lg p-4 space-y-3">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id={`category-${category}`}
                        checked={allSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = someSelected && !allSelected;
                        }}
                        onCheckedChange={() => toggleCategory(category)}
                      />
                      <Label htmlFor={`category-${category}`} className="font-semibold cursor-pointer">
                        {category}
                      </Label>
                    </div>
                    
                    <div className="pl-6 space-y-2">
                      {fields.map(field => (
                        <div key={field.id} className="flex items-center space-x-2">
                          <Checkbox
                            id={field.id}
                            checked={selectedFields.includes(field.id)}
                            onCheckedChange={() => toggleField(field.id)}
                            disabled={field.id === 'id'}
                            data-testid={`checkbox-field-${field.id}`}
                          />
                          <Label htmlFor={field.id} className={`text-sm ${field.id === 'id' ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}>
                            {field.label}
                            {field.id === 'id' && <span className="ml-1 text-xs text-muted-foreground">(Required)</span>}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            
            <p className="text-sm text-muted-foreground">
              {selectedFields.length} field{selectedFields.length !== 1 ? 's' : ''} selected
            </p>
          </div>
          
          {/* Actions */}
          <div className="flex flex-wrap gap-3 pt-4 border-t">
            <Button onClick={handleExport} disabled={isExporting || selectedFields.length === 0}>
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Exporting...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 mr-2" />
                  Export {exportFormat.toUpperCase()}
                </>
              )}
            </Button>
            
            <Button variant="outline" onClick={() => setShowSaveTemplateDialog(true)}>
              <Save className="w-4 h-4 mr-2" />
              Save as Template
            </Button>
            
            <Button variant="outline" onClick={() => setShowLoadTemplateDialog(true)}>
              <RotateCcw className="w-4 h-4 mr-2" />
              Load Template
            </Button>
          </div>
        </CardContent>
      </Card>
      
      {/* Save Template Dialog */}
      <Dialog open={showSaveTemplateDialog} onOpenChange={setShowSaveTemplateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save Export Template</DialogTitle>
            <DialogDescription>Give your template a name to save your field selection and format preferences</DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="template-name">Template Name</Label>
              <Input
                id="template-name"
                placeholder="e.g., Federal Audit Report"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
              />
            </div>
            
            <div className="text-sm text-muted-foreground">
              <p>This template will save:</p>
              <ul className="list-disc list-inside mt-1">
                <li>{selectedFields.length} selected fields</li>
                <li>Export format: {exportFormat.toUpperCase()}</li>
              </ul>
            </div>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSaveTemplateDialog(false)}>Cancel</Button>
            <Button onClick={saveTemplate}>Save Template</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      {/* Load Template Dialog */}
      <Dialog open={showLoadTemplateDialog} onOpenChange={setShowLoadTemplateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Load Export Template</DialogTitle>
            <DialogDescription>Choose a saved template to load field selections and format</DialogDescription>
          </DialogHeader>
          
          <div className="space-y-2 py-4">
            {templates.length > 0 ? (
              templates.map((template, index) => (
                <div key={index} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex-1">
                    <p className="font-medium">{template.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {template.fields.length} fields • {template.format.toUpperCase()}
                    </p>
                  </div>
                  
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => loadTemplate(template)}>
                      Load
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        if (confirm(`Delete template "${template.name}"?`)) {
                          deleteTemplate(index);
                        }
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">
                No saved templates. Save your first template to reuse field selections.
              </p>
            )}
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLoadTemplateDialog(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
