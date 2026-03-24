import { Button } from "@/components/ui/button";
import { Edit, Trash2, RefreshCw, Upload, Download } from "lucide-react";

interface ActionButtonProps {
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  size?: "sm" | "lg" | "default";
  className?: string;
}

export function EditButton({ onClick, disabled = false, title = "Edit", size = "sm", className = "" }: ActionButtonProps) {
  return (
    <Button
      variant="ghost"
      size={size}
      onClick={onClick}
      disabled={disabled}
      className={`h-6 w-6 p-0 text-blue-600 hover:text-blue-700 ${className}`}
      title={title}
      aria-label={title}
    >
      <Edit className="h-3 w-3" aria-hidden="true" />
    </Button>
  );
}

export function DeleteButton({ onClick, disabled = false, title = "Delete", size = "sm", className = "" }: ActionButtonProps) {
  return (
    <Button
      variant="ghost"
      size={size}
      onClick={onClick}
      disabled={disabled}
      className={`h-6 w-6 p-0 text-red-600 hover:text-red-700 ${className}`}
      title={title}
      aria-label={title}
    >
      <Trash2 className="h-3 w-3" aria-hidden="true" />
    </Button>
  );
}

export function ResubmitButton({ onClick, disabled = false, title = "Resubmit", size = "sm", className = "" }: ActionButtonProps) {
  return (
    <Button
      variant="ghost"
      size={size}
      onClick={onClick}
      disabled={disabled}
      className={`h-7 w-7 p-0 text-green-600 hover:text-green-700 ${className}`}
      title={title}
      aria-label={title}
    >
      <RefreshCw className="h-3 w-3" aria-hidden="true" />
    </Button>
  );
}

export function UploadButton({ onClick, disabled = false, title = "Upload", size = "sm", className = "" }: ActionButtonProps) {
  return (
    <Button
      variant="ghost"
      size={size}
      onClick={onClick}
      disabled={disabled}
      className={`h-6 w-6 p-0 text-blue-600 hover:text-blue-700 ${className}`}
      title={title}
      aria-label={title}
    >
      <Upload className="h-3 w-3" aria-hidden="true" />
    </Button>
  );
}

export function DownloadButton({ onClick, disabled = false, title = "Download", size = "sm", className = "" }: ActionButtonProps) {
  return (
    <Button
      variant="ghost"
      size={size}
      onClick={onClick}
      disabled={disabled}
      className={`h-6 w-6 p-0 text-blue-600 hover:text-blue-700 ${className}`}
      title={title}
      aria-label={title}
    >
      <Download className="h-3 w-3" aria-hidden="true" />
    </Button>
  );
}