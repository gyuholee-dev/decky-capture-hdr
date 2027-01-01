// Asks before deleting: the focus is on Cancel, and delete is on the right. Escape cancels.
import { useEffect, useRef } from "react";

import { strings } from "../strings";

export function Confirm({ description, onCancel, onRemove }: { description: string; onCancel(): void; onRemove(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      className="confirm"
      onClose={onCancel}
      onKeyDown={(event) => {
        if (event.code !== "ArrowLeft" && event.code !== "ArrowRight") return;
        const buttons = dialog.current!.querySelectorAll("button");
        buttons[event.code === "ArrowLeft" ? 0 : 1].focus();
      }}
    >
      <span className="confirm__title">{strings.removeTitle}</span>
      <p className="confirm__text">{description}</p>
      <div className="confirm__buttons">
        <button onClick={onCancel}>{strings.cancel}</button>
        <button className="is-danger" onClick={onRemove}>{strings.remove}</button>
      </div>
    </dialog>
  );
}
