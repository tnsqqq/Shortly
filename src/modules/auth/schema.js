const { z } = require('zod');

const emailSchema = z.string().trim().toLowerCase().email();
const passwordSchema = z.string().min(8).max(128);

const registerSchema = z.object({
  body: z.object({ email: emailSchema, password: passwordSchema }),
});

const loginSchema = z.object({
  body: z.object({ email: emailSchema, password: passwordSchema }),
});

const logoutSchema = z.object({});

module.exports = { registerSchema, loginSchema, logoutSchema };
