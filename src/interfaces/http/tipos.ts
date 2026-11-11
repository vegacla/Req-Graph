// Un manejador de peticiones: recibe la petición y la identidad de quien la hace.

import type { Identidad } from "./politica.ts";

export type Manejador = (req: Request, yo?: Identidad) => Promise<Response>;
