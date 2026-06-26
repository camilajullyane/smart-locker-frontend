import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase } from "firebase-admin/database";
import { HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp({
  databaseURL: "https://projeto-top-redes-default-rtdb.firebaseio.com",
});

type CreateLockerUserInput = {
  department?: unknown;
  email?: unknown;
  lockerId?: unknown;
  name?: unknown;
  password?: unknown;
  phone?: unknown;
  rfidCardNumber?: unknown;
};

function requireString(value: unknown, fieldName: string) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new HttpsError("invalid-argument", `Campo obrigatorio: ${fieldName}.`);
  }

  return value.trim();
}

function optionalString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function rfidToAuthorizedUserKey(value: string) {
  return value.replaceAll(":", "_").toUpperCase();
}

async function assertCallerIsSuper(uid: string) {
  const snapshot = await getDatabase().ref(`appUsers/${uid}`).get();
  const profile = snapshot.val() as { active?: boolean; role?: string } | null;

  if (!profile || profile.active === false || profile.role !== "super") {
    throw new HttpsError(
      "permission-denied",
      "Apenas super usuarios podem criar usuarios.",
    );
  }
}

export const createLockerUser = onCall(
  {
    cors: true,
    region: "us-central1",
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Faca login para continuar.");
    }

    await assertCallerIsSuper(request.auth.uid);

    const data = request.data as CreateLockerUserInput;
    const email = requireString(data.email, "email").toLowerCase();
    const lockerId = requireString(data.lockerId, "lockerId");
    const name = requireString(data.name, "name");
    const password = requireString(data.password, "password");
    const rfidCardNumber = requireString(data.rfidCardNumber, "rfidCardNumber");
    const department = optionalString(data.department);
    const phone = optionalString(data.phone);

    if (password.length < 6) {
      throw new HttpsError(
        "invalid-argument",
        "A senha deve ter pelo menos 6 caracteres.",
      );
    }

    const auth = getAuth();
    const database = getDatabase();
    const now = Date.now();
    const userRecord = await auth.createUser({
      disabled: false,
      displayName: name,
      email,
      emailVerified: false,
      password,
    });
    const uid = userRecord.uid;
    const authorizedUserKey = rfidToAuthorizedUserKey(rfidCardNumber);

    await database.ref().update({
      [`appUsers/${uid}`]: {
        active: true,
        allowedLockers: {
          [lockerId]: true,
        },
        createdAtMs: now,
        email,
        name,
        role: "locker_user",
        updatedAtMs: now,
      },
      [`authorizedUsers/${authorizedUserKey}`]: {
        active: true,
        createdAtMs: now,
        deleted: false,
        department,
        email,
        locker: lockerId,
        name,
        phone,
        role: "Usuario",
        updatedAtMs: now,
      },
    });

    return {
      authorizedUserKey,
      email,
      lockerId,
      uid,
    };
  },
);
