import { createRoute, listRoute } from "@/lib/api/resources";

export const GET = listRoute("hubs");
export const POST = createRoute("hubs");
