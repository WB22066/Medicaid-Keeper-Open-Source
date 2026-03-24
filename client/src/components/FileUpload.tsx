import { useState, useRef, DragEvent, ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Upload, X, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ExistingFile {
  id: string;
  name: string;
  size?: number;
  url?: string;
}

interface FileUploadProps {
  // Behavior
  multiple?: boolean;
  disabled?: boolean;
  
  // File restrictions
  accept?: string;
  maxSize?: number; // in bytes
  maxFiles?: number;
  validateMimeType?: boolean; // Strict MIME type validation
  
  // UI customization
  variant?: "button" | "dropzone" | "card";
  label?: string;
  description?: string;
  showFileList?: boolean;
  className?: string;
  
  // Existing files
  existingFiles?: ExistingFile[];
  onRemoveExisting?: (fileId: string) => void;
  
  // Callbacks
  onFilesSelected: (files: File[]) => void;
  onFileRemoved?: (index: number) => void;
  onValidationError?: (error: string) => void;
  
  // External control
  selectedFiles?: File[]; // Controlled mode
  onClear?: () => void;
}

const formatFileSize = (bytes?: number): string => {
  if (!bytes) return "Unknown size";
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
};

const getAcceptedFileTypes = (accept?: string): string => {
  if (!accept) return "All file types";
  
  const typeMap: Record<string, string> = {
    "images": ".jpg,.jpeg,.png,.gif",
    "documents": ".pdf,.doc,.docx,.txt",
    "spreadsheets": ".csv,.xls,.xlsx",
  };
  
  return typeMap[accept] || accept;
};

const getMimeTypesFromAccept = (accept?: string): string[] => {
  if (!accept) return [];
  
  const mimeTypeMap: Record<string, string[]> = {
    ".csv": ["text/csv"],
    ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ".xls": ["application/vnd.ms-excel"],
    ".pdf": ["application/pdf"],
    ".doc": ["application/msword"],
    ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ".jpg": ["image/jpeg"],
    ".jpeg": ["image/jpeg"],
    ".png": ["image/png"],
    ".gif": ["image/gif"],
  };
  
  const extensions = accept.split(",").map(ext => ext.trim());
  const mimeTypes: string[] = [];
  
  extensions.forEach(ext => {
    if (mimeTypeMap[ext]) {
      mimeTypes.push(...mimeTypeMap[ext]);
    }
  });
  
  return mimeTypes;
};

export function FileUpload({
  multiple = false,
  disabled = false,
  accept,
  maxSize = 10 * 1024 * 1024, // 10MB default
  maxFiles,
  validateMimeType = false,
  variant = "button",
  label,
  description,
  showFileList = true,
  className,
  existingFiles = [],
  onRemoveExisting,
  onFilesSelected,
  onFileRemoved,
  onValidationError,
  selectedFiles: controlledFiles,
}: FileUploadProps) {
  const [internalFiles, setInternalFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Use controlled or uncontrolled mode
  const selectedFiles = controlledFiles !== undefined ? controlledFiles : internalFiles;
  const setSelectedFiles = controlledFiles !== undefined ? () => {} : setInternalFiles;

  const acceptString = accept ? getAcceptedFileTypes(accept) : undefined;
  const allowedMimeTypes = validateMimeType ? getMimeTypesFromAccept(accept) : [];

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    processFiles(files);
  };

  const processFiles = (files: File[]) => {
    if (disabled) return;

    // Validate MIME types if strict validation is enabled
    if (validateMimeType && allowedMimeTypes.length > 0) {
      const invalidFiles = files.filter(file => !allowedMimeTypes.includes(file.type));
      if (invalidFiles.length > 0) {
        const error = `Invalid file type. Please upload ${accept} files only.`;
        onValidationError?.(error);
        console.warn(`Rejected files with invalid MIME types:`, invalidFiles.map(f => `${f.name} (${f.type})`));
        return;
      }
    }

    // Validate file size
    const oversizedFiles: File[] = [];
    const validFiles = files.filter(file => {
      if (file.size > maxSize) {
        oversizedFiles.push(file);
        return false;
      }
      return true;
    });

    if (oversizedFiles.length > 0) {
      const error = `File too large. Maximum size is ${formatFileSize(maxSize)}`;
      onValidationError?.(error);
      console.warn(`Rejected oversized files:`, oversizedFiles.map(f => f.name));
      return;
    }

    // Limit number of files
    let filesToAdd = validFiles;
    if (maxFiles) {
      const remainingSlots = maxFiles - selectedFiles.length - existingFiles.length;
      filesToAdd = validFiles.slice(0, remainingSlots);
    }

    if (!multiple && filesToAdd.length > 0) {
      const newFiles = [filesToAdd[0]];
      if (controlledFiles === undefined) {
        setSelectedFiles(newFiles);
      }
      onFilesSelected(newFiles);
    } else {
      const newFiles = [...selectedFiles, ...filesToAdd];
      if (controlledFiles === undefined) {
        setSelectedFiles(newFiles);
      }
      onFilesSelected(newFiles);
    }

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const removeFile = (index: number) => {
    const newFiles = selectedFiles.filter((_, i) => i !== index);
    if (controlledFiles === undefined) {
      setSelectedFiles(newFiles);
    }
    onFilesSelected(newFiles);
    onFileRemoved?.(index);
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    
    if (disabled) return;
    
    const files = Array.from(e.dataTransfer.files);
    processFiles(files);
  };

  const renderFileList = () => {
    if (!showFileList) return null;

    const hasFiles = existingFiles.length > 0 || selectedFiles.length > 0;
    if (!hasFiles) return null;

    return (
      <div className="space-y-2 mt-4">
        {/* Existing files */}
        {existingFiles.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-medium text-gray-700">Existing Files</h4>
            {existingFiles.map((file) => (
              <div
                key={file.id}
                className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg"
              >
                <div className="flex items-center flex-1 min-w-0">
                  <FileText className="text-blue-500 mr-3 flex-shrink-0" size={20} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900 truncate">{file.name}</p>
                    <p className="text-xs text-gray-500">{formatFileSize(file.size)}</p>
                  </div>
                </div>
                {onRemoveExisting && !disabled && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onRemoveExisting(file.id)}
                    className="text-gray-400 hover:text-red-500 flex-shrink-0"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X size={16} aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* New selected files */}
        {selectedFiles.length > 0 && (
          <div className="space-y-2">
            {existingFiles.length > 0 && (
              <h4 className="text-sm font-medium text-gray-700">New Files</h4>
            )}
            {selectedFiles.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg"
              >
                <div className="flex items-center flex-1 min-w-0">
                  <Upload className="text-green-500 mr-3 flex-shrink-0" size={20} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900 truncate">{file.name}</p>
                    <p className="text-xs text-gray-500">{formatFileSize(file.size)}</p>
                  </div>
                </div>
                {!disabled && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeFile(index)}
                    className="text-gray-400 hover:text-red-500 flex-shrink-0"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X size={16} aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  if (variant === "dropzone") {
    return (
      <div className={className}>
        {label && <Label className="block text-sm font-medium text-gray-700 mb-2">{label}</Label>}
        {description && <p className="text-xs text-gray-500 mb-2">{description}</p>}
        
        <div
          className={cn(
            "flex flex-col items-center justify-center w-full h-40 border-2 border-dashed rounded-lg cursor-pointer transition-colors",
            isDragging ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:bg-gray-50",
            disabled && "opacity-50 cursor-not-allowed"
          )}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => !disabled && fileInputRef.current?.click()}
        >
          <div className="flex flex-col items-center justify-center pt-5 pb-6">
            <Upload className={cn("w-10 h-10 mb-3", isDragging ? "text-blue-500" : "text-gray-400")} />
            <p className="mb-2 text-sm text-gray-500">
              <span className="font-semibold">Click to upload</span> or drag and drop
            </p>
            <p className="text-xs text-gray-500">
              {acceptString || "All file types"} • Max {formatFileSize(maxSize)}
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            multiple={multiple}
            accept={acceptString}
            onChange={handleFileChange}
            disabled={disabled}
            data-testid="file-input"
          />
        </div>
        
        {renderFileList()}
      </div>
    );
  }

  if (variant === "card") {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="text-sm">{label || "Upload Files"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {description && <p className="text-xs text-gray-500">{description}</p>}
          
          <div>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              multiple={multiple}
              accept={acceptString}
              onChange={handleFileChange}
              disabled={disabled}
              data-testid="file-input"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled}
              data-testid="upload-button"
            >
              <Upload size={14} className="mr-2" />
              Select Files
            </Button>
          </div>
          
          {renderFileList()}
        </CardContent>
      </Card>
    );
  }

  // Default button variant
  return (
    <div className={className}>
      {label && <Label className="block text-sm font-medium text-gray-700 mb-2">{label}</Label>}
      {description && <p className="text-xs text-gray-500 mb-2">{description}</p>}
      
      <div className="space-y-2">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          multiple={multiple}
          accept={acceptString}
          onChange={handleFileChange}
          disabled={disabled}
          data-testid="file-input"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          data-testid="upload-button"
        >
          <Upload size={14} className="mr-2" />
          {multiple ? "Add Files" : "Select File"}
        </Button>
      </div>
      
      {renderFileList()}
    </div>
  );
}
