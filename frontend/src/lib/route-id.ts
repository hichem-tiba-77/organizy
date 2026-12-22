import { usePathname } from "next/navigation";

/**
 * The id in /people/<id> or /spaces/<id>, read from the address and not from
 * the page's params: offline, one stored page serves them all (public/sw.js),
 * and its params name another id.
 */
export const useRouteId = () => usePathname().split("/")[2] ?? "";
