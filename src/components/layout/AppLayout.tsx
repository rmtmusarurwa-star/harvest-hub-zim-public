import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { FieldMapBackground } from "@/components/brand/FieldMapBackground";
import { AskHarvestAi } from "@/components/brand/AskHarvestAi";
import { useDecorativeMotionGuard } from "@/hooks/use-decorative-motion";

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useDecorativeMotionGuard();

  return (
    <div className="ops-shell h-screen overflow-hidden ambient-glow">
      <FieldMapBackground />
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div className="h-full flex flex-col overflow-hidden lg:pl-72">
        <Topbar onOpenMobile={() => setMobileOpen(true)} />

        <main className="min-h-0 flex-1 overflow-y-auto px-3 pb-10 pt-4 sm:px-4 lg:px-7 lg:pt-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="h-full"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <AskHarvestAi />
    </div>
  );
}
