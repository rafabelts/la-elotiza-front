"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useTeamAdministration } from "@/features/team/use-team-administration";
import type { TeamMember } from "@/features/team/types";
import type { Role } from "@/features/session/types";

type FormErrors = { name?: string; pin?: string; role?: string };

export function TeamScreen({ currentStaffId }: { currentStaffId: string }) {
  const team = useTeamAdministration();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [role, setRole] = useState<Role>("cajero");
  const [errors, setErrors] = useState<FormErrors>({});
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [target, setTarget] = useState<TeamMember | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const managerCount = team.members.filter((member) => member.role === "encargado").length;
  const busy = team.isAdding || team.isRemoving;

  function fieldError(field: keyof FormErrors, message: string) {
    setErrors({ [field]: message });
    (field === "name" ? nameRef : field === "pin" ? pinRef : null)?.current?.focus();
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFeedback(null);
    const trimmedName = name.trim();
    if (!trimmedName) return fieldError("name", "Escribe el nombre de la persona.");
    if (!/^[0-9]{4}$/.test(pin)) return fieldError("pin", "El PIN debe tener cuatro dígitos.");
    setErrors({});
    try {
      const result = await team.addMember({ name: trimmedName, pin, role });
      setPin("");
      if (!result.ok) {
        if (result.field) fieldError(result.field, result.message);
        else setFeedback({ kind: "error", message: result.message });
        return;
      }
      setName("");
      setRole("cajero");
      setFeedback({ kind: "success", message: `${trimmedName} puede iniciar sesión.` });
      nameRef.current?.focus();
    } catch {
      setPin("");
      setFeedback({ kind: "error", message: "No se pudo agregar a la persona. Intenta de nuevo." });
    }
  }

  async function remove() {
    if (!target || busy) return;
    setFeedback(null);
    try {
      const result = await team.removeMember(target.id);
      if (!result.ok) {
        setFeedback({ kind: "error", message: result.message });
        setTarget(null);
        return;
      }
      setFeedback({ kind: "success", message: `Se quitó el acceso de ${target.name}.` });
      setTarget(null);
      window.setTimeout(() => listHeadingRef.current?.focus(), 0);
    } catch {
      setFeedback({ kind: "error", message: "No se pudo quitar el acceso. Intenta de nuevo." });
      setTarget(null);
    }
  }

  return <main className="team-screen">
    <header className="team-screen__header"><h1>Equipo</h1><p>Solo el encargado puede agregar o quitar personas.</p></header>
    {feedback ? <p role={feedback.kind === "error" ? "alert" : "status"} className={`team-feedback ${feedback.kind === "error" ? "team-feedback--error" : ""}`}>{feedback.message}</p> : null}
    {team.mutationError && !feedback ? <p role="alert" className="team-feedback team-feedback--error">{team.mutationError}</p> : null}
    {team.isLoading ? <p role="status" className="team-state">Cargando equipo…</p> : null}
    {team.isError ? <div role="alert" className="team-state"><p>No se pudo cargar el equipo.</p><Button variant="outline" onClick={() => { void team.refresh(); }}>Reintentar</Button></div> : null}
    {!team.isLoading && !team.isError ? <div className="team-layout">
      <section className="team-panel team-list" aria-labelledby="team-list-title">
        <h2 id="team-list-title" ref={listHeadingRef} tabIndex={-1}>Personas</h2>
        {team.members.length === 0 ? <p role="status" className="team-state">Aún no hay personas con acceso.</p> :
          <ul>{team.members.map((member) => {
            const isSelf = member.id === currentStaffId;
            const canRemove = !isSelf && (member.role !== "encargado" || managerCount > 1);
            return <li key={member.id}>
              <span className="team-person__avatar" aria-hidden="true">{Array.from(member.name.trim())[0]?.toLocaleUpperCase("es-MX") ?? "?"}</span>
              <span className="team-person__identity"><strong>{member.name}</strong><small>{member.role === "encargado" ? "Encargado" : "Cajero"}</small></span>
              {isSelf ? <span className="team-person__self">Tú</span> : canRemove ?
                <Button variant="danger" className="team-person__remove" onClick={() => setTarget(member)} disabled={busy} aria-label={`Quitar acceso a ${member.name}`}>Quitar</Button> : null}
            </li>;
          })}</ul>}
      </section>
      <section className="team-panel team-add" aria-labelledby="team-add-title"><h2 id="team-add-title">Agregar persona</h2>
        <form noValidate onSubmit={(event) => { void add(event); }}>
          <div className="team-field"><label htmlFor="team-name">Nombre</label>
            <input ref={nameRef} id="team-name" type="text" autoComplete="off" value={name} onChange={(event) => { setName(event.target.value); setErrors((old) => ({ ...old, name: undefined })); }} placeholder="Ej. Carmen" disabled={busy} aria-invalid={!!errors.name} aria-describedby={errors.name ? "team-name-error" : undefined} />
            {errors.name ? <p id="team-name-error" className="team-field__error">{errors.name}</p> : null}
          </div>
          <div className="team-field"><label htmlFor="team-pin">PIN de 4 dígitos</label>
            <input ref={pinRef} id="team-pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={pin} onChange={(event) => { setPin(event.target.value.replace(/\D/g, "").slice(0, 4)); setErrors((old) => ({ ...old, pin: undefined })); }} disabled={busy} aria-invalid={!!errors.pin} aria-describedby={errors.pin ? "team-pin-error" : "team-pin-hint"} />
            {errors.pin ? <p id="team-pin-error" className="team-field__error">{errors.pin}</p> : <p id="team-pin-hint" className="team-field__hint">Solo cuatro números. No se mostrará después de guardar.</p>}
          </div>
          <fieldset className="team-role" aria-describedby={errors.role ? "team-role-error" : "team-role-hint"}><legend>Rol</legend><div className="team-role__options">
            {(["cajero", "encargado"] as const).map((choice) => <label key={choice}>
              <input type="radio" name="team-role" value={choice} checked={role === choice} onChange={() => { setRole(choice); setErrors((old) => ({ ...old, role: undefined })); }} disabled={busy} />
              <span>{choice === "cajero" ? "Cajero" : "Encargado"}</span>
            </label>)}
          </div><p id="team-role-hint" className="team-field__hint">{role === "encargado" ? "Puede administrar el equipo." : "Puede tomar órdenes y cobrar."}</p>
            {errors.role ? <p id="team-role-error" className="team-field__error" role="alert">{errors.role}</p> : null}
          </fieldset>
          <Button type="submit" disabled={busy}>{team.isAdding ? "Agregando…" : "Agregar persona"}</Button>
        </form>
      </section>
    </div> : null}
    <Dialog open={!!target} title="Quitar acceso" onClose={() => setTarget(null)} className="team-remove-dialog">
      <p>¿Quitar el acceso de {target?.name}? Ya no podrá iniciar sesión.</p>
      <div className="team-remove-dialog__actions"><Button variant="outline" onClick={() => setTarget(null)} disabled={team.isRemoving}>Conservar acceso</Button><Button variant="danger" onClick={() => { void remove(); }} disabled={team.isRemoving}>{team.isRemoving ? "Quitando…" : "Quitar acceso"}</Button></div>
    </Dialog>
  </main>;
}
