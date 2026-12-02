import { getAuthenticatedUserPreferences } from "@/lib/auth/session";
import { previewImportForUser } from "@/lib/import/server";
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

    const formData = await request.formData();
    const result = await previewImportForUser(account.userId, formData);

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
