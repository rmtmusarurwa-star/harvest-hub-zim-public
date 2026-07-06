import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ImagePlus, Loader2, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { CATEGORIES, PROVINCES, type ListingCategory, type ListingRow } from "@/lib/marketplace-data";

const schema = z.object({
  title: z.string().trim().min(3, "Title is too short").max(120),
  category: z.enum(["produce", "livestock", "poultry", "dairy", "grain", "other"]),
  description: z.string().trim().max(2000).default(""),
  price: z.number().min(0).max(1_000_000),
  quantity: z.number().min(0).max(1_000_000),
  unit: z.string().trim().min(1).max(40),
  location: z.string().trim().min(1).max(120),
  province: z.string().trim().min(1).max(80),
  delivery_available: z.boolean(),
});

const BLANK = {
  title: "",
  category: "produce" as ListingCategory,
  description: "",
  price: "",
  quantity: "",
  unit: "kg",
  location: "",
  province: "Harare",
  delivery_available: false,
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function PostListingModal({
  open,
  onClose,
  listing,
}: {
  open: boolean;
  onClose: () => void;
  /** When provided the modal is in edit mode — form is pre-filled and saves via UPDATE */
  listing?: ListingRow | null;
}) {
  const isEdit = !!listing;
  const { user } = useAuth();
  const qc = useQueryClient();

  const [form, setForm] = useState(BLANK);

  // ── Image state ────────────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null); // object URL
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null); // existing URL (edit)

  // Revoke object URL when preview changes to avoid memory leaks
  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  // Pre-fill when switching into edit mode; reset when opening a new listing
  useEffect(() => {
    if (listing) {
      setForm({
        title: listing.title || "",
        category: (listing.category as ListingCategory) || "produce",
        description: listing.description || "",
        price: String(listing.price ?? ""),
        quantity: String(listing.quantity ?? ""),
        unit: listing.unit || "kg",
        location: listing.location || "",
        province: listing.province || "Harare",
        delivery_available: listing.delivery_available ?? false,
      });
      setCurrentImageUrl(listing.image_url ?? null);
    } else {
      setForm(BLANK);
      setCurrentImageUrl(null);
    }
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [listing, open]);

  // ── Image handlers ─────────────────────────────────────────────────────────
  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Image must be under 5 MB");
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function clearImage(e?: React.MouseEvent) {
    e?.stopPropagation();
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview(null);
    setCurrentImageUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  // ── Upload helper ──────────────────────────────────────────────────────────
  async function uploadImage(): Promise<string | null> {
    if (!imageFile || !user) return currentImageUrl;
    const ext = imageFile.name.split(".").pop() ?? "jpg";
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("listing-images")
      .upload(path, imageFile, { upsert: true });
    if (error) throw new Error(`Image upload failed: ${error.message}`);
    return supabase.storage.from("listing-images").getPublicUrl(path).data.publicUrl;
  }

  // ── Mutation ───────────────────────────────────────────────────────────────
  const mut = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("You must be signed in.");
      const priceNum = parseFloat(form.price);
      const qtyNum = parseFloat(form.quantity);
      if (isNaN(priceNum) || priceNum < 0) throw new Error("Enter a valid price");
      if (isNaN(qtyNum) || qtyNum < 0) throw new Error("Enter a valid quantity");
      const parsed = schema.parse({
        ...form,
        price: priceNum,
        quantity: qtyNum,
        province: form.province || "Harare",
      });
      const image_url = await uploadImage();
      if (isEdit) {
        const { error } = await supabase
          .from("listings")
          .update({ ...parsed, image_url })
          .eq("id", listing!.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("listings").insert({
          ...parsed,
          image_url,
          farmer_id: user.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(isEdit ? "Listing updated" : "Listing posted");
      qc.invalidateQueries({ queryKey: ["listings"] });
      qc.invalidateQueries({ queryKey: ["my-listings"] });
      onClose();
      if (!isEdit) setForm(BLANK);
    },
    onError: (e: unknown) => {
      const msg = e instanceof Error ? e.message : "Failed to save listing";
      toast.error(msg);
    },
  });

  const displayImage = imagePreview ?? currentImageUrl;

  return (
    <AnimatePresence>
      {open && (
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
            className="glass-strong fixed left-1/2 top-1/2 z-50 w-[min(560px,calc(100vw-1.5rem))] max-h-[90vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
              <div>
                <h3 className="font-display text-xl">{isEdit ? "Edit Listing" : "Post a Listing"}</h3>
                <p className="text-xs text-muted-foreground">
                  {isEdit ? "Update the details below and save." : "Reach buyers across your active market in seconds."}
                </p>
              </div>
              <button
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-white/5 hover:text-foreground"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                mut.mutate();
              }}
              className="space-y-4 p-5"
            >
              {/* ── Photo upload ─────────────────────────────────────────── */}
              <div className="space-y-1.5">
                <Label>
                  Photo{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
                  className={cn(
                    "relative flex h-40 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition",
                    displayImage
                      ? "border-secondary/40"
                      : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]",
                  )}
                >
                  {displayImage ? (
                    <>
                      <img
                        src={displayImage}
                        alt="Listing preview"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={clearImage}
                        className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white backdrop-blur hover:bg-black/90"
                        aria-label="Remove image"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-0.5 text-[10px] text-white/70 backdrop-blur">
                        Click to change photo
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-muted-foreground">
                      <ImagePlus className="h-8 w-8 opacity-60" />
                      <span className="text-xs font-medium">Click to add a photo</span>
                      <span className="text-[10px] opacity-60">JPG, PNG, WebP · max 5 MB</span>
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={handleImageChange}
                />
              </div>

              {/* ── Title ────────────────────────────────────────────────── */}
              <div className="space-y-1.5">
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  maxLength={120}
                  required
                  placeholder="e.g. 100kg Dovi Groundnuts — Masvingo"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Select
                    value={form.category}
                    onValueChange={(v) =>
                      setForm({ ...form, category: v as ListingCategory })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.filter((c) => c.value !== "all").map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="unit">Unit</Label>
                  <Input
                    id="unit"
                    maxLength={40}
                    required
                    placeholder="kg, ton, bag, bird…"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="price">Price (USD)</Label>
                  <Input
                    id="price"
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="quantity">Quantity</Label>
                  <Input
                    id="quantity"
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="location">Location / town</Label>
                  <Input
                    id="location"
                    maxLength={120}
                    required
                    placeholder="e.g. Karoi"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Province</Label>
                  <Select
                    value={form.province}
                    onValueChange={(v) => setForm({ ...form, province: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PROVINCES.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  maxLength={2000}
                  rows={4}
                  placeholder="Tell buyers about quality, grade, harvest date, delivery terms…"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2">
                <div>
                  <div className="text-sm">Delivery available</div>
                  <div className="text-xs text-muted-foreground">
                    Buyers can request transport to their location.
                  </div>
                </div>
                <Switch
                  checked={form.delivery_available}
                  onCheckedChange={(v) => setForm({ ...form, delivery_available: v })}
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={onClose}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="secondary"
                  className="flex-1"
                  disabled={mut.isPending}
                >
                  {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isEdit ? "Save Changes" : "Publish Listing"}
                </Button>
              </div>
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
