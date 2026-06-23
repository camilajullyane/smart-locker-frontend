import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LockKeyholeIcon } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { useAuth } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function LoginPage() {
  const navigate = useNavigate();
  const { isAuthenticated, profile, signIn, status } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !profile) {
      return;
    }

    void navigate({ to: profile.role === "super" ? "/" : "/access" });
  }, [isAuthenticated, navigate, profile]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const nextProfile = await signIn(email, password);
      await navigate({ to: nextProfile.role === "super" ? "/" : "/access" });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Nao foi possivel fazer login.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="dark flex min-h-screen items-center justify-center bg-neutral-950 px-4 py-10 text-neutral-100">
      <Card className="w-full max-w-md border-neutral-800 bg-neutral-950/80">
        <CardHeader className="space-y-4 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-950">
            <LockKeyholeIcon />
          </div>
          <div>
            <CardTitle className="text-2xl">Entrar no Smart Locker</CardTitle>
            <p className="mt-2 text-sm text-muted-foreground">
              Super usuarios acessam o dashboard. Usuarios comuns liberam
              apenas seus lockers.
            </p>
          </div>
        </CardHeader>

        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                autoComplete="email"
                className="border-neutral-700 bg-neutral-900/70"
                disabled={isSubmitting || status === "loading"}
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
                disabled={isSubmitting || status === "loading"}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}

            <Button
              className="w-full"
              disabled={isSubmitting || status === "loading"}
              type="submit"
            >
              {isSubmitting ? "Entrando..." : "Entrar"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

export const Route = createFileRoute("/login")({
  component: LoginPage,
});
