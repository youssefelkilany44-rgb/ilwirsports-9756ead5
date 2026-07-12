/**
 * CreateCompetitionDialog — minimal "submit for review" form for community
 * organizers. Calls createOrganizerLeague / createOrganizerTournament; the
 * server enforces the can_organize gate and flips review_status accordingly.
 *
 * Lifted form: this is a focused MVP that submits the required fields. The
 * full admin form lives on /admin/leagues/new and /tournaments/new and can
 * be linked from the success toast for advanced configuration.
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { createOrganizerLeague, createOrganizerTournament } from "@/lib/organizer.functions";

const SPORTS = ["tennis", "padel", "badminton", "futsal", "football", "basketball", "pickleball"];

export function CreateCompetitionDialog({
  open,
  onOpenChange,
  kind,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  kind: "league" | "tournament";
}) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [sport, setSport] = useState("tennis");
  const [format, setFormat] = useState(kind === "league" ? "flex_singles" : "single_elim");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");
  const [maxTeams, setMaxTeams] = useState(8);

  const createLeague = useServerFn(createOrganizerLeague);
  const createTournament = useServerFn(createOrganizerTournament);

  const submit = useMutation({
    mutationFn: async () => {
      if (kind === "league") {
        return createLeague({
          data: { name, sport, format, city: city || null, description: description || null },
        });
      }
      return createTournament({
        data: {
          name,
          sport,
          format: format as any,
          city: city || null,
          description: description || null,
          maxTeams,
          feeCents: 0,
          isPublic: true,
        },
      });
    },
    onSuccess: (res: any) => {
      toast.success(
        res.reviewStatus === "approved"
          ? `${kind === "league" ? "League" : "Tournament"} created`
          : "Submitted for review",
      );
      onOpenChange(false);
      setName("");
      setCity("");
      setDescription("");
      if (kind === "league" && res.leagueId) {
        navigate({
          to: "/leagues/$leagueId/console",
          params: { leagueId: res.leagueId },
          search: { tab: undefined },
        });
      } else if (kind === "tournament" && res.tournamentId) {
        navigate({
          to: "/tournaments/$tournamentId/manage",
          params: { tournamentId: res.tournamentId },
        });
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to create"),
  });

  const leagueFormats = ["flex_singles", "flex_doubles", "team"];
  const tournamentFormats = ["single_elim", "double_elim", "round_robin", "swiss"];
  const formats = kind === "league" ? leagueFormats : tournamentFormats;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New {kind}</DialogTitle>
          <DialogDescription>
            Your {kind} will be submitted to ILWIR admins for review before going live.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`e.g. KL ${kind === "league" ? "Tennis Ladder" : "Open Cup"}`}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Sport</Label>
              <Select value={sport} onValueChange={setSport}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SPORTS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Format</Label>
              <Select value={format} onValueChange={setFormat}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {formats.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="city">City (optional)</Label>
            <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} />
          </div>
          {kind === "tournament" && (
            <div className="grid gap-1.5">
              <Label htmlFor="maxTeams">Max teams</Label>
              <Input
                id="maxTeams"
                type="number"
                min={2}
                max={256}
                value={maxTeams}
                onChange={(e) => setMaxTeams(Number(e.target.value) || 8)}
              />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="description">Description (optional)</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => submit.mutate()}
            disabled={submit.isPending || name.trim().length < 3}
          >
            {submit.isPending && <Loader2 className="size-3.5 mr-1.5 animate-spin" />}
            Submit for review
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
