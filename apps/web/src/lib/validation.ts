import { z } from "zod";

// Same rules as StrongPasswordValidator on the backend.
export const passwordRules = [
  { id: "len", label: "12–72 characters", test: (v: string) => v.length >= 12 && v.length <= 72 },
  { id: "upper", label: "Uppercase letter", test: (v: string) => /\p{Lu}/u.test(v) },
  { id: "lower", label: "Lowercase letter", test: (v: string) => /\p{Ll}/u.test(v) },
  { id: "digit", label: "Number", test: (v: string) => /\p{Nd}/u.test(v) },
  { id: "special", label: "Special character", test: (v: string) => /[^\p{L}\p{Nd}]/u.test(v) },
] as const;

export const strongPassword = z
  .string()
  .refine((v) => passwordRules.every((r) => r.test(v)), "Password does not meet the requirements");

export const username = z
  .string()
  .min(3, "At least 3 characters")
  .max(50, "At most 50 characters")
  .regex(/^[a-zA-Z0-9._-]+$/, "Only letters, digits, dot, underscore, hyphen");

export const email = z.string().min(1, "Email is required").max(255).email("Enter a valid email");
export const fullName = z.string().trim().min(1, "Full name is required").max(150);
