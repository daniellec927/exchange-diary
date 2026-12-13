// ============================================================
//  config.js — the only file you need to edit after setup.
//  Supabase dashboard → Project Settings → API (or "Connect").
//
//  Is it OK that these are public? YES. The anon/publishable key
//  only lets people *ask*; the Row Level Security policies in
//  supabase/schema.sql decide what they actually get.
//  (Never put the "service_role" / secret key here.)
// ============================================================

export const SUPABASE_URL = '';      // e.g. 'https://abcdxyz.supabase.co'
export const SUPABASE_ANON_KEY = ''; // the long "anon" / "publishable" key

// Supabase logins need an email, but friends just pick an ID.
// We quietly turn the ID "mina" into "mina@exchange-diary.example.com".
// No email is ever sent (you turn off "Confirm email" during setup).
export const LOGIN_EMAIL_DOMAIN = 'exchange-diary.example.com';

// Leave the two values above empty to run in DEMO MODE: everything
// is saved only in this browser, with made-up friends to play with.
export const DEMO_MODE = !SUPABASE_URL || !SUPABASE_ANON_KEY;
