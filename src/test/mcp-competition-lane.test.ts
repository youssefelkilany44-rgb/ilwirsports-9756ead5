import { describe, it, expect, vi } from 'vitest';
import type { ToolContext } from '@lovable.dev/mcp-js';

let currentRole = 'tournament_manager';

vi.mock('@supabase/supabase-js', () => {
  return {
    createClient: vi.fn(() => ({
      rpc: vi.fn().mockImplementation((fn: string, params: { _user_id: string; _role: string }) => {
        return Promise.resolve({ data: params?._role === currentRole, error: null });
      }),
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: { id: '1', name: 'Test' }, error: null }),
        maybeSingle: vi.fn().mockResolvedValue({ data: { id: '1', name: 'Test' }, error: null }),
      })),
    })),
  };
});

function createMockContext(userId: string | null): ToolContext {
  return {
    isAuthenticated: () => Boolean(userId),
    getUserId: () => userId,
    getToken: () => 'mock-token',
  } as unknown as ToolContext;
}

describe('MCP Competition & Staff Recovery Operations (US2)', () => {
  it('admits tournament_manager for admin_season_close_readiness', async () => {
    currentRole = 'tournament_manager';
    const tool = (await import('../lib/mcp/tools/admin-season-close-readiness')).default;
    const ctx = createMockContext('tm-user-123');
    const res = await (tool.handler as any)(
      { season_id: '00000000-0000-0000-0000-000000000001' },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent?.season_id).toBe('00000000-0000-0000-0000-000000000001');
  });

  it('refuses unauthenticated caller on competition tools', async () => {
    const tool = (await import('../lib/mcp/tools/admin-season-close-readiness')).default;
    const ctx = createMockContext(null);
    const res = await (tool.handler as any)(
      { season_id: '00000000-0000-0000-0000-000000000001' },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe('unauthenticated');
  });

  it('refuses plain user without staff role on competition tools', async () => {
    currentRole = 'user';
    const tool = (await import('../lib/mcp/tools/admin-standings-review')).default;
    const ctx = createMockContext('plain-user-456');
    const res = await (tool.handler as any)(
      { season_id: '00000000-0000-0000-0000-000000000001' },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe('forbidden');
  });

  it('refuses store_manager on competition tools that require COMPETITION_ROLES', async () => {
    currentRole = 'store_manager';
    const tool = (await import('../lib/mcp/tools/admin-close-season')).default;
    const ctx = createMockContext('store-user-789');
    const res = await (tool.handler as any)(
      { season_id: '00000000-0000-0000-0000-000000000001', confirm: true },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe('forbidden');
  });

  it('requires explicit confirmation to close a season', async () => {
    currentRole = 'admin';
    const tool = (await import('../lib/mcp/tools/admin-close-season')).default;
    const ctx = createMockContext('admin-user-001');
    const res = await (tool.handler as any)(
      { season_id: '00000000-0000-0000-0000-000000000001', confirm: false },
      ctx,
    );
    expect(res.isError).toBe(true);
    expect(res.structuredContent?.error?.code).toBe('confirmation_required');
  });

  it('admits moderator for admin_staff_recovery', async () => {
    currentRole = 'moderator';
    const tool = (await import('../lib/mcp/tools/admin-staff-recovery')).default;
    const ctx = createMockContext('mod-user-111');
    const res = await (tool.handler as any)(
      {
        action: 'override_match_result',
        target_id: '00000000-0000-0000-0000-000000000001',
        reason: 'Fixing disputed score reported by both captains',
      },
      ctx,
    );
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent?.ok).toBe(true);
  });
});
