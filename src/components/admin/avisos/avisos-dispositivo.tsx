"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Bell, BellOff, Share, SquarePlus, X } from "lucide-react";
import { toast } from "sonner";
import { borrarSuscripcion, guardarSuscripcion, probarAviso } from "@/app/admin/(panel)/avisos-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Avisos push en este dispositivo. En iPhone solo funcionan con el panel agregado a la
 * pantalla de inicio (iOS 16.4 o posterior). Service worker: public/sw.js; envío: src/lib/push.ts.
 */

type Estado =
  | "cargando"
  | "instalar-ios" // iPhone/iPad en Safari: primero hay que agregarlo a la pantalla de inicio
  | "no-soportado"
  | "sin-claves" // falta NEXT_PUBLIC_VAPID_PUBLIC_KEY en el servidor
  | "bloqueado"
  | "inactivo"
  | "activo";

const CLAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const SCOPE = "/admin";

function esIOS() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function instalada() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function soportaPush() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function claveBytes(base64: string) {
  const relleno = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + relleno).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function nombreDispositivo() {
  return `${instalada() ? "app" : "navegador"} · ${navigator.userAgent}`;
}

async function registrar() {
  return navigator.serviceWorker.register("/sw.js", { scope: SCOPE });
}

export function useAvisosDispositivo() {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [pending, startTransition] = useTransition();

  const revisar = useCallback(async () => {
    if (esIOS() && !instalada()) return setEstado("instalar-ios");
    if (!soportaPush()) return setEstado("no-soportado");
    if (!CLAVE_PUBLICA) return setEstado("sin-claves");
    if (Notification.permission === "denied") return setEstado("bloqueado");
    try {
      const reg = await registrar();
      const sub = await reg.pushManager.getSubscription();
      if (!sub) return setEstado("inactivo");
      setEstado("activo");
      // Mantiene la suscripción a nombre de quien tiene la sesión (y la recrea si el servidor la borró).
      await guardarSuscripcion(sub.toJSON(), nombreDispositivo());
    } catch (e) {
      console.error("avisos", e);
      setEstado("no-soportado");
    }
  }, []);

  useEffect(() => {
    void revisar();
  }, [revisar]);

  const activar = () =>
    startTransition(async () => {
      // En iPhone el pedido de permiso tiene que salir directo del toque: va primero.
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") {
        setEstado(permiso === "denied" ? "bloqueado" : "inactivo");
        return;
      }
      try {
        const reg = await registrar();
        await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(CLAVE_PUBLICA) }));
        const res = await guardarSuscripcion(sub.toJSON(), nombreDispositivo());
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setEstado("activo");
        toast.success("Avisos activados en este dispositivo");
      } catch (e) {
        console.error("avisos", e);
        toast.error("No se pudieron activar los avisos en este dispositivo.");
      }
    });

  const desactivar = () =>
    startTransition(async () => {
      const reg = await navigator.serviceWorker.getRegistration(SCOPE);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await borrarSuscripcion(sub.endpoint);
        await sub.unsubscribe();
      }
      setEstado("inactivo");
      toast.success("Avisos desactivados en este dispositivo");
    });

  const probar = () =>
    startTransition(async () => {
      const res = await probarAviso();
      if (!res.ok) toast.error(res.error);
      else toast.success("Aviso de prueba enviado");
    });

  return { estado, pending, activar, desactivar, probar };
}

function Contenido({ avisos }: { avisos: ReturnType<typeof useAvisosDispositivo> }) {
  const { estado, pending, activar, desactivar, probar } = avisos;

  switch (estado) {
    case "cargando":
      return <p className="text-sm text-muted-foreground">Revisando este dispositivo…</p>;
    case "instalar-ios":
      return (
        <div className="flex flex-col gap-3 text-sm">
          <p className="rounded-md bg-muted/60 p-3">
            Estás en el navegador: el iPhone solo manda avisos a la <strong>app instalada</strong>. Instalala así:
          </p>
          <ol className="flex list-decimal flex-col gap-3 pl-5">
            <li>
              Cerrá esta ventana y tocá <Share className="inline size-4 align-text-bottom" /> <strong>Compartir</strong>{" "}
              en la barra de abajo de Safari.
            </li>
            <li>
              Elegí <SquarePlus className="inline size-4 align-text-bottom" />{" "}
              <strong>Agregar a pantalla de inicio</strong> (si no aparece, deslizá la lista hacia arriba). Si ves la opción{" "}
              <strong>Abrir como app web</strong>, dejala activada. Tocá <strong>Agregar</strong>.
            </li>
            <li>
              Salí de Safari y abrí <strong>noreste arq</strong> desde el ícono nuevo en la pantalla de inicio. Ingresá con
              tu usuario (la app tiene su propia sesión).
            </li>
            <li>
              Ahí te aparece <strong>Activar avisos</strong> en el tablero (o en tu menú →{" "}
              <strong>Avisos en este dispositivo</strong>). Tocalo y aceptá el permiso.
            </li>
          </ol>
          <p className="text-xs text-muted-foreground">Hace falta iOS 16.4 o posterior.</p>
        </div>
      );
    case "no-soportado":
      return (
        <p className="text-sm text-muted-foreground">
          Este navegador no permite avisos. En el celular, agregá el panel a la pantalla de inicio; en la compu, usá
          Chrome, Edge, Firefox o Safari actualizados.
        </p>
      );
    case "sin-claves":
      return (
        <p className="text-sm text-muted-foreground">
          Los avisos todavía no están configurados en el servidor (faltan las claves VAPID).
        </p>
      );
    case "bloqueado":
      return (
        <p className="text-sm text-muted-foreground">
          Los avisos están bloqueados para el panel. En iPhone: Ajustes → Notificaciones → noreste arq → Permitir
          notificaciones. En la compu: permisos del sitio en el navegador (el candado junto a la dirección).
        </p>
      );
    case "inactivo":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Te avisa cuando te mandan una entrega a revisar y cuando aprueban o devuelven una tuya.
          </p>
          <Button className="self-start" onClick={activar} disabled={pending}>
            <Bell />
            {pending ? "Activando…" : "Activar avisos"}
          </Button>
        </div>
      );
    case "activo":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm">Los avisos están activos en este dispositivo.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={probar} disabled={pending}>
              Enviar aviso de prueba
            </Button>
            <Button variant="ghost" onClick={desactivar} disabled={pending}>
              <BellOff />
              Desactivar
            </Button>
          </div>
        </div>
      );
  }
}

export function AvisosDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Avisos en este dispositivo</DialogTitle>
          <DialogDescription>Se activan en cada celular o compu por separado.</DialogDescription>
        </DialogHeader>
        {open && <ContenidoDialog />}
      </DialogContent>
    </Dialog>
  );
}

function ContenidoDialog() {
  const avisos = useAvisosDispositivo();
  return <Contenido avisos={avisos} />;
}

const CERRADA = "avisos-sugerencia-cerrada";

/** Sugerencia en el tablero para activar los avisos (hasta que se activen o se cierre). */
export function SugerenciaAvisos() {
  const avisos = useAvisosDispositivo();
  const [cerrada, setCerrada] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setCerrada(localStorage.getItem(CERRADA) === "1");
  }, []);

  if (cerrada || (avisos.estado !== "instalar-ios" && avisos.estado !== "inactivo")) return null;

  const cerrar = () => {
    localStorage.setItem(CERRADA, "1");
    setCerrada(true);
  };

  return (
    <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
      <Bell className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-1 flex-col gap-2">
        <p>
          {avisos.estado === "instalar-ios"
            ? "Instalá el panel en tu iPhone para que te avise cuando te mandan una entrega a revisar."
            : "Activá los avisos en este dispositivo para enterarte cuando te mandan una entrega a revisar."}
        </p>
        <div>
          {avisos.estado === "inactivo" ? (
            <Button size="sm" onClick={avisos.activar} disabled={avisos.pending}>
              {avisos.pending ? "Activando…" : "Activar avisos"}
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              Cómo instalarlo
            </Button>
          )}
        </div>
      </div>
      <Button size="icon" variant="ghost" className="size-7" onClick={cerrar} aria-label="No mostrar más">
        <X />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Instalar el panel en el iPhone</DialogTitle>
            <DialogDescription>Los avisos en iPhone solo llegan a la app instalada.</DialogDescription>
          </DialogHeader>
          <Contenido avisos={avisos} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
