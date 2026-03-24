// Serverless registration API route
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServerlessDb } from '../server/serverless';
import { users } from '../shared/schema';
import { eq } from 'drizzle-orm';
import { generateToken } from '../server/auth-jwt';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { registerSchema } from '../shared/schema';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    const validatedData = registerSchema.parse(req.body);
    const db = getServerlessDb();

    // Check for existing email
    const existingEmail = await db.select().from(users).where(eq(users.email, validatedData.email)).then(rows => rows[0]);
    if (existingEmail) {
      return res.status(400).json({ 
        message: "This email address is already registered. Please use a different email or try logging in instead.",
        field: "email"
      });
    }

    // Check for existing cell number
    const existingPhone = await db.select().from(users).where(eq(users.cellNumber, validatedData.cellNumber)).then(rows => rows[0]);
    if (existingPhone) {
      return res.status(400).json({ 
        message: "This phone number is already registered. Please use a different phone number or try logging in instead.",
        field: "cellNumber"
      });
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(validatedData.password, saltRounds);

    // Generate email verification token
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const verificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    // Create user
    const [newUser] = await db
      .insert(users)
      .values({
        username: validatedData.username?.trim(),
        password: hashedPassword,
        email: validatedData.email?.trim(),
        firstName: validatedData.firstName,
        lastName: validatedData.lastName,
        address: validatedData.address,
        city: validatedData.city,
        state: validatedData.state,
        zipCode: validatedData.zipCode,
        cellNumber: validatedData.cellNumber,
        preferredLanguage: validatedData.preferredLanguage,
        requiredMonthlyHours: validatedData.requiredMonthlyHours,
        emailVerificationToken: verificationToken,
        emailVerificationExpiry: verificationExpiry,
        profileImageUrl: null,
        oauthProvider: null,
        oauthId: null
      })
      .returning();

    // Remove sensitive information
    const { password, resetToken, emailVerificationToken: token, ...safeUser } = newUser;

    res.status(201).json({
      message: 'Registration successful. Please check your email to verify your account.',
      user: safeUser
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
}