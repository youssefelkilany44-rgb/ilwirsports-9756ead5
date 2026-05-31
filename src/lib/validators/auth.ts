import { z } from "zod";

export const emailSchema = z.string().trim().email("Enter a valid email").max(255);
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password too long");

export const signInSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters")
  .max(16, "Username too long")
  .regex(/^[a-zA-Z0-9_]+$/, "Letters, numbers and _ only")
  // Store usernames lowercase so they are case-insensitive across the app and
  // line up with the DB-level unique index on lower(username).
  .transform((s) => s.toLowerCase());

export const signUpSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    displayName: z.string().trim().min(2, "Enter your full name").max(60),
    username: usernameSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const otpEmailSchema = z.object({ email: emailSchema });
export const otpCodeSchema = z.object({
  email: emailSchema,
  token: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const forgotSchema = z.object({ email: emailSchema });
export const resetSchema = z.object({ password: passwordSchema });
