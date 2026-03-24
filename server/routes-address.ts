import { Router } from "express";
import { z } from "zod";
import { createGoogleValidator } from "./google-address-validation.js";

const router = Router();

// Address validation schema
const validateAddressSchema = z.object({
  address1: z.string().optional(),
  address2: z.string().min(1, "Street address is required"),
  city: z.string().min(1, "City is required"),
  state: z.string().length(2, "State must be 2 characters"),
  zip5: z.string().regex(/^\d{5}$/, "ZIP code must be 5 digits")
});

const zipLookupSchema = z.object({
  city: z.string().min(1, "City is required"),
  state: z.string().length(2, "State must be 2 characters")
});

// Validate address endpoint
router.post("/validate", async (req, res) => {
  try {
    const validator = createGoogleValidator();
    
    if (!validator) {
      return res.status(503).json({ 
        error: "Address validation service not available",
        message: "Google Maps API not configured. Please set GOOGLE_MAPS_API_KEY environment variable."
      });
    }

    const validatedData = validateAddressSchema.parse(req.body);
    const result = await validator.validateAddress(validatedData);
    
    res.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ 
        error: "Invalid address data",
        details: error.errors
      });
    }
    
    console.error("Address validation error:", error);
    res.status(500).json({ 
      error: "Address validation failed",
      message: error instanceof Error ? error.message : "Unknown error"
    });
  }
});

// ZIP code lookup endpoint
router.post("/lookup-zip", async (req, res) => {
  try {
    const validator = createGoogleValidator();
    
    if (!validator) {
      return res.status(503).json({ 
        error: "ZIP lookup service not available",
        message: "Google Maps API not configured"
      });
    }

    const validatedData = zipLookupSchema.parse(req.body);
    const zipCodes = await validator.lookupZipCode(validatedData.city, validatedData.state);
    
    res.json({ zipCodes });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ 
        error: "Invalid lookup data",
        details: error.errors
      });
    }
    
    console.error("ZIP lookup error:", error);
    res.status(500).json({ 
      error: "ZIP lookup failed",
      message: error instanceof Error ? error.message : "Unknown error"
    });
  }
});

// Get validation service status
router.get("/status", (req, res) => {
  const validator = createGoogleValidator();
  const available = validator !== null;
  
  res.json({
    google: {
      available,
      message: available 
        ? "Google Address Validation is available" 
        : "Google validation service not configured properly",
      debug: available ? "Service ready" : "Check GOOGLE_MAPS_API_KEY configuration"
    }
  });
});

// Debug endpoint to test Google validation
router.post("/debug", async (req, res) => {
  try {
    const validator = createGoogleValidator();
    
    if (!validator) {
      return res.status(503).json({ error: "Google Maps API not configured" });
    }

    const testAddress = {
      address2: "1600 Amphitheatre Parkway",
      city: "Mountain View",
      state: "CA",
      zip5: "94043"
    };

    const result = await validator.validateAddress(testAddress);
    
    res.json({
      input: testAddress,
      result: result,
      service: "Google Address Validation API"
    });
  } catch (error) {
    res.status(500).json({ 
      error: error instanceof Error ? error.message : 'Unknown error' 
    });
  }
});

export default router;