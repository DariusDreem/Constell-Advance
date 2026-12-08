import { createRoute, listRoute } from "@/lib/api/resources";

export const GET = listRoute("domains");
export const POST = createRoute("domains");
