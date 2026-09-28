import { z } from "zod";

export const searchSchema = z.object({
  q: z.string().min(2, "Search query must be at least 2 characters").max(100, "Search query is too long").optional().default(""),
  type: z.enum([
    "all",
    "users",
    "professionals",
    "posts",
    "messages",
    "appointments",
    "merchandise",
    "reviews",
  ]).optional().default("all"),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(50).default(20),
});
