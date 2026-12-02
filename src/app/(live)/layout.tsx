import { AppToaster } from "@/components/shared/app-toaster";
import { RoleProvider } from "@/components/shared/role-context";
import { Sidebar } from "@/components/layout/sidebar";
import { TrainingPlayerProvider } from "@/components/training/training-player";

/**
 * The app shell. The training video player lives here, not on Home, so a video
 * keeps playing (minimised) while the user moves between pages.
 */
export default function LiveLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <RoleProvider>
      <TrainingPlayerProvider>
        <div className="flex min-h-0 min-w-0 flex-1 bg-canvas">
          <Sidebar />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        </div>
        <AppToaster />
      </TrainingPlayerProvider>
    </RoleProvider>
  );
}
