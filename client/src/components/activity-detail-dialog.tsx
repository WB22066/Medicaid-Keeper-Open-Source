import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActivityForm } from "@/components/activity-form";

interface ActivityDetailDialogProps {
  activity: any | null;
  enrolleeData: any;
  open: boolean;
  onClose: () => void;
}

export function ActivityDetailDialog({ activity, enrolleeData, open, onClose }: ActivityDetailDialogProps) {
  if (!activity) return null;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Activity Details</DialogTitle>
          {activity.source && (
            <p className="text-sm text-muted-foreground mt-1">
              ({activity.source}) - Read-only view
            </p>
          )}
        </DialogHeader>
        <ActivityForm
          activity={activity}
          readOnly={true}
          enrolleeData={enrolleeData}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
