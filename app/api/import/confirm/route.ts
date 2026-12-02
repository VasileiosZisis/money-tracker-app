import { getAuthenticatedUserPreferences } from "@/lib/auth/session";
import { confirmImportForUser } from "@/lib/import/server";
import { type ConfirmImportInput } from "@/lib/validators/import";
import { resolveAccountSetup } from "@/lib/server/account-setup";

export async function POST(request: Request) {
  try {
    const account = await getAuthenticatedUserPreferences();
    if (resolveAccountSetup(account).setupStatus !== "COMPLETE") {
      return Response.json(
        { ok: false, error: "Complete account setup before importing transactions." },
        { status: 403 },
      );
    }

    const input = (await request.json()) as ConfirmImportInput;
    const result = await confirmImportForUser(account.userId, input);

    return Response.json(result, {
      status: result.ok ? 200 : 400,
    });
  } catch {
    return Response.json(
      {
        ok: false,
        error: "Unauthorized",
      },
      { status: 401 },
    );
  }
}
