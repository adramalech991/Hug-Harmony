import { z } from "zod";

// --- Shared fields ---
export const phoneRegex = /^\+?[\d\s\-\(\)]{7,15}$/;

// --- User Profile Schema ---
export const userProfileSchema = z.object({
  firstName: z.string().min(1, "First name is required").max(50, "Max 50 characters"),
  lastName: z.string().min(1, "Last name is required").max(50, "Max 50 characters"),
  phoneNumber: z.string().regex(phoneRegex, "Invalid phone format"),
  location: z.string().max(500, "Max 500 characters").optional(),
  location2: z.string().max(500, "Max 500 characters").optional(),
  biography: z.string().max(500, "Max 500 characters").optional(),
  relationshipStatus: z.string().max(50, "Max 50 characters").optional(),
  orientation: z.string().max(50, "Max 50 characters").optional(),
  height: z.string().max(20, "Max 20 characters").optional(),
  ethnicity: z.string().max(50, "Max 50 characters").optional(),
  zodiacSign: z.string().max(20, "Max 20 characters").optional(),
  favoriteColor: z.string().max(30, "Max 30 characters").optional(),
  favoriteMedia: z.string().max(100, "Max 100 characters").optional(),
  petOwnership: z.string().max(50, "Max 50 characters").optional(),
});

// --- Professional Profile Schema ---
export const professionalProfileSchema = z.object({
  biography: z.string().min(1, "Required").max(500, "Max 500 characters"),
  rate: z.number().positive("Must be positive").max(10000, "Max 10,000"),
  venue: z.enum(["host", "visit", "both"], {
    errorMap: () => ({ message: "Invalid selection" }),
  }),
  videoRate: z.number().positive("Must be positive").max(10000, "Max 10,000").optional().nullable(),
  offersVideo: z.boolean().default(false),
  paymentAcceptanceMethods: z.array(z.string()).optional(),
});
