// Serverless API route for Vercel deployment
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServerlessDb } from '../../server/serverless';
import { users } from '../../shared/schema';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    // Extract JWT token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret') as any;
    
    // Get user from database
    const db = getServerlessDb();
    const [user] = await db.select().from(users).where(eq(users.id, decoded.userId));
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Remove sensitive information
    const { password, resetToken, emailVerificationToken, ...safeUser } = user;
    
    res.json(safeUser);
  } catch (error) {
    console.error('Error in /api/auth/user:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
}