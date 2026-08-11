import { Toaster as Sonner } from "sonner";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useThemePrefsStore } from "@/lib/theme-prefs";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { reduced } = useMotionPreference();
  const mode = useThemePrefsStore((state) => state.mode);
  return (
    <Sonner
      theme={mode === "day" ? "light" : "dark"}
      className="toaster group"
      // Sonner's region is aria-live="polite" by default; when reduced motion
      // is on we lengthen the visible duration so users relying on AT/keyboard
      // (or who can't track a fast slide) have time to read & dismiss.
      duration={reduced ? 8000 : 4000}
      closeButton
      visibleToasts={3}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg" +
            (reduced ? " motion-reduce:!transition-none motion-reduce:!animate-none" : ""),
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
          closeButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
