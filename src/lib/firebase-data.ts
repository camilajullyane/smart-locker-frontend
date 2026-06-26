import type {
  DeviceStatus,
  DoorState,
  Locker,
  LockerStatus,
} from "@/types/locker";
import type { User, UserAccessEvent } from "@/types/user";

export const FIREBASE_DATABASE_URL =
  "https://projeto-top-redes-default-rtdb.firebaseio.com";
const FIREBASE_PROJECT_ID =
  import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "projeto-top-redes";
const FIREBASE_FUNCTIONS_REGION =
  import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION ?? "us-central1";

export type AppUserRole = "super" | "locker_user";

export type AppUserProfile = {
  uid: string;
  email: string;
  name: string;
  role: AppUserRole;
  active: boolean;
  allowedLockers: Record<string, boolean>;
};

type FirebaseAppUser = {
  active?: boolean;
  allowedLockers?: Record<string, boolean>;
  email?: string;
  lockerId?: string;
  name?: string;
  role?: string;
};

type FirebaseAuthorizedUser = {
  active?: boolean;
  createdAtMs?: number;
  deleted?: boolean;
  deletedAtMs?: number;
  department?: string;
  email?: string;
  locker?: string;
  name?: string;
  phone?: string;
  role?: string;
  updatedAtMs?: number;
};

type FirebaseLocker = {
  lastEvent?: string;
  lastUid?: string;
  state?: string;
  updatedAtMs?: number;
};

type FirebaseLog = {
  lockerId?: string;
  lockerState?: string;
  source?: string;
  status?: string;
  timestampMs?: number;
  uid?: string;
};

type FirebaseDatabase = {
  appUsers?: Record<string, FirebaseAppUser>;
  authorizedUsers?: Record<string, FirebaseAuthorizedUser>;
  lockers?: Record<string, FirebaseLocker>;
  logs?: Record<string, FirebaseLog>;
};

export type SmartLockerData = {
  users: User[];
  lockers: Locker[];
};

export type LockerCommandAction = "open" | "close";

function createCommandId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  const randomValues = new Uint32Array(4);
  globalThis.crypto?.getRandomValues(randomValues);

  return [
    Date.now().toString(36),
    ...Array.from(randomValues, (value) => value.toString(36)),
  ].join("-");
}

function normalizeUid(value: string) {
  return value.replaceAll("_", ":").toUpperCase();
}

function uidToKey(value: string) {
  return value.replaceAll(":", "_").toUpperCase();
}

function rfidToAuthorizedUserKey(value: string) {
  return value.trim().replaceAll(":", "_").toUpperCase();
}

function buildFirebaseDatabaseUrl(path: string, idToken?: string) {
  const normalizedPath = path.replace(/^\/+/, "");
  const url = new URL(`${FIREBASE_DATABASE_URL}/${normalizedPath}.json`);

  if (idToken) {
    url.searchParams.set("auth", idToken);
  }

  return url.toString();
}

function normalizeAppUserRole(role?: string): AppUserRole {
  return role === "super" ? "super" : "locker_user";
}

function getAllowedLockers(user: FirebaseAppUser) {
  if (user.allowedLockers) {
    return user.allowedLockers;
  }

  if (user.lockerId) {
    return { [user.lockerId]: true };
  }

  return {};
}

function normalizeStatus(value?: string) {
  return value?.toLowerCase() === "authorized" ? "authorized" : "denied";
}

function getReferenceNow(logs: FirebaseLog[]) {
  const latestTimestampMs = Math.max(
    0,
    ...logs.map((log) => log.timestampMs ?? 0),
  );
  const now = Date.now();

  return (timestampMs?: number) => {
    if (timestampMs === undefined) {
      return new Date(now).toISOString();
    }

    return new Date(now - Math.max(0, latestTimestampMs - timestampMs)).toISOString();
  };
}

function getLockerStatus(locker: FirebaseLocker): LockerStatus {
  const state = locker.state?.toLowerCase();

  if (state === "blocked") {
    return "maintenance";
  }

  if (state === "offline") {
    return "offline";
  }

  if (state === "open") {
    return "occupied";
  }

  return "available";
}

function getDoorState(locker: FirebaseLocker): DoorState {
  return locker.state?.toLowerCase() === "open" ? "open" : "closed";
}

function getDeviceStatus(): DeviceStatus {
  return "online";
}

function getUserEvents(
  uid: string,
  logs: Array<[string, FirebaseLog]>,
  toIsoDate: (timestampMs?: number) => string,
): UserAccessEvent[] {
  return logs
    .filter(([, log]) => normalizeUid(log.uid ?? "") === uid)
    .sort(([, firstLog], [, secondLog]) => {
      return (secondLog.timestampMs ?? 0) - (firstLog.timestampMs ?? 0);
    })
    .slice(0, 5)
    .map(([id, log]) => {
      const status = normalizeStatus(log.status);

      return {
        id,
        locker: log.lockerId ?? "Locker nao informado",
        occurredAt: toIsoDate(log.timestampMs),
        status,
        description:
          status === "authorized"
            ? "Acesso autorizado por RFID"
            : "Acesso negado por RFID",
      };
    });
}

export async function fetchSmartLockerData(
  signal?: AbortSignal,
): Promise<SmartLockerData> {
  const response = await fetch(`${FIREBASE_DATABASE_URL}/.json`, { signal });

  if (!response.ok) {
    throw new Error("Nao foi possivel carregar os dados do Firebase.");
  }

  return mapFirebaseDatabase(await response.json());
}

export async function fetchAppUserProfile({
  uid,
  email,
  idToken,
  signal,
}: {
  uid: string;
  email: string;
  idToken: string;
  signal?: AbortSignal;
}): Promise<AppUserProfile | null> {
  const response = await fetch(buildFirebaseDatabaseUrl(`appUsers/${uid}`, idToken), {
    signal,
  });

  if (!response.ok) {
    throw new Error("Nao foi possivel carregar o perfil do usuario.");
  }

  const user = (await response.json()) as FirebaseAppUser | null;

  if (!user) {
    return null;
  }

  return {
    uid,
    email: user.email ?? email,
    name: user.name ?? user.email ?? email,
    role: normalizeAppUserRole(user.role),
    active: user.active !== false,
    allowedLockers: getAllowedLockers(user),
  };
}

export async function createLockerCommand({
  action,
  lockerId,
  user,
  idToken,
}: {
  action: LockerCommandAction;
  lockerId: string;
  user: AppUserProfile;
  idToken: string;
}) {
  const now = Date.now();
  const commandId = createCommandId();
  const response = await fetch(
    buildFirebaseDatabaseUrl(`lockerCommands/${lockerId}`, idToken),
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action,
        allowed: true,
        commandId,
        createdAtMs: now,
        expiresAtMs: now + 30000,
        requestedBy: user.uid,
        requestedByEmail: user.email,
        requestedByName: user.name,
        status: "pending",
      }),
    },
  );

  if (!response.ok) {
    throw new Error("Nao foi possivel enviar o comando para o locker.");
  }

  return commandId;
}

export async function createLockerOpenCommand({
  lockerId,
  user,
  idToken,
}: {
  lockerId: string;
  user: AppUserProfile;
  idToken: string;
}) {
  return createLockerCommand({ action: "open", idToken, lockerId, user });
}

export async function saveAuthorizedUser({
  idToken,
  previousRfidCardNumber,
  values,
}: {
  idToken?: string | null;
  isCreate?: boolean;
  previousRfidCardNumber?: string;
  values: {
    department?: string;
    email: string;
    locker: string;
    name: string;
    phone?: string;
    rfidCardNumber: string;
    role: string;
    status: string;
  };
}) {
  const nextKey = rfidToAuthorizedUserKey(values.rfidCardNumber);
  const previousKey = previousRfidCardNumber
    ? rfidToAuthorizedUserKey(previousRfidCardNumber)
    : null;
  const now = Date.now();

  if (!nextKey) {
    throw new Error("Informe o numero do cartao RFID.");
  }

  const payload = {
    active: values.status === "active",
    deleted: values.status === "deleted",
    department: values.department ?? "",
    email: values.email,
    locker: values.locker,
    name: values.name,
    phone: values.phone ?? "",
    role: values.role,
    updatedAtMs: now,
    ...(values.status === "deleted" ? { deletedAtMs: now } : {}),
    ...(previousRfidCardNumber ? {} : { createdAtMs: now }),
  };

  const response = await fetch(
    buildFirebaseDatabaseUrl(`authorizedUsers/${nextKey}`, idToken ?? undefined),
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error("Nao foi possivel salvar o usuario no Firebase.");
  }

  if (previousKey && previousKey !== nextKey) {
    const deleteResponse = await fetch(
      buildFirebaseDatabaseUrl(
        `authorizedUsers/${previousKey}`,
        idToken ?? undefined,
      ),
      { method: "DELETE" },
    );

    if (!deleteResponse.ok) {
      throw new Error("Usuario salvo, mas nao foi possivel remover o RFID antigo.");
    }
  }

  return nextKey;
}

export async function createLockerUser({
  idToken,
  values,
}: {
  idToken?: string | null;
  values: {
    department?: string;
    email: string;
    locker: string;
    name: string;
    password?: string;
    phone?: string;
    rfidCardNumber: string;
  };
}) {
  if (!idToken) {
    throw new Error("Faca login novamente para criar usuarios.");
  }

  if (!values.password || values.password.length < 6) {
    throw new Error("Informe uma senha com pelo menos 6 caracteres.");
  }

  const response = await fetch(
    `https://${FIREBASE_FUNCTIONS_REGION}-${FIREBASE_PROJECT_ID}.cloudfunctions.net/createLockerUser`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        data: {
          department: values.department ?? "",
          email: values.email,
          lockerId: values.locker,
          name: values.name,
          password: values.password,
          phone: values.phone ?? "",
          rfidCardNumber: values.rfidCardNumber,
        },
      }),
    },
  );

  const payload = (await response.json()) as {
    error?: { message?: string };
    result?: {
      authorizedUserKey: string;
      email: string;
      lockerId: string;
      uid: string;
    };
  };

  if (!response.ok || payload.error) {
    throw new Error(
      payload.error?.message ?? "Nao foi possivel criar o usuario no Auth.",
    );
  }

  if (!payload.result) {
    throw new Error("A funcao nao retornou os dados do usuario criado.");
  }

  return payload.result;
}

export async function softDeleteAuthorizedUser({
  idToken,
  rfidCardNumber,
}: {
  idToken?: string | null;
  rfidCardNumber: string;
}) {
  const key = rfidToAuthorizedUserKey(rfidCardNumber);
  const now = Date.now();
  const response = await fetch(
    buildFirebaseDatabaseUrl(`authorizedUsers/${key}`, idToken ?? undefined),
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        active: false,
        deleted: true,
        deletedAtMs: now,
        updatedAtMs: now,
      }),
    },
  );

  if (!response.ok) {
    throw new Error("Nao foi possivel excluir o usuario no Firebase.");
  }
}

export function mapFirebaseDatabase(database: FirebaseDatabase): SmartLockerData {
  const authorizedUsers = database.authorizedUsers ?? {};
  const lockerEntries = Object.entries(database.lockers ?? {});
  const logEntries = Object.entries(database.logs ?? {});
  const logs = logEntries.map(([, log]) => log);
  const toIsoDate = getReferenceNow(logs);

  const users = Object.entries(authorizedUsers).map(([userKey, user]) => {
    const uid = normalizeUid(userKey);
    const userLogs = logEntries.filter(([, log]) => normalizeUid(log.uid ?? "") === uid);
    const latestLog = userLogs.toSorted(([, firstLog], [, secondLog]) => {
      return (secondLog.timestampMs ?? 0) - (firstLog.timestampMs ?? 0);
    })[0]?.[1];
    const authorizedCount = userLogs.filter(
      ([, log]) => normalizeStatus(log.status) === "authorized",
    ).length;
    const deniedCount = userLogs.length - authorizedCount;
    const createdAt = user.createdAtMs
      ? new Date(user.createdAtMs).toISOString()
      : toIsoDate(userLogs.at(-1)?.[1].timestampMs);
    const updatedAt = user.updatedAtMs
      ? new Date(user.updatedAtMs).toISOString()
      : toIsoDate(latestLog?.timestampMs);
    const deletedAt = user.deletedAtMs
      ? new Date(user.deletedAtMs)
      : undefined;

    return {
      id: userKey,
      name: user.name ?? uid,
      email: user.email ?? `${userKey.toLowerCase()}@rfid.local`,
      role: user.role ?? "Usuario",
      status: user.deleted ? "deleted" : user.active === false ? "blocked" : "active",
      rfidCardNumber: uid,
      lastLockerAccess: toIsoDate(latestLog?.timestampMs),
      createdAt: new Date(createdAt),
      updatedAt: new Date(updatedAt),
      locker: user.locker ?? latestLog?.lockerId ?? "Sem locker",
      phone: user.phone,
      department: user.department,
      accessCount: authorizedCount,
      deniedAccessCount: deniedCount,
      lastAccessStatus: normalizeStatus(latestLog?.status),
      deletedAt,
      recentEvents: getUserEvents(uid, logEntries, toIsoDate),
    };
  });

  const lockers = lockerEntries.map(([lockerId, locker]) => {
    const lockerLogs = logEntries.filter(([, log]) => log.lockerId === lockerId);
    const latestLog = lockerLogs.toSorted(([, firstLog], [, secondLog]) => {
      return (secondLog.timestampMs ?? 0) - (firstLog.timestampMs ?? 0);
    })[0]?.[1];
    const lastUid = locker.lastUid ?? latestLog?.uid;
    const assignedUser = lastUid
      ? authorizedUsers[uidToKey(lastUid)]?.name
      : undefined;
    const deniedAccessCount = lockerLogs.filter(
      ([, log]) => normalizeStatus(log.status) === "denied",
    ).length;
    const lastActivityMs = locker.updatedAtMs ?? latestLog?.timestampMs;

    return {
      id: lockerId,
      name: lockerId,
      zone: latestLog?.source ?? "Firebase",
      status: getLockerStatus(locker),
      doorState: getDoorState(locker),
      assignedUser,
      esp32Id: latestLog?.source ?? "ESP32",
      esp32Name: latestLog?.source ?? "ESP32",
      deviceStatus: getDeviceStatus(),
      lastHeartbeatAt: toIsoDate(lastActivityMs),
      lastAccessAt: toIsoDate(latestLog?.timestampMs ?? locker.updatedAtMs),
      lastRfidRead: lastUid ? normalizeUid(lastUid) : undefined,
      accessCount: lockerLogs.filter(
        ([, log]) => normalizeStatus(log.status) === "authorized",
      ).length,
      deniedAccessCount,
      alertsCount:
        deniedAccessCount + (locker.lastEvent === "denied_access" ? 1 : 0),
    };
  });

  return { users, lockers };
}
