/**
 * MvpDrawer — the community MVP leaderboard as a bottom sheet.
 *
 * Tournament MVPs are not a secret page: whoever is checking the bracket one
 * thumb away from the scores wants the names. The drawer reuses the exact
 * leaderboard rows, so the sheet and the tab can never disagree.
 */
import { useState } from "react";
import { motion } from "framer-motion";
import { Award } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import { LeaderboardList, type MvpEntry } from "@/components/tournaments/LeaderboardList";

export function MvpDrawer({ mvps }: { mvps: MvpEntry[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <motion.button
        type="button"
        onClick={() => setOpen(true)}
        whileTap={{ scale: 0.96 }}
        transition={{ type: "spring", duration: 0.3, bounce: 0 }}
        className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold"
      >
        <Award className="size-3.5" />
        MVP race
      </motion.button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="bg-onyx">
          <DrawerHeader className="pb-0 text-left">
            <DrawerTitle className="font-display font-bold tracking-tight text-pearl">
              Community MVP race
            </DrawerTitle>
            <DrawerDescription className="font-mono text-[10px] uppercase tracking-[0.22em] text-mist">
              Voted per match · most nominated first
            </DrawerDescription>
          </DrawerHeader>
          <div className="max-h-[60vh] overflow-y-auto px-4 pb-8">
            <LeaderboardList mvps={mvps} />
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
