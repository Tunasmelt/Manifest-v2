import { z } from "zod";

export const ProfileSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(3).max(30).regex(/^[a-z0-9_]+$/),
  displayName: z.string().min(1).max(60),
  bio: z.string().max(280).optional(),
  avatarUrl: z.string().url().optional(),
  interests: z.array(z.string()).nullish(),
  followerCount: z.number().int().nonnegative().optional(),
  followingCount: z.number().int().nonnegative().optional(),
  createdAt: z.string().datetime(),
});
export type Profile = z.infer<typeof ProfileSchema>;
