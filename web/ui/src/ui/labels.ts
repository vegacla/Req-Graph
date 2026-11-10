// Textos y etiquetas de la interfaz. Aquí viven las correspondencias dato → texto, fuera de las plantillas.

export type Tema = "auto" | "claro" | "oscuro";

export const TEMAS: { valor: Tema; etiqueta: string }[] = [
  { valor: "auto", etiqueta: "Auto" },
  { valor: "claro", etiqueta: "Claro" },
  { valor: "oscuro", etiqueta: "Oscuro" },
];
