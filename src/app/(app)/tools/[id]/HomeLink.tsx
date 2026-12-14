import Link from "next/link";

/**
 * Where a tool lives: a link to the location's page when it's one of the team's locations
 * (Red toolbox › Drawer 2), else the typed text, else `empty`.
 */
export function HomeLink({ tool, empty = "—", className }: {
  tool: { homeLocation: string | null; homeHref: string | null };
  empty?: React.ReactNode;
  className?: string;
}) {
  if (!tool.homeLocation) return <>{empty}</>;
  if (!tool.homeHref) return <>{tool.homeLocation}</>;
  return (
    <Link href={tool.homeHref} className={className ?? "text-(--color-secondary) hover:underline"}>
      {tool.homeLocation}
    </Link>
  );
}
