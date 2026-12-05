import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/futsal-tactics-5-a-side-guide";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/futsal-tactics-5-a-side-guide")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "5-a-Side Futsal Tactics: Diamond vs Square Formations | ILWIR",
      description:
        "A clear tactical guide to 5-a-side futsal: how the diamond and square (box) formations work, when to use each, rotation, pressing, and fixing the all-attack chaos.",
      datePublished: PUBLISHED,
      keywords:
        "futsal tactics, 5 a side formation, futsal diamond formation, futsal square box formation, futsal rotation, futsal pressing, 5 a side tactics, how to play futsal",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="TACTICS · FUTSAL"
      title="5-a-Side Futsal Tactics: Diamond vs Square Formations"
      intro="Most amateur 5-a-side is chaos: everyone attacks, nobody covers, and the game becomes a series of end-to-end counters that the fitter team wins. It does not have to be. With four outfield players and a keeper, two simple shapes, the diamond and the square, turn that chaos into a game you can actually control. Here is how each works and when to pick it."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "The setup: four outfield, one keeper",
          body: [
            "Standard 5-a-side is a keeper plus four outfield players. Everything tactical comes down to how you arrange those four. The two foundational shapes are the diamond (one at the back, two wide, one up) and the square, also called the box (two at the back, two up).",
            "You are not locked into one for the whole game. Good teams switch between them as the score and the opponent demand. But you should know the default strengths of each.",
          ],
        },
        {
          heading: "The diamond: control and creativity",
          body: [
            "The diamond puts one defender at the base, a player on each side, and one striker at the tip. It is the attacking shape: the wide players stretch the floor, the tip gets on the end of things, and the base player anchors.",
            "Its strength is width and passing angles; there is almost always a triangle of options around the ball. Its weakness is the single defender at the back. If your base player gets caught upfield or beaten, you are horribly exposed to the counter.",
          ],
        },
        {
          heading: "The square (box): solidity and balance",
          body: [
            "The square puts two players at the back and two up front, forming a box. It is the defensive, balanced shape: whenever one player pushes forward, their partner drops to cover, so you are never fully open.",
            "Its strength is stability, it is very hard to counter against a disciplined box. Its weakness is creativity; with no central pivot it can get predictable and struggle to break down a packed defence. It is the shape to hold a lead or steady a leaky team.",
          ],
        },
        {
          heading: "Rotation is the secret both shapes share",
          body: [
            "The single thing that separates good amateur futsal from the pros is rotation: players constantly swapping positions so the shape stays intact even as individuals move. When your striker drops, someone rotates up to fill the tip; when a wide player drives inside, the base slides across.",
            "You do not defend a position, you defend a shape. If everyone chases the ball and nobody rotates to cover the space they left, the best formation in the world collapses.",
          ],
        },
        {
          heading: "Pressing without dying",
          body: [
            "In a small court, pressing works, but naive pressing kills you. If all four players rush the ball, one pass through the press leaves you exposed with nobody home. Press in the shape: the nearest player pressures, the others shift to cover passing lanes and the space behind.",
            "Decide as a team when you press high and when you drop into your box and stay compact. A team that agrees its press beats a team of better individuals who each freelance.",
          ],
        },
        {
          heading: "Fixing the all-attack problem tonight",
          body: [
            "If your regular game is chaos, the fastest fix is not skill, it is agreeing a shape before kickoff and naming who anchors. Even a simple I will hold the base or we play a box tonight transforms a run-around into a game.",
            "Assemble a consistent group so you can actually build these habits week to week. Post or join a futsal session on ILWIR, keep your regulars, and the tactics start to stick.",
          ],
        },
      ]}
      cta={{ label: "Put these tactics into a real game", to: "/sessions" }}
    />
  ),
});
