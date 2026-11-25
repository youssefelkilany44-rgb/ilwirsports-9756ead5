import { Component, lazy, Suspense, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const Panel = lazy(() =>
  import("./AuthorProfilesPanel").then((module) => ({ default: module.AuthorProfilesPanel })),
);
class ProfileLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="alert" className="text-sm text-rose-300">
        Author profiles could not load. Close this window and reload the page to try again.
      </p>
    ) : (
      this.props.children
    );
  }
}
function ProfileManager() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="min-h-11 rounded-lg border border-border px-3 text-sm">
          Manage author profiles
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-5xl overflow-y-auto p-4 sm:p-6 [&>button:last-child]:min-h-11 [&>button:last-child]:min-w-11 [&>button:last-child]:right-1 [&>button:last-child]:top-1">
        <DialogHeader className="pr-10">
          <DialogTitle>Author profiles</DialogTitle>
          <DialogDescription>
            Save profile drafts, review their history and approve the exact revision to publish.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <ProfileLoadBoundary>
            <Suspense
              fallback={
                <p role="status" className="text-sm">
                  Loading author profiles…
                </p>
              }
            >
              <Panel />
            </Suspense>
          </ProfileLoadBoundary>
        )}
      </DialogContent>
    </Dialog>
  );
}
export function AuthorProfilesManager() {
  const { user, authConfirmed, actorRevision } = useAuth();
  return user && authConfirmed ? (
    <ProfileManager key={user.id + ":" + actorRevision} />
  ) : (
    <button
      type="button"
      disabled
      className="min-h-11 rounded-lg border border-border px-3 text-sm opacity-60"
    >
      Manage author profiles
    </button>
  );
}
