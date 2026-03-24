import { useState, useRef, useImperativeHandle, forwardRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Upload } from "lucide-react";

export interface AttachmentUploadFormHandle {
  reset: () => void;
}

interface AttachmentUploadFormProps {
  onUpload: (file: File, description?: string) => void;
  isUploading?: boolean;
  accept?: string;
  maxSizeMB?: number;
  title?: string;
  showTitle?: boolean;
  testIdPrefix?: string;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

export const AttachmentUploadForm = forwardRef<AttachmentUploadFormHandle, AttachmentUploadFormProps>(({
  onUpload,
  isUploading = false,
  accept = ".pdf,.doc,.docx,.jpg,.jpeg,.png,.txt,.csv,.xlsx,.xls",
  maxSizeMB = 5,
  title = "Upload Attachment",
  showTitle = true,
  testIdPrefix = "attachment",
}, ref) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setSelectedFile(null);
    setDescription("");
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  useImperativeHandle(ref, () => ({
    reset: resetForm
  }));

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (maxSizeMB && file.size > maxSizeMB * 1024 * 1024) {
        setError(`File size must be less than ${maxSizeMB}MB`);
        setSelectedFile(null);
        return;
      }
      setError(null);
      setSelectedFile(file);
    }
  };

  const handleUpload = () => {
    if (selectedFile) {
      onUpload(selectedFile, description || undefined);
    }
  };

  return (
    <div className="space-y-3">
      {showTitle && <h4 className="font-semibold text-sm">{title}</h4>}
      <div className="space-y-2">
        <div>
          <Label htmlFor={`${testIdPrefix}-file-upload`}>Select File</Label>
          <Input
            id={`${testIdPrefix}-file-upload`}
            ref={fileInputRef}
            type="file"
            onChange={handleFileChange}
            accept={accept}
            data-testid={`input-${testIdPrefix}-file`}
          />
          {selectedFile && (
            <p className="text-sm text-muted-foreground mt-1">
              Selected: {selectedFile.name} ({formatFileSize(selectedFile.size)})
            </p>
          )}
          {error && (
            <p className="text-sm text-destructive mt-1">{error}</p>
          )}
        </div>

        <div>
          <Label htmlFor={`${testIdPrefix}-description`}>Description (Optional)</Label>
          <Textarea
            id={`${testIdPrefix}-description`}
            placeholder="Add a note about this document..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            data-testid={`input-${testIdPrefix}-description`}
          />
        </div>

        <Button
          onClick={handleUpload}
          disabled={!selectedFile || isUploading}
          variant="outline"
          data-testid={`button-${testIdPrefix}-upload`}
        >
          <Upload className="h-4 w-4 mr-2" />
          {isUploading ? "Uploading..." : "Upload"}
        </Button>
      </div>
    </div>
  );
});

AttachmentUploadForm.displayName = "AttachmentUploadForm";
