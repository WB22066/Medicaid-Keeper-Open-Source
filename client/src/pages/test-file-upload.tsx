import { useState } from "react";
import { FileUpload, type ExistingFile } from "@/components/FileUpload";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, CheckCircle } from "lucide-react";
import { Link } from "wouter";

const mockExistingFiles: ExistingFile[] = [
  { id: "1", name: "paystub_january.pdf", size: 245000 },
  { id: "2", name: "certificate_completion.jpg", size: 1890000 },
  { id: "3", name: "work_verification.docx", size: 456000 },
];

export default function TestFileUpload() {
  // State for different examples
  const [singleFile, setSingleFile] = useState<File[]>([]);
  const [multipleFiles, setMultipleFiles] = useState<File[]>([]);
  const [dropzoneFiles, setDropzoneFiles] = useState<File[]>([]);
  const [cardFiles, setCardFiles] = useState<File[]>([]);
  const [filesWithExisting, setFilesWithExisting] = useState<File[]>([]);
  const [existingFiles, setExistingFiles] = useState<ExistingFile[]>(mockExistingFiles);
  const [csvFile, setCsvFile] = useState<File[]>([]);

  const handleRemoveExisting = (fileId: string) => {
    setExistingFiles(prev => prev.filter(f => f.id !== fileId));
  };

  const resetAll = () => {
    setSingleFile([]);
    setMultipleFiles([]);
    setDropzoneFiles([]);
    setCardFiles([]);
    setFilesWithExisting([]);
    setCsvFile([]);
    setExistingFiles(mockExistingFiles);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <Link href="/">
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back
                </Button>
              </Link>
              <h1 className="text-3xl font-bold">FileUpload Component Test Page</h1>
            </div>
            <p className="text-gray-600">Test all variations of the reusable FileUpload component</p>
          </div>
          <Button onClick={resetAll} variant="outline">
            Reset All
          </Button>
        </div>

        {/* Grid layout for examples */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* Example 1: Single File Upload (Button Variant) */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Example 1: Single File
                <Badge variant="outline">Button Variant</Badge>
              </CardTitle>
              <CardDescription>
                Like batch import - single CSV file only
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FileUpload
                onFilesSelected={setSingleFile}
                label="Upload File"
                description="Select a single file (max 10MB)"
                accept=".pdf,.doc,.docx"
              />
              {singleFile.length > 0 && (
                <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2">
                  <CheckCircle className="text-green-500" size={16} />
                  <span className="text-sm text-green-700">File selected: {singleFile[0].name}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Example 2: Multiple Files (Button Variant) */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Example 2: Multiple Files
                <Badge variant="outline">Button Variant</Badge>
              </CardTitle>
              <CardDescription>
                Select multiple files with file list preview
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FileUpload
                multiple
                onFilesSelected={setMultipleFiles}
                label="Upload Multiple Files"
                description="Select multiple documents (max 5MB each)"
                maxSize={5 * 1024 * 1024}
                accept="images,documents"
              />
              {multipleFiles.length > 0 && (
                <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <p className="text-sm text-blue-700 font-medium">{multipleFiles.length} file(s) selected</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Example 3: Drag-and-Drop Dropzone */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Example 3: Drag & Drop
                <Badge variant="outline">Dropzone Variant</Badge>
              </CardTitle>
              <CardDescription>
                Like parse page - drag files or click to upload
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FileUpload
                variant="dropzone"
                multiple
                onFilesSelected={setDropzoneFiles}
                label="Upload Documents"
                description="Drag files here or click to browse"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                maxSize={10 * 1024 * 1024}
              />
            </CardContent>
          </Card>

          {/* Example 4: Card Variant */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Example 4: Card Style
                <Badge variant="outline">Card Variant</Badge>
              </CardTitle>
              <CardDescription>
                Like dashboard attachments - compact card UI
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FileUpload
                variant="card"
                onFilesSelected={setCardFiles}
                label="Upload Attachment"
                description="Select a file to attach to this review"
                accept=".pdf,.jpg,.png"
              />
            </CardContent>
          </Card>

          {/* Example 5: With Existing Files */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Example 5: With Existing Attachments
                <Badge variant="outline">Button Variant</Badge>
              </CardTitle>
              <CardDescription>
                Like activity form - shows existing attachments (blue) and new files (green)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FileUpload
                multiple
                onFilesSelected={setFilesWithExisting}
                existingFiles={existingFiles}
                onRemoveExisting={handleRemoveExisting}
                label="Activity Attachments"
                description="Add supporting documents to this activity (max 5MB each)"
                maxSize={5 * 1024 * 1024}
                accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
              />
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg">
                  <p className="text-xs font-medium text-gray-600 mb-1">Existing Files</p>
                  <p className="text-2xl font-bold text-blue-600">{existingFiles.length}</p>
                </div>
                <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg">
                  <p className="text-xs font-medium text-gray-600 mb-1">New Files</p>
                  <p className="text-2xl font-bold text-green-600">{filesWithExisting.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Example 6: CSV Only (Batch Import Use Case) */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Example 6: CSV/Excel Only
                <Badge variant="outline">Dropzone Variant</Badge>
              </CardTitle>
              <CardDescription>
                Batch import - only accept spreadsheet files
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FileUpload
                variant="dropzone"
                onFilesSelected={setCsvFile}
                accept=".csv,.xlsx,.xls"
                label="Upload Spreadsheet"
                description="Drag a CSV or Excel file here"
                maxSize={20 * 1024 * 1024}
              />
              {csvFile.length > 0 && (
                <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg">
                  <p className="text-sm text-green-700 font-medium">Ready to process: {csvFile[0].name}</p>
                  <p className="text-xs text-green-600 mt-1">
                    Size: {(csvFile[0].size / 1024).toFixed(0)} KB
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Example 7: Disabled State */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Example 7: Disabled State
                <Badge variant="secondary">Disabled</Badge>
              </CardTitle>
              <CardDescription>
                Shows how the component looks when disabled
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FileUpload
                variant="dropzone"
                disabled
                onFilesSelected={() => {}}
                label="Upload Disabled"
                description="This upload is currently disabled"
              />
            </CardContent>
          </Card>
        </div>

        {/* Summary Card */}
        <Card className="bg-blue-50 border-blue-200">
          <CardHeader>
            <CardTitle>Component Features</CardTitle>
            <CardDescription>All the capabilities built into the FileUpload component</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div className="flex items-start gap-2">
                <CheckCircle className="text-green-500 mt-0.5" size={16} />
                <div>
                  <p className="text-sm font-medium">Multiple Variants</p>
                  <p className="text-xs text-gray-600">Button, Dropzone, Card</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle className="text-green-500 mt-0.5" size={16} />
                <div>
                  <p className="text-sm font-medium">Drag & Drop</p>
                  <p className="text-xs text-gray-600">Optional drag-and-drop</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle className="text-green-500 mt-0.5" size={16} />
                <div>
                  <p className="text-sm font-medium">File Type Filtering</p>
                  <p className="text-xs text-gray-600">Accept specific types</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle className="text-green-500 mt-0.5" size={16} />
                <div>
                  <p className="text-sm font-medium">Size Validation</p>
                  <p className="text-xs text-gray-600">Configurable max size</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle className="text-green-500 mt-0.5" size={16} />
                <div>
                  <p className="text-sm font-medium">Existing Files</p>
                  <p className="text-xs text-gray-600">Show current attachments</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle className="text-green-500 mt-0.5" size={16} />
                <div>
                  <p className="text-sm font-medium">Consistent Styling</p>
                  <p className="text-xs text-gray-600">Blue (existing) / Green (new)</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
