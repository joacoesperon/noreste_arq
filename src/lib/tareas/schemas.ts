import { z } from "zod";

const texto = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const tareaSchema = z.object({
  titulo: z.string().trim().min(1, "El título es obligatorio").max(300),
  descripcion: texto(5000),
  obra_id: z.uuid().nullable(),
  tipo: z.enum(["general", "entrega"]),
  responsable_id: z.uuid().nullable(),
  fecha: z.iso.date().nullable(),
});

export type TareaInput = z.input<typeof tareaSchema>;

// Los dos son opcionales. Sin revisor, la puede aprobar cualquier otra persona del estudio.
export const envioRevisionSchema = z.object({
  comentario_cierre: texto(5000),
  revisor_id: z.uuid().nullish().transform((v) => v ?? null),
});

export type EnvioRevisionInput = z.input<typeof envioRevisionSchema>;
