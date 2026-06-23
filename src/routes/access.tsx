import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  CheckCircle2Icon,
  DoorClosedIcon,
  Loader2Icon,
  LockKeyholeIcon,
  LogOutIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { useAuth } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createLockerCommand } from "@/lib/firebase-data";

type AccessCommandStatus = "idle" | "opening" | "opened" | "closing" | "closed";

function getLockerIdFromUrl() {
  return new URLSearchParams(window.location.search).get("lockerId")?.trim() ?? "";
}

function AccessPage() {
  const navigate = useNavigate();
  const { idToken, isAuthenticated, profile, signIn, signOut, status } =
    useAuth();
  const lockerId = useMemo(() => getLockerIdFromUrl(), []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);
  const [commandStatus, setCommandStatus] =
    useState<AccessCommandStatus>("idle");
  const [openedLockerId, setOpenedLockerId] = useState<string | null>(null);

  const canUseLocker =
    Boolean(lockerId) &&
    Boolean(profile) &&
    (profile?.role === "super" || profile?.allowedLockers[lockerId] === true);

  useEffect(() => {
    if (
      status !== "authenticated" ||
      !profile ||
      !idToken ||
      !lockerId ||
      openedLockerId === lockerId ||
      commandStatus !== "idle"
    ) {
      return;
    }

    if (!canUseLocker) {
      setError("Este usuario nao tem permissao para liberar este locker.");
      return;
    }

    async function openLockerAfterLogin() {
      setError(null);
      setCommandStatus("opening");

      try {
        await createLockerCommand({
          action: "open",
          idToken: idToken!,
          lockerId,
          user: profile!,
        });
        setOpenedLockerId(lockerId);
        setCommandStatus("opened");
      } catch (caughtError) {
        setCommandStatus("idle");
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Nao foi possivel liberar o locker.",
        );
      }
    }

    void openLockerAfterLogin();
  }, [
    canUseLocker,
    commandStatus,
    idToken,
    lockerId,
    openedLockerId,
    profile,
    status,
  ]);

  async function handleSubmitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmittingLogin(true);

    try {
      await signIn(email, password);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Nao foi possivel fazer login.",
      );
    } finally {
      setIsSubmittingLogin(false);
    }
  }

  async function handleCloseLocker() {
    if (!profile || !idToken || !lockerId) {
      setError("Faca login novamente para fechar o locker.");
      return;
    }

    setError(null);
    setCommandStatus("closing");

    try {
      await createLockerCommand({
        action: "close",
        idToken,
        lockerId,
        user: profile,
      });
      setCommandStatus("closed");
    } catch (caughtError) {
      setCommandStatus("opened");
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Nao foi possivel enviar o fechamento do locker.",
      );
    }
  }

  function handleSignOut() {
    signOut();
    setCommandStatus("idle");
    setOpenedLockerId(null);
  }

  function handleGoToDashboard() {
    void navigate({ to: "/" });
  }

  const isLoadingAuth = status === "loading";
  const showLoginForm = status === "unauthenticated";
  const showOpeningState = commandStatus === "opening";
  const showSuccessState =
    commandStatus === "opened" ||
    commandStatus === "closing" ||
    commandStatus === "closed";

  return (
    <main className="dark flex min-h-screen items-center justify-center bg-neutral-950 px-4 py-8 text-neutral-100">
      <Card className="w-full max-w-md border-neutral-800 bg-neutral-950/90">
        <CardHeader className="space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-950">
            {showSuccessState ? <CheckCircle2Icon /> : <LockKeyholeIcon />}
          </div>

          <div>
            <CardTitle className="text-2xl">
              {showSuccessState ? "Locker liberado" : "Acessar locker"}
            </CardTitle>
            <CardDescription>
              {lockerId
                ? `Locker solicitado: ${lockerId}`
                : "QR Code sem lockerId. Gere um QR Code com o locker correto."}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {isLoadingAuth ? (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2Icon className="animate-spin" />
              Verificando sessao...
            </div>
          ) : null}

          {showLoginForm ? (
            <form className="space-y-4" onSubmit={handleSubmitLogin}>
              <div className="grid gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  autoComplete="email"
                  className="border-neutral-700 bg-neutral-900/70"
                  disabled={isSubmittingLogin || !lockerId}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  type="email"
                  value={email}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  autoComplete="current-password"
                  className="border-neutral-700 bg-neutral-900/70"
                  disabled={isSubmittingLogin || !lockerId}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
              </div>

              <Button
                className="w-full"
                disabled={isSubmittingLogin || !lockerId}
                type="submit"
              >
                {isSubmittingLogin ? "Entrando..." : "Entrar e liberar"}
              </Button>
            </form>
          ) : null}

          {showOpeningState ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 text-sm text-muted-foreground">
              <Loader2Icon className="animate-spin" />
              Login aprovado. Enviando liberacao para a ESP32...
            </div>
          ) : null}

          {commandStatus === "opened" || commandStatus === "closing" ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                <p className="font-medium text-emerald-200">
                  Sucesso! O sinal de abertura foi enviado.
                </p>
                <p className="mt-1 text-sm text-emerald-200/80">
                  Retire ou deposite o item no locker e depois simule o
                  fechamento.
                </p>
              </div>

              <Button
                className="w-full"
                disabled={commandStatus === "closing"}
                onClick={() => void handleCloseLocker()}
                type="button"
                variant="outline"
              >
                <DoorClosedIcon />
                {commandStatus === "closing"
                  ? "Enviando fechamento..."
                  : "Simular fechamento do locker"}
              </Button>
            </div>
          ) : null}

          {commandStatus === "closed" ? (
            <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 text-center">
              <p className="font-medium">Locker fechado.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                O comando de fechamento foi enviado para a ESP32.
              </p>
            </div>
          ) : null}

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          {isAuthenticated ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                className="w-full"
                onClick={handleSignOut}
                type="button"
                variant="outline"
              >
                <LogOutIcon />
                Sair
              </Button>

              {profile?.role === "super" ? (
                <Button
                  className="w-full"
                  onClick={handleGoToDashboard}
                  type="button"
                >
                  Dashboard
                </Button>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}

export const Route = createFileRoute("/access")({
  component: AccessPage,
});
