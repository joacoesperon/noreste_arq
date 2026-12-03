"use client";

import { CheckSquare, ClipboardCheck, Square } from "lucide-react";
import type { CalendarioGoogle, EventoCalendario } from "@/lib/google/calendario";
import type { TareaResumen } from "@/lib/tareas/queries";
import { cn } from "@/lib/utils";
import { useTareas } from "@/components/admin/tareas/tareas-context";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const diaLargo = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

type Props = {
  semanas: string[][];
  mes: string;
  hoy: string;
  eventos: EventoCalendario[];
  calendarios: CalendarioGoogle[];
  tareas: TareaResumen[];
};

function EventoItem({ e }: { e: EventoCalendario }) {
  const detalle = [e.hora ? `${e.hora}–${e.horaFin}` : "Todo el día", e.titulo, e.lugar, e.calendario].filter(Boolean).join(" · ");
  return (
    <a
      href={e.link ?? undefined}
      target="_blank"
      rel="noreferrer"
      title={detalle}
      className={cn(
        "flex min-w-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-xs hover:bg-muted",
        !e.hora && "text-white hover:opacity-90"
      )}
      style={e.hora ? undefined : { backgroundColor: e.color }}
    >
      {e.hora && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: e.color }} />}
      {e.hora && <span className="shrink-0 tabular-nums text-muted-foreground">{e.hora}</span>}
      <span className="truncate">{e.titulo}</span>
    </a>
  );
}

function TareaItem({ t, hoy }: { t: TareaResumen; hoy: string }) {
  const { abrir, nombre } = useTareas();
  const completada = t.estado === "completada";
  const vencida = !completada && t.fecha !== null && t.fecha < hoy;
  const Icono = completada ? CheckSquare : t.tipo === "entrega" ? ClipboardCheck : Square;
  const detalle = [t.titulo, t.obra?.titulo ?? "General del estudio", nombre(t.responsable_id)].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={() => abrir(t.id)}
      title={detalle}
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-left text-xs hover:bg-muted",
        completada && "text-muted-foreground line-through",
        vencida && "text-destructive"
      )}
    >
      <Icono className="size-3.5 shrink-0" />
      <span className="truncate">
        {t.titulo}
        {t.obra && <span className="text-muted-foreground"> · {t.obra.titulo}</span>}
      </span>
    </button>
  );
}

export function CalendarioMes({ semanas, mes, hoy, eventos, calendarios, tareas }: Props) {
  const delDia = (dia: string) => ({
    eventos: eventos.filter((e) => e.desde <= dia && dia <= e.hasta),
    tareas: tareas.filter((t) => t.fecha === dia),
  });
  const diasDelMes = semanas.flat().filter((d) => d.startsWith(mes));

  return (
    <div className="flex flex-col gap-3">
      {/* Grilla mensual (pantallas medianas en adelante) */}
      <div className="hidden overflow-hidden rounded-lg border md:block">
        <div className="grid grid-cols-7 border-b bg-muted/40">
          {DIAS.map((d) => (
            <div key={d} className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
              {d}
            </div>
          ))}
        </div>
        {semanas.map((semana) => (
          <div key={semana[0]} className="grid grid-cols-7 border-b last:border-b-0">
            {semana.map((dia) => {
              const { eventos: ev, tareas: ta } = delDia(dia);
              const fuera = !dia.startsWith(mes);
              return (
                <div
                  key={dia}
                  className={cn("flex min-h-28 min-w-0 flex-col gap-0.5 border-r p-1 last:border-r-0", fuera && "bg-muted/30")}
                >
                  <span
                    className={cn(
                      "ml-1 flex size-6 items-center justify-center self-start rounded-full text-xs",
                      fuera && "text-muted-foreground",
                      dia === hoy && "bg-primary font-semibold text-primary-foreground"
                    )}
                  >
                    {Number(dia.slice(8))}
                  </span>
                  {ev.map((e) => (
                    <EventoItem key={`${e.id}-${e.calendario}`} e={e} />
                  ))}
                  {ta.map((t) => (
                    <TareaItem key={t.id} t={t} hoy={hoy} />
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Agenda (celulares): solo los días con algo */}
      <div className="flex flex-col gap-4 md:hidden">
        {diasDelMes.map((dia) => {
          const { eventos: ev, tareas: ta } = delDia(dia);
          if (!ev.length && !ta.length) return null;
          return (
            <div key={dia} className="flex flex-col gap-1">
              <span className={cn("text-sm font-medium first-letter:uppercase", dia === hoy && "text-primary")}>
                {diaLargo.format(new Date(`${dia}T00:00:00Z`))}
                {dia === hoy && " · hoy"}
              </span>
              {ev.map((e) => (
                <EventoItem key={`${e.id}-${e.calendario}`} e={e} />
              ))}
              {ta.map((t) => (
                <TareaItem key={t.id} t={t} hoy={hoy} />
              ))}
            </div>
          );
        })}
        {diasDelMes.every((d) => !delDia(d).eventos.length && !delDia(d).tareas.length) && (
          <p className="text-sm text-muted-foreground">Nada agendado este mes.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {calendarios.map((c) => (
          <span key={c.nombre} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
            {c.nombre}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <Square className="size-3.5" />
          Tareas del tablero
        </span>
      </div>
    </div>
  );
}
