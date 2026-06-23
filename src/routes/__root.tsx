import {
  Outlet,
  createRootRoute,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { LogOutIcon } from "lucide-react";
import { useEffect } from "react";

import { useAuth } from "@/auth/auth-context";
import { DashboardSidebar } from "@/components/dashboard-sidebar";
import { Button } from "@/components/ui/button";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

function DashboardShell() {
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const {
    canAccessDashboard,
    isAuthenticated,
    profile,
    signOut,
    status,
  } = useAuth();
  const isStandaloneRoute = pathname === "/login" || pathname === "/access";

  useEffect(() => {
    if (isStandaloneRoute || status === "loading") {
      return;
    }

    if (!isAuthenticated) {
      void navigate({ to: "/login" });
      return;
    }

    if (!canAccessDashboard) {
      void navigate({ to: "/access" });
    }
  }, [
    canAccessDashboard,
    isAuthenticated,
    isStandaloneRoute,
    navigate,
    status,
  ]);

  if (isStandaloneRoute) {
    return <Outlet />;
  }

  if (status === "loading" || !isAuthenticated || !canAccessDashboard) {
    return (
      <main className="dark flex min-h-screen items-center justify-center bg-neutral-950 px-4 text-neutral-100">
        <p className="text-sm text-muted-foreground">
          Verificando permissao de acesso...
        </p>
      </main>
    );
  }

  function handleSignOut() {
    signOut();
    void navigate({ to: "/login" });
  }

  return (
    <TooltipProvider>
      <SidebarProvider className="dark min-h-screen bg-neutral-950 text-neutral-100">
        <DashboardSidebar />

        <SidebarInset className="bg-neutral-950 text-neutral-100">
          <header className="border-b border-neutral-800 px-4 py-4 md:px-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <SidebarTrigger className="text-neutral-300 hover:bg-neutral-900 hover:text-neutral-50" />

                <div>
                  <p className="text-sm text-neutral-400">Dashboard</p>
                  <h1 className="text-2xl font-semibold">Smart Locker</h1>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="hidden text-right text-sm sm:block">
                  <p className="font-medium">{profile?.name}</p>
                  <p className="text-muted-foreground">Super usuario</p>
                </div>

                <Button onClick={handleSignOut} type="button" variant="outline">
                  <LogOutIcon />
                  Sair
                </Button>
              </div>
            </div>
          </header>

          <div className="px-4 py-6 md:px-8">
            <Outlet />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}

export const Route = createRootRoute({
  component: DashboardShell,
});
