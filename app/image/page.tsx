import { MediaWorkspacePage } from "@/app/_components/media-workspace-page";
import { workspaceMetadata } from "@/lib/localized-metadata";

export const generateMetadata = () => workspaceMetadata("/image");

export default function ImagePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <MediaWorkspacePage initialType="image" searchParams={searchParams} />;
}

