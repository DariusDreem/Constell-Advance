import { deleteRoute, getRoute, updateRoute } from "@/lib/api/resources";

export const GET = getRoute("stars");
export const PUT = updateRoute("stars");
export const DELETE = deleteRoute("stars");
