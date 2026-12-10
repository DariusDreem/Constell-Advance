"use client";

import { storedChoice } from "./storedChoice";

/** How the sky is shown: the drawing, or its accessible list. Remembered between visits. */
export const useSkyView = storedChoice("constellation:view", ["sky", "list"], "sky");
