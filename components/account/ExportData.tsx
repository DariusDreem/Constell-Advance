"use client";

import { useState } from "react";
import type { SkyView } from "@/lib/api/sky";
import { exportContent, exportFileName, missingFromExport } from "@/lib/export";

const LOST = "Connexion perdue : tes données n'ont pas été exportées.";

/** Hands `content` to the browser as a file to save. */
function saveFile(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * « Exporter mes données » : saves the answer of GET /api/v1/sky, which the
 * session cookie opens for the signed-in user. The same reading as the API, so
 * the file holds the whole sky and never anyone else's.
 */
export function ExportData({ disabled }: { disabled: boolean }) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setPending(true);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch("/api/v1/sky", { cache: "no-store" });
      const body: unknown = await response.json();
      if (response.ok) {
        const sky = body as SkyView;
        const name = exportFileName(new Date());
        saveFile(name, exportContent(sky));
        const missing = missingFromExport(sky);
        if (missing) setError(`Export incomplet : ${missing}. Réessaie dans un instant.`);
        else setNotice(`Fichier « ${name} » prêt : ton navigateur l'enregistre.`);
      } else {
        // Every error of the API says why in `detail` (RFC 9457).
        setError((body as { detail?: string }).detail ?? LOST);
      }
    } catch {
      setError(LOST);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <button type="button" onClick={download} disabled={disabled || pending} className="btn btn-primary">
        {pending ? "Export…" : "Exporter mes données"}
      </button>
      {notice && (
        <p role="status" className="text-sm text-emerald-200">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-200">
          {error}
        </p>
      )}
    </div>
  );
}
