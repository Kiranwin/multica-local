import { ProjectFilesPage } from "@/features/project-files/project-files-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectFilesPage projectId={id} />;
}
