import { redirect } from 'next/navigation';
import ProjectDetailsClient from '@/components/ProjectDetailsClient';
import { getCurrentUser } from '@/lib/auth';
import { getDatabaseClient } from '@/lib/db';

interface ProjectPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function ProjectPage(props: ProjectPageProps) {
  const params = await props.params;
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login?expired=1');
  }

  // Fetch project details
  const db = getDatabaseClient();
  const { data: project, error } = await db
    .from('projects')
    .select('*')
    .eq('id', params.id)
    .single();

  if (error || !project) {
    redirect('/projects');
  }

  return <ProjectDetailsClient project={project as any} user={user as any} />;
}
