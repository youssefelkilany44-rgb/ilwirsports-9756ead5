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

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(2, "Name too short").max(60),
});

export const otpEmailSchema = z.object({ email: emailSchema });
export const otpCodeSchema = z.object({
  email: emailSchema,
  token: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const forgotSchema = z.object({ email: emailSchema });
export const resetSchema = z.object({ password: passwordSchema });
