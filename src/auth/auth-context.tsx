import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  fetchAppUserProfile,
  type AppUserProfile,
} from "@/lib/firebase-data";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type AuthSession = {
  email: string;
  expiresAtMs: number;
  idToken: string;
  refreshToken: string;
  uid: string;
};

type AuthContextValue = {
  canAccessDashboard: boolean;
  idToken: string | null;
  isAuthenticated: boolean;
  profile: AppUserProfile | null;
  signIn: (email: string, password: string) => Promise<AppUserProfile>;
  signOut: () => void;
  status: AuthStatus;
};

type FirebaseSignInResponse = {
  email: string;
  expiresIn: string;
  idToken: string;
  localId: string;
  refreshToken: string;
};

const AUTH_STORAGE_KEY = "smart-locker-auth";

const AuthContext = createContext<AuthContextValue | null>(null);

function getFirebaseApiKey() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;

  if (!apiKey) {
    throw new Error(
      "Configure VITE_FIREBASE_API_KEY no ambiente do frontend para usar o login.",
    );
  }

  return apiKey;
}

function getStoredAuth() {
  const rawValue = window.localStorage.getItem(AUTH_STORAGE_KEY);

  if (!rawValue) {
    return null;
  }

  try {
    return JSON.parse(rawValue) as {
      profile: AppUserProfile;
      session: AuthSession;
    };
  } catch {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

function mapFirebaseAuthError(errorCode?: string) {
  if (errorCode === "INVALID_LOGIN_CREDENTIALS") {
    return "Email ou senha invalidos.";
  }

  if (errorCode === "EMAIL_NOT_FOUND") {
    return "Email nao encontrado.";
  }

  if (errorCode === "INVALID_PASSWORD") {
    return "Senha invalida.";
  }

  if (errorCode === "USER_DISABLED") {
    return "Usuario desativado no Firebase Authentication.";
  }

  return "Nao foi possivel fazer login.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<AppUserProfile | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  const signOut = useCallback(() => {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    setSession(null);
    setProfile(null);
    setStatus("unauthenticated");
  }, []);

  useEffect(() => {
    const storedAuth = getStoredAuth();

    if (!storedAuth || storedAuth.session.expiresAtMs <= Date.now()) {
      signOut();
      return;
    }

    setSession(storedAuth.session);
    setProfile(storedAuth.profile);
    setStatus("authenticated");
  }, [signOut]);

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${getFirebaseApiKey()}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          password,
          returnSecureToken: true,
        }),
      },
    );

    if (!response.ok) {
      const payload = (await response.json()) as {
        error?: { message?: string };
      };

      throw new Error(mapFirebaseAuthError(payload.error?.message));
    }

    const payload = (await response.json()) as FirebaseSignInResponse;
    const nextSession: AuthSession = {
      email: payload.email,
      expiresAtMs: Date.now() + Number(payload.expiresIn) * 1000,
      idToken: payload.idToken,
      refreshToken: payload.refreshToken,
      uid: payload.localId,
    };
    const nextProfile = await fetchAppUserProfile({
      email: payload.email,
      idToken: payload.idToken,
      uid: payload.localId,
    });

    if (!nextProfile) {
      throw new Error("Usuario autenticado, mas sem perfil em appUsers.");
    }

    if (!nextProfile.active) {
      throw new Error("Usuario bloqueado para acessar o sistema.");
    }

    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ profile: nextProfile, session: nextSession }),
    );
    setSession(nextSession);
    setProfile(nextProfile);
    setStatus("authenticated");

    return nextProfile;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      canAccessDashboard: profile?.role === "super",
      idToken: session?.idToken ?? null,
      isAuthenticated: status === "authenticated",
      profile,
      signIn,
      signOut,
      status,
    }),
    [profile, session?.idToken, signIn, signOut, status],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  }

  return context;
}
