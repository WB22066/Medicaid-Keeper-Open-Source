import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Eye, ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";

interface AttachmentViewerProps {
  isOpen: boolean;
  onClose: () => void;
  fileUrl: string;
  downloadUrl?: string; // Optional separate download URL
  fileName: string;
  fileType: string;
}

export function AttachmentViewer({
  isOpen,
  onClose,
  fileUrl,
  downloadUrl,
  fileName,
  fileType,
}: AttachmentViewerProps) {
  const [zoom, setZoom] = useState(100);

  const isImage = fileType.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(fileName);
  const isPDF = fileType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = downloadUrl || fileUrl; // Use downloadUrl if provided, fallback to fileUrl
    link.download = fileName;
    link.click();
  };

  const handleZoomIn = () => {
    setZoom(prev => Math.min(prev + 25, 200));
  };

  const handleZoomOut = () => {
    setZoom(prev => Math.max(prev - 25, 50));
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl h-[90vh] flex flex-col p-0">
        <DialogHeader className="px-6 py-4 border-b dark:border-gray-700">
          <div className="flex items-center justify-between gap-4 pr-10">
            <DialogTitle className="text-lg font-semibold truncate" data-testid="text-viewer-filename">
              {fileName}
            </DialogTitle>
            <div className="flex items-center gap-2 flex-shrink-0">
              {isImage && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleZoomOut}
                    disabled={zoom <= 50}
                    data-testid="button-zoom-out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </Button>
                  <span className="text-sm text-muted-foreground min-w-[3rem] text-center">
                    {zoom}%
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleZoomIn}
                    disabled={zoom >= 200}
                    data-testid="button-zoom-in"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownload}
                data-testid="button-download-attachment"
              >
                <Download className="w-4 h-4 mr-2" />
                Download
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-auto bg-gray-50 dark:bg-gray-900">
          {isImage ? (
            <div className="flex items-center justify-center min-h-full p-4">
              <img
                src={fileUrl}
                alt={fileName}
                style={{ 
                  maxWidth: `${zoom}%`,
                  height: 'auto',
                  objectFit: 'contain'
                }}
                className="rounded shadow-lg"
                data-testid="img-attachment-preview"
              />
            </div>
          ) : isPDF ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center space-y-4">
                <div className="text-6xl">📄</div>
                <p className="text-lg font-medium text-gray-900 dark:text-gray-100">
                  {fileName}
                </p>
                <p className="text-sm text-muted-foreground">
                  PDF files open in a new tab for better viewing experience
                </p>
                <div className="flex gap-3 justify-center">
                  <Button 
                    onClick={() => window.open(fileUrl, '_blank')}
                    size="lg"
                    data-testid="button-open-pdf"
                  >
                    <Eye className="w-4 h-4 mr-2" />
                    Open PDF
                  </Button>
                  <Button 
                    onClick={handleDownload}
                    variant="outline"
                    size="lg"
                    data-testid="button-download-pdf"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Download
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <p className="text-muted-foreground mb-4">
                  Preview not available for this file type
                </p>
                <Button onClick={handleDownload} data-testid="button-download-fallback">
                  <Download className="w-4 h-4 mr-2" />
                  Download {fileName}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
