import { z } from 'zod';

export const sendMessageSchema = z.object({
  phoneNumber: z.string().trim().min(1),
  message: z.string().trim().min(1).max(4096),
});
