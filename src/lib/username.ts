// Mirrors the profiles.username check constraint (supabase/schema.sql); the DB is the source of truth.
export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
export const USERNAME_HINT = "3–20 characters: letters, numbers and _";
