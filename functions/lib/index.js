"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createLockerUser = void 0;
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const database_1 = require("firebase-admin/database");
const https_1 = require("firebase-functions/v2/https");
(0, app_1.initializeApp)({
    databaseURL: "https://projeto-top-redes-default-rtdb.firebaseio.com",
});
function requireString(value, fieldName) {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new https_1.HttpsError("invalid-argument", `Campo obrigatorio: ${fieldName}.`);
    }
    return value.trim();
}
function optionalString(value) {
    return typeof value === "string" ? value.trim() : "";
}
function rfidToAuthorizedUserKey(value) {
    return value.replaceAll(":", "_").toUpperCase();
}
async function assertCallerIsSuper(uid) {
    const snapshot = await (0, database_1.getDatabase)().ref(`appUsers/${uid}`).get();
    const profile = snapshot.val();
    if (!profile || profile.active === false || profile.role !== "super") {
        throw new https_1.HttpsError("permission-denied", "Apenas super usuarios podem criar usuarios.");
    }
}
exports.createLockerUser = (0, https_1.onCall)({
    cors: true,
    region: "us-central1",
}, async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError("unauthenticated", "Faca login para continuar.");
    }
    await assertCallerIsSuper(request.auth.uid);
    const data = request.data;
    const email = requireString(data.email, "email").toLowerCase();
    const lockerId = requireString(data.lockerId, "lockerId");
    const name = requireString(data.name, "name");
    const password = requireString(data.password, "password");
    const rfidCardNumber = requireString(data.rfidCardNumber, "rfidCardNumber");
    const department = optionalString(data.department);
    const phone = optionalString(data.phone);
    if (password.length < 6) {
        throw new https_1.HttpsError("invalid-argument", "A senha deve ter pelo menos 6 caracteres.");
    }
    const auth = (0, auth_1.getAuth)();
    const database = (0, database_1.getDatabase)();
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
});
//# sourceMappingURL=index.js.map