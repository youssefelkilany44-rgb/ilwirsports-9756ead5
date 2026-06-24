/**
 * VerifiedTick stories — every size × variant combination, plus the
 * `getVerifiedVariant` derivation matrix (admin / official / verified).
 *
 * Like PlayerChip, these stories are mounted by @storybook/addon-vitest as
 * render smoke tests, and can be eyeballed at the mobile / tablet /
 * desktop viewport globals from `.storybook/preview.tsx`.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  VerifiedTick,
  getVerifiedVariant,
  type VerifiedTickSize,
  type VerifiedTickVariant,
} from "./VerifiedTick";

const meta: Meta<typeof VerifiedTick> = {
  title: "Identity/VerifiedTick",
  component: VerifiedTick,
  parameters: { layout: "centered" },
};
export default meta;

type Story = StoryObj<typeof VerifiedTick>;

const SIZES: VerifiedTickSize[] = ["xs", "sm", "md", "lg"];
const VARIANTS: VerifiedTickVariant[] = ["blue", "gold"];

export const BlueDefault: Story = { args: { variant: "blue", size: "sm" } };
export const GoldOfficial: Story = { args: { variant: "gold", size: "sm" } };

export const AllSizesBlue: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      {SIZES.map((s) => (
        <div key={s} className="flex flex-col items-center gap-1">
          <VerifiedTick variant="blue" size={s} />
          <span className="text-[10px] text-mist">{s}</span>
        </div>
      ))}
    </div>
  ),
};

export const AllSizesGold: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      {SIZES.map((s) => (
        <div key={s} className="flex flex-col items-center gap-1">
          <VerifiedTick variant="gold" size={s} />
          <span className="text-[10px] text-mist">{s}</span>
        </div>
      ))}
    </div>
  ),
};

export const Matrix: Story = {
  render: () => (
    <table className="text-xs text-mist">
      <thead>
        <tr>
          <th className="px-3 py-1 text-left">variant \\ size</th>
          {SIZES.map((s) => (
            <th key={s} className="px-3 py-1">
              {s}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {VARIANTS.map((v) => (
          <tr key={v}>
            <td className="px-3 py-2 font-semibold capitalize">{v}</td>
            {SIZES.map((s) => (
              <td key={s} className="px-3 py-2 text-center">
                <VerifiedTick variant={v} size={s} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
};

/* ---------------- Derivation policy ---------------- */

const PROFILES = [
  { label: "Plain user", profile: { is_verified: false } },
  { label: "Verified user", profile: { is_verified: true } },
  { label: "Admin", profile: { is_admin: true } },
  { label: "Support role", profile: { role: "support" } },
  { label: "Official flag", profile: { is_official: true } },
];

export const DerivationMatrix: Story = {
  render: () => (
    <ul className="space-y-2 text-sm text-mist">
      {PROFILES.map(({ label, profile }) => {
        const variant = getVerifiedVariant(profile);
        return (
          <li key={label} className="flex items-center gap-2">
            <span className="w-32">{label}</span>
            {variant ? (
              <VerifiedTick variant={variant} size="sm" />
            ) : (
              <span className="text-[11px] text-mist/60">no tick</span>
            )}
            <code className="text-[11px] text-mist/60">{JSON.stringify(profile)}</code>
          </li>
        );
      })}
    </ul>
  ),
};
