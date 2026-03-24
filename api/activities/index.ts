// Serverless API route for activities
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServerlessDb } from '../../server/serverless';
import { activities, users } from '../../shared/schema';
import { eq, desc } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import { insertActivitySchema } from '../../shared/schema';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    // Authenticate user
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret') as any;
    const userId = decoded.userId;

    const db = getServerlessDb();

    if (req.method === 'GET') {
      // Get user's activities
      const userActivities = await db
        .select()
        .from(activities)
        .where(eq(activities.userId, userId))
        .orderBy(desc(activities.date));

      res.json(userActivities);
    } else if (req.method === 'POST') {
      // Create new activity
      const validatedData = insertActivitySchema.parse(req.body);
      
      const [newActivity] = await db
        .insert(activities)
        .values({
          ...validatedData,
          userId,
          hours: validatedData.hours.toString(),
        })
        .returning();

      res.status(201).json(newActivity);
    } else {
      res.status(405).json({ message: 'Method not allowed' });
    }
  } catch (error) {
    console.error('Error in /api/activities:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
}