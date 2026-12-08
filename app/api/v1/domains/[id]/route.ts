import { deleteRoute, getRoute, updateRoute } from "@/lib/api/resources";

export const GET = getRoute("domains");
export const PUT = updateRoute("domains");
export const DELETE = deleteRoute("domains");
