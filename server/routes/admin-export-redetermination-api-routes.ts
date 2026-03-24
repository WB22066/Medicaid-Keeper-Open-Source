import { type Express, Request, Response } from "express";
import type { IStorage } from "../storage";

export function registerAdminExportRedeterminationApiRoutes(
  app: Express,
  storage: IStorage,
  requireStatePortalAccess: (req: Request, res: any, next: any) => Promise<void>
) {
  
  app.get("/api/redetermination-reviews/export-with-history", requireStatePortalAccess, async (req: Request, res: Response) => {
    try {
      const { format, search, status, sortBy, sortDirection, isFinal, dateFrom, dateTo } = req.query;
      const stateFilter = (req as any).stateFilter;
      
      const filters: any = {};
      if (search) filters.search = String(search);
      if (status) filters.status = String(status);
      if (sortBy) filters.sortBy = String(sortBy);
      if (sortDirection) filters.sortDirection = String(sortDirection);
      if (isFinal) filters.isFinal = String(isFinal);
      if (dateFrom) filters.dateFrom = String(dateFrom);
      if (dateTo) filters.dateTo = String(dateTo);
      if (stateFilter) filters.medicaidState = stateFilter;
      
      const reviewsWithHistory = await storage.getRedeterminationReviewsWithHistory(filters);
      
      if (format === 'json') {
        res.json(reviewsWithHistory);
      } else {
        const csvRows = [];
        csvRows.push([
          'Review ID',
          'Enrollee Name',
          'Medicaid ID',
          'Email',
          'Review Period',
          'Current Status',
          'Compliance %',
          'History Entry Type',
          'Changed At',
          'Changed By',
          'Previous Status',
          'New Status',
          'Change Notes'
        ].join(','));

        for (const review of reviewsWithHistory) {
          csvRows.push([
            review.id,
            `"${review.last_name}, ${review.first_name}"`,
            review.medicaid_id || '',
            review.email || '',
            `"${review.review_period_start ? new Date(review.review_period_start).toISOString().split('T')[0] : ''} to ${review.review_period_end ? new Date(review.review_period_end).toISOString().split('T')[0] : ''}"`,
            review.state_label || '',
            review.compliance_percentage || 0,
            'REVIEW',
            review.review_date ? new Date(review.review_date).toISOString() : '',
            review.reviewed_by_first_name && review.reviewed_by_last_name ? `"${review.reviewed_by_first_name} ${review.reviewed_by_last_name}"` : '',
            '',
            '',
            ''
          ].join(','));
          
          if (review.history && review.history.length > 0) {
            for (const history of review.history) {
              csvRows.push([
                review.id,
                '',
                '',
                '',
                '',
                '',
                '',
                'CHANGE',
                history.changed_at ? new Date(history.changed_at).toISOString() : '',
                `"${history.changed_by_name || ''}"`,
                history.previous_state || '',
                history.new_state || '',
                `"${(history.change_notes || '').replace(/"/g, '""')}"`
              ].join(','));
            }
          }
        }

        const csv = csvRows.join('\n');
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=redetermination-reviews-with-history-${new Date().toISOString().split('T')[0]}.csv`);
        res.send(csv);
      }
    } catch (error) {
      console.error("Error exporting redetermination reviews with history:", error);
      res.status(500).json({ message: "Failed to export reviews with history" });
    }
  });

  app.get("/api/redetermination-reviews/export-history", requireStatePortalAccess, async (req: Request, res: Response) => {
    try {
      const { format, search, status, outcome, sortBy } = req.query;
      
      const filters: any = {};
      if (search) filters.search = String(search);
      if (status) filters.status = String(status);
      if (outcome) filters.outcome = String(outcome);
      if (sortBy) filters.sortBy = String(sortBy);
      
      const reviews = await storage.getRedeterminationReviewsHistoryExport(filters);
      
      if (format === 'json') {
        res.json(reviews);
      } else {
        const csvRows = [];
        csvRows.push([
          'Review ID',
          'Enrollee Name',
          'Medicaid ID',
          'Email',
          'Review Period Start',
          'Review Period End',
          'Review Date',
          'Next Review Due',
          'Status',
          'Outcome',
          'Compliant Months',
          'Total Months',
          'Reviewed By',
          'Review Notes',
          'Created At'
        ].join(','));

        for (const review of reviews) {
          csvRows.push([
            review.id,
            `"${review.enrollee_name || ''}"`,
            review.medicaid_id || '',
            review.email || '',
            review.review_period_start ? new Date(review.review_period_start).toISOString().split('T')[0] : '',
            review.review_period_end ? new Date(review.review_period_end).toISOString().split('T')[0] : '',
            review.review_date ? new Date(review.review_date).toISOString().split('T')[0] : '',
            review.next_review_due ? new Date(review.next_review_due).toISOString().split('T')[0] : '',
            review.status || '',
            review.outcome || '',
            review.compliant_months || 0,
            review.total_months || 0,
            `"${review.reviewed_by_name || ''}"`,
            `"${(review.review_notes || '').replace(/"/g, '""')}"`,
            review.created_at ? new Date(review.created_at).toISOString() : ''
          ].join(','));
        }

        const csv = csvRows.join('\n');
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="redetermination-history-${new Date().toISOString().split('T')[0]}.csv"`);
        res.send(csv);
      }
    } catch (error) {
      console.error("Error exporting redetermination review history:", error);
      res.status(500).json({ message: "Failed to export review history" });
    }
  });
}
