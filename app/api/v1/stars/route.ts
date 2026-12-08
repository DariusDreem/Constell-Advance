import { createRoute, listRoute } from "@/lib/api/resources";

export const GET = listRoute("stars");
export const POST = createRoute("stars");
