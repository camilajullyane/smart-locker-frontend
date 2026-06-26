import type {
  DeviceStatus,
  DoorState,
  Locker,
  LockerStatus,
} from "@/types/locker";
import type { User, UserAccessEvent } from "@/types/user";

export const FIREBASE_DATABASE_URL =
  "https://projeto-top-redes-default-rtdb.firebaseio.com";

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
  createdAtMs?: number;
  deleted?: boolean;
  deletedAtMs?: number;
  department?: string;
  email?: string;
  lockerId?: string;
  name?: string;
  phone?: string;
  role?: string;
  updatedAtMs?: number;
};

type FirebaseAuthorizedUser = {
  active?: boolean;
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

type FirebaseLockerCommand = {
  action?: string;
  allowed?: boolean;
  commandId?: string;
  createdAtMs?: number;
  expiresAtMs?: number;
  processedAtDeviceMs?: number;
  requestedBy?: string;
  requestedByEmail?: string;
  requestedByName?: string;
  status?: string;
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
  lockerCommands?: Record<string, FirebaseLockerCommand>;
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

function getFirebaseApiKey() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;

  if (!apiKey) {
    throw new Error(
      "Configure VITE_FIREBASE_API_KEY no ambiente do frontend.",
    );
  }

  return apiKey;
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

function getPrimaryLockerId(user: FirebaseAppUser) {
  const allowedLockerId = Object.entries(getAllowedLockers(user)).find(
    ([, allowed]) => allowed,
  )?.[0];

  return allowedLockerId ?? user.lockerId ?? "Sem locker";
}

function mapAppUserRole(role?: string) {
  if (role === "super") {
    return "Administrador";
  }

  return "Usuario";
}

function findAuthorizedUserByEmail(
  appUser: FirebaseAppUser,
  authorizedUsers: Record<string, FirebaseAuthorizedUser>,
) {
  const email = appUser.email?.trim().toLowerCase();

  if (!email) {
    return null;
  }

  return (
    Object.entries(authorizedUsers).find(([, authorizedUser]) => {
      return authorizedUser.email?.trim().toLowerCase() === email;
    }) ?? null
  );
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

    return new Date(
      now - Math.max(0, latestTimestampMs - timestampMs),
    ).toISOString();
  };
}

function getDeviceStatus(): DeviceStatus {
  return "online";
}

function getCommandLockerStatus(command: FirebaseLockerCommand): LockerStatus {
  if (command.allowed === false || command.status === "ignored") {
    return "maintenance";
  }

  if (command.action === "open" && command.status !== "expired") {
    return "occupied";
  }

  return "available";
}

function getCommandDoorState(command: FirebaseLockerCommand): DoorState {
  if (command.action === "open" && command.status !== "expired") {
    return "open";
  }

  return "closed";
}

function getCommandTimestampMs(command: FirebaseLockerCommand) {
  return (
    command.processedAtDeviceMs ?? command.createdAtMs ?? command.expiresAtMs
  );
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
  const response = await fetch(
    buildFirebaseDatabaseUrl(`appUsers/${uid}`, idToken),
    {
      signal,
    },
  );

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
    buildFirebaseDatabaseUrl(
      `authorizedUsers/${nextKey}`,
      idToken ?? undefined,
    ),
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
      throw new Error(
        "Usuario salvo, mas nao foi possivel remover o RFID antigo.",
      );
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
    role: string;
  };
}) {
  if (!idToken) {
    throw new Error("Faca login novamente para criar usuarios.");
  }

  if (!values.password || values.password.length < 6) {
    throw new Error("Informe uma senha com pelo menos 6 caracteres.");
  }

  const authResponse = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${getFirebaseApiKey()}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: values.email,
        password: values.password,
        returnSecureToken: true,
      }),
    },
  );

  const authPayload = (await authResponse.json()) as {
    email?: string;
    error?: { message?: string };
    localId?: string;
  };

  if (!authResponse.ok || authPayload.error || !authPayload.localId) {
    throw new Error(
      authPayload.error?.message ?? "Nao foi possivel criar o usuario no Auth.",
    );
  }

  const now = Date.now();
  const uid = authPayload.localId;
  const authorizedUserKey = rfidToAuthorizedUserKey(values.rfidCardNumber);
  const databaseResponse = await fetch(
    buildFirebaseDatabaseUrl("", idToken),
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        [`appUsers/${uid}`]: {
          active: true,
          allowedLockers: {
            [values.locker]: true,
          },
          createdAtMs: now,
          department: values.department ?? "",
          email: values.email,
          lockerId: values.locker,
          name: values.name,
          phone: values.phone ?? "",
          role: "locker_user",
          updatedAtMs: now,
        },
        [`authorizedUsers/${authorizedUserKey}`]: {
          active: true,
          createdAtMs: now,
          deleted: false,
          department: values.department ?? "",
          email: values.email,
          locker: values.locker,
          name: values.name,
          phone: values.phone ?? "",
          role: values.role,
          updatedAtMs: now,
        },
      }),
    },
  );

  if (!databaseResponse.ok) {
    throw new Error(
      "Usuario criado no Auth, mas nao foi possivel salvar os dados no Database.",
    );
  }

  return {
    authorizedUserKey,
    email: values.email,
    lockerId: values.locker,
    uid,
  };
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

export function mapFirebaseDatabase(
  database: FirebaseDatabase,
): SmartLockerData {
  const appUsers = database.appUsers ?? {};
  const authorizedUsers = database.authorizedUsers ?? {};
  const lockerCommands = database.lockerCommands ?? {};
  const firebaseLockers = database.lockers ?? {};
  const logEntries = Object.entries(database.logs ?? {});
  const logs = logEntries.map(([, log]) => log);
  const toIsoDate = getReferenceNow(logs);

  const users = Object.entries(appUsers).map(([userKey, user]) => {
    const authorizedUserEntry = findAuthorizedUserByEmail(
      user,
      authorizedUsers,
    );
    const authorizedUserKey = authorizedUserEntry?.[0];
    const authorizedUser = authorizedUserEntry?.[1];
    const rfidCardNumber = authorizedUserKey
      ? normalizeUid(authorizedUserKey)
      : "Sem RFID";
    const userLogs = authorizedUserKey
      ? logEntries.filter(
          ([, log]) => normalizeUid(log.uid ?? "") === rfidCardNumber,
        )
      : [];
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
    const locker = getPrimaryLockerId(user);

    return {
      id: userKey,
      name: user.name ?? user.email ?? userKey,
      email: user.email ?? `${userKey}@auth.local`,
      role: mapAppUserRole(user.role),
      status: user.deleted ? "deleted" : user.active === false ? "blocked" : "active",
      rfidCardNumber,
      lastLockerAccess: toIsoDate(latestLog?.timestampMs),
      createdAt: new Date(createdAt),
      updatedAt: new Date(updatedAt),
      locker: authorizedUser?.locker ?? latestLog?.lockerId ?? locker,
      phone: user.phone ?? authorizedUser?.phone,
      department: user.department,
      accessCount: authorizedCount,
      deniedAccessCount: deniedCount,
      lastAccessStatus: normalizeStatus(latestLog?.status),
      deletedAt,
      recentEvents: authorizedUserKey
        ? getUserEvents(rfidCardNumber, logEntries, toIsoDate)
        : [],
    };
  });

  const lockers = Object.entries(lockerCommands).map(([lockerId, command]) => {
    const locker = firebaseLockers[lockerId];
    const lockerLogs = logEntries.filter(
      ([, log]) => log.lockerId === lockerId,
    );
    const latestLog = lockerLogs.toSorted(([, firstLog], [, secondLog]) => {
      return (secondLog.timestampMs ?? 0) - (firstLog.timestampMs ?? 0);
    })[0]?.[1];
    const lastUid = locker?.lastUid ?? latestLog?.uid;
    const assignedUser = lastUid
      ? authorizedUsers[uidToKey(lastUid)]?.name
      : undefined;
    const deniedAccessCount = lockerLogs.filter(
      ([, log]) => normalizeStatus(log.status) === "denied",
    ).length;
    const commandTimestampMs = getCommandTimestampMs(command);
    const lastActivityMs =
      commandTimestampMs ?? locker?.updatedAtMs ?? latestLog?.timestampMs;
    const requestedBy =
      command.requestedByName ?? command.requestedByEmail ?? assignedUser;

    return {
      id: lockerId,
      name: lockerId,
      zone: `Comando: ${command.status ?? "sem status"}`,
      status: getCommandLockerStatus(command),
      doorState: getCommandDoorState(command),
      assignedUser: requestedBy,
      esp32Id: latestLog?.source ?? lockerId,
      esp32Name: latestLog?.source ?? `ESP32 ${lockerId}`,
      deviceStatus: getDeviceStatus(),
      lastHeartbeatAt: toIsoDate(lastActivityMs),
      lastAccessAt: toIsoDate(commandTimestampMs ?? latestLog?.timestampMs),
      lastRfidRead: lastUid ? normalizeUid(lastUid) : undefined,
      accessCount: lockerLogs.filter(
        ([, log]) => normalizeStatus(log.status) === "authorized",
      ).length,
      deniedAccessCount,
      alertsCount:
        deniedAccessCount +
        (locker?.lastEvent === "denied_access" ? 1 : 0) +
        (command.allowed === false ? 1 : 0),
    };
  });

  return { users, lockers };
}
