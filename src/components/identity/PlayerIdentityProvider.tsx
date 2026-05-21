/**
 * PlayerIdentityProvider — global mount point for the PlayerQuickSheet.
 *
 * Any component can call `useOpenPlayer()` to open a player's quick profile
 * sheet from anywhere (chats, participant rows, mentions, search results).
 *
 * Mounted once at the root so we don't spawn a sheet per surface.
 */
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { PlayerQuickSheet } from "./PlayerQuickSheet";

type Ctx = {
  open: (userId: string) => void;
};

const PlayerIdentityCtx = createContext<Ctx | null>(null);

export function PlayerIdentityProvider({ children }: { children: React.ReactNode }) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const open = useCallback((userId: string) => {
    if (!userId) return;
    setActiveId(userId);
  }, []);

  const value = useMemo<Ctx>(() => ({ open }), [open]);

  return (
    <PlayerIdentityCtx.Provider value={value}>
      {children}
      <PlayerQuickSheet
        userId={activeId}
        open={!!activeId}
        onOpenChange={(o: boolean) => {
          if (!o) setActiveId(null);
        }}
      />
    </PlayerIdentityCtx.Provider>
  );
}

export function useOpenPlayer() {
  const ctx = useContext(PlayerIdentityCtx);
  // Soft fallback: if provider isn't mounted, navigate to /u/{handle} — but
  // we don't have handle here, so just no-op silently.
  return ctx?.open ?? (() => {});
}
