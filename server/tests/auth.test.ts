import { afterAll, beforeAll, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import request from "supertest";
import {
  PASSWORD,
  createTestContext,
  destroyTestContext,
  login,
  type TestContext,
} from "./helpers.js";
import { User } from "../src/models/User.js";
import { AuditLog } from "../src/models/AuditLog.js";

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await destroyTestContext(ctx);
});

describe("Authentication and account management", () => {
  it("signs in with valid credentials and never returns password data", async () => {
    const response = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: ctx.users.employee.email, password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user.email).toBe(ctx.users.employee.email);
    expect(response.body.data.user.role).toBe("employee");
    expect(response.body.data.user.employee.firstName).toBe("Elliot");

    const body = JSON.stringify(response.body);
    expect(body).not.toContain("passwordHash");
    expect(body).not.toContain("tokenVersion");
    expect(body).not.toContain(PASSWORD);

    const cookies = response.headers["set-cookie"] as unknown as string[];
    const cookieHeader = cookies.join(";");
    expect(cookieHeader).toMatch(/ems_token=/);
    expect(cookieHeader).toMatch(/HttpOnly/i);
  });

  it("rejects wrong passwords and unknown emails with the same generic error", async () => {
    const wrongPassword = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: ctx.users.employee.email, password: "WrongPass123" });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe("INVALID_CREDENTIALS");

    const unknownEmail = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: "nobody@test.example", password: PASSWORD });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknownEmail.body.error.message).toBe(wrongPassword.body.error.message);
  });

  it("validates the login payload", async () => {
    const response = await request(ctx.app).post("/api/auth/login").send({ email: "not-an-email", password: "" });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    const paths = (response.body.error.details as { path: string }[]).map((item) => item.path);
    expect(paths).toContain("email");
    expect(paths).toContain("password");
  });

  it("blocks protected routes without a session and supports sign out", async () => {
    const anonymous = await request(ctx.app).get("/api/auth/me");
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe("UNAUTHENTICATED");

    const agent = await login(ctx.app, ctx.users.employee.email);
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(ctx.users.employee.email);

    const logout = await agent.post("/api/auth/logout");
    expect(logout.status).toBe(200);

    const afterLogout = await agent.get("/api/auth/me");
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("distinguishes expired sessions from missing sessions", async () => {
    const expiredToken = jwt.sign({ sub: ctx.users.employee.id, tv: 0 }, process.env.JWT_SECRET as string, {
      expiresIn: -30,
    });
    const expired = await request(ctx.app).get("/api/auth/me").set("Cookie", `ems_token=${expiredToken}`);
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe("SESSION_EXPIRED");

    const tampered = await request(ctx.app).get("/api/auth/me").set("Cookie", "ems_token=not-a-real-token");
    expect(tampered.status).toBe(401);
    expect(tampered.body.error.code).toBe("INVALID_SESSION");
  });

  it("refuses sign-in for a disabled account", async () => {
    await User.updateOne({ email: ctx.users.employee2.email }, { $set: { isActive: false } });
    try {
      const response = await request(ctx.app)
        .post("/api/auth/login")
        .send({ email: ctx.users.employee2.email, password: PASSWORD });
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("ACCOUNT_DISABLED");
    } finally {
      await User.updateOne({ email: ctx.users.employee2.email }, { $set: { isActive: true } });
    }
  });

  it("updates the signed-in user's profile and rejects duplicate emails", async () => {
    const agent = await login(ctx.app, ctx.users.employee.email);

    const updated = await agent
      .patch("/api/auth/profile")
      .send({ name: "Elliot Updated", email: "elliot.updated@test.example" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.user.name).toBe("Elliot Updated");
    expect(updated.body.data.user.email).toBe("elliot.updated@test.example");

    const duplicate = await agent
      .patch("/api/auth/profile")
      .send({ name: "Elliot Updated", email: ctx.users.admin.email });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("EMAIL_TAKEN");

    // Restore the original values for later tests.
    await agent.patch("/api/auth/profile").send({ name: "Elliot Engineer", email: ctx.users.employee.email });
  });

  it("changes the password, keeps the current session and revokes other sessions", async () => {
    const newPassword = "NewSecret456";
    const agentA = await login(ctx.app, ctx.users.employee2.email);
    const agentB = await login(ctx.app, ctx.users.employee2.email);

    const wrongCurrent = await agentA
      .post("/api/auth/change-password")
      .send({ currentPassword: "NotThePassword1", newPassword, confirmPassword: newPassword });
    expect(wrongCurrent.status).toBe(400);
    expect(wrongCurrent.body.error.code).toBe("INVALID_PASSWORD");

    const mismatched = await agentA
      .post("/api/auth/change-password")
      .send({ currentPassword: PASSWORD, newPassword, confirmPassword: "Different123" });
    expect(mismatched.status).toBe(422);

    const weak = await agentA
      .post("/api/auth/change-password")
      .send({ currentPassword: PASSWORD, newPassword: "short", confirmPassword: "short" });
    expect(weak.status).toBe(422);

    const changed = await agentA
      .post("/api/auth/change-password")
      .send({ currentPassword: PASSWORD, newPassword, confirmPassword: newPassword });
    expect(changed.status).toBe(200);

    const stillValid = await agentA.get("/api/auth/me");
    expect(stillValid.status).toBe(200);

    const revoked = await agentB.get("/api/auth/me");
    expect(revoked.status).toBe(401);
    expect(["SESSION_REVOKED", "INVALID_SESSION"]).toContain(revoked.body.error.code);

    const oldPassword = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: ctx.users.employee2.email, password: PASSWORD });
    expect(oldPassword.status).toBe(401);

    const newLogin = await login(ctx.app, ctx.users.employee2.email, newPassword);
    expect((await newLogin.get("/api/auth/me")).status).toBe(200);

    const audit = await AuditLog.findOne({ action: "auth.change_password", entityId: ctx.users.employee2.id }).lean();
    expect(audit).not.toBeNull();
  });
});
