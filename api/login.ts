// Serverless login API route
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServerlessDb } from '../server/serverless';
import { users } from '../shared/schema';
import { eq } from 'drizzle-orm';
import { generateToken } from '../server/auth-jwt';
import bcrypt from 'bcrypt';
import { loginSchema } from '../shared/schema';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    const validatedData = loginSchema.parse(req.body);
    const db = getServerlessDb();

    // Find user by username or email
    const trimmedUsername = validatedData.username?.trim();
    
    let user = await db.select().from(users).where(eq(users.username, trimmedUsername)).then(rows => rows[0]);
    if (!user) {
      user = await db.select().from(users).where(eq(users.email, trimmedUsername)).then(rows => rows[0]);
    }

    if (!user || !user.password) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(validatedData.password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Check email verification
    if (!user.emailVerified) {
      return res.status(403).json({ 
        message: "Your email address has not been verified. Please check your inbox and click the verification link to activate your account.",
        emailNotVerified: true,
        email: user.email
      });
    }

    // Generate JWT token
    const token = generateToken(user);
    
    // Remove sensitive information
    const { password, resetToken, emailVerificationToken, ...safeUser } = user;

    res.json({
      message: 'Login successful',
      token,
      user: safeUser
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
}