"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { enviarARevision } from "@/app/admin/(panel)/tareas/actions";
import type { TareaDetalle } from "@/lib/tareas/queries";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useTareas } from "./tareas-context";

const NADIE = "nadie";

/**
 * Envío de una entrega a revisión (pregunta 18 del PDF): comentario y quién revisa, los dos opcionales.
 * El checklist de autoverificación quedó en pausa (docs/checklist-entrega.md).
 */
export function EnvioRevision({
  tarea,
  open,
  onOpenChange,
  onEnviada,
}: {
  tarea: TareaDetalle;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEnviada: () => void;
}) {
  const { staff, yo } = useTareas();
  const [comentario, setComentario] = useState(tarea.comentario_cierre ?? "");
  const responsable = tarea.responsable_id ?? yo;
  const revisores = staff.filter((s) => s.id !== responsable && s.id !== yo);
  const [revisor, setRevisor] = useState(
    tarea.revisor_id && revisores.some((r) => r.id === tarea.revisor_id) ? tarea.revisor_id : NADIE
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const enviar = () => {
    setError(null);
    startTransition(async () => {
      const res = await enviarARevision(tarea.id, {
        comentario_cierre: comentario,
        revisor_id: revisor === NADIE ? null : revisor,
      });
      if (!res.ok) return setError(res.error);
      toast.success("Entrega enviada a revisión");
      onOpenChange(false);
      onEnviada();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar a revisión</DialogTitle>
          <DialogDescription>La entrega se cierra cuando la aprueba otra persona del estudio.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="comentario-cierre">Comentario</Label>
            <Textarea
              id="comentario-cierre"
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              placeholder="Qué se hizo, qué quedó pendiente, dudas abiertas"
              rows={4}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="revisor">Quién revisa</Label>
            <Select value={revisor} onValueChange={setRevisor}>
              <SelectTrigger id="revisor" className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NADIE}>Cualquiera del estudio</SelectItem>
                {revisores.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {revisor === NADIE
                ? "Sin revisor elegido, la puede aprobar cualquier otra persona del estudio."
                : "Le llega un aviso para que la revise."}
            </p>
          </div>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button onClick={enviar} disabled={pending}>
              {pending ? "Enviando…" : "Enviar a revisión"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
