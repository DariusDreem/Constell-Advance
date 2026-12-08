import { deleteRoute, getRoute, updateRoute } from "@/lib/api/resources";

export const GET = getRoute("hubs");
export const PUT = updateRoute("hubs");
export const DELETE = deleteRoute("hubs");
