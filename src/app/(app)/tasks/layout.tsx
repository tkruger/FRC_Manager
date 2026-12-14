import { ProjectPromptHost } from "@/components/projects/ProjectPrompt";

/** Every tasks page can ask how a project is going after one of its tasks is finished */
export default function TasksLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ProjectPromptHost />
    </>
  );
}
