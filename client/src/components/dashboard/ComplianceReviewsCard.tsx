import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FileText, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { RedeterminationReview } from "@shared/schema";

interface RedeterminationReviewCardProps {
  review: RedeterminationReview;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  isLoading: boolean;
  complianceTimeline: any;
  expandedReviewId: string | null;
  onExpandedReviewChange: (id: string | null) => void;
  RedeterminationReviewCard: React.ComponentType<any>;
}

interface ComplianceReviewsCardProps {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  isLoading: boolean;
  complianceTimeline: any;
  redeterminationReviews: RedeterminationReview[];
  expandedReviewId: string | null;
  onExpandedReviewChange: (id: string | null) => void;
  RedeterminationReviewCard: React.ComponentType<any>;
  userId: string | undefined;
}

export function ComplianceReviewsCard({
  expanded,
  onExpandedChange,
  isLoading,
  complianceTimeline,
  redeterminationReviews,
  expandedReviewId,
  onExpandedReviewChange,
  RedeterminationReviewCard,
  userId,
}: ComplianceReviewsCardProps) {
  const { t } = useLanguage();
  return (
    <Card id="compliance-review-card">
      <Collapsible open={expanded} onOpenChange={onExpandedChange}>
        <CollapsibleTrigger asChild>
          <div className="w-full cursor-pointer">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-gray-900" aria-hidden="true" />
                {t("redeterminationReviews")}
                {expanded ? (
                  <ChevronDown className="w-4 h-4 ml-2" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-4 h-4 ml-2" aria-hidden="true" />
                )}
              </CardTitle>
              <CardDescription>
                {t("viewRedeterminationReviewHistory")}
              </CardDescription>
            </CardHeader>
          </div>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : complianceTimeline ? (
              <>
                {isLoading ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                ) : redeterminationReviews.length > 0 ? (
                  <div className="space-y-4">
                    {redeterminationReviews
                      .sort((a, b) => new Date(b.reviewPeriodEnd).getTime() - new Date(a.reviewPeriodStart).getTime())
                      .map((review) => (
                      <RedeterminationReviewCard 
                        key={review.id} 
                        review={review} 
                        userId={userId}
                        expanded={expandedReviewId === review.id}
                        onExpandedChange={(isExpanded: boolean) => onExpandedReviewChange(isExpanded ? review.id : null)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-center p-8 text-muted-foreground text-sm">
                    {t("noRedeterminationReviewsYet")}
                  </div>
                )}
              </>
            ) : (
              <div className="text-center p-8 text-muted-foreground">
                {t("noComplianceDataAvailable")}
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
