import { RedeterminationReviewDetail } from "@/components/redetermination-review-detail";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TestReviewDetailPage() {
  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-6xl mx-auto space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Phase 3 Test: Review Detail with Real Data</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">
              Testing RedeterminationReviewDetail component with real database data
            </p>
          </CardContent>
        </Card>
        
        <RedeterminationReviewDetail 
          reviewId="fcaa63c9-2406-42fc-b3b7-e2eb6792576e"
          onBack={() => {
            console.log('Back button clicked');
            window.history.back();
          }}
        />
      </div>
    </div>
  );
}
