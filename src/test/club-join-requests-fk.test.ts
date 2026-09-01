import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('club_join_requests -> profiles FK migration', () => {
  const sql = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20260904020000_club_join_requests_profiles_fk.sql'),
    'utf8',
  );

  it('declares the confirmed club_join_requests.user_id -> profiles.id foreign key', () => {
    expect(sql).toContain('club_join_requests_profiles_user_id_fkey');
    expect(sql).toContain('FOREIGN KEY (user_id)');
    expect(sql).toContain('REFERENCES public.profiles(id)');
    expect(sql).toContain('ON DELETE CASCADE');
  });

  it('contains read-only preflight orphan checks before altering schema', () => {
    expect(sql).toContain('orphan user_id rows before FK');
    expect(sql).toContain('Refusing club_join_requests FK');
  });

  it('validates the constraint after creation', () => {
    expect(sql).toContain('VALIDATE CONSTRAINT club_join_requests_profiles_user_id_fkey');
  });
});
