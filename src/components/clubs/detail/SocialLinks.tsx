import { ClubSocialLinks } from "@/components/clubs/ClubSocialLinks";

export interface SocialLinksProps {
  links: Array<{
    id: string;
    platform: string;
    url: string;
    label?: string | null;
  }>;
  whatsappGroups?: Array<{
    id: string;
    name: string;
    invite_url: string;
    verified?: boolean | null;
  }>;
  className?: string;
}

/**
 * FR-012, T030 — Social Links & WhatsApp Community Rail.
 * Surfaced on first screen, labelled as sport/region groups rather than
 * a club-owned channel.
 */
export function SocialLinks({ links = [], whatsappGroups = [], className = "" }: SocialLinksProps) {
  // Combine platform links and whatsapp regional groups
  const combinedLinks = [
    ...links,
    ...whatsappGroups.map((wg) => ({
      id: wg.id,
      platform: "whatsapp",
      url: wg.invite_url,
      label: wg.name ? `${wg.name} Community` : "Regional Group",
    })),
  ];

  if (combinedLinks.length === 0) return null;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-mist/70">
        Regional & Sport Community Links
      </p>
      <ClubSocialLinks links={combinedLinks} />
    </div>
  );
}
