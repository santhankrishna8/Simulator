"use client";

import { useRef, useState } from "react";
import type { ProjectMeta } from "@/projects";
import { useStore } from "@/store";
import { useModal } from "./useModal";

function when(ms: number): string {
  const mins = Math.round((Date.now() - ms) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function Row({ p, current }: { p: ProjectMeta; current: boolean }) {
  const { openProject, renameProject, duplicateProject, deleteProject } = useStore.getState();
  const [name, setName] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const save = () => {
    if (name !== null) renameProject(p.id, name);
    setName(null);
  };
  return (
    <li className={`project${current ? " is-current" : ""}`}>
      {name !== null ? (
        <form className="project-main" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input
            autoFocus
            value={name}
            maxLength={60}
            aria-label="Project name"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation(); // give up renaming, but keep the dialog open
              setName(null);
            }}
          />
        </form>
      ) : (
        <button type="button" className="project-main project-open" onClick={() => openProject(p.id)} aria-current={current || undefined}>
          <b>{p.name}</b>
          <span>
            {p.parts} part{p.parts === 1 ? "" : "s"}{p.hasBoard ? " · Arduino" : ""} · {current ? "open now" : when(p.updated)}
          </span>
        </button>
      )}
      <div className="project-actions">
        {asking ? (
          <>
            <button type="button" className="btn is-warn" autoFocus onClick={() => deleteProject(p.id)}>Delete for good</button>
            <button type="button" className="btn is-ghost" onClick={() => setAsking(false)}>Keep</button>
          </>
        ) : (
          <>
            <button type="button" className="btn is-ghost" onClick={() => setName(p.name)} aria-label={`Rename ${p.name}`}>Rename</button>
            <button type="button" className="btn is-ghost" onClick={() => duplicateProject(p.id)} aria-label={`Duplicate ${p.name}`}>Duplicate</button>
            <button type="button" className="btn is-ghost" onClick={() => setAsking(true)} aria-label={`Delete ${p.name}`}>Delete</button>
          </>
        )}
      </div>
    </li>
  );
}

const closeProjects = () => useStore.getState().openProjects(false);

/** Every bench saved in this browser. */
export default function Projects() {
  const open = useStore((s) => s.projectsOpen);
  const projects = useStore((s) => s.projects);
  const current = useStore((s) => s.project.id);
  const { newProject } = useStore.getState();
  const ref = useRef<HTMLDivElement>(null);
  const close = closeProjects;
  useModal(ref, open, close);
  if (!open) return null;
  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal modal-projects" role="dialog" aria-modal="true" aria-labelledby="projects-title" ref={ref}>
        <header>
          <div>
            <h2 id="projects-title">Your projects</h2>
            <p>Saved in this browser as you work. To keep a copy somewhere else, download it from Share.</p>
          </div>
          <div className="row">
            <button type="button" className="btn is-primary" onClick={newProject}>New project</button>
            <button type="button" className="btn" onClick={close}>Close</button>
          </div>
        </header>
        <div className="modal-body">
          <ul className="projects">{projects.map((p) => <Row key={p.id} p={p} current={p.id === current} />)}</ul>
        </div>
      </div>
    </div>
  );
}
