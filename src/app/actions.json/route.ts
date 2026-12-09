import { ACTIONS_CORS_HEADERS, actionsOptions } from "@/lib/actions";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return actionsOptions();
}

export function GET() {
  return Response.json(
    {
      rules: [
        {
          pathPattern: "/protect**",
          apiPath: "/api/actions/protect**",
        },
        {
          pathPattern: "/",
          apiPath: "/api/actions/protect",
        },
      ],
    },
    { headers: ACTIONS_CORS_HEADERS },
  );
}
