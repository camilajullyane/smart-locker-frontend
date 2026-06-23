import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BoxesIcon, LogOutIcon, UnlockIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { useAuth } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createLockerOpenCommand } from "@/lib/firebase-data";

function AccessPage() {
  const navigate = useNavigate();
  const { idToken, isAuthenticated, profile, signOut, status } = useAuth();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSendingCommand, setIsSendingCommand] = useState(false);

  const allowedLockerIds = useMemo(() => {
    return Object.entries(profile?.allowedLockers ?? {})
      .filter(([, allowed]) => allowed)
      .map(([lockerId]) => lockerId);
  }, [profile?.allowedLockers]);

  useEffect(() => {
    if (status === "loading") {
      return;
    }

    if (!isAuthenticated) {
      void navigate({ to: "/login" });
    }
  }, [isAuthenticated, navigate, status]);

  async function handleOpenLocker(lockerId: string) {
    if (!profile || !idToken) {
      setFeedback("Faca login novamente para liberar o locker.");
      return;
    }

    setFeedback(null);
    setIsSendingCommand(true);

    try {
      await createLockerOpenCommand({ idToken, lockerId, user: profile });
      setFeedback(
        `Comando enviado para ${lockerId}. A ESP32 pode abrir em ate alguns segundos.`,
      );
    } catch (caughtError) {
      setFeedback(
        caughtError instanceof Error
          ? caughtError.message
          : "Nao foi possivel liberar o locker.",
      );
    } finally {
      setIsSendingCommand(false);
    }
  }

  function handleSignOut() {
    signOut();
    void navigate({ to: "/login" });
  }

  return (
    <main className="dark min-h-screen bg-neutral-950 px-4 py-8 text-neutral-100">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <header className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Smart Locker</p>
            <h1 className="text-2xl font-semibold">Liberar locker</h1>
          </div>

          <Button onClick={handleSignOut} type="button" variant="outline">
            <LogOutIcon />
            Sair
          </Button>
        </header>

        <Card className="border-neutral-800 bg-neutral-950/80">
          <CardHeader>
            <div className="flex items-start gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-neutral-100 text-neutral-950">
                <BoxesIcon />
              </div>
              <div>
                <CardTitle>Ola, {profile?.name ?? "usuario"}</CardTitle>
                <CardDescription>
                  Esta tela envia apenas o comando de liberacao. Ela nao da
                  acesso ao dashboard administrativo.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {allowedLockerIds.length > 0 ? (
              allowedLockerIds.map((lockerId) => (
                <div
                  className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/40 p-4 sm:flex-row sm:items-center sm:justify-between"
                  key={lockerId}
                >
                  <div>
                    <p className="font-medium">{lockerId}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Locker autorizado para este usuario.
                    </p>
                  </div>

                  <Button
                    disabled={isSendingCommand}
                    onClick={() => void handleOpenLocker(lockerId)}
                    type="button"
                  >
                    <UnlockIcon />
                    Liberar
                  </Button>
                </div>
              ))
            ) : (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                Nenhum locker permitido foi encontrado no seu perfil.
              </div>
            )}

            {feedback ? (
              <p className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-3 text-sm text-muted-foreground">
                {feedback}
              </p>
            ) : null}

            {profile?.role === "super" ? (
              <Button
                onClick={() => void navigate({ to: "/" })}
                type="button"
                variant="outline"
              >
                Ir para o dashboard
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export const Route = createFileRoute("/access")({
  component: AccessPage,
});
