import { MediaWorkspacePage } from "@/app/_components/media-workspace-page";
import { workspaceMetadata } from "@/lib/localized-metadata";

export const generateMetadata = () => workspaceMetadata("/video");

export default function VideoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <MediaWorkspacePage initialType="video" searchParams={searchParams} />;
}

