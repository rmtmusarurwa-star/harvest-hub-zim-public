import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Pencil, Trash2, Loader2, AlertCircle } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { useIsAdmin } from "@/lib/use-is-admin";
import { type ListingRow } from "@/lib/marketplace-data";
import { Button } from "@/components/ui/button";
import { PostListingModal } from "@/components/marketplace/PostListingModal";

export function ManageListingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const qc = useQueryClient();
  const [editListing, setEditListing] = useState<ListingRow | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const { data: listings = [], isLoading } = useQuery({
    queryKey: ["my-listings", user?.id, isAdmin],
    enabled: open && !!user,
    queryFn: async () => {
      let q = supabase.from("listings").select("*").order("created_at", { ascending: false });
      if (!isAdmin) q = q.eq("farmer_id", user!.id);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as ListingRow[];
    },
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("listings").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Listing removed");
      setConfirmId(null);
      qc.invalidateQueries({ queryKey: ["listings"] });
      qc.invalidateQueries({ queryKey: ["my-listings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <AnimatePresence>
        {open && !editListing && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="glass-strong fixed left-1/2 top-1/2 z-50 w-[min(680px,calc(100vw-1.5rem))] max-h-[85vh] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl flex flex-col"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/5 px-5 py-4 shrink-0">
                <div>
                  <h3 className="font-display text-xl">
                    {isAdmin ? "All Listings" : "My Listings"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {isAdmin
                      ? "Edit or remove any listing as admin."
                      : "Edit or remove your listings."}
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-white/5 hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="overflow-y-auto flex-1 p-4 space-y-2">
                {isLoading && (
                  <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                  </div>
                )}

                {!isLoading && listings.length === 0 && (
                  <div className="flex flex-col items-center gap-3 py-16 text-center">
                    <AlertCircle className="h-8 w-8 text-muted-foreground/40" />
                    <p className="text-sm text-muted-foreground">
                      {isAdmin ? "No listings in the system." : "You haven't posted any listings yet."}
                    </p>
                  </div>
                )}

                {listings.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3"
                  >
                    {/* Thumbnail */}
                    {l.image_url ? (
                      <img
                        src={l.image_url}
                        alt={l.title}
                        className="h-12 w-12 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="h-12 w-12 shrink-0 rounded-lg bg-white/5 grid place-items-center text-muted-foreground text-xs">
                        IMG
                      </div>
                    )}

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="truncate text-sm font-medium text-foreground">
                        {l.title}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        ${Number(l.price).toFixed(2)} / {l.unit} · {l.location}
                        {l.province && `, ${l.province}`}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      {confirmId === l.id ? (
                        <>
                          <span className="text-xs text-muted-foreground">Remove?</span>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={deleteMut.isPending}
                            onClick={() => deleteMut.mutate(l.id)}
                            className="h-7 px-2 text-xs"
                          >
                            {deleteMut.isPending ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              "Yes"
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirmId(null)}
                            className="h-7 px-2 text-xs"
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setEditListing(l)}
                            className="h-7 px-2 gap-1 text-xs"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmId(l.id)}
                            className="h-7 px-2 gap-1 text-xs border-red-500/30 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                          >
                            <Trash2 className="h-3 w-3" /> Remove
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Edit modal — mounts on top */}
      <PostListingModal
        open={!!editListing}
        listing={editListing}
        onClose={() => setEditListing(null)}
      />
    </>
  );
}
