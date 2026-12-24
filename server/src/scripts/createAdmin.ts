/**
 * Create (or promote) the first administrator account.
 *
 * Usage:
 *   npm run create-admin -- --name "Jane Doe" --email jane@example.com --password "StrongPass123"
 *
 * You can also set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in server/.env instead of flags.
 */
import bcrypt from "bcryptjs";
import { z } from "zod";
import { connectDb, disconnectDb } from "../config/db.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { recordAudit } from "../lib/audit.js";

function readArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const withEquals = process.argv.find((arg) => arg.startsWith(prefix));
  if (withEquals) return withEquals.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0) return process.argv[index + 1];
  return undefined;
}

const schema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Za-z]/, "Password must contain a letter")
    .regex(/[0-9]/, "Password must contain a number"),
});

async function main() {
  const parsed = schema.safeParse({
    name: readArg("name") ?? process.env.ADMIN_NAME ?? "",
    email: readArg("email") ?? process.env.ADMIN_EMAIL ?? "",
    password: readArg("password") ?? process.env.ADMIN_PASSWORD ?? "",
  });

  if (!parsed.success) {
    console.error("Could not create the administrator account:");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
    }
    console.error(
      '\nUsage: npm run create-admin -- --name "Jane Doe" --email jane@example.com --password "StrongPass123"',
    );
    process.exitCode = 1;
    return;
  }

  const { name, email, password } = parsed.data;
  await connectDb();
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const existing = await User.findOne({ email });

    if (existing) {
      await User.updateOne(
        { _id: existing._id },
        {
          $set: { name, role: "admin", isActive: true, passwordHash },
          $inc: { tokenVersion: 1 },
        },
      );
      console.log(`[create-admin] Updated existing account ${email} and granted administrator access.`);
    } else {
      const user = await User.create({ name, email, role: "admin", passwordHash, isActive: true });
      console.log(`[create-admin] Created administrator account ${email} (${user._id}).`);
    }

    await recordAudit({
      actor: null,
      action: "user.create_admin",
      entityType: "user",
      summary: `Administrator account ${email} was created or refreshed from the command line`,
    });
    console.log(`[create-admin] Target database: ${env.MONGODB_URI.replace(/\/\/[^@]*@/, "//***@")}`);
  } finally {
    await disconnectDb();
  }
}

main().catch((error) => {
  console.error("[create-admin] Failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
