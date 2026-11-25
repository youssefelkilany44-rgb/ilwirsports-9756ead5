/** Public roster fields and read bounds; the canonical host service owns the read. */
export const HOST_ROSTER_LIMIT = 1000;
export const HOST_ROSTER_PROFILE_BATCH = 100;
export const HOST_ROSTER_NAME_LIMIT = 256;
export const HOST_ROSTER_TITLE_LIMIT = 500;
export const HOST_NOT_ON_ROSTER_NOTE =
  "The host is set to play but is not on the roster. Use host_seat_myself to take your spot.";

export interface HostRosterPlayer {
  display_name: string | null;
  handle: string | null;
  status: "joined" | "attended" | "waitlist";
  is_host: boolean;
}

export interface HostRoster {
  session_id: string;
  title: string;
  host_plays: boolean;
  host_on_roster: boolean;
  host_note: typeof HOST_NOT_ON_ROSTER_NOTE | null;
  share_link: string;
  capacity: number;
  joined_count: number;
  waitlist_count: number;
  players: HostRosterPlayer[];
}
