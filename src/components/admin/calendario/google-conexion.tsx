"use client";

import { useTransition } from "react";
import { RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { desconectarGoogle, sincronizarAhora } from "@/app/admin/(panel)/calendario/actions";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const fechaHora = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Argentina/Buenos_Aires",
});

export function GoogleConexion({
  email,
  ultimaSincronizacion,
  ultimoError,
  pendientes,
  puedeEditar,
}: {
  email: string;
  ultimaSincronizacion: string | null;
  ultimoError: string | null;
  pendientes: number;
  puedeEditar: boolean;
}) {
  const [pending, startTransition] = useTransition();

  const sincronizar = () =>
    startTransition(async () => {
      const r = await sincronizarAhora();
      if (r.ok) toast.success(r.mensaje);
      else toast.error(r.error);
    });

  const desconectar = () =>
    startTransition(async () => {
      const r = await desconectarGoogle();
      if (r.ok) toast.success(r.mensaje);
      else toast.error(r.error);
    });

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <span>
          Conectado a Google como <span className="font-medium">{email}</span>
        </span>
        <span className="text-xs text-muted-foreground">
          Las tareas del tablero se copian a Google Tasks (lista «noreste arq») y aparecen en Google Calendar en su fecha. Lo que
          se cambie allá no vuelve al panel.
          {ultimaSincronizacion && ` Última sincronización: ${fechaHora.format(new Date(ultimaSincronizacion))}.`}
          {pendientes > 0 && ` ${pendientes} cambio${pendientes === 1 ? "" : "s"} por mandar.`}
        </span>
        {ultimoError && <span className="text-xs text-destructive">{ultimoError}</span>}
      </div>
      {puedeEditar && (
        <div className="flex shrink-0 gap-2">
          {ultimoError?.includes("Volvé a conectar") && (
            <Button size="sm" asChild>
              {/* Ruta de API que redirige a Google: navegación completa, no <Link>. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/api/google/conectar">Reconectar</a>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={sincronizar} disabled={pending}>
            <RefreshCw className={pending ? "animate-spin" : undefined} />
            Sincronizar ahora
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" disabled={pending}>
                <Unplug />
                Desconectar
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Desconectar Google?</AlertDialogTitle>
                <AlertDialogDescription>
                  Se deja de ver el calendario en el panel y se borra de Google Tasks la lista «noreste arq» con las tareas
                  copiadas. Las tareas del panel no se tocan. Se puede volver a conectar cuando quieras.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={desconectar}>Desconectar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </div>
  );
}
