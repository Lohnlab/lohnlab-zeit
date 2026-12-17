"use client";

import { useEffect, useMemo, useState } from "react";
import { listAsanaProjects } from "@/server/asana/actions";
import { AsanaMark } from "@/ui/AsanaMark";
import { Combobox } from "@/ui/Combobox";
import { IconButton } from "@/ui/IconButton";
import { IconClose } from "@/ui/icons";
import styles from "./create.module.css";

/**
 * The New project dialog's Asana section (owners and admins): Asana projects to link once the
 * project is created. Reads the connected Asana workspace's projects when it opens.
 */
export function NewProjectAsana({ slug, chosen, onChange }: { slug: string; chosen: string[]; onChange: (gids: string[]) => void }) {
  const [projects, setProjects] = useState<{ gid: string; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    listAsanaProjects(slug).then(
      (r) => live && (r.ok ? setProjects(r.projects) : setError(r.error)),
      () => live && setError("Der Server war nicht erreichbar. Bitte erneut versuchen."),
    );
    return () => {
      live = false;
    };
  }, [slug]);
  const options = useMemo(
    () => (projects ?? []).filter((p) => !chosen.includes(p.gid)).map((p) => ({ value: p.gid, label: p.name, leading: <AsanaMark size={14} /> })),
    [projects, chosen],
  );
  if (error) return <p className={styles.hint}>{error}</p>;
  const name = (gid: string) => projects?.find((p) => p.gid === gid)?.name ?? "Asana-Projekt";
  return (
    <div className={styles.asana}>
      <Combobox
        aria-label="Asana-Projekt hinzufügen"
        options={options}
        value={null}
        onChange={(gid) => onChange([...chosen, gid])}
        placeholder={projects ? "Asana-Projekte suchen" : "Asana-Projekte werden gelesen"}
        disabled={!projects}
        emptyText="Kein Asana-Projekt passt."
      />
      {chosen.length ? (
        <ul className={styles.asanaList}>
          {chosen.map((gid) => (
            <li key={gid}>
              <AsanaMark size={14} />
              <span>{name(gid)}</span>
              <IconButton size="sm" label={`${name(gid)} entfernen`} icon={<IconClose />} onClick={() => onChange(chosen.filter((g) => g !== gid))} />
            </li>
          ))}
        </ul>
      ) : null}
      <p className={styles.hint}>Offene Aufgaben daraus werden Auswahlmöglichkeiten auf Einträgen für dieses Projekt.</p>
    </div>
  );
}
